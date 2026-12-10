import { memo, useLayoutEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber/native';
import { Color, ShaderMaterial, Vector2, type Group, type Mesh, type Vector3 } from 'three';
import { DistantDiaryPlanet } from '@/components/universe-scene';
import type { ArchiveMotion } from '@/hooks/use-archive-motion';
import { ARCHIVE_BLOOM_SCALE, planetSwim, type GalaxyCluster, type GalaxyPlanet } from '@/lib/archive-galaxy';

export const MAP_ZOOM = 48; // logical pixels per world unit in the annual orthographic camera
const modelZ = (depth: number) => (depth - 0.5) * 1.6;

// Grade display-space colour after the original surface/ring/effect shader.
// Light.x is the detail reveal, Light.y is the cluster brightness, Light.z is bloom.
const GRADE = `
  uniform vec3 uArchiveLight;
  vec3 archiveColor(vec3 rgb, float depth) {
    float haze = 1.0 - uArchiveLight.x;
    float luma = dot(rgb, vec3(0.2126, 0.7152, 0.0722));
    float sat = 1.0 - mix(0.35, 0.25, depth) * haze;
    float scatter = mix(0.32, 0.12, depth) * haze * smoothstep(0.0, 0.18, luma);
    vec3 ambient = vec3(0.36, 0.40, 0.45);
    vec3 lit = mix(vec3(luma), ambient, scatter) + (rgb - luma) * sat;
    return max(lit, 0.0) * (1.0 - (0.24 - 0.22 * depth) * haze) * uArchiveLight.y;
  }
`;

const GradedPlanet = memo(function GradedPlanet({ planet, cluster, light, clock, swim }: {
  planet: GalaxyPlanet; cluster: GalaxyCluster; light: Vector3; clock: ArchiveMotion['frame']; swim: Vector2;
}) {
  const node = useRef<Group>(null);
  const drift = useMemo(() => new Vector2(), []);
  useFrame(() => {
    planetSwim(drift, planet.swim, swim.x, swim.y);
    node.current?.position.set(drift.x / MAP_ZOOM, -drift.y / MAP_ZOOM, 0);
  });
  useLayoutEffect(() => {
    // These materials belong exclusively to this mounted map model. A shader
    // variant covers its moons and rings too, without rebuilding any textures.
    const restore: (() => void)[] = [];
    node.current?.traverse(object => {
      const material = (object as Mesh).material;
      if (!(material instanceof ShaderMaterial)) return;
      const compile = material.onBeforeCompile;
      const cacheKey = material.customProgramCacheKey;
      const variant = cacheKey.call(material) + '/archive-light';
      material.onBeforeCompile = (shader, renderer) => {
        compile.call(material, shader, renderer);
        shader.uniforms.uArchiveLight = { value: light };
        shader.uniforms.uArchiveDepth = { value: planet.depth };
        shader.fragmentShader = GRADE + '\nuniform float uArchiveDepth;\n' + shader.fragmentShader.replace(
          '#include <colorspace_fragment>', '#include <colorspace_fragment>\n gl_FragColor.rgb = archiveColor(gl_FragColor.rgb, uArchiveDepth);'
        );
      };
      material.customProgramCacheKey = () => variant;
      material.needsUpdate = true;
      restore.push(() => {
        material.onBeforeCompile = compile;
        material.customProgramCacheKey = cacheKey;
        material.needsUpdate = true;
      });
    });
    return () => restore.forEach(reset => reset());
  }, [planet, light]);
  return <group ref={node}><DistantDiaryPlanet entry={planet.entry} radius={planet.radius / MAP_ZOOM}
    position={[(planet.x - cluster.cx) / MAP_ZOOM, (cluster.cy - planet.y) / MAP_ZOOM, modelZ(planet.depth)]}
    dim={0} highlighted={false} spinClock={clock} /></group>;
});

const QUAD = new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, -1, 0, 1, 1, 0, -1, 1, 0]);
const GLOW_VERTEX = `
  attribute vec3 aCenter, aBody, aTint;
  attribute vec4 aSwim;
  uniform vec2 uSwim;
  varying vec2 vOffset;
  varying vec3 vTint;
  varying float vDepth, vStellar;
  void main() {
    vOffset = position.xy;
    vTint = aTint;
    vDepth = aBody.y;
    vStellar = aBody.z;
    vec3 p = aCenter + vec3(position.xy * aBody.x, 0.0);
    float t = aSwim.z + aSwim.w*uSwim.x;
    vec2 ellipse = vec2(cos(t),0.55*sin(t)) * aSwim.x*uSwim.y / ${MAP_ZOOM.toFixed(1)};
    float c = cos(aSwim.y), s = sin(aSwim.y);
    p.xy += vec2(c*ellipse.x-s*ellipse.y, -s*ellipse.x-c*ellipse.y);
    gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
  }
`;
const GLOW_FRAGMENT = GRADE + `
  varying vec2 vOffset;
  varying vec3 vTint;
  varying float vDepth, vStellar;
  void main() {
    float r2 = dot(vOffset, vOffset);
    float falloff = exp(-3.9 * r2) * (1.0 - smoothstep(0.48, 1.0, r2));
    float halo = (0.15 + 0.08 * vDepth) * falloff * uArchiveLight.z;
    float core = vStellar * (0.70 + 0.22 * uArchiveLight.x) * exp(-mix(10.5, 16.0, uArchiveLight.x) * r2);
    float alpha = core + halo * (1.0 - core);
    vec3 tint = archiveColor(vTint, vDepth);
    vec3 silver = vec3(0.88, 0.92, 0.98) * uArchiveLight.y;
    vec3 rgb = mix(mix(tint, silver, 0.54), mix(tint, silver, 0.30 * (1.0 - uArchiveLight.x)), core / max(alpha, 0.0001));
    gl_FragColor = vec4(rgb, alpha);
  }
`;

