import { Component, memo, useEffect, useMemo, useRef, useState, type ReactNode, type RefObject } from 'react';
import { Platform } from 'react-native';
import { useFrame, useThree } from '@react-three/fiber/native';
import { DataTexture, LinearFilter, RepeatWrapping, Vector2, Vector3, type Group, type Mesh, type ShaderMaterial } from 'three';

import { GalaxyDisk } from '@/components/archive-galaxy-disk';
import { ArchiveCanvas } from '@/components/archive-galaxy-platform';
import { ArchivePlanetLight, MAP_ZOOM } from '@/components/archive-planet-light';
import { SceneReady } from '@/components/universe-scene';
import type { ArchiveMotion } from '@/hooks/use-archive-motion';
import { ARCHIVE_HANDOFF_END, DISK, PARALLAX, archivePan, layoutArchiveDust, motionGain, planetSwim, smoothStep, type ArchiveSize, type GalaxyCluster, type GalaxyPlanet } from '@/lib/archive-galaxy';
import { seededRandoms } from '@/lib/planet-visual';

const camera = { position: [0, 0, 8] as [number, number, number], zoom: MAP_ZOOM };
const canvasStyle = { flex: 1 };

// Each arm samples its own section of a slowly drifting noise field. The soft
// envelope reaches zero on all four sides, including over bright galaxy pixels.
const NEBULA_FRAGMENT = `
  uniform sampler2D uNoise;
  uniform float uPhase, uTime, uOpacity, uDirection;
  varying vec2 vArm;
  void main() {
    vec2 p = vArm, offset = vec2(uPhase - uTime*0.13*uDirection, -uPhase + 0.18*sin(uTime*0.07));
    float flow = texture2D(uNoise, (p * vec2(3.1, 4.4) + offset) / 64.0).r;
    p.y += (flow - 0.5) * 0.22 + 0.10 * sin(p.x * 3.1 + uPhase);
    float clouds = texture2D(uNoise, (p * vec2(4.8, 7.2) + offset) / 64.0).g;
    float wisps = texture2D(uNoise, (p * vec2(12.1, 17.0) + offset + clouds * 0.30) / 64.0).b;
    float field = 0.45 * clouds + 0.55 * wisps;
    #ifndef COMPACT_DISK
      float grains = texture2D(uNoise, (vArm * vec2(32.0, 31.0) + offset) / 64.0).a;
      float fine = texture2D(uNoise, (vArm * vec2(65.0, 57.0) - offset) / 64.0).r;
      field = 0.57 * field + 0.29 * grains + 0.14 * fine;
    #endif
    float density = smoothstep(0.22, 0.80, field);
    vec2 edge = 1.0 - smoothstep(vec2(0.48, 0.45), vec2(1.0), abs(vArm));
    float spine = p.y + (clouds - 0.5) * 0.25;
    float veil = exp(-1.9 * p.x * p.x - 4.4 * spine * spine) * edge.x * edge.y;
    gl_FragColor = vec4(mix(vec3(0.44,0.53,0.65), vec3(0.77,0.81,0.86), clouds),
      (0.014 + 0.15 * density) * veil * uOpacity);
  }
`;

function Nebula({ cluster, size, noise, reduced, travel, dim, motion, compact }: {
  cluster: GalaxyCluster; size: ArchiveSize; noise: DataTexture; reduced: boolean; travel: RefObject<number>; dim: boolean;
  motion: ArchiveMotion; compact: boolean;
}) {
  const node = useRef<Mesh>(null);
  const material = useRef<ShaderMaterial>(null);
  const { group, arm, cx, cy } = cluster;
  const across = (size.height / 2 - cy) * Math.cos(arm.angle) - (cx - size.width / 2) * Math.sin(arm.angle);
  const uniforms = useMemo(() => ({ uNoise: { value: noise }, uPhase: { value: group.quarter * 7.3 + group.year % 31 },
    uTime: { value: 0 }, uOpacity: { value: 1 }, uDirection: { value: across > 0 ? -1 : 1 } }), [group, noise, across]);
  useFrame((_, dt) => {
    if (!material.current || !node.current) return;
    const f = motion.frame.current, shift = PARALLAX.dust * motionGain(travel.current);
    node.current.position.set((cx - size.width / 2 + f.x * shift) / MAP_ZOOM, (size.height / 2 - cy - f.y * shift) / MAP_ZOOM, -2);
    const u = material.current.uniforms;
    u.uTime.value = f.seconds * DISK.flowSpeed;
    const target = (dim ? 0.72 : 1) * (1 - smoothStep(0.035, 0.32, travel.current));
    u.uOpacity.value += (target - u.uOpacity.value) * (reduced ? 1 : 1 - Math.exp(-dt * 12));
  });
  return <mesh ref={node} position={[(cx - size.width / 2) / MAP_ZOOM, (size.height / 2 - cy) / MAP_ZOOM, -2]}
    rotation={[0, 0, arm.angle]} renderOrder={-3}>
    <planeGeometry args={[arm.major * 3.06 / MAP_ZOOM, arm.minor * 2.40 / MAP_ZOOM]} />
    <shaderMaterial key={compact ? 'compact' : 'full'} defines={compact ? { COMPACT_DISK: 1 } : {}} ref={material} uniforms={uniforms} transparent depthWrite={false} vertexShader={`
      varying vec2 vArm;
      void main() { vArm = uv * 2.0 - 1.0; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }
    `} fragmentShader={NEBULA_FRAGMENT} />
  </mesh>;
}

