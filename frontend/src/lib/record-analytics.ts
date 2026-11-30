// [2026-11-30] 나의 기록 분석 — 결과 타입, 기간 계산(Asia/Seoul), 숫자 서식, 고정 문장 템플릿.
// 웹 화면과 PDF 보고서가 이 파일의 함수를 함께 쓴다 → 같은 결과 데이터에서 같은 숫자·문장이 나온다.
// 원칙: 실제 기록에서 센 숫자만 말한다. 감정·성격·심리 상태를 추정하거나 원인을 해석하는 문장을 만들지 않는다.
// LLM 을 쓰지 않는다. 모든 설명 문장은 아래의 고정 템플릿으로만 만든다.
// (React Native 모듈을 가져오지 않는다 — node 테스트에서 그대로 불러 쓴다.)

export type ExpressionCategory = 'joy' | 'excitement' | 'anxiety' | 'depression' | 'sadness' | 'anger';
export type SeriesUnit = 'day' | 'week' | 'month';
export type PeriodPreset = 'week' | 'month' | 'quarter' | 'custom';

export type ExpressionStat = {
  category: ExpressionCategory;
  label: string;
  count: number;
  diary_count: number;
  diary_ratio: number;
  per_1000_words: number;
  terms: { term: string; count: number }[];
  diaries: { id: string; date: string; count: number }[];
};

export type SeriesBucket = {
  start: string;
  end: string;
  diaries: number;
  words: number;
  counts: Record<ExpressionCategory, number>;
};

export type RecordAnalytics = {
  period: { start: string; end: string; timezone: string; days: number };
  generated_at: string;
  summary: {
    total_diaries: number;
    active_days: number;
    period_days: number;
    active_ratio: number;
    total_characters: number;
    average_characters: number;
    total_words: number;
  };
  expressions: ExpressionStat[];
  time_series: { default_unit: SeriesUnit; units: Partial<Record<SeriesUnit, SeriesBucket[]>> };
  frequent_words: { word: string; count: number; diary_count: number }[];
  topics: {
    items: { topic: string; count: number; ratio: number }[];
    unassigned: { count: number; ratio: number };
  };
  cooccurrences: { word: string; category: ExpressionCategory; label: string; diary_count: number; diary_ids: string[] }[];
  basis: {
    timezone: string;
    date_field: string;
    character_rule: string;
    dictionary_version: string;
    keyword_rules_version: string;
    keyword_min_count: number;
    keyword_limit: number;
    excluded_word_count: number;
    dictionary: { category: ExpressionCategory; label: string; terms: string[] }[];
  };
};

/** 일기 주제 이름. special-planet.ts 의 DIARY_TOPICS 와 같은 값(테스트가 확인). */
export const TOPIC_LABELS: Readonly<Record<string, string>> = {
  travel: '여행',
  relationship: '인간관계',
  study_achievement: '학업·성취',
  rest_daily: '휴식·일상',
  challenge_activity: '도전·활동',
  other: '기타',
};
export const UNASSIGNED_TOPIC_LABEL = '주제 정보 없음';

export const CATEGORY_ORDER: readonly ExpressionCategory[] = ['joy', 'excitement', 'anxiety', 'depression', 'sadness', 'anger'];

/**
 * 감정 범주 색(범주를 구분하는 이름표일 뿐, 좋고 나쁨을 뜻하지 않는다).
 * dark: 웹 화면(#131628 카드), light: PDF(흰 바탕). 두 벌 모두 색각 이상 구분 검사(인접 쌍)를 통과했다.
 * 흰 바탕에서 대비가 낮은 색(노랑·분홍·청록)은 PDF 에서 항상 표·라벨과 함께 쓴다.
 */
export const CATEGORY_COLORS: Readonly<Record<ExpressionCategory, { dark: string; light: string }>> = {
  joy: { dark: '#c98500', light: '#eda100' },
  excitement: { dark: '#d55181', light: '#e87ba4' },
  anxiety: { dark: '#9085e9', light: '#6250d6' },
  depression: { dark: '#199e70', light: '#1baf7a' },
  sadness: { dark: '#3987e5', light: '#2a78d6' },
  anger: { dark: '#d95926', light: '#eb6834' },
};

export const UNIT_LABELS: Readonly<Record<SeriesUnit, string>> = { day: '일별', week: '주별', month: '월별' };
export const MAX_PERIOD_DAYS = 731;

// ------------------------------------------------------------------ 날짜(Asia/Seoul, 'YYYY-MM-DD')

const KST_OFFSET_MS = 9 * 60 * 60 * 1000;
const DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;

/** 지금 한국 날짜. 한국은 서머타임이 없어 +9시간 고정. */
export function kstToday(now: number = Date.now()): string {
  return new Date(now + KST_OFFSET_MS).toISOString().slice(0, 10);
}

