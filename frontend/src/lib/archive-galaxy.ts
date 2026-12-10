import type { DiaryEntry } from '@/store/diary-context';
import type { groupArchive } from './diary-archive';
import { planetScaleForText, seededRandoms } from './planet-visual';

export type ArchiveGroup = ReturnType<typeof groupArchive<DiaryEntry>>[number];
export type ArchiveSize = { width: number; height: number };
export type GalaxyPlanet = { entry: DiaryEntry; x: number; y: number; depth: number; radius: number; stellar: boolean };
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
    const [a, b, z] = seededRandoms(entry.id, 3);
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
    return { entry, x: cx + offset.x, y: cy + offset.y, depth, radius, stellar };
  });
  return { group, cx, cy, rx, ry, arm, left, top, planets };
}

export const ARCHIVE_FLIGHT_MS = 1300;
export const ARCHIVE_HANDOFF_END = 0.32;
export const ARCHIVE_BLOOM_SCALE = 2.65;
export const archivePan = (travel: number) => smoothStep(0.12, 0.67, travel);

// Empty years and the SVG fallback use overlapping, feathered wisps along the
// same arm as the GL noise field, without allocating a graphics context.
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

export function layoutArchiveDust(clusters: GalaxyCluster[], size: ArchiveSize) {
  const particles = [];
  const sky = seededRandoms('annual-archive-dust', 690);
  for (let i = 0; i < sky.length; i += 3) {
    particles.push({ x: sky[i] * size.width, y: sky[i + 1] * size.height, z: -1.6, weight: sky[i + 2] * 0.8 });
  }
  for (const { group, cx, cy, arm } of clusters) {
    const r = seededRandoms(group.id + '-dust', 4 * 144);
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
