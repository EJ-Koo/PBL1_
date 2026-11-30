// [2026-11-30] 나의 기록 분석: 기간 계산(Asia/Seoul)·서식·고정 문장 템플릿·PDF HTML.
import test from 'node:test';
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';

registerHooks({ resolve(specifier, context, next) {
  if (specifier === './record-analytics' && context.parentURL?.endsWith('/record-report-html.ts')) {
    return { url: new URL('../src/lib/record-analytics.ts', import.meta.url).href, shortCircuit: true };
  }
  return next(specifier, context);
} });

const A = await import('../src/lib/record-analytics.ts');
const { buildReportHtml, escapeHtml } = await import('../src/lib/record-report-html.ts');
const { DIARY_TOPICS } = await import('../src/lib/special-planet.ts');

function sample(overrides = {}) {
  const expressions = A.CATEGORY_ORDER.map((category, i) => ({
    category, label: ['기쁨', '설렘', '불안', '우울', '슬픔', '분노'][i],
    count: [5, 0, 12, 2, 0, 1][i], diary_count: [4, 0, 7, 2, 0, 1][i], diary_ratio: [16.67, 0, 29.17, 8.33, 0, 4.17][i],
    per_1000_words: [2.5, 0, 6.0, 1.0, 0, 0.5][i], terms: [], diaries: [],
  }));
  const bucket = (start, end, joy) => ({ start, end, diaries: 1, words: 100, counts: { joy, excitement: 0, anxiety: 1, depression: 0, sadness: 0, anger: 0 } });
  return {
    period: { start: '2026-10-01', end: '2026-10-31', timezone: 'Asia/Seoul', days: 31 },
    generated_at: '2026-11-30T12:00:00+09:00',
    summary: { total_diaries: 24, active_days: 18, period_days: 31, active_ratio: 58.06, total_characters: 8420, average_characters: 350.83, total_words: 2000 },
    expressions,
    time_series: { default_unit: 'day', units: { day: [bucket('2026-10-01', '2026-10-01', 2), bucket('2026-10-02', '2026-10-02', 0)], week: [bucket('2026-10-01', '2026-10-04', 2)], month: [bucket('2026-10-01', '2026-10-31', 2)] } },
    frequent_words: [{ word: '친구', count: 32, diary_count: 10 }, { word: '학교', count: 27, diary_count: 9 }],
    topics: { items: [{ topic: 'travel', count: 6, ratio: 25 }, { topic: 'relationship', count: 4, ratio: 16.67 }, { topic: 'other', count: 0, ratio: 0 }], unassigned: { count: 14, ratio: 58.33 } },
    cooccurrences: [{ word: '시험', category: 'anxiety', label: '불안', diary_count: 5, diary_ids: ['a'] }],
    basis: { timezone: 'Asia/Seoul', date_field: 'created_at', character_rule: 'with_spaces', dictionary_version: '2026-11-30', keyword_rules_version: '2026-11-30',
      keyword_min_count: 2, keyword_limit: 10, excluded_word_count: 0, dictionary: [{ category: 'joy', label: '기쁨', terms: ['행복'] }] },
    ...overrides,
  };
}

test('today and presets follow Asia/Seoul dates and include both ends', () => {
  assert.equal(A.kstToday(Date.UTC(2026, 9, 31, 14, 59, 59)), '2026-10-31');
  assert.equal(A.kstToday(Date.UTC(2026, 9, 31, 15, 0, 0)), '2026-11-01');
  assert.deepEqual(A.presetRange('week', '2026-11-30'), { start: '2026-11-24', end: '2026-11-30' });
  assert.deepEqual(A.presetRange('month', '2026-11-30'), { start: '2026-11-01', end: '2026-11-30' });
  assert.deepEqual(A.presetRange('quarter', '2026-11-30'), { start: '2026-08-31', end: '2026-11-30' });
  assert.equal(A.periodDays('2026-11-24', '2026-11-30'), 7);
  assert.equal(A.periodDays('2026-11-01', '2026-11-30'), 30);
});

test('month arithmetic clamps to month ends and crosses year boundaries', () => {
  assert.equal(A.addMonths('2026-05-31', -3), '2026-02-28');
  assert.equal(A.addMonths('2028-05-31', -3), '2028-02-29');
  assert.equal(A.addMonths('2026-01-15', -3), '2025-10-15');
  assert.equal(A.addDays('2026-12-31', 1), '2027-01-01');
  assert.equal(A.periodDays('2028-02-01', '2028-03-01'), 30);
});

test('period validation blocks reversed, future, too long, and impossible dates', () => {
  const today = '2026-11-30';
  assert.equal(A.periodError('2026-11-30', '2026-11-30', today), null);
  assert.match(A.periodError('2026-10-31', '2026-10-01', today), /시작일이 종료일보다/);
  assert.match(A.periodError('2026-11-01', '2026-12-01', today), /미래 날짜/);
  assert.match(A.periodError('2024-01-01', '2026-11-30', today), /최대 2년/);
  assert.match(A.periodError('2026-02-30', '2026-03-01', today), /모두 선택/);
  assert.match(A.periodError('', '2026-03-01', today), /모두 선택/);
});

test('numbers are formatted the same way for web and PDF', () => {
  assert.equal(A.formatInt(8420), '8,420');
  assert.equal(A.formatInt(350.83), '351');
  assert.equal(A.formatPercent(58.06), '58.1%');
  assert.equal(A.formatPercent(0), '0.0%');
  assert.equal(A.formatPer1000(6), '6.0');
  assert.equal(A.formatPeriod('2026-10-01', '2026-10-31'), '2026.10.01 – 2026.10.31');
  assert.equal(A.bucketLabel({ start: '2026-10-05', end: '2026-10-11' }, 'week'), '10.05–10.11');
  assert.equal(A.bucketLabel({ start: '2026-12-01', end: '2026-12-31' }, 'month'), '2026.12');
});