export function isDateKey(value: string): boolean {
  const m = DATE_RE.exec(value);
  if (!m) return false;
  const d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]));
  return d.getUTCFullYear() === +m[1] && d.getUTCMonth() === +m[2] - 1 && d.getUTCDate() === +m[3];
}

function toUtc(key: string): Date {
  const [y, m, d] = key.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d));
}

export function addDays(key: string, days: number): string {
  const d = toUtc(key);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

/** n개월 전/후 같은 날(그 달에 없는 날이면 그 달 마지막 날). */
export function addMonths(key: string, months: number): string {
  const [y, m, d] = key.split('-').map(Number);
  const first = new Date(Date.UTC(y, m - 1 + months, 1));
  const last = new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + 1, 0)).getUTCDate();
  first.setUTCDate(Math.min(d, last));
  return first.toISOString().slice(0, 10);
}

export function periodDays(start: string, end: string): number {
  return Math.round((toUtc(end).getTime() - toUtc(start).getTime()) / 86_400_000) + 1;
}

/** 빠른 선택 기간. 종료일은 오늘(포함). 최근 7일 = 오늘 포함 7일, 최근 3개월 = 3개월 전 다음 날부터. */
export function presetRange(preset: Exclude<PeriodPreset, 'custom'>, today: string): { start: string; end: string } {
  if (preset === 'week') return { start: addDays(today, -6), end: today };
  if (preset === 'month') return { start: addDays(today, -29), end: today };
  return { start: addDays(addMonths(today, -3), 1), end: today };
}

/** 분석을 실행할 수 없는 기간이면 안내 문구, 괜찮으면 null. 서버도 같은 규칙으로 한 번 더 확인한다. */
export function periodError(start: string, end: string, today: string): string | null {
  if (!isDateKey(start) || !isDateKey(end)) return '시작일과 종료일을 모두 선택해 주세요.';
  if (start > end) return '시작일이 종료일보다 늦어요. 기간을 다시 선택해 주세요.';
  if (end > today) return '미래 날짜는 분석할 수 없어요.';
  if (periodDays(start, end) > MAX_PERIOD_DAYS) return '분석 기간은 최대 2년까지 선택할 수 있어요.';
  return null;
}

// ------------------------------------------------------------------ 숫자·날짜 표시(웹·PDF 공통)

export function formatInt(value: number): string {
  return String(Math.round(value)).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
}

/** 비율은 소수점 첫째 자리까지. */
export function formatPercent(value: number): string {
  return `${(Math.round(value * 10) / 10).toFixed(1)}%`;
}

export function formatPer1000(value: number): string {
  return (Math.round(value * 10) / 10).toFixed(1);
}

export function formatDate(key: string): string {
  return key.replaceAll('-', '.');
}

export function formatPeriod(start: string, end: string): string {
  return start === end ? formatDate(start) : `${formatDate(start)} – ${formatDate(end)}`;
}

export function bucketLabel(bucket: Pick<SeriesBucket, 'start' | 'end'>, unit: SeriesUnit): string {
  const md = (key: string) => key.slice(5).replace('-', '.');
  if (unit === 'day') return md(bucket.start);
  if (unit === 'week') return bucket.start === bucket.end ? md(bucket.start) : `${md(bucket.start)}–${md(bucket.end)}`;
  return bucket.start.slice(0, 7).replace('-', '.');
}

/** 그래프 세로축의 보기 좋은 최댓값(1·2·5 × 10ⁿ). 값이 모두 0이어도 1 이상. */
export function niceMax(value: number): number {
  if (value <= 0) return 1;
  const exp = Math.pow(10, Math.floor(Math.log10(value)));
  for (const step of [1, 2, 2.5, 5, 10]) if (value <= step * exp) return step * exp;
  return 10 * exp;
}

/** 1,000어절당 사용 횟수(그래프 선택지). 어절이 없으면 0. */
export function per1000(count: number, words: number): number {
  return words > 0 ? (count / words) * 1000 : 0;
}

// ------------------------------------------------------------------ 그래프 값(웹·PDF 공통)

/** 그래프 세로축: 사용 횟수(기본) 또는 1,000어절당 사용 횟수. 두 단위를 한 그래프에 섞지 않는다. */
export type SeriesMetric = 'count' | 'per1000';
export const METRIC_LABELS: Readonly<Record<SeriesMetric, string>> = { count: '사용 횟수', per1000: '1,000어절당 사용 횟수' };

export function seriesValue(bucket: SeriesBucket, category: ExpressionCategory, metric: SeriesMetric): number {
  const count = bucket.counts[category] ?? 0;
  return metric === 'count' ? count : per1000(count, bucket.words);
}

