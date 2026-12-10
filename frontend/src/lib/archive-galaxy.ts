import type { DiaryEntry } from '@/store/diary-context';
import type { groupArchive } from './diary-archive';
import { planetScaleForText, seededRandoms } from './planet-visual';

export type ArchiveGroup = ReturnType<typeof groupArchive<DiaryEntry>>[number];
export type ArchiveSize = { width: number; height: number };
export type Point = { x: number; y: number };
type Swim = { radius: number; angle: number; phase: number; rate: number };
export type GalaxyPlanet = { entry: DiaryEntry; x: number; y: number; depth: number; radius: number; stellar: boolean; swim: Swim };
export type GalaxyCluster = ReturnType<typeof layoutCluster>;
type SpiralArm = { major: number; minor: number; angle: number; bend: number };

// Normalized coordinates along and across the local spiral arm, in screen space.
function armOffset(arm: SpiralArm, u: number, v: number) {
  const x = arm.major * u;
  const y = arm.minor * (v + arm.bend * u * u);
  const cos = Math.cos(arm.angle), sin = Math.sin(arm.angle);
  return { x: cos * x + sin * y, y: -sin * x + cos * y };
}

// All positions are in the same stage coordinates as the HUD and the season canvas.
// Z affects size and occlusion but never rotates a quarter out of its quadrant.
export function layoutCluster(group: ArchiveGroup, { width, height }: ArchiveSize) {
  const left = group.quarter === 1 || group.quarter === 4;
  const top = group.quarter <= 2;
  const narrow = width < 700;
  const cx = width * (left ? (narrow ? 0.275 : 0.335) : (narrow ? 0.725 : 0.69));
  const cy = height * (top ? (narrow ? 0.355 : 0.32) : (narrow ? 0.65 : left ? 0.70 : 0.63));
  const n = group.entries.length;
  const rx = Math.min(width * (narrow ? 0.192 : 0.12), height * 0.23, 168) * Math.min(1, 0.6 + Math.sqrt(n) * 0.065);
  const ry = rx * (narrow ? 0.84 : 0.60);
  const spacing = Math.min(rx, ry) / Math.sqrt(Math.max(1, n));
  const phase = group.quarter * 1.73;
  // The background image has an additional tilt on phones. Keep the HUD anchors
  // at their original radii and extend the distribution along the same arms.
  const arm: SpiralArm = {
    major: rx * 1.44, minor: ry * (narrow ? 1.13 : 1.29),
    angle: (narrow ? 0.63 : 0.38) + Math.sin(phase) * 0.055, bend: left ? 0.15 : -0.15,
  };
  const cos = Math.cos(arm.angle), sin = Math.sin(arm.angle);
  // Neighbouring quarters run along parallel arms. Constrain their thickness
  // perpendicular to the arm, so a short viewport still gets long, distinct tails.
  arm.minor = Math.min(arm.minor, height * (narrow ? 0.147 : 0.155) * cos * 0.96);
  const extentX = Math.hypot(arm.major * cos, arm.minor * sin);
  const fit = Math.min(1, width * (narrow ? 0.223 : 0.177) / Math.max(1, extentX));
  arm.major *= fit;
  arm.minor *= fit;
  const coreRadius = Math.min(narrow ? 12 : 21, spacing * 0.97);
  const planets: GalaxyPlanet[] = group.entries.map((entry, i) => {
    const [a, b, z, amplitude, heading, phaseSeed, speed] = seededRandoms(entry.id, 7);
    const depth = i === 0 ? 0.90 + 0.1 * z : z;
    const size = 0.7 + 0.32 * planetScaleForText(entry.text);
    const apparentRadius = i === 0 ? coreRadius * size * 1.12 :
      Math.min(narrow ? 12 : 21, spacing * 0.62) * size * (0.13 + 0.84 * smoothStep(0, 1, depth));
    const decorated = entry.surface || entry.effect || entry.planet.ring.visible;
    const stellar = i > 0 && (depth < 0.28 || apparentRadius < (decorated ? 2.6 : 3.6));
    const radius = stellar ? Math.max(1.1, Math.min(2.8, apparentRadius)) : apparentRadius;
    const angle = phase + i * Math.PI * (3 - Math.sqrt(5)) + (a - 0.5) * 0.56;
    const rank = (i + b * 0.65) / Math.max(1, n - 0.35);
    const direction = armOffset(arm, Math.cos(angle), Math.sin(angle));
    const coreClearance = (coreRadius * 1.2 + radius) / Math.max(1, Math.hypot(direction.x, direction.y));
    const distance = i === 0 ? 0 : Math.min(1, Math.max(coreClearance, rank ** 0.78));
    const offset = armOffset(arm, distance * Math.cos(angle), distance * Math.sin(angle));
    const swim = { radius: 2 + 3 * amplitude, angle: heading * Math.PI * 2, phase: phaseSeed * Math.PI * 2,
      rate: (a < 0.5 ? -1 : 1) * Math.PI * 2 / (12 + speed * 17) };
    return { entry, x: cx + offset.x, y: cy + offset.y, depth, radius, stellar, swim };
  });
  return { group, cx, cy, rx, ry, arm, left, top, planets };
}

export const ARCHIVE_FLIGHT_MS = 1300;
export const ARCHIVE_HANDOFF_END = 0.32;
export const ARCHIVE_BLOOM_SCALE = 2.65;
export const archivePan = (travel: number) => smoothStep(0.12, 0.67, travel);
export const motionGain = (travel: number) => 1 - smoothStep(0.015, ARCHIVE_HANDOFF_END, travel);

