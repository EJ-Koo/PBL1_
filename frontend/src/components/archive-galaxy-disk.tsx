import { useEffect, useMemo, useRef, useState, type RefObject } from 'react';
import { Platform } from 'react-native';
import { Asset } from 'expo-asset';
import { useFrame } from '@react-three/fiber/native';
import { DataTexture, LinearFilter, TextureLoader, Vector2, Vector4, type Group, type ShaderMaterial, type Texture } from 'three';
import { GALAXY_IMAGE } from '@/components/archive-galaxy-platform';
import { MAP_ZOOM } from '@/components/archive-planet-light';
import type { ArchiveMotion } from '@/hooks/use-archive-motion';
import { DISK, ORBIT_RATE, PARALLAX, galaxyOrbits, galaxyPhotoSize, motionGain, type ArchiveSize, type GalaxyCluster } from '@/lib/archive-galaxy';

// The SVG photograph remains underneath while the texture decodes, during the
// camera handoff, and if a device cannot upload the texture.
function usePhotograph() {
  const [photo, setPhoto] = useState<Texture | null>(null);
  useEffect(() => {
    let mounted = true;
    let texture: Texture | undefined;
    const asset = Asset.fromModule(GALAXY_IMAGE);

    if (Platform.OS === 'web') {
      texture = new TextureLoader().load(asset.uri, result => {
        result.minFilter = LinearFilter;
        result.generateMipmaps = false;
        if (mounted) setPhoto(result);
      }, undefined, () => {});
    } else {
      void asset.downloadAsync().then(({ localUri, width, height }) => {
        if (!mounted || !localUri?.startsWith('file://') || !width || !height) return;

        // Expo GL decodes the local image when Three uploads the data texture.
        const result: Texture = new DataTexture();
        result.image = { data: { localUri }, width, height };
        result.minFilter = LinearFilter;
        result.magFilter = LinearFilter;
        result.flipY = true;
        result.needsUpdate = true;
        texture = result;
        setPhoto(result);
      }).catch(() => {});
    }

    return () => { mounted = false; texture?.dispose(); };
  }, []);
  return photo;
}

const diskMath = `
  uniform vec2 uImageSize;
  uniform vec4 uDiskFrame; // active seconds, pointer in photo pixels (x/y), brightness
  uniform sampler2D uPhoto;
  const float tilt = ${DISK.tilt};
  const float thickness = ${DISK.flattening};
  const vec2 core = vec2(0.5, ${DISK.coreV});
  vec2 turn(vec2 p, float a) {
    float c = cos(a), s = sin(a);
    return vec2(c*p.x - s*p.y, s*p.x + c*p.y);
  }
  vec2 diskUV(vec2 p) {
    return core + turn(p * vec2(1.0, thickness), tilt) * (0.5 * uImageSize.x) / uImageSize;
  }
  vec2 diskXY(vec2 uv) {
    return turn((uv-core) * uImageSize * (2.0/uImageSize.x), -tilt) / vec2(1.0, thickness);
  }
  float orbitSpeed(float r) {
    return ${ORBIT_RATE.outer} + ${ORBIT_RATE.shear} / (${ORBIT_RATE.core} + ${ORBIT_RATE.slope}*r);
  }
`;

