import { useEffect, useMemo, useState } from 'react';
import { apiListStars, type ApiStar } from '@/lib/api';
import type { DiaryEntry } from '@/store/diary-context';

type SearchMetadata = { entries: DiaryEntry[]; token: string; stars: Map<string, ApiStar> };

export function useSearchableEntries(entries: DiaryEntry[], accessToken: string | null) {
  const [metadata, setMetadata] = useState<SearchMetadata | null>(null);
  useEffect(() => {
    if (!accessToken || !entries.length) return;
    const ids = new Set(entries.map(entry => entry.id));
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout> | undefined;
    let attempts = 0;
    const load = async () => {
      try {
        const stars = await apiListStars(accessToken, controller.signal);
        if (controller.signal.aborted) return;
        const relevant = stars.filter(star => ids.has(star.diary_id));
        setMetadata({ entries, token: accessToken, stars: new Map(relevant.map(star => [star.diary_id, star])) });
        if (relevant.some(star => star.search_keywords_pending) && ++attempts < 6) timer = setTimeout(load, 10000);
      } catch { /* The current entries remain searchable offline. */ }
    };
    void load();
    return () => { controller.abort(); if (timer) clearTimeout(timer); };
  }, [accessToken, entries]);

  return useMemo(() => {
    if (!metadata || metadata.entries !== entries || metadata.token !== accessToken) return entries;
    return entries.map(entry => {
      const star = metadata.stars.get(entry.id);
      return star ? { ...entry, planet: star.planet ?? entry.planet, searchKeywords: star.search_keywords ?? entry.searchKeywords,
        searchKeywordsPending: star.search_keywords_pending ?? entry.searchKeywordsPending } : entry;
    });
  }, [entries, accessToken, metadata]);
}