export function planetSwim(out: Point, swim: Swim, seconds: number, gain: number) {
  const t = seconds * swim.rate + swim.phase, r = swim.radius * gain;
  const u = r * Math.cos(t), v = 0.55 * r * Math.sin(t);
  out.x = Math.cos(swim.angle) * u - Math.sin(swim.angle) * v;
  out.y = Math.sin(swim.angle) * u + Math.cos(swim.angle) * v;
  return out;
}

export const PARALLAX = { sky: 2, photo: 5, dust: 8, planets: 12 } as const;
export const DISK = { tilt: 22 * Math.PI / 180, flattening: 0.21, coreV: 0.49, featherStart: 0.68, pulsePeriod: 10, flowSpeed: 1.2 };
export const ORBIT_RATE = { outer: 0.006, shear: 0.013, core: 0.2, slope: 1.2 };
export function galaxyPhotoSize({ width, height }: ArchiveSize) {
  const narrow = width < 700;
  const w = Math.max(width * 1.13, height * (narrow ? 1.14 : 1.64));
  return { width: w, height: w * 9 / 16, rotation: narrow ? 19 * Math.PI / 180 : 0 };
}

export const orbitSpeed = (radius: number) => ORBIT_RATE.outer + ORBIT_RATE.shear / (ORBIT_RATE.core + ORBIT_RATE.slope * radius);
export function galaxyOrbits(count: number) {
  const rand = seededRandoms('annual-galactic-disk', count * 8);
  return Array.from({ length: count }, (_, i) => {
    const k = i * 8, radius = 0.025 + 1.04 * rand[k] ** 0.78;
    const arm = (i % 2) * Math.PI + 4.4 * Math.log1p(2.8 * radius);
    const phase = i % 3 === 0 ? arm + (rand[k + 1] - 0.5) * 0.95 : rand[k + 1] * 2 * Math.PI;
    return { radius, phase, rate: orbitSpeed(radius) * DISK.flowSpeed * (0.83 + 0.34 * rand[k + 2]),
      height: (rand[k + 3] - 0.5) * 0.013, diameter: 0.5 + rand[k + 4] ** 1.5,
      tint: rand[k + 5], seed: rand[k + 6], brightness: rand[k + 7] };
  });
}

// Project a circular galactic-plane orbit into the fixed inclination of the photograph.
// Screen coordinates point down; texture coordinates in the shader point up.
export function orbitPoint(p: ReturnType<typeof galaxyOrbits>[number], seconds: number, photo: ReturnType<typeof galaxyPhotoSize>, size: ArchiveSize) {
  const angle = p.phase + seconds * p.rate;
  const major = p.radius * Math.cos(angle) * photo.width * 0.5;
  const minor = (p.radius * Math.sin(angle) * DISK.flattening + p.height) * photo.width * 0.5;
  const tilt = DISK.tilt + photo.rotation, core = (DISK.coreV - 0.5) * photo.height;
  return { x: size.width / 2 - Math.sin(photo.rotation) * core + major * Math.cos(tilt) - minor * Math.sin(tilt),
    y: size.height / 2 - Math.cos(photo.rotation) * core - major * Math.sin(tilt) - minor * Math.cos(tilt) };
}

// The SVG fallback uses overlapping, feathered wisps along the same arm as the GL noise field.
export function layoutClusterMist({ group, arm, cx, cy }: GalaxyCluster) {
  const seed = seededRandoms(group.id + '-mist', 44);
  return Array.from({ length: 11 }, (_, i) => {
    const [a, b, c, d] = seed.slice(i * 4, i * 4 + 4);
    const u = (i / 10 - 0.5) * 2.12 + (a - 0.5) * 0.30;
    const offset = armOffset(arm, u, Math.sin(u * 3 + group.quarter) * 0.25 + (b - 0.5) * 0.58);
    return { x: cx + offset.x, y: cy + offset.y, rx: arm.major * (0.29 + 0.55 * c),
      ry: arm.minor * (0.16 + 0.42 * d), rotation: -arm.angle * 180 / Math.PI + (b - 0.5) * 25,
      opacity: (0.16 + c * 0.12) * (1 - 0.37 * Math.min(1, Math.abs(u))) };
  });
}

export function layoutArchiveDust(clusters: GalaxyCluster[], size: ArchiveSize, compact = size.width < 700) {
  const particles = [];
  const sky = seededRandoms('annual-archive-dust', (compact ? 70 : 180) * 3);
  for (let i = 0; i < sky.length; i += 3) {
    particles.push({ x: sky[i] * size.width, y: sky[i + 1] * size.height, z: -1.6, weight: sky[i + 2] * 0.8 });
  }
  for (const { group, cx, cy, arm } of clusters) {
    const r = seededRandoms(group.id + '-dust', 4 * (compact ? 54 : 120));
    for (let i = 0; i < r.length; i += 4) {
      const angle = r[i] * Math.PI * 2, distance = r[i + 1] ** 0.84;
      const offset = armOffset(arm, 1.40 * Math.cos(angle) * distance, 1.18 * Math.sin(angle) * distance);
      // A sparse foreground layer crosses even the closest bodies; other grains
      // occupy the depth of the arm or sit behind it.
      particles.push({ x: cx + offset.x, y: cy + offset.y, z: -1.35 + r[i + 3] * 2.7,
        weight: r[i + 2] ** 1.45 * (0.98 - 0.20 * distance) });
    }
  }
  return particles;
}

export function smoothStep(start: number, end: number, value: number) {
  const t = Math.max(0, Math.min(1, (value - start) / (end - start)));
  return t * t * (3 - 2 * t);
}
