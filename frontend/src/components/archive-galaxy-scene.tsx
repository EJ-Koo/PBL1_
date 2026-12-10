import { Component, memo, useEffect, useMemo, useRef, type ReactNode, type RefObject } from 'react';
import { Canvas, useFrame } from '@react-three/fiber/native';
import { DataTexture, LinearFilter, RepeatWrapping, Vector3, type Group, type ShaderMaterial } from 'three';

import { ArchivePlanetLight, MAP_ZOOM } from '@/components/archive-planet-light';
import { SceneReady } from '@/components/universe-scene';
import { ARCHIVE_HANDOFF_END, archivePan, layoutArchiveDust, smoothStep, type ArchiveSize, type GalaxyCluster, type GalaxyPlanet } from '@/lib/archive-galaxy';
import { seededRandoms } from '@/lib/planet-visual';

const camera = { position: [0, 0, 8] as [number, number, number], zoom: MAP_ZOOM };
const canvasStyle = { flex: 1 };

// Each arm samples its own section of a slowly drifting noise field. The soft
// envelope reaches zero on all four sides, including over bright galaxy pixels.
const NEBULA_FRAGMENT = `
  uniform sampler2D uNoise;
  uniform float uPhase, uTime, uOpacity;
  varying vec2 vArm;
  void main() {
    vec2 p = vArm, offset = vec2(uPhase, -uPhase) + 0.12 * vec2(sin(uTime * 0.023), cos(uTime * 0.017));
    float flow = texture2D(uNoise, (p * vec2(3.1, 4.4) + offset) / 64.0).r;
    p.y += (flow - 0.5) * 0.22 + 0.10 * sin(p.x * 3.1 + uPhase);
    float clouds = texture2D(uNoise, (p * vec2(4.8, 7.2) + offset) / 64.0).g;
    float wisps = texture2D(uNoise, (p * vec2(12.1, 17.0) + offset + clouds * 0.30) / 64.0).b;
    float grains = texture2D(uNoise, (vArm * vec2(32.0, 31.0) + offset) / 64.0).a;
    float fine = texture2D(uNoise, (vArm * vec2(65.0, 57.0) - offset) / 64.0).r;
    float density = smoothstep(0.22, 0.80, 0.25 * clouds + 0.32 * wisps + 0.29 * grains + 0.14 * fine);
    vec2 edge = 1.0 - smoothstep(vec2(0.48, 0.45), vec2(1.0), abs(vArm));
    float spine = p.y + (clouds - 0.5) * 0.25;
    float veil = exp(-1.9 * p.x * p.x - 4.4 * spine * spine) * edge.x * edge.y;
    gl_FragColor = vec4(mix(vec3(0.44,0.53,0.65), vec3(0.77,0.81,0.86), clouds),
      (0.014 + 0.15 * density) * veil * uOpacity);
  }
`;

function Nebula({ cluster, size, noise, reduced, travel, dim }: {
  cluster: GalaxyCluster; size: ArchiveSize; noise: DataTexture; reduced: boolean; travel: RefObject<number>; dim: boolean;
}) {
  const material = useRef<ShaderMaterial>(null);
  const { group, arm, cx, cy } = cluster;
  const uniforms = useMemo(() => ({ uNoise: { value: noise }, uPhase: { value: group.quarter * 7.3 + group.year % 31 },
    uTime: { value: 0 }, uOpacity: { value: 1 } }), [group, noise]);
  useFrame((_, dt) => {
    if (!material.current) return;
    const u = material.current.uniforms;
    if (!reduced) u.uTime.value += Math.min(0.1, dt);
    const target = (dim ? 0.72 : 1) * (1 - smoothStep(0.035, 0.32, travel.current));
    u.uOpacity.value += (target - u.uOpacity.value) * (reduced ? 1 : 1 - Math.exp(-dt * 12));
  });
  return <mesh position={[(cx - size.width / 2) / MAP_ZOOM, (size.height / 2 - cy) / MAP_ZOOM, -2]}
    rotation={[0, 0, arm.angle]} renderOrder={-3}>
    <planeGeometry args={[arm.major * 3.06 / MAP_ZOOM, arm.minor * 2.40 / MAP_ZOOM]} />
    <shaderMaterial ref={material} uniforms={uniforms} transparent depthWrite={false} vertexShader={`
      varying vec2 vArm;
      void main() { vArm = uv * 2.0 - 1.0; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }
    `} fragmentShader={NEBULA_FRAGMENT} />
  </mesh>;
}