export function seriesMax(buckets: SeriesBucket[], categories: readonly ExpressionCategory[], metric: SeriesMetric): number {
  let max = 0;
  for (const b of buckets) for (const c of categories) max = Math.max(max, seriesValue(b, c, metric));
  return max;
}

/** 세로축 눈금(0 포함 5칸). 사용 횟수는 정수 눈금. */
export function axisTicks(max: number, metric: SeriesMetric): number[] {
  const top = metric === 'count' ? Math.max(niceMax(max), 1) : niceMax(max);
  const step = metric === 'count' ? Math.max(1, Math.ceil(top / 4)) : top / 4;
  const ticks: number[] = [];
  for (let v = 0; v <= top + 1e-9 && ticks.length < 9; v += step) ticks.push(Math.round(v * 100) / 100);
  if (ticks[ticks.length - 1] < max) ticks.push(Math.round((ticks[ticks.length - 1] + step) * 100) / 100);
  return ticks;
}

/** 가로축 이름표를 몇 칸마다 보일지(겹치지 않게 최대 maxLabels 개). */
export function labelEvery(count: number, maxLabels: number): number {
  return Math.max(1, Math.ceil(count / Math.max(1, maxLabels)));
}

// ------------------------------------------------------------------ 고정 문장 템플릿

function hasBatchim(word: string): boolean {
  const code = word.charCodeAt(word.length - 1) - 0xac00;
  return code >= 0 && code < 11172 && code % 28 !== 0;
}
/** 받침에 따라 조사 고르기: josa('시험', '과', '와') → '과' */
export function josa(word: string, withBatchim: string, withoutBatchim: string): string {
  return hasBatchim(word) ? withBatchim : withoutBatchim;
}

/** 같은 최댓값을 가진 항목을 모두(최대 3개) 고른다. 순서는 입력 순서(서버가 정한 순서)를 따른다. */
function leaders<T>(items: T[], value: (item: T) => number): T[] {
  const top = items.length ? Math.max(...items.map(value)) : 0;
  return top > 0 ? items.filter(item => value(item) === top) : [];
}

function quoteList(names: string[], limit = 3): string {
  const shown = names.slice(0, limit).map(name => `'${name}'`).join(', ');
  return names.length > limit ? `${shown} 외 ${names.length - limit}개` : shown;
}

export function summarySentence(r: RecordAnalytics): string {
  const s = r.summary;
  if (s.total_diaries === 0) return '분석 기간에 작성된 일기가 없습니다.';
  return `분석 기간 동안 총 ${formatInt(s.total_diaries)}건의 일기가 작성되었습니다. 일기를 작성한 날짜는 총 ${formatInt(s.active_days)}일이며, 전체 ${formatInt(s.period_days)}일 중 ${formatPercent(s.active_ratio)}에 해당합니다.`;
}

export function expressionSentence(e: ExpressionStat, totalDiaries: number): string {
  if (e.count === 0) return `분석 기간 동안 ${e.label} 관련 표현은 발견되지 않았습니다.`;
  return `분석 기간 동안 ${e.label} 관련 표현이 총 ${formatInt(e.count)}회 발견되었습니다. 해당 표현은 전체 ${formatInt(totalDiaries)}건 중 ${formatInt(e.diary_count)}건에서 등장했으며, 포함 비율은 ${formatPercent(e.diary_ratio)}입니다.`;
}

export function keywordSentence(r: RecordAnalytics): string | null {
  const top = leaders(r.frequent_words, w => w.count);
  if (!top.length) return null;
  if (top.length === 1) return `분석 기간 동안 가장 많이 사용된 주요 단어는 '${top[0].word}'이며, 총 ${formatInt(top[0].count)}회 등장했습니다.`;
  return `분석 기간 동안 가장 많이 사용된 주요 단어는 ${quoteList(top.map(w => w.word))}(같은 횟수)이며, 각각 총 ${formatInt(top[0].count)}회 등장했습니다.`;
}

export function topicSentence(r: RecordAnalytics): string | null {
  const top = leaders(r.topics.items, t => t.count);
  if (!top.length) return null;
  const names = top.map(t => TOPIC_LABELS[t.topic] ?? t.topic);
  const head = top.length === 1 ? `'${names[0]}'` : `${quoteList(names)}(같은 건수)`;
  const each = top.length === 1 ? '' : '각각 ';
  return `가장 많이 작성된 일기 주제는 ${head}이며, ${each}총 ${formatInt(top[0].count)}건으로 전체 기록의 ${formatPercent(top[0].ratio)}를 차지했습니다.`;
}

export function cooccurrenceSentence(pair: RecordAnalytics['cooccurrences'][number]): string {
  return `'${pair.word}'${josa(pair.word, '과', '와')} '${pair.label}' 관련 표현은 분석 기간 동안 총 ${formatInt(pair.diary_count)}건의 일기에 함께 등장했습니다.`;
}

