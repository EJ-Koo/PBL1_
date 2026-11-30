// [2026-11-30] 나의 기록 분석 — PDF(인쇄용) 보고서 HTML.
// 웹 화면이 받은 같은 분석 결과(RecordAnalytics)를 그대로 그린다(통계를 다시 계산하지 않는다).
// A4 세로, 흰 바탕 문서 디자인(웹의 어두운 우주 화면을 옮기지 않음). 글자는 모두 실제 텍스트라 검색·복사가 된다.
// 일기 원문은 넣지 않는다. 사용자 글에서 나온 단어는 모두 HTML 이스케이프한다.
import {
  axisTicks, basisLines, bucketLabel, CATEGORY_COLORS, CATEGORY_ORDER, cooccurrenceSentence, expressionSentence,
  formatInt, formatPer1000, formatPercent, formatPeriod, keywordSentence, labelEvery, METRIC_LABELS, reportFileName,
  seriesMax, seriesValue, summarySentence, topicSentence, TOPIC_LABELS, UNASSIGNED_TOPIC_LABEL, UNIT_LABELS,
  type ExpressionCategory, type RecordAnalytics, type SeriesMetric, type SeriesUnit,
} from './record-analytics';

export type ReportOptions = {
  unit: SeriesUnit;
  metric: SeriesMetric;
  /** 제목용 글꼴 파일 주소(앱 글꼴). 없으면 기기 글꼴만 쓴다. */
  titleFontUrl?: string;
};

const INK = '#1d1b3a';
const INK_2 = '#4d4b6b';
const MUTED = '#7c7a98';
const RULE = '#e3e0f3';
const ACCENT = '#4b3fb8';
const TINT = '#f5f3ff';

export function escapeHtml(value: unknown): string {
  return String(value).replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch]!);
}

let markId = 0;
function planetMark(size: number): string {
  const id = `pg${++markId}`;
  return `<svg class="mark" width="${size}" height="${size}" viewBox="0 0 48 48" aria-hidden="true">
    <defs><radialGradient id="${id}" cx="38%" cy="34%" r="70%"><stop offset="0" stop-color="#cfc6ff"/><stop offset="1" stop-color="#5a4fc8"/></radialGradient></defs>
    <circle cx="24" cy="24" r="13" fill="url(#${id})"/>
    <ellipse cx="24" cy="25" rx="21" ry="6.5" fill="none" stroke="#8f84e6" stroke-width="1.6" transform="rotate(-14 24 25)"/>
    <circle cx="6" cy="9" r="1.1" fill="#b9b0f5"/><circle cx="42" cy="6" r="1.4" fill="#b9b0f5"/><circle cx="44" cy="40" r="0.9" fill="#b9b0f5"/>
  </svg>`;
}

function constellation(): string {
  return `<svg class="constellation" width="150" height="56" viewBox="0 0 150 56" aria-hidden="true">
    <polyline points="6,40 34,18 62,30 92,10 120,26 144,14" fill="none" stroke="#d9d4f6" stroke-width="1"/>
    ${[[6, 40], [34, 18], [62, 30], [92, 10], [120, 26], [144, 14]].map(([x, y]) => `<circle cx="${x}" cy="${y}" r="2.2" fill="#c3bbf2"/>`).join('')}
  </svg>`;
}

function stat(label: string, value: string, unit: string, note = ''): string {
  return `<div class="stat"><div class="stat-label">${label}</div><div class="stat-value">${value}<span>${unit}</span></div>${note ? `<div class="stat-note">${note}</div>` : ''}</div>`;
}

function swatch(category: ExpressionCategory): string {
  return `<i class="sw" style="background:${CATEGORY_COLORS[category].light}"></i>`;
}