test('fixed templates insert only computed numbers', () => {
  const r = sample();
  assert.equal(A.summarySentence(r), '분석 기간 동안 총 24건의 일기가 작성되었습니다. 일기를 작성한 날짜는 총 18일이며, 전체 31일 중 58.1%에 해당합니다.');
  assert.equal(A.expressionSentence(r.expressions[2], 24), '분석 기간 동안 불안 관련 표현이 총 12회 발견되었습니다. 해당 표현은 전체 24건 중 7건에서 등장했으며, 포함 비율은 29.2%입니다.');
  assert.equal(A.expressionSentence(r.expressions[1], 24), '분석 기간 동안 설렘 관련 표현은 발견되지 않았습니다.');
  assert.equal(A.keywordSentence(r), "분석 기간 동안 가장 많이 사용된 주요 단어는 '친구'이며, 총 32회 등장했습니다.");
  assert.equal(A.topicSentence(r), "가장 많이 작성된 일기 주제는 '여행'이며, 총 6건으로 전체 기록의 25.0%를 차지했습니다.");
  assert.equal(A.cooccurrenceSentence(r.cooccurrences[0]), "'시험'과 '불안' 관련 표현은 분석 기간 동안 총 5건의 일기에 함께 등장했습니다.");
  assert.equal(A.cooccurrenceSentence({ ...r.cooccurrences[0], word: '친구' }).slice(0, 6), "'친구'와 ");
});

test('ties are listed together instead of picking one arbitrarily', () => {
  const r = sample({ frequent_words: [{ word: '친구', count: 5, diary_count: 3 }, { word: '학교', count: 5, diary_count: 2 }, { word: '여행', count: 2, diary_count: 2 }] });
  assert.equal(A.keywordSentence(r), "분석 기간 동안 가장 많이 사용된 주요 단어는 '친구', '학교'(같은 횟수)이며, 각각 총 5회 등장했습니다.");
  const t = sample({ topics: { items: [{ topic: 'travel', count: 3, ratio: 30 }, { topic: 'rest_daily', count: 3, ratio: 30 }], unassigned: { count: 4, ratio: 40 } } });
  assert.match(A.topicSentence(t), /'여행', '휴식·일상'\(같은 건수\)이며, 각각 총 3건/);
});

test('empty results produce no division errors and omit unavailable sentences', () => {
  const r = sample({
    summary: { total_diaries: 0, active_days: 0, period_days: 31, active_ratio: 0, total_characters: 0, average_characters: 0, total_words: 0 },
    frequent_words: [], cooccurrences: [], topics: { items: [{ topic: 'travel', count: 0, ratio: 0 }], unassigned: { count: 0, ratio: 0 } },
  });
  assert.deepEqual(A.reportSentences(r), ['분석 기간에 작성된 일기가 없습니다.']);
  assert.equal(A.keywordSentence(r), null);
  assert.equal(A.topicSentence(r), null);
  assert.equal(A.per1000(3, 0), 0);
});

test('report sentences never guess feelings, personality, or causes', () => {
  const text = [...A.reportSentences(sample()), ...A.basisLines(sample()).map(b => b.body)].join('\n');
  for (const banned of ['상태로 보입니다', '스트레스', '불안정한 것으로', '때문에 불안', '성격', '증가했습니다', '감소했습니다', '악화']) {
    assert.ok(!text.includes(banned), banned);
  }
});

test('topic labels match the diary topic picker', () => {
  assert.deepEqual(Object.fromEntries(DIARY_TOPICS.map(t => [t.id, t.label])), A.TOPIC_LABELS);
});

test('axis ticks start at zero and cover the maximum with one unit', () => {
  assert.deepEqual(A.axisTicks(0, 'count'), [0, 1]);
  assert.deepEqual(A.axisTicks(7, 'count'), [0, 3, 6, 9]);
  assert.deepEqual(A.axisTicks(12.3, 'per1000'), [0, 5, 10, 15, 20]);
  const r = sample();
  assert.equal(A.seriesMax(r.time_series.units.day, A.CATEGORY_ORDER, 'count'), 2);
  assert.equal(A.seriesValue(r.time_series.units.day[0], 'joy', 'per1000'), 20);
});

test('PDF HTML uses the same numbers, escapes diary words, and paginates', () => {
  const r = sample({ frequent_words: [{ word: '<img src=x onerror=alert(1)>', count: 3, diary_count: 2 }] });
  const html = buildReportHtml(r, { unit: 'day', metric: 'count' });
  assert.match(html, /<title>오늘의별일_기록분석_2026-10-01_2026-10-31<\/title>/);
  assert.ok(html.includes('2026.10.01 – 2026.10.31'));
  assert.ok(html.includes('8,420') && html.includes('58.1%') && html.includes('29.2%'));
  assert.ok(html.includes(escapeHtml(A.summarySentence(r))));
  assert.ok(!html.includes('<img src=x'), 'diary-derived words are escaped');
  assert.equal((html.match(/<section class="page">/g) ?? []).length, 4);
  assert.ok(html.includes('4 / 4'));
  assert.ok(html.includes('@page{size:A4 portrait'));
  const empty = buildReportHtml(sample({ summary: { ...r.summary, total_diaries: 0, active_days: 0, active_ratio: 0, total_characters: 0, average_characters: 0 } }), { unit: 'day', metric: 'count' });
  assert.equal((empty.match(/<section class="page">/g) ?? []).length, 2);
  assert.ok(empty.includes('작성된 일기가 없어'));
});