function Stardust({ clusters, size, reduced, travel }: { clusters: GalaxyCluster[]; size: ArchiveSize; reduced: boolean; travel: RefObject<number> }) {
  const layers = useMemo(() => {
    const layers = [{ positions: [] as number[], weights: [] as number[] }, { positions: [] as number[], weights: [] as number[] }];
    for (const p of layoutArchiveDust(clusters, size)) {
      const layer = layers[p.z > 0.64 ? 1 : 0];
      layer.positions.push((p.x - size.width / 2) / MAP_ZOOM, (size.height / 2 - p.y) / MAP_ZOOM, p.z);
      layer.weights.push(p.weight);
    }
    return layers.map(l => ({ positions: new Float32Array(l.positions), weights: new Float32Array(l.weights) }));
  }, [clusters, size]);
  const uniforms = useMemo(() => ({ uTime: { value: 0 }, uDpr: { value: 1 }, uOpacity: { value: 1 } }), []);
  const materials = useRef<(ShaderMaterial | null)[]>([]);
  useFrame(({ gl }, dt) => {
    for (const material of materials.current) {
      if (!material) continue;
      if (!reduced) material.uniforms.uTime.value += Math.min(dt, 0.1);
      material.uniforms.uDpr.value = gl.getPixelRatio();
      material.uniforms.uOpacity.value = 1 - smoothStep(0.04, 0.36, travel.current);
    }
  });
  return <>{layers.map(({ positions, weights }, i) => <points key={i} renderOrder={i === 0 ? -2 : 2}>
    <bufferGeometry><bufferAttribute attach="attributes-position" args={[positions, 3]} />
      <bufferAttribute attach="attributes-aWeight" args={[weights, 1]} /></bufferGeometry>
    <shaderMaterial ref={m => { materials.current[i] = m; }} transparent depthWrite={false} uniforms={uniforms} vertexShader={`
      attribute float aWeight; uniform float uTime, uDpr, uOpacity; varying float alpha;
      void main() {
        vec3 p = position;
        float t = uTime * (0.04 + aWeight * 0.07) + aWeight * 61.0;
        p.xy += vec2(sin(t), cos(t)) * (0.010 + 0.023 * aWeight);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
        gl_PointSize = max(1.0, (0.70 + aWeight * 1.85) * uDpr);
        alpha = (0.18 + aWeight * 0.63) * uOpacity;
      }`} fragmentShader={`
      varying float alpha;
      void main() { gl_FragColor = vec4(0.84, 0.90, 0.97, alpha * (1.0 - smoothstep(0.12, 0.5, length(gl_PointCoord - 0.5)))); }
    `} />
  </points>)}</>;
}

// Keep the year picker and the readable archive available on devices without GL.
export class ArchiveGraphicsBoundary extends Component<{ children: ReactNode; onUnavailable: () => void }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  componentDidCatch() { this.props.onUnavailable(); }
  render() { return this.state.failed ? null : this.props.children; }
}

const ClusterModels = memo(function ClusterModels({ cluster, size, highlighted, dim, selected, travel, reduced }: {
  cluster: GalaxyCluster; size: ArchiveSize; highlighted: boolean; dim: boolean; selected: boolean; travel: RefObject<number>; reduced: boolean;
}) {
  const node = useRef<Group>(null);
  const light = useMemo(() => new Vector3(0, 1, 1), []);
  const focus = useRef(0);
  useFrame((_, dt) => {
    if (!node.current) return;
    const t = selected ? travel.current : 0;
    const pan = archivePan(t);
    const approach = smoothStep(0.015, 0.29, t);
    const ease = reduced ? 1 : 1 - Math.exp(-dt * 11);
    focus.current += (Number(highlighted) - focus.current) * ease;
    const brightness = light.y + ((dim ? 0.71 : 1 + 0.055 * focus.current * (1 - approach)) - light.y) * ease;
    light.set(approach + (1 - approach) * focus.current * 0.82, brightness, 1 - approach);
    node.current.position.set((cluster.cx - size.width / 2) / MAP_ZOOM * (1 - pan),
      (size.height / 2 - cluster.cy) / MAP_ZOOM * (1 - pan), 0);
    node.current.scale.setScalar((1 + pan * 0.85) * (1 + 0.067 * focus.current * (1 - approach)));
  });
  return <group ref={node} position={[(cluster.cx - size.width / 2) / MAP_ZOOM, (size.height / 2 - cluster.cy) / MAP_ZOOM, 0]}>
    <ArchivePlanetLight cluster={cluster} light={light} />
  </group>;
});