function lineChart(r: RecordAnalytics, unit: SeriesUnit, metric: SeriesMetric): string {
  const buckets = r.time_series.units[unit] ?? [];
  if (!buckets.length) return '';
  const W = 640, H = 230, left = 40, right = 12, top = 14, bottom = 34;
  const plotW = W - left - right, plotH = H - top - bottom;
  const ticks = axisTicks(seriesMax(buckets, CATEGORY_ORDER, metric), metric);
  const yMax = ticks[ticks.length - 1] || 1;
  const x = (i: number) => left + (buckets.length === 1 ? plotW / 2 : (plotW * i) / (buckets.length - 1));
  const y = (v: number) => top + plotH - (plotH * v) / yMax;
  const grid = ticks.map(t => `<line x1="${left}" x2="${W - right}" y1="${y(t).toFixed(1)}" y2="${y(t).toFixed(1)}" stroke="${RULE}" stroke-width="1"/>
    <text x="${left - 6}" y="${(y(t) + 3.5).toFixed(1)}" text-anchor="end" class="ax">${metric === 'count' ? formatInt(t) : formatPer1000(t)}</text>`).join('');
  const every = labelEvery(buckets.length, unit === 'week' ? 6 : 8);
  const xLabels = buckets.map((b, i) => (i % every === 0 || i === buckets.length - 1) && !(i !== buckets.length - 1 && buckets.length - 1 - i < every)
    ? `<text x="${x(i).toFixed(1)}" y="${H - bottom + 16}" text-anchor="middle" class="ax">${escapeHtml(bucketLabel(b, unit))}</text>` : '').join('');
  const lines = CATEGORY_ORDER.map(c => {
    const pts = buckets.map((b, i) => `${x(i).toFixed(1)},${y(seriesValue(b, c, metric)).toFixed(1)}`);
    const color = CATEGORY_COLORS[c].light;
    const dots = buckets.length <= 31 ? buckets.map((b, i) => seriesValue(b, c, metric) <= 0 ? '' : `<circle cx="${x(i).toFixed(1)}" cy="${y(seriesValue(b, c, metric)).toFixed(1)}" r="2.4" fill="${color}" stroke="#fff" stroke-width="1"/>`).join('') : '';
    return `<polyline points="${pts.join(' ')}" fill="none" stroke="${color}" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"/>${dots}`;
  }).join('');
  return `<svg class="chart" viewBox="0 0 ${W} ${H}" width="100%" role="img" aria-label="기간별 감정 관련 표현 ${METRIC_LABELS[metric]}">
    ${grid}<line x1="${left}" x2="${W - right}" y1="${y(0)}" y2="${y(0)}" stroke="#b9b5d6" stroke-width="1"/>${xLabels}${lines}</svg>`;
}

function bars(rows: { label: string; value: number; text: string }[], max: number): string {
  return rows.map(row => `<div class="bar-row"><div class="bar-label">${escapeHtml(row.label)}</div>
    <div class="bar-track"><div class="bar-fill" style="width:${max > 0 ? Math.max(1.5, (row.value / max) * 100).toFixed(1) : 0}%"></div></div>
    <div class="bar-value">${row.text}</div></div>`).join('');
}

function section(title: string, body: string, pageNo: number, pageCount: number, r: RecordAnalytics, first = false): string {
  return `<section class="page">
    ${first ? '' : `<header class="running"><span class="brand">${planetMark(16)} 오늘의별일 · 나의 기록 분석</span><span>${escapeHtml(formatPeriod(r.period.start, r.period.end))}</span></header>`}
    ${title ? `<h2>${title}</h2>` : ''}
    ${body}
    <footer class="foot"><span>분석 기간 ${escapeHtml(formatPeriod(r.period.start, r.period.end))} (Asia/Seoul)</span><span>${pageNo} / ${pageCount}</span></footer>
  </section>`;
}

