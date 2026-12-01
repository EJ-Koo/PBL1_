import type { DiaryEntry } from '@/store/diary-context';

export type SearchEntry = Pick<DiaryEntry, 'id' | 'text' | 'createdAt'> & Partial<Pick<DiaryEntry, 'planet' | 'searchKeywords'>>;

export function toDateKey(timestamp: number): string {
  const d = new Date(timestamp);
  return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;
}

function normalize(text: string) { return text.normalize('NFKC').trim().toLocaleLowerCase(); }

export function emotionSearchTerms(entry: SearchEntry): string[] {
  const planet = entry.planet;
  if (!planet || planet.version === 'fallback' || planet.state === 'none') return [];
  const primary = planet.primary;
  const groups = [...(primary?.passed ? [primary] : []), ...(planet.accents ?? [])];
  return groups.flatMap(group => [group.name, group.label, group.group]).filter(Boolean);
}

export function searchEntries<T extends SearchEntry>(entries: T[], keyword: string, dateKey: string | null): T[] {
  const query = normalize(keyword);
  const terms = query.split(/\s+/).filter(Boolean);
  return entries.filter(entry => {
    if (dateKey && toDateKey(entry.createdAt) !== dateKey) return false;
    const fields = [entry.text, ...emotionSearchTerms(entry), ...(entry.searchKeywords ?? [])].map(normalize);
    // Preserve literal phrase searches; also allow combinations such as "기쁨 산책".
    return !query || fields.some(field => field.includes(query)) || terms.every(term => fields.some(field => field.includes(term)));
  }).sort((a,b) => b.createdAt-a.createdAt);
}

export function searchMatchLabels(entry: SearchEntry, keyword: string): string[] {
  const terms = normalize(keyword).split(/\s+/).filter(Boolean);
  if (!terms.length) return [];
  return [...new Set([...emotionSearchTerms(entry).filter(word => !/^[a-z_]+$/.test(word)), ...(entry.searchKeywords ?? [])])]
    .filter(word => terms.some(term => normalize(word).includes(term))).slice(0,3);
}