function Stardust({ clusters, size, compact, motion, travel }: {
  clusters: GalaxyCluster[]; size: ArchiveSize; compact: boolean; motion: ArchiveMotion; travel: RefObject<number>;
}) {
  const layers = useMemo(() => {
    const layers = [{ positions: [] as number[], weights: [] as number[] }, { positions: [] as number[], weights: [] as number[] }];
    for (const p of layoutArchiveDust(clusters, size, compact)) {
      const layer = layers[p.z > 0.64 ? 1 : 0];
      layer.positions.push((p.x - size.width / 2) / MAP_ZOOM, (size.height / 2 - p.y) / MAP_ZOOM, p.z);
      layer.weights.push(p.weight);
    }
    return layers.map(l => ({ positions: new Float32Array(l.positions), weights: new Float32Array(l.weights) }));
  }, [clusters, size, compact]);
  const pointer = useMemo(() => new Vector2(), []);
  const uniforms = useMemo(() => ({ uTime: { value: 0 }, uDpr: { value: 1 }, uOpacity: { value: 1 }, uPointer: { value: pointer } }), [pointer]);
  const materials = useRef<(ShaderMaterial | null)[]>([]);
  useFrame(({ gl }) => {
    const f = motion.frame.current;
    pointer.set(f.x, -f.y).multiplyScalar(motionGain(travel.current) / MAP_ZOOM);
    for (const material of materials.current) {
      if (!material) continue;
      material.uniforms.uTime.value = f.seconds;
      material.uniforms.uDpr.value = gl.getPixelRatio();
      material.uniforms.uOpacity.value = 1 - smoothStep(0.04, 0.36, travel.current);
    }
  });
  return <>{layers.map(({ positions, weights }, i) => <points key={i} renderOrder={i === 0 ? -2 : 2}>
    <bufferGeometry><bufferAttribute attach="attributes-position" args={[positions, 3]} />
      <bufferAttribute attach="attributes-aWeight" args={[weights, 1]} /></bufferGeometry>
    <shaderMaterial ref={m => { materials.current[i] = m; }} transparent depthWrite={false} uniforms={uniforms} vertexShader={`
      attribute float aWeight; uniform float uTime, uDpr, uOpacity; uniform vec2 uPointer;
      varying float alpha; varying vec3 tint;
      void main() {
        vec3 p = position;
        bool sky = p.z < -1.50;
        float driftTime = uTime * (sky ? 1.0 : ${DISK.flowSpeed});
        float t = driftTime * (0.04 + aWeight * 0.07) + aWeight * 61.0;
        p.xy += vec2(sin(t), cos(t)) * (0.010 + 0.023 * aWeight);
        p.xy += uPointer * (sky ? ${PARALLAX.sky.toFixed(1)} : ${PARALLAX.dust.toFixed(1)});
        gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
        gl_PointSize = max(1.0, (0.5 + aWeight) * uDpr);
        float phase = aWeight*93.1 + position.x*1.7;
        float twinkle = 0.78 + 0.14*sin(phase + uTime*(0.45+aWeight)) + 0.08*sin(phase*3.7 + uTime*1.29);
        alpha = (0.25 + aWeight * 0.68) * uOpacity * twinkle;
        tint = mix(vec3(0.77,0.87,1.0),vec3(1.0,0.93,0.84),fract(phase));
      }`} fragmentShader={`
      varying float alpha; varying vec3 tint;
      void main() { gl_FragColor = vec4(tint, alpha * (1.0 - smoothstep(0.12, 0.5, length(gl_PointCoord - 0.5)))); }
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

const ClusterModels = memo(function ClusterModels({ cluster, size, highlighted, dim, selected, travel, reduced, motion }: {
  cluster: GalaxyCluster; size: ArchiveSize; highlighted: boolean; dim: boolean; selected: boolean; travel: RefObject<number>; reduced: boolean;
  motion: ArchiveMotion;
}) {
  const node = useRef<Group>(null);
  const light = useMemo(() => new Vector3(0, 1, 1), []);
  const swim = useMemo(() => new Vector2(), []);
  const focus = useRef(0);
  useFrame((_, dt) => {
    if (!node.current) return;
    const t = selected ? travel.current : 0;
    const pan = archivePan(t);
    const approach = smoothStep(0.015, 0.29, t);
    const ease = reduced ? 1 : 1 - Math.exp(-dt * 11);
    focus.current += (Number(highlighted) - focus.current) * ease;
    const f = motion.frame.current, gain = motionGain(travel.current);
    motion.setFocus(cluster.group.quarter, focus.current);
    swim.set(f.seconds, f.strength * gain);
    const brightness = light.y + ((dim ? 0.71 : 1 + 0.055 * focus.current * (1 - approach)) - light.y) * ease;
    light.set(approach + (1 - approach) * focus.current * 0.82, brightness, 1 - approach);
    node.current.position.set(((cluster.cx - size.width / 2) * (1 - pan) + f.x * PARALLAX.planets * gain) / MAP_ZOOM,
      ((size.height / 2 - cluster.cy) * (1 - pan) - f.y * PARALLAX.planets * gain) / MAP_ZOOM, 0);
    node.current.scale.setScalar((1 + pan * 0.85) * (1 + 0.067 * focus.current * (1 - approach)));
  }, -1);
  return <group ref={node} position={[(cluster.cx - size.width / 2) / MAP_ZOOM, (size.height / 2 - cluster.cy) / MAP_ZOOM, 0]}>
    <ArchivePlanetLight cluster={cluster} light={light} clock={motion.frame} swim={swim} />
  </group>;
});

function MotionTick({ motion, hover, reduced, active, paused, travel, economy, setEconomy }: {
  motion: ArchiveMotion; hover: number | null; reduced: boolean; active?: GalaxyCluster; paused: boolean;
  travel: RefObject<number>; economy: boolean; setEconomy: (enabled: boolean) => void;
}) {
  const invalidate = useThree(s => s.invalidate);
  const sample = useRef({ frames: 0, seconds: 0 });
  useEffect(() => { if (reduced && !paused) invalidate(); }, [hover, active, reduced, paused, invalidate]);
  useEffect(() => { sample.current = { frames: 0, seconds: 0 }; }, [paused, reduced]);
  useFrame((_, dt) => {
    motion.step(dt);
    const stats = sample.current;
    if (paused || reduced || travel.current !== 0 || dt <= 0) {
      stats.frames = 0;
      stats.seconds = 0;
      return;
    }
    stats.frames++;
    stats.seconds += Math.min(dt, 0.25);
    // Reduce only atmospheric detail after sustained load. Require a longer
    // recovery before restoring it, so one hover, upload or tab change cannot toggle quality.
    if (stats.seconds >= (economy ? 8 : 2)) {
      const fps = stats.frames / stats.seconds;
      if (!economy && fps < 48) setEconomy(true);
      if (economy && fps > 57) setEconomy(false);
      stats.frames = 0;
      stats.seconds = 0;
    }
  }, -2);
  return null;
}

function CornerMeteor({ size, motion, travel }: { size: ArchiveSize; motion: ArchiveMotion; travel: RefObject<number> }) {
  const streak = useRef<Mesh>(null);
  const uniforms = useMemo(() => ({ uAlpha: { value: 0 } }), []);
  const material = useRef<ShaderMaterial>(null);
  useFrame(() => {
    if (!streak.current || !material.current) return;
    const time = motion.frame.current.seconds + 11;
    const phase = time % 47;
    streak.current.visible = time >= 47 && phase < 0.85 && travel.current === 0;
    if (!streak.current.visible) return;
    const side = Math.floor(time / 47) % 2 === 0 ? -1 : 1;
    const progress = phase / 0.85;
    streak.current.position.set((side * size.width * 0.36 - 68 * progress) / MAP_ZOOM,
      (size.height * (side > 0 ? 0.42 : -0.28) - 30 * progress) / MAP_ZOOM, -1.55);
    material.current.uniforms.uAlpha.value = 0.52 * Math.sin(Math.PI * progress);
  });
  return <mesh ref={streak} visible={false} rotation={[0, 0, 0.416]} renderOrder={-2}>
    <planeGeometry args={[29 / MAP_ZOOM, 1.8 / MAP_ZOOM]} />
    <shaderMaterial ref={material} uniforms={uniforms} transparent depthWrite={false}
      vertexShader={`varying vec2 vUv; void main() { vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0); }`}
      fragmentShader={`varying vec2 vUv; uniform float uAlpha;
        void main() { float tail=(1.0-vUv.x)*smoothstep(0.0,0.07,vUv.x);
          gl_FragColor=vec4(0.88,0.93,1.0,uAlpha*tail*(1.0-smoothstep(0.0,0.5,abs(vUv.y-0.5)))); }`} />
  </mesh>;
}

export function GalaxyModels({ clusters, size, hover, active, travel, paused, reduced, onReady, motion }: {
  clusters: GalaxyCluster[]; size: ArchiveSize; hover: number | null; active?: GalaxyCluster; travel: RefObject<number>;
  paused: boolean; reduced: boolean; onReady: () => void; motion: ArchiveMotion;
}) {
  const compact = Platform.OS !== 'web' || size.width < 700 || (typeof window !== 'undefined' && window.matchMedia('(pointer: coarse)').matches);
  const [economy, setEconomy] = useState(false);
  const compactEffects = compact || economy;
  const grainCount = economy && compact ? 280 : compactEffects ? 580 : 1650;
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
  return <ArchiveCanvas style={canvasStyle} orthographic camera={camera} frameloop={paused ? 'never' : reduced ? 'demand' : 'always'}>
    <MotionTick motion={motion} hover={hover} reduced={reduced} active={active} paused={paused} travel={travel} economy={economy} setEconomy={setEconomy} />
    <GalaxyDisk size={size} compact={compactEffects} grainCount={grainCount} active={active} travel={travel} motion={motion} dim={hover !== null && !active} noise={noise} reduced={reduced} />
    <Stardust clusters={clusters} size={size} compact={compactEffects} motion={motion} travel={travel} />
    {!reduced && <CornerMeteor size={size} motion={motion} travel={travel} />}
    {clusters.map(cluster => <Nebula key={cluster.group.id} cluster={cluster} size={size} noise={noise} reduced={reduced} travel={travel} motion={motion} compact={compactEffects}
      dim={hover !== null && hover !== cluster.group.quarter} />)}
    {clusters.map(cluster => <ClusterModels key={cluster.group.id} cluster={cluster} size={size} reduced={reduced}
      highlighted={hover === cluster.group.quarter} dim={hover !== null && hover !== cluster.group.quarter}
      selected={cluster === active} travel={travel} motion={motion} />)}
    <SceneReady onReady={onReady} />
  </ArchiveCanvas>;
}

// Morph each real 3D planet from its own map position into its saved universe position.
// Work in the existing camera's frame so the same path also works after a drag or pinch.
export function ArrivingPlanet({ children, radius, start, cluster, travel, motion }: {
  children: ReactNode; radius: number; start: GalaxyPlanet; cluster: GalaxyCluster;
  travel: RefObject<number>; motion: ArchiveMotion;
}) {
  const node = useRef<Group>(null);
  const local = useMemo(() => new Vector3(), []);
  const drift = useMemo(() => new Vector2(), []);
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
    const f = motion.frame.current, gain = motionGain(t);
    const zoom = (1 + pan * 0.85) * (1 + 0.067 * f.focus[cluster.group.quarter - 1] * (1 - smoothStep(0.015, 0.29, t)));
    planetSwim(drift, start.swim, f.seconds, f.strength * gain);
    const x = (cluster.cx - size.width / 2) * (1 - pan) + f.x * PARALLAX.planets * gain + (start.x - cluster.cx + drift.x) * zoom;
    const y = (size.height / 2 - cluster.cy) * (1 - pan) - f.y * PARALLAX.planets * gain + (cluster.cy - start.y - drift.y) * zoom;
    const distance = Math.max(2, camera.position.z) * (1.1 - start.depth * 0.2);
    const unit = 2 * distance / (camera.projectionMatrix.elements[5] * Math.max(1, size.height));
    // Camera always faces -Z; orbiting rotates the universe parent, not the camera.
    local.set(camera.position.x + x * unit, camera.position.y + y * unit, camera.position.z - distance);
    group.parent.worldToLocal(local);
    const scale = (1 - spread) * start.radius * unit * zoom / radius + spread;
    group.scale.setScalar(scale);
    // The body may still be travelling back from a constellation when zoom-out starts.
    const { x: ox, y: oy, z: oz } = group.children[0].position;
    group.position.set(local.x * (1 - spread) + ox * (spread - scale),
      local.y * (1 - spread) + oy * (spread - scale), local.z * (1 - spread) + oz * (spread - scale));
  });
  return <group ref={node}>{children}</group>;
}