export function buildReportHtml(r: RecordAnalytics, options: ReportOptions): string {
  const s = r.summary;
  const empty = s.total_diaries === 0;
  const pages: ((no: number, count: number) => string)[] = [];

  // 1. 기록 개요
  pages.push((no, count) => section('', `
    <div class="cover">
      <div class="cover-top">${planetMark(54)}<div><div class="kicker">오늘의별일 · Star2Day</div><h1>나의 기록 분석 보고서</h1></div>${constellation()}</div>
      <div class="period"><div><span class="period-label">분석 기간</span><strong>${escapeHtml(formatPeriod(r.period.start, r.period.end))}</strong></div>
        <div class="period-meta">${formatInt(r.period.days)}일 · 시간대 Asia/Seoul · 생성 ${escapeHtml(r.generated_at.slice(0, 16).replace('T', ' '))}</div></div>
    </div>
    <h2>기록 개요</h2>
    <div class="stats">
      ${stat('작성 일기', formatInt(s.total_diaries), '건')}
      ${stat('기록한 날짜', formatInt(s.active_days), '일', `전체 ${formatInt(s.period_days)}일 중 ${formatPercent(s.active_ratio)}`)}
      ${stat('총 작성 분량', formatInt(s.total_characters), '자', '공백·줄바꿈 포함')}
      ${stat('평균 일기 분량', formatInt(s.average_characters), '자', '총 글자 수 ÷ 일기 수')}
    </div>
    <p class="sentence">${escapeHtml(summarySentence(r))}</p>
    <div class="notice"><strong>이 보고서에 대하여</strong> 기록에서 셀 수 있는 사실(횟수·비율)만 정리했습니다. 작성자의 감정·성격·건강 상태를 판단하거나 원인을 해석하지 않습니다. 자세한 계산 기준은 마지막 페이지에 있습니다.</div>
  `, no, count, r, true));

  if (!empty) {
    // 2. 감정 관련 표현
    const rows = r.expressions.map(e => `<tr><td class="cat">${swatch(e.category)}${escapeHtml(e.label)} 관련</td><td class="num">${formatInt(e.count)}회</td>
      <td class="num">${formatInt(e.diary_count)}건</td><td class="num">${formatPercent(e.diary_ratio)}</td><td class="num">${formatPer1000(e.per_1000_words)}</td>
      <td class="terms">${e.terms.length ? e.terms.slice(0, 4).map(t => `${escapeHtml(t.term)} ${formatInt(t.count)}`).join(', ') : '—'}</td></tr>`).join('');
    pages.push((no, count) => section('감정 관련 표현 분석', `
      <table class="table"><thead><tr><th>표현 범주</th><th class="num">사용 횟수</th><th class="num">포함 일기</th><th class="num">포함 비율</th><th class="num">1,000어절당</th><th>많이 나온 표현</th></tr></thead><tbody>${rows}</tbody></table>
      <p class="caption">포함 비율 = 표현이 나온 일기 수 ÷ 전체 일기 ${formatInt(s.total_diaries)}건. 범주별 비율은 겹칠 수 있어 합계가 100%가 아닐 수 있습니다. 부정문·인용도 표현 출현으로 셉니다.</p>
      <h3>기간별 표현 변화 <span class="sub">${UNIT_LABELS[options.unit]} · 세로축: ${METRIC_LABELS[options.metric]}</span></h3>
      <div class="legend">${CATEGORY_ORDER.map(c => `<span>${swatch(c)}${escapeHtml(r.expressions.find(e => e.category === c)?.label ?? c)}</span>`).join('')}</div>
      <div class="keep">${lineChart(r, options.unit, options.metric)}</div>
      <ul class="sentences">${r.expressions.map(e => `<li>${escapeHtml(expressionSentence(e, s.total_diaries))}</li>`).join('')}</ul>
    `, no, count, r));

    // 3. 주요 기록 분석
    const wordMax = Math.max(0, ...r.frequent_words.map(w => w.count));
    const topicRows = [...r.topics.items.filter(t => t.count > 0).sort((a, b) => b.count - a.count)
      .map(t => ({ label: TOPIC_LABELS[t.topic] ?? t.topic, value: t.count, text: `${formatInt(t.count)}건 · ${formatPercent(t.ratio)}` })),
      ...(r.topics.unassigned.count ? [{ label: UNASSIGNED_TOPIC_LABEL, value: r.topics.unassigned.count, text: `${formatInt(r.topics.unassigned.count)}건 · ${formatPercent(r.topics.unassigned.ratio)}` }] : [])];
    const coRows = r.cooccurrences.map(c => `<tr><td>'${escapeHtml(c.word)}' + ${swatch(c.category)}${escapeHtml(c.label)} 관련 표현</td><td class="num">${formatInt(c.diary_count)}건</td></tr>`).join('');
    const keyword = keywordSentence(r);
    const topic = topicSentence(r);
    pages.push((no, count) => section('주요 기록 분석', `
      <div class="cols">
        <div><h3>자주 사용한 단어 <span class="sub">${r.basis.keyword_min_count}회 이상 · 최대 ${r.basis.keyword_limit}개</span></h3>
          ${r.frequent_words.length ? `<div class="bars">${bars(r.frequent_words.map(w => ({ label: w.word, value: w.count, text: `${formatInt(w.count)}회` })), wordMax)}</div>`
            : `<p class="empty">${r.basis.keyword_min_count}회 이상 사용된 단어가 없습니다.</p>`}
          ${keyword ? `<p class="note">${escapeHtml(keyword)}</p>` : ''}</div>
        <div><h3>일기 주제 분포 <span class="sub">전체 ${formatInt(s.total_diaries)}건 기준</span></h3>
          <div class="bars">${bars(topicRows, Math.max(0, ...topicRows.map(t => t.value)))}</div>
          ${topic ? `<p class="note">${escapeHtml(topic)}</p>` : '<p class="note">주제가 지정된 일기가 없습니다.</p>'}</div>
      </div>
      <h3>함께 등장한 표현 <span class="sub">같은 일기에 함께 나온 일기 수</span></h3>
      ${coRows ? `<table class="table compact"><thead><tr><th>단어 + 표현 범주</th><th class="num">함께 나온 일기</th></tr></thead><tbody>${coRows}</tbody></table>
        <p class="sentence small">${escapeHtml(cooccurrenceSentence(r.cooccurrences[0]))}</p>` : '<p class="empty">함께 등장한 단어와 감정 관련 표현이 없습니다.</p>'}
    `, no, count, r));
  }

  // 4. 분석 기준(마지막 페이지)
  pages.push((no, count) => section('분석 기준 및 유의사항', `
    ${empty ? '<p class="empty">선택한 기간에 작성된 일기가 없어 통계 항목을 만들지 않았습니다.</p>' : ''}
    <dl class="basis">${basisLines(r).map(b => `<dt>${escapeHtml(b.title)}</dt><dd>${escapeHtml(b.body)}</dd>`).join('')}</dl>
    <p class="caption">표현 사전 범주: ${r.basis.dictionary.map(d => `${escapeHtml(d.label)}(${d.terms.map(escapeHtml).join('·')})`).join(' / ')}</p>
  `, no, count, r));

  const body = pages.map((render, i) => render(i + 1, pages.length)).join('\n');
  const title = reportFileName(r.period.start, r.period.end);
  const fontFace = options.titleFontUrl
    ? `@font-face{font-family:"StarTitle";src:url("${escapeHtml(options.titleFontUrl)}");font-display:block}` : '';
  return `<!doctype html><html lang="ko"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escapeHtml(title)}</title>
<style>
${fontFace}
@page{size:A4 portrait;margin:0}
*{box-sizing:border-box;-webkit-print-color-adjust:exact;print-color-adjust:exact}
html,body{margin:0;padding:0;background:#fff;color:${INK};font-family:"Pretendard","Apple SD Gothic Neo","Malgun Gothic","Noto Sans KR","Nanum Gothic",sans-serif;font-size:10.5pt;line-height:1.55;word-break:keep-all}
.page{position:relative;width:210mm;height:297mm;padding:16mm 16mm 20mm;overflow:hidden;break-after:page;page-break-after:always}
.page:last-child{break-after:auto;page-break-after:auto}
.running{display:flex;justify-content:space-between;align-items:center;color:${MUTED};font-size:8.5pt;border-bottom:1px solid ${RULE};padding-bottom:3mm;margin-bottom:6mm}
.running .brand{display:flex;align-items:center;gap:6px;color:${INK_2}}
.foot{position:absolute;left:16mm;right:16mm;bottom:9mm;display:flex;justify-content:space-between;color:${MUTED};font-size:8pt;border-top:1px solid ${RULE};padding-top:2.5mm}
h1{font-family:"StarTitle","Pretendard","Apple SD Gothic Neo","Malgun Gothic",sans-serif;font-size:23pt;line-height:1.25;margin:2px 0 0;color:${INK};letter-spacing:-0.3px}
h2{font-size:15pt;margin:0 0 4mm;color:${ACCENT};letter-spacing:-0.2px}
h3{font-size:11.5pt;margin:6mm 0 2.5mm;color:${INK}}
h3 .sub{font-size:8.5pt;font-weight:400;color:${MUTED};margin-left:6px}
.cover{background:${TINT};border-radius:5mm;padding:8mm 8mm 6mm;margin-bottom:9mm}
.cover-top{display:flex;align-items:center;gap:5mm}
.cover-top .constellation{margin-left:auto;opacity:.9}
.kicker{font-size:9pt;color:${ACCENT};letter-spacing:.5px;font-weight:600}
.period{display:flex;justify-content:space-between;align-items:flex-end;margin-top:7mm;padding-top:4mm;border-top:1px solid #dcd6fa}
.period-label{display:block;font-size:8.5pt;color:${MUTED}}
.period strong{font-size:14pt;color:${INK}}
.period-meta{font-size:8.5pt;color:${INK_2};text-align:right}
.stats{display:grid;grid-template-columns:1fr 1fr;gap:4mm;margin-bottom:7mm}
.stat{border:1px solid ${RULE};border-radius:3.5mm;padding:4.5mm 5mm}
.stat-label{font-size:9pt;color:${INK_2}}
.stat-value{font-size:22pt;font-weight:700;color:${INK};line-height:1.25;margin-top:1mm}
.stat-value span{font-size:11pt;font-weight:600;margin-left:3px;color:${INK_2}}
.stat-note{font-size:8.5pt;color:${MUTED};margin-top:1mm}
.sentence{font-size:10.5pt;color:${INK};background:#fafaff;border-left:3px solid ${ACCENT};padding:3mm 4mm;margin:0 0 6mm}
.sentence.small{font-size:9.5pt;margin-top:3mm}
.notice{font-size:9pt;color:${INK_2};border:1px dashed #cdc7ef;border-radius:3mm;padding:3.5mm 4.5mm}
.notice strong{display:block;color:${INK};margin-bottom:1mm}
.table{width:100%;border-collapse:collapse;font-size:9.3pt;break-inside:avoid}
.table th{text-align:left;font-weight:600;color:${INK_2};border-bottom:1.5px solid #cfcae9;padding:2mm 1.5mm}
.table td{border-bottom:1px solid ${RULE};padding:2mm 1.5mm;vertical-align:top}
.table .num{text-align:right;white-space:nowrap;font-variant-numeric:tabular-nums}
.table .cat{white-space:nowrap;font-weight:600}
.table .terms{color:${INK_2};font-size:8.6pt}
.table.compact td,.table.compact th{padding:1.5mm 1.5mm}
.sw{display:inline-block;width:8px;height:8px;border-radius:2px;margin-right:5px;vertical-align:0}
.caption{font-size:8.3pt;color:${MUTED};margin:2mm 0 0}
.legend{display:flex;flex-wrap:wrap;gap:3mm 5mm;font-size:8.8pt;color:${INK_2};margin-bottom:1.5mm}
.keep{break-inside:avoid}
.chart{display:block}
.chart .ax{font-size:9px;fill:${MUTED};font-family:inherit}
.sentences{margin:4mm 0 0;padding-left:4.5mm;font-size:9.3pt;color:${INK}}
.sentences li{margin-bottom:1.4mm}
.bars{break-inside:avoid}
.cols{display:grid;grid-template-columns:1fr 1fr;gap:8mm}
.cols h3{margin-top:2mm}
.note{font-size:8.8pt;color:${INK_2};margin:2.5mm 0 0;line-height:1.5}
.bar-row{display:grid;grid-template-columns:20mm 1fr 22mm;align-items:center;gap:2.5mm;font-size:9pt;padding:1mm 0}
.bar-label{white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.bar-track{height:3.2mm;background:#f0eefa;border-radius:1.6mm;overflow:hidden}
.bar-fill{height:100%;background:#6a5fd0;border-radius:1.6mm}
.bar-value{text-align:right;color:${INK_2};font-variant-numeric:tabular-nums;white-space:nowrap}
.empty{color:${MUTED};font-size:9.5pt;margin:1mm 0 2mm}
.basis{margin:2mm 0 0;font-size:9pt;line-height:1.55}
.basis dt{font-weight:700;color:${INK};margin-top:2.6mm}
.basis dd{margin:0.5mm 0 0;color:${INK_2}}
.toolbar{position:sticky;top:0;z-index:2;display:flex;gap:10px;justify-content:center;align-items:center;padding:10px;background:#1d1b3a;color:#fff;font-size:13px}
.toolbar button{font:inherit;padding:8px 16px;border-radius:6px;border:0;background:#b9b0f5;color:#1d1b3a;font-weight:700;cursor:pointer}
@media screen{body{background:#e9e7f3}.page{margin:12px auto;box-shadow:0 2px 10px rgba(29,27,58,.15);background:#fff;zoom:var(--fit,1)}}
@media print{.toolbar{display:none}}
</style></head><body>
${body}
</body></html>`;
}

/** 휴대폰에서 새 창으로 열 때만 위에 붙이는 '저장/인쇄' 버튼(인쇄물에는 나오지 않음). */
export const REPORT_TOOLBAR = '<div class="toolbar"><span>인쇄 창에서 \'PDF로 저장\'을 고르세요</span><button type="button" onclick="window.print()">PDF로 저장 / 인쇄</button></div>'
  // 화면에서만 A4 페이지를 휴대폰 폭에 맞게 줄여 보여준다(인쇄·PDF 크기는 그대로 A4).
  + '<script>(function(){function fit(){document.documentElement.style.setProperty("--fit",String(Math.min(1,(window.innerWidth-16)/794)))}fit();window.addEventListener("resize",fit)})()</script>';