// One instanced draw for all halos and star-sized diary bodies in a quarter.
// Quads keep the bloom width independent of a device's maximum GL point size.
export const ArchivePlanetLight = memo(function ArchivePlanetLight({ cluster, light, clock, swim }: {
  cluster: GalaxyCluster; light: Vector3; clock: ArchiveMotion['frame']; swim: Vector2;
}) {
  const { centers, bodies, tints, swims, models } = useMemo(() => {
    const centers: number[] = [], bodies: number[] = [], tints: number[] = [], swims: number[] = [], models: GalaxyPlanet[] = [];
    const color = new Color();
    for (const p of cluster.planets) {
      centers.push((p.x - cluster.cx) / MAP_ZOOM, (cluster.cy - p.y) / MAP_ZOOM, modelZ(p.depth) - 0.008);
      bodies.push(p.radius * ARCHIVE_BLOOM_SCALE / MAP_ZOOM, p.depth, Number(p.stellar));
      color.set(p.entry.planet.base_color).convertLinearToSRGB();
      tints.push(color.r, color.g, color.b);
      swims.push(p.swim.radius, p.swim.angle, p.swim.phase, p.swim.rate);
      if (!p.stellar) models.push(p);
    }
    return { centers: new Float32Array(centers), bodies: new Float32Array(bodies), tints: new Float32Array(tints), swims: new Float32Array(swims), models };
  }, [cluster]);
  const uniforms = useMemo(() => ({ uArchiveLight: { value: light }, uSwim: { value: swim } }), [light, swim]);
  if (!cluster.planets.length) return null;
  return <>
    <mesh frustumCulled={false} renderOrder={-1}>
      <instancedBufferGeometry instanceCount={cluster.planets.length}>
        <bufferAttribute attach="attributes-position" args={[QUAD, 3]} />
        <instancedBufferAttribute attach="attributes-aCenter" args={[centers, 3]} />
        <instancedBufferAttribute attach="attributes-aBody" args={[bodies, 3]} />
        <instancedBufferAttribute attach="attributes-aTint" args={[tints, 3]} />
        <instancedBufferAttribute attach="attributes-aSwim" args={[swims, 4]} />
      </instancedBufferGeometry>
      <shaderMaterial uniforms={uniforms} vertexShader={GLOW_VERTEX} fragmentShader={GLOW_FRAGMENT} transparent depthWrite={false} />
    </mesh>
    {models.map(planet => <GradedPlanet key={planet.entry.id} planet={planet} cluster={cluster} light={light} clock={clock} swim={swim} />)}
  </>;
});