// Only the diffuse gas field is interpolated across this grid. The photograph
// and the small stars in it are sampled at the drawing buffer's resolution.
const photoVertex = diskMath + `
  uniform sampler2D uNoise;
  varying vec2 vUv;
  varying float vGas;
  void main() {
    vUv = uv;
    vec2 gas = diskXY(uv - uDiskFrame.yz * ${PARALLAX.dust / PARALLAX.photo - 1} / uImageSize);
    float radius = length(gas);
    float band = radius * 4.0, inner = floor(band) * 0.25;
    float blend = smoothstep(0.0, 1.0, fract(band));
    float flowTime = uDiskFrame.x * ${DISK.flowSpeed};
    vec2 spiral = turn(gas, -1.2*log(1.0+2.8*radius));
    vec2 g0 = turn(spiral, -orbitSpeed(inner)*flowTime);
    vec2 g1 = turn(spiral, -orbitSpeed(inner+0.25)*flowTime);
    vGas = mix(texture2D(uNoise,g0*0.47+0.31).r, texture2D(uNoise,g1*0.47+0.31).r, blend);
    #ifndef COMPACT_DISK
      vGas = 0.71*vGas + 0.29*mix(texture2D(uNoise,g0*1.43).b,texture2D(uNoise,g1*1.43).b,blend);
    #endif
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position + vec3(uDiskFrame.yz,0.0), 1.0);
  }
`;
const photoFragment = diskMath + `
  varying vec2 vUv;
  varying float vGas;
  const float tau = 6.2831853;
  void main() {
    vec2 disk = diskXY(vUv);
    float r = length(disk);
    float edge = length(2.0*vUv-1.0);
    float envelope = (1.0-smoothstep(0.66,1.12,r)) * (1.0-smoothstep(0.65,0.95,edge));
    if (envelope < 0.001) discard;
    // Blend the two bounded flow displacements, then sample the original once.
    // Averaging two images here would split each star during the crossover.
    const float cycle = 14.0;
    float flowTime = uDiskFrame.x * ${DISK.flowSpeed};
    float phase = fract(flowTime / cycle), phaseB = fract(phase + 0.5);
    float weight = 0.5 - 0.5*cos(tau*phase);
    float omega = orbitSpeed(r) * 0.34;
    float a = -omega * (phase-0.5)*cycle, b = -omega * (phaseB-0.5)*cycle;
    float nucleus = exp(-r*r*130.0);
    float moving = envelope * mix(0.78,1.0,nucleus);
    // Match the SVG underlay's radial feather and the original contribution
    // of the moving disk, without compositing a second, stationary star image.
    float feather = clamp((1.0-edge)/(1.0-${DISK.featherStart}),0.0,1.0);
    float coverage = mix(feather,1.0,moving);
    float angle = mix(b,a,weight) * moving / max(coverage, 0.001);
    vec3 photo = texture2D(uPhoto, diskUV(turn(disk,angle))).rgb;
    float lum = dot(photo,vec3(0.2126,0.7152,0.0722));
    vec3 gas = vec3(0.68,0.80,0.96) * (vGas-0.42) * 0.085 * smoothstep(0.035,0.37,lum);
    vec3 pulse = photo * vec3(1.0,0.95,0.87) * nucleus * 0.04 * sin(tau*uDiskFrame.x/${DISK.pulsePeriod.toFixed(1)});
    gl_FragColor = vec4((photo * coverage + (gas + pulse) * moving) * uDiskFrame.w, 1.0);
  }
`;

const orbitVertex = diskMath + `
  attribute vec4 aGrain; // height, diameter, colour, phase seed
  attribute float aBrightness;
  uniform float uDpr, uHasPhoto;
  varying vec3 vTint;
  varying float vAlpha, vGlow;
  void main() {
    float angle = position.y + position.z * uDiskFrame.x;
    float nearSide = 0.5-0.5*sin(angle);
    vec2 orbit = position.x*vec2(cos(angle),sin(angle));
    vec2 photoUV = diskUV(orbit+vec2(0.0,aGrain.x/thickness));
    vec2 xy = (photoUV-0.5)*uImageSize + uDiskFrame.yz*${(PARALLAX.dust/PARALLAX.photo).toFixed(2)};
    gl_Position = projectionMatrix * modelViewMatrix * vec4(xy,0.2+0.4*nearSide,1.0);
    float lum = dot(texture2D(uPhoto,photoUV).rgb,vec3(0.2126,0.7152,0.0722));
    float density = mix(0.65,0.12+0.88*smoothstep(0.025,0.40,lum),uHasPhoto);
    float twinkle = 0.85+0.10*sin(aGrain.w*86.0+uDiskFrame.x*(0.5+aBrightness))+
      0.05*sin(aGrain.w*31.0+uDiskFrame.x*1.83);
    float diameter = aGrain.y * mix(0.83,1.0,nearSide) * uDpr;
    gl_PointSize = max(1.0,diameter);
    vAlpha = (0.39+0.56*aBrightness) * density * twinkle * min(1.0,diameter) * uDiskFrame.w;
    vTint = aGrain.z < 0.22 ? vec3(0.75,0.86,1.0) : (aGrain.z>0.82 ? vec3(1.0,0.90,0.78) : vec3(0.92,0.95,1.0));
    vGlow = smoothstep(0.87,1.0,aBrightness);
  }
`;
const orbitFragment = `
  varying vec3 vTint;
  varying float vAlpha, vGlow;
  void main() {
    float r = 2.0*length(gl_PointCoord-0.5);
    gl_FragColor = vec4(vTint,vAlpha*mix(1.0-smoothstep(0.22,1.0,r), exp(-2.2*r*r)*(1.0-smoothstep(0.78,1.0,r)), vGlow));
  }
`;

