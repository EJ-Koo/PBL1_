import { memo, useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber/native';
import { BufferGeometry, Color, Float32BufferAttribute, Vector3, type ShaderMaterial } from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

import { createPlanetFracture } from '@/lib/planet-fracture';
export type SettledSmashPlanet = {
  id: string;
  geometryKey: string;
  position: [number, number, number];
  radius: number;
  base: string;
  tone: string;
};

// Older planets share meshes, materials and frame callbacks in small batches.
const vertexShader = `
  uniform float uTime;
  attribute vec4 aDrift;
  attribute vec3 aBase;
  attribute vec3 aBand;
  attribute vec2 aShell;
  varying vec3 vBase;
  varying vec3 vBand;
  varying vec2 vShell;
  varying float vLight;
  void main() {
    float phase = aDrift.w;
    vec3 travel = vec3(sin(uTime * 0.56 + phase), sin(uTime * 0.73 + phase), sin(uTime * 0.4 + phase));
    vBase = aBase;
    vBand = aBand;
    vShell = aShell;
    vec3 n = normalize(normalMatrix * normal);
    vLight = 0.45 + 0.55 * max(dot(n, vec3(0.39, 0.49, 0.78)), 0.0);
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position + aDrift.xyz * travel, 1.0);
  }
`;
const fragmentShader = `
  varying vec3 vBase;
  varying vec3 vBand;
  varying vec2 vShell;
  varying float vLight;
  void main() {
    float band = smoothstep(-0.25, 0.9, sin(vShell.x * 29.0));
    vec3 surface = mix(vBase, vBand, band * 0.7);
    gl_FragColor = vec4(mix(surface, vBase * 0.32, vShell.y) * vLight, 1.0);
    #include <colorspace_fragment>
  }
`;

function createSettledGeometry({ id, position, radius, base: baseColor, tone }: SettledSmashPlanet, roundId: string | null) {
  const positions: number[] = [], normals: number[] = [], drift: number[] = [];
  const bases: number[] = [], bands: number[] = [], shells: number[] = [];
  const point = new Vector3();
  let maxDrift = 0;
  const base = new Color(baseColor), band = new Color(tone);
  const origin = new Vector3(...position);
  // Reuse the fracture seed, with a simpler shell for debris already in the background.
  const chunks = createPlanetFracture(`${id}:${roundId ?? ''}`, 2);
  for (const { geometry, direction, spread, driftVelocity, driftPhase } of chunks) {
    const vertices = geometry.getAttribute('position');
    const normal = geometry.getAttribute('normal');
    const cut = geometry.getAttribute('aCut');
    const offset = origin.clone().addScaledVector(direction, spread * radius).addScaledVector(driftVelocity, radius * 2);
    maxDrift = Math.max(maxDrift, driftVelocity.length() * radius);
    for (let i = 0; i < vertices.count; i++) {
      point.fromBufferAttribute(vertices, i);
      shells.push(point.y + 0.13 * point.x, cut.getX(i));
      point.multiplyScalar(radius).add(offset);
      positions.push(point.x, point.y, point.z);
      normals.push(normal.getX(i), normal.getY(i), normal.getZ(i));
      drift.push(driftVelocity.x * radius, driftVelocity.y * radius, driftVelocity.z * radius, driftPhase);
      bases.push(base.r, base.g, base.b);
      bands.push(band.r, band.g, band.b);
    }
    geometry.dispose();
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(positions, 3));
  geometry.setAttribute('normal', new Float32BufferAttribute(normals, 3));
  geometry.setAttribute('aDrift', new Float32BufferAttribute(drift, 4));
  geometry.setAttribute('aBase', new Float32BufferAttribute(bases, 3));
  geometry.setAttribute('aBand', new Float32BufferAttribute(bands, 3));
  geometry.setAttribute('aShell', new Float32BufferAttribute(shells, 2));
  return { geometry, maxDrift };
}

type SettledFragmentsProps = {
  planets: readonly SettledSmashPlanet[];
  roundId: string | null;
  reducedMotion: boolean;
};

const SettledSmashBatch = memo(function SettledSmashBatch({ planets, roundId, reducedMotion }: SettledFragmentsProps) {
  const geometry = useMemo(() => {
    // At most sixteen planets are rebuilt here. Complete batches keep their mesh.
    const parts = planets.map(planet => createSettledGeometry(planet, roundId));
    const merged = mergeGeometries(parts.map(part => part.geometry));
    parts.forEach(part => part.geometry.dispose());
    merged?.computeBoundingSphere();
    if (merged?.boundingSphere) {
      merged.boundingSphere.radius += parts.reduce((max, part) => Math.max(max, part.maxDrift), 0);
    }
    return merged;
  }, [planets, roundId]);
  const material = useRef<ShaderMaterial>(null);
  const uniforms = useMemo(() => ({ uTime: { value: 0 } }), []);
  useEffect(() => () => geometry?.dispose(), [geometry]);
  useFrame(({ clock }) => {
    if (material.current) material.current.uniforms.uTime.value = reducedMotion ? 0 : clock.elapsedTime;
  });
  if (!geometry) return null;
  return <mesh geometry={geometry}>
    <shaderMaterial ref={material} uniforms={uniforms} vertexShader={vertexShader} fragmentShader={fragmentShader} />
  </mesh>;
}, (previous, next) => previous.roundId === next.roundId && previous.reducedMotion === next.reducedMotion
  && previous.planets.length === next.planets.length
  && previous.planets.every((planet, i) => planet.geometryKey === next.planets[i].geometryKey));

export function SettledSmashFragments({ batches, roundId, reducedMotion }: {
  batches: ReadonlyMap<number, readonly SettledSmashPlanet[]>;
  roundId: string | null;
  reducedMotion: boolean;
}) {
  return <>{Array.from(batches, ([slot, planets]) => (
    <SettledSmashBatch key={slot} planets={planets} roundId={roundId} reducedMotion={reducedMotion} />
  ))}</>;
}
