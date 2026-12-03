type CatalogItem = { id: string; slot?: string | null; effect?: { type?: unknown; surface?: unknown } | null };

/** [2026-12-03] 상점에서 내린 행성 표면(솜사탕 구름). 이미 적용한 행성은 그대로 그린다(구매·적용 기록은 바꾸지 않음). */
const RETIRED_SURFACES: readonly string[] = ['pastel_cloud'];

function isRetiredSurface(item: CatalogItem) {
  return item.id === 'sf_pastel_cloud'
    || (item.effect?.type === 'planet_surface' && RETIRED_SURFACES.includes(String(item.effect.surface)));
}

/**
 * Cancelled items can still be returned by the server for owners, including
 * after sale is disabled. Exclude them from the shared shop view so neither
 * cached ownership nor equipped status can bring the cancelled feature back.
 */
export function visibleShopItems<T extends CatalogItem>(items: readonly T[]): T[] {
  return items.filter((item) => item.id !== 'milky_way' && item.effect?.type !== 'milky_way' && !isRetiredSurface(item));
}
