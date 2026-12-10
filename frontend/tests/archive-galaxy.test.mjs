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
const { layoutArchiveDust, layoutCluster, layoutClusterMist } = await import('../src/lib/archive-galaxy.ts');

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