export function GalaxyModels({ clusters, size, hover, active, travel, paused, reduced, onReady }: {
  clusters: GalaxyCluster[]; size: ArchiveSize; hover: number | null; active?: GalaxyCluster; travel: RefObject<number>;
  paused: boolean; reduced: boolean; onReady: () => void;
}) {
  // Four independent noise channels in one 16 KiB texture shared by the arms.
  const noise = useMemo(() => {
    const bytes = Uint8Array.from(seededRandoms('archive-nebula', 64 * 64 * 4), n => n * 256);
    const texture = new DataTexture(bytes, 64, 64);
    texture.wrapS = texture.wrapT = RepeatWrapping;
    texture.magFilter = texture.minFilter = LinearFilter;
    texture.needsUpdate = true;
    return texture;
  }, []);
  useEffect(() => () => noise.dispose(), [noise]);
  return <Canvas style={canvasStyle} orthographic camera={camera} frameloop={paused ? 'never' : 'always'}>
    <Stardust clusters={clusters} size={size} reduced={reduced} travel={travel} />
    {clusters.map(cluster => <Nebula key={cluster.group.id} cluster={cluster} size={size} noise={noise} reduced={reduced} travel={travel}
      dim={hover !== null && hover !== cluster.group.quarter} />)}
    {clusters.map(cluster => <ClusterModels key={cluster.group.id} cluster={cluster} size={size} reduced={reduced}
      highlighted={hover === cluster.group.quarter} dim={hover !== null && hover !== cluster.group.quarter}
      selected={cluster === active} travel={travel} />)}
    <SceneReady onReady={onReady} />
  </Canvas>;
}

// Morph each real 3D planet from its own map position into its saved universe position.
// Work in the existing camera's frame so the same path also works after a drag or pinch.
export function ArrivingPlanet({ children, radius, start, cluster, travel }: {
  children: ReactNode; radius: number; start: GalaxyPlanet; cluster: GalaxyCluster;
  travel: RefObject<number>;
}) {
  const node = useRef<Group>(null);
  const local = useMemo(() => new Vector3(), []);
  useFrame(({ camera, size }) => {
    const group = node.current;
    if (!group?.parent || !group.children.length) return;
    const t = travel.current;
    if (t >= 1) {
      if (group.scale.x !== 1 || group.position.lengthSq()) {
        group.scale.setScalar(1);
        group.position.set(0, 0, 0);
      }
      return;
    }
    const pan = archivePan(t);
    const spread = smoothStep(ARCHIVE_HANDOFF_END, 1, t);
    const x = (cluster.cx - size.width / 2) * (1 - pan) + (start.x - cluster.cx) * (1 + pan * 0.85);
    const y = (size.height / 2 - cluster.cy) * (1 - pan) + (cluster.cy - start.y) * (1 + pan * 0.85);
    const distance = Math.max(2, camera.position.z) * (1.1 - start.depth * 0.2);
    const unit = 2 * distance / (camera.projectionMatrix.elements[5] * Math.max(1, size.height));
    // Camera always faces -Z; orbiting rotates the universe parent, not the camera.
    local.set(camera.position.x + x * unit, camera.position.y + y * unit, camera.position.z - distance);
    group.parent.worldToLocal(local);
    const scale = (1 - spread) * start.radius * unit * (1 + 0.85 * pan) / radius + spread;
    group.scale.setScalar(scale);
    // The body may still be travelling back from a constellation when zoom-out starts.
    const { x: ox, y: oy, z: oz } = group.children[0].position;
    group.position.set(local.x * (1 - spread) + ox * (spread - scale),
      local.y * (1 - spread) + oy * (spread - scale), local.z * (1 - spread) + oz * (spread - scale));
  });
  return <group ref={node}>{children}</group>;
}