/** 요약 문단(웹 '고정 문장 요약'과 PDF 가 같은 목록을 쓴다). 계산 결과가 없는 항목의 문장은 뺀다. */
export function reportSentences(r: RecordAnalytics): string[] {
  const out = [summarySentence(r)];
  if (r.summary.total_diaries === 0) return out;
  for (const e of r.expressions) if (e.count > 0) out.push(expressionSentence(e, r.summary.total_diaries));
  const keyword = keywordSentence(r);
  if (keyword) out.push(keyword);
  const topic = topicSentence(r);
  if (topic) out.push(topic);
  if (r.cooccurrences[0]) out.push(cooccurrenceSentence(r.cooccurrences[0]));
  return out;
}

// ------------------------------------------------------------------ 분석 기준(웹·PDF 공통 안내)

export function basisLines(r: RecordAnalytics): { title: string; body: string }[] {
  const b = r.basis;
  return [
    { title: '분석 대상', body: '로그인한 본인이 작성한 일기만 분석합니다. 친구·그룹과 공유한 우주에는 이 통계가 공개되지 않습니다.' },
    { title: '기간 기준', body: `일기 작성 시각을 한국 시간(${b.timezone})으로 바꾼 날짜를 씁니다. 시작일과 종료일을 모두 포함합니다(시작일 00:00부터 종료일 다음 날 00:00 전까지).` },
    { title: '글자 수', body: '저장된 일기 내용의 글자 수이며 공백·줄바꿈을 포함합니다(행성 크기 계산과 같은 기준). 평균은 전체 글자 수 ÷ 일기 수입니다.' },
    { title: '어절 수', body: '띄어쓰기로 나눈 덩어리 중 글자나 숫자가 있는 것을 1어절로 셉니다. 1,000어절당 횟수 = 표현 출현 횟수 ÷ 전체 어절 수 × 1,000.' },
    { title: '감정 관련 표현', body: `미리 정한 표현 사전(버전 ${b.dictionary_version})에 있는 표현이 글에 몇 번 나왔는지 셉니다. 활용형(우울해·우울했던)과 띄어쓰기 차이(걱정돼·걱정 돼)를 함께 셉니다. 같은 범주 안에서 겹치는 부분은 한 번만 셉니다.` },
    { title: '해석 범위', body: '부정문("우울하지 않았다"), 인용("친구가 우울하다고 말했다"), 노래 가사처럼 작성자의 감정이 아닌 경우도 구별하지 않고 표현 출현으로 셉니다. 따라서 이 숫자는 실제로 느낀 감정의 양이 아니라 글에 등장한 표현의 횟수입니다.' },
    { title: '포함 일기 비율', body: '해당 표현이 한 번 이상 나온 일기 수 ÷ 전체 일기 수입니다. 한 일기에 여러 범주가 함께 나올 수 있어 범주별 비율의 합은 100%가 아닐 수 있습니다.' },
    { title: '자주 사용한 단어', body: `형태소 분석기 없이 규칙(조사 떼기, '…하다' 꼴의 앞부분, 끝맺음·자주 쓰는 일반어 제외)으로 명사에 가까운 단어를 고릅니다. ${b.keyword_min_count}회 이상 나온 단어 중 많은 순으로 최대 ${b.keyword_limit}개를 보여주며, 일부 단어는 정확히 분리되지 않을 수 있습니다. 이메일·전화번호·웹 주소·숫자와 '○○씨·○○님'처럼 사람 이름으로 보이는 말은 제외합니다.${b.excluded_word_count ? ` 사용자가 숨긴 단어 ${b.excluded_word_count}개를 제외했습니다.` : ''}` },
    { title: '주제', body: '일기를 쓸 때 고른 주제를 그대로 씁니다. 주제를 고르지 않았거나 확인할 수 없는 일기는 다른 주제로 추정하지 않고 \'주제 정보 없음\'으로 셉니다.' },
    { title: '함께 등장한 표현', body: '자주 사용한 단어와 감정 관련 표현이 같은 일기에 함께 나온 일기 수입니다. 한 일기에서 여러 번 나와도 1건으로 셉니다. 두 표현 사이의 원인이나 관계를 뜻하지 않습니다.' },
    { title: '같은 횟수일 때', body: '가장 많은 항목이 같은 횟수로 여러 개면 함께 표시합니다(단어는 등장한 일기 수가 많은 순 → 가나다순).' },
    { title: '문장', body: '모든 설명 문장은 미리 정한 고정 문장에 계산된 숫자만 넣어 만듭니다. AI가 쓴 해석·평가·조언은 포함하지 않습니다.' },
  ];
}

export function reportFileName(start: string, end: string): string {
  return `오늘의별일_기록분석_${start}_${end}`;
}
