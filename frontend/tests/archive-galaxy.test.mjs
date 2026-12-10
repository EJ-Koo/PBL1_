import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import test from 'node:test';

// Run the real layout, seeded generator and planet-size rules without a native runtime.
registerHooks({ resolve(name, context, next) {
  if (name === 'react-native' && context.parentURL?.endsWith('/planet-visual.ts')) {
    return { url: 'data:text/javascript,export const Platform={OS:"web"}', shortCircuit: true };
  }
  if (name === './planet-size' || name === './planet-visual') {
    return { url: new URL(name + '.ts', context.parentURL).href, shortCircuit: true };
  }
  return next(name, context);
} });
const { ARCHIVE_HANDOFF_END, DISK, galaxyOrbits, galaxyPhotoSize, layoutArchiveDust, layoutCluster,
  layoutClusterMist, motionGain, orbitPoint, orbitSpeed, planetSwim } = await import('../src/lib/archive-galaxy.ts');

const desktop = { width: 1400, height: 756 };
const mobile = { width: 390, height: 728 };
function group(count) {
  return { id: '2025-Q1', year: 2025, quarter: 1, entries: Array.from({ length: count }, (_, i) =>
    ({ id: 'diary-' + i, text: '행성의 크기를 정하는 기록', planet: { ring: { visible: i % 5 === 0 } } })) };
}

test('map and return flight have one deterministic start per diary at every level of detail', () => {
  for (const size of [desktop, mobile]) {
    const quarter = group(91);
    const cluster = layoutCluster(quarter, size);
    assert.deepEqual(cluster.planets, layoutCluster(quarter, size).planets);
    assert.deepEqual(cluster.planets.map(p => p.entry.id), quarter.entries.map(e => e.id));
    assert.equal(cluster.planets[0].stellar, false);
    assert.ok(cluster.planets.some(p => p.stellar));
    assert.ok(cluster.planets.every(p => p.depth >= 0 && p.depth <= 1 && p.radius > 0));
    assert.ok(cluster.planets.filter(p => p.stellar).every(p => p.radius <= 2.8));
    assert.ok(cluster.planets.every(p => p.x >= 0 && p.x < size.width && p.y >= 0 && p.y < size.height));
  }
});

test('the arm extends diagonally and has more diaries per area near its center', () => {
  for (const size of [desktop, mobile]) {
    const { planets, arm, cx, cy, rx } = layoutCluster(group(91), size);
    assert.ok(arm.major >= rx * 1.3 && arm.major <= rx * 1.5);
    const cos = Math.cos(arm.angle), sin = Math.sin(arm.angle);
    const radii = planets.map(p => {
      const dx = p.x - cx, dy = p.y - cy;
      const u = (dx * cos - dy * sin) / arm.major;
      const v = (dx * sin + dy * cos) / arm.minor - arm.bend * u * u;
      return Math.hypot(u, v);
    });
    // Half the radius occupies one quarter of the ellipse's area.
    assert.ok(radii.filter(r => r < 0.5).length > planets.length * 0.33);
    assert.ok(radii.some(r => r > 0.9));
    assert.ok(planets.reduce((sum, p) => sum + (p.x - cx) * (p.y - cy), 0) < 0);
  }
});

test('nebulae and foreground dust also exist in an empty quarter and never add diary bodies', () => {
  const empty = layoutCluster(group(0), desktop);
  const single = layoutCluster(group(1), desktop);
  assert.equal(empty.planets.length, 0);
  assert.equal(single.planets.length, 1);
  assert.equal(single.planets[0].stellar, false);
  const dust = layoutArchiveDust([empty], desktop);
  assert.ok(dust.some(p => p.z > 1) && dust.some(p => p.z < -1));
  assert.deepEqual(dust, layoutArchiveDust([empty], desktop));
  assert.ok(layoutClusterMist(empty).every(w => w.rx > w.ry && w.opacity > 0 && w.opacity < 0.3));
  assert.equal(empty.group.entries.length, 0);
});

test('orbital grains circulate on the same inclined disk on desktop and phone, even after hours', () => {
  const [grain] = galaxyOrbits(1);
  assert.ok(orbitSpeed(0.12) > orbitSpeed(0.85));
  for (const size of [desktop, mobile]) {
    const photo = galaxyPhotoSize(size);
    const p = { ...grain, radius: 0.6, height: 0, phase: 0 };
    const center = orbitPoint({ ...p, radius: 0 }, 0, photo, size);
    const point = seconds => orbitPoint(p, seconds, photo, size);
    const angle = DISK.tilt + photo.rotation, period = 2 * Math.PI / p.rate;
    const major = p.radius * photo.width / 2;
    for (const seconds of [0, 4, period / 4, 86400]) {
      const { x, y } = point(seconds);
      const dx = x - center.x, dy = center.y - y;
      const u = (dx * Math.cos(angle) + dy * Math.sin(angle)) / major;
      const v = (-dx * Math.sin(angle) + dy * Math.cos(angle)) / (major * DISK.flattening);
      assert.ok(Math.abs(u - Math.cos(seconds * p.rate)) < 1e-9);
      assert.ok(Math.abs(v - Math.sin(seconds * p.rate)) < 1e-9);
    }
    assert.ok(Math.hypot(point(4).x - point(0).x, point(4).y - point(0).y) > 1);
  }
});

test('compact particle buffers are a stable subset and remain separate from diary counts', () => {
  const full = galaxyOrbits(1650), compact = galaxyOrbits(580);
  assert.deepEqual(compact, full.slice(0, compact.length));
  assert.ok(full.every(p => p.rate > 0 && p.diameter >= 0.5 && p.diameter <= 1.5));
  const cluster = layoutCluster(group(0), mobile);
  assert.ok(layoutArchiveDust([cluster], mobile, true).length < layoutArchiveDust([cluster], mobile, false).length);
  assert.equal(cluster.planets.length, 0);
});

test('diaries have bounded independent swim and hand off at the exact original position', () => {
  const { planets } = layoutCluster(group(24), desktop);
  const out = { x: 0, y: 0 };
  assert.ok(planets.some(p => p.swim.rate > 0) && planets.some(p => p.swim.rate < 0));
  assert.equal(new Set(planets.map(p => p.swim.phase)).size, planets.length);
  for (const { swim } of planets) {
    assert.ok(swim.radius >= 2 && swim.radius <= 5);
    for (const t of [0, 4, 31, 3600]) {
      planetSwim(out, swim, t, motionGain(0));
      assert.ok(Math.hypot(out.x, out.y) >= 0.55 * swim.radius - 1e-9 && Math.hypot(out.x, out.y) <= swim.radius + 1e-9);
      planetSwim(out, swim, t, motionGain(ARCHIVE_HANDOFF_END));
      assert.equal(Math.hypot(out.x, out.y), 0);
    }
  }
});