export function GalaxyDisk({ size, compact, grainCount, active, travel, motion, dim, noise, reduced }: {
  size: ArchiveSize; compact: boolean; active?: GalaxyCluster; travel: RefObject<number>; motion: ArchiveMotion;
  dim: boolean; noise: Texture; reduced: boolean; grainCount: number;
}) {
  const photo = usePhotograph();
  const geometry = useMemo(() => galaxyPhotoSize(size), [size]);
  const frame = useMemo(() => new Vector4(0, 0, 0, 1), []);
  const group = useRef<Group>(null), points = useRef<ShaderMaterial>(null);
  const uniforms = useMemo(() => ({ uPhoto: { value: photo }, uNoise: { value: noise }, uDiskFrame: { value: frame },
    uImageSize: { value: new Vector2(geometry.width, geometry.height) }, uHasPhoto: { value: Number(!!photo) }, uDpr: { value: 1 } }),
  [photo, noise, frame, geometry]);
  const orbit = useMemo(() => {
    const particles = galaxyOrbits(grainCount);
    return { positions: Float32Array.from(particles.flatMap(p => [p.radius,p.phase,p.rate])),
      grains: Float32Array.from(particles.flatMap(p => [p.height,p.diameter,p.tint,p.seed])),
      brightness: Float32Array.from(particles,p => p.brightness) };
  }, [grainCount]);
  useFrame(({ gl }, dt) => {
    if (!group.current) return;
    const t = travel.current, pan = Math.max(0, Math.min(1, (t-0.15)/0.65));
    const f = motion.frame.current, shift = PARALLAX.photo * motionGain(t);
    const c = Math.cos(geometry.rotation), s = Math.sin(geometry.rotation);
    frame.set(f.seconds, (f.x*c-f.y*s)*shift, (-f.x*s-f.y*c)*shift,
      frame.w + ((dim ? 0.76 : 1)-frame.w) * (reduced ? 1 : 1-Math.exp(-dt*11)));
    group.current.position.set((size.width/2-(active?.cx ?? size.width/2))*1.65*pan/MAP_ZOOM,
      ((active?.cy ?? size.height/2)-size.height/2)*1.65*pan/MAP_ZOOM, -3);
    group.current.scale.setScalar((1+1.25*t)/MAP_ZOOM);
    if (points.current) points.current.uniforms.uDpr.value = gl.getPixelRatio();
  });
  return <group ref={group} rotation={[0,0,geometry.rotation]} scale={1/MAP_ZOOM}>
    {photo && <mesh renderOrder={-6} frustumCulled={false}>
      <planeGeometry args={[geometry.width,geometry.height,compact ? 48 : 96,compact ? 28 : 54]} />
      <shaderMaterial key={compact ? 'compact' : 'full'} defines={compact ? { COMPACT_DISK: 1 } : {}}
        uniforms={uniforms} vertexShader={photoVertex} fragmentShader={photoFragment} depthWrite={false} />
    </mesh>}
    <points renderOrder={-4} frustumCulled={false}>
      <bufferGeometry key={grainCount}><bufferAttribute attach="attributes-position" args={[orbit.positions,3]} />
        <bufferAttribute attach="attributes-aGrain" args={[orbit.grains,4]} />
        <bufferAttribute attach="attributes-aBrightness" args={[orbit.brightness,1]} /></bufferGeometry>
      <shaderMaterial ref={points} uniforms={uniforms} vertexShader={orbitVertex} fragmentShader={orbitFragment} transparent depthWrite={false} />
    </points>
  </group>;
}
