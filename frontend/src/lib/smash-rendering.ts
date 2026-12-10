const RECENT_DETAILED_HITS = 8;
const PLANETS_PER_BATCH = 16;

/** Keep the newest landed hits in the detailed renderer, even when older debris fills the scene. */
export function settledSmashBatches(confirmed: readonly string[], shots: ReadonlySet<string>, visibleIds: ReadonlyMap<string, unknown>) {
  const landed = confirmed.filter(id => visibleIds.has(id) && !shots.has(id));
  const settled = new Set(landed.slice(0, -RECENT_DETAILED_HITS));
  const batches = new Map<number, string[]>();
  confirmed.forEach((id, index) => {
    if (!settled.has(id)) return;
    // A late laser fills its original batch without shifting the following ones.
    const slot = Math.floor(index / PLANETS_PER_BATCH);
    const ids = batches.get(slot);
    if (ids) ids.push(id);
    else batches.set(slot, [id]);
  });
  return batches;
}
