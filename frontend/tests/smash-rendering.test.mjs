import assert from 'node:assert/strict';
import test from 'node:test';
import { settledSmashBatches } from '../src/lib/smash-rendering.ts';

const planets = Array.from({ length: 68 }, (_, i) => `planet-${i}`);
const visible = new Map(planets.map(id => [id, true]));
const allSettled = (confirmed, shots) => [...settledSmashBatches(confirmed, shots, visible).values()].flat();

test('keeps eight detailed hits and retains all older debris past twenty hits', () => {
  for (const count of [0, 8, 9, 20, 21, 46, 68]) {
    const landed = planets.slice(0, count);
    assert.deepEqual(allSettled(landed, new Set()), landed.slice(0, -8));
  }
});

test('excludes travelling lasers and absent planets before choosing the detailed hits', () => {
  const travelling = new Set([planets[0], planets[10]]);
  const confirmed = [...planets.slice(0, 12), 'removed-planet'];
  assert.deepEqual(allSettled(confirmed, travelling), planets.slice(1, 3));
  assert.deepEqual(allSettled([], travelling), []);
});

test('a late hit fills its batch without rebuilding the later batches', () => {
  const inFlight = settledSmashBatches(planets, new Set([planets[2]]), visible);
  const landed = settledSmashBatches(planets, new Set(), visible);
  assert.equal(inFlight.get(0).includes(planets[2]), false);
  assert.equal(landed.get(0).includes(planets[2]), true);
  assert.deepEqual([...inFlight].slice(1), [...landed].slice(1));
  assert.equal(landed.size, 4);
});
