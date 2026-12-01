import { UIThemePressable, UIThemeView } from '@/components/ui-themed';
// [2026-11-30] 나의 기록 분석 화면(/records/analytics). 메뉴의 '나의 기록 분석'(예전 '일기 내보내기' 자리)에서 열린다.
// 기간을 고르고 [분석 결과 보기]를 눌렀을 때만 서버에서 분석한다. 같은 결과로 웹 표·그래프와 PDF 를 만든다.
// 실제 기록에서 센 숫자만 보여주고, 감정·성격을 판단하는 문장은 만들지 않는다(문장은 고정 템플릿).
import { router, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { ActivityIndicator, StyleSheet, useWindowDimensions } from 'react-native';
import Svg, { Circle, Ellipse, Path } from 'react-native-svg';

import { ScrollView } from '@/components/app-scroll-view';
import { Text } from '@/components/app-text';
import { DateField } from '@/components/ui/date-field';
import { RecordTrendChart } from '@/components/ui/record-trend-chart';
import { DesignFonts } from '@/constants/ui-design';
import {
  basisLines, bucketLabel, CATEGORY_COLORS, CATEGORY_ORDER, cooccurrenceSentence, formatDate, formatInt, formatPer1000,
  formatPercent, formatPeriod, isDateKey, kstToday, METRIC_LABELS, periodDays, periodError, presetRange, reportSentences,
  seriesValue, summarySentence, TOPIC_LABELS, UNASSIGNED_TOPIC_LABEL, UNIT_LABELS,
  type ExpressionCategory, type PeriodPreset, type RecordAnalytics, type SeriesMetric, type SeriesUnit,
} from '@/lib/record-analytics';
import { apiRecordAnalytics, loadHiddenWords, MAX_HIDDEN_WORDS, saveHiddenWords } from '@/lib/record-analytics-api';
import { exportRecordReport } from '@/lib/record-report-print';
import { useDiary } from '@/store/diary-context';

const C = {
  bg: '#070912', card: 'rgba(22,24,46,0.88)', border: 'rgba(184,174,255,0.16)', tile: 'rgba(255,255,255,0.045)',
  ink: '#EEF0FA', ink2: '#B3B8D0', muted: '#8087A6', accent: '#B8AEFF', accentDeep: '#8C7CF0', chipOn: '#2C2753',
  bar: '#8C7CF0', track: 'rgba(184,174,255,0.12)', danger: '#F2A7A7',
};

const PRESETS: { id: PeriodPreset; label: string }[] = [
  { id: 'week', label: '최근 7일' },
  { id: 'month', label: '최근 30일' },
  { id: 'quarter', label: '최근 3개월' },
  { id: 'custom', label: '직접 선택' },
];

type Props = { onBack: () => void; onOpenEntry: (id: string) => void };
type Status = 'idle' | 'loading' | 'done' | 'error';

function ChartGlyph({ size = 22, color = C.accent }: { size?: number; color?: string }) {
  return <Svg width={size} height={size} viewBox="0 0 24 24" pointerEvents="none">
    <Path d="M3 20.5H21 M6 17V11 M11 17V6 M16 17V13 M20 17V8.5" stroke={color} strokeWidth={1.8} strokeLinecap="round" fill="none" />
  </Svg>;
}

function PlanetGlyph() {
  return <Svg width={34} height={34} viewBox="0 0 48 48" pointerEvents="none">
    <Circle cx={24} cy={24} r={12} fill="#6D61D8" />
    <Circle cx={20} cy={20} r={6} fill="#B8AEFF" opacity={0.45} />
    <Ellipse cx={24} cy={25} rx={21} ry={6} fill="none" stroke="#B8AEFF" strokeWidth={1.6} transform="rotate(-14 24 25)" />
  </Svg>;
}

function Card({ title, sub, children, testID, right }: { title: string; sub?: string; children: ReactNode; testID?: string; right?: ReactNode }) {
  return <UIThemeView testID={testID} style={styles.card}>
    <UIThemeView style={styles.cardHead}>
      <UIThemeView style={{ flex: 1, minWidth: 0 }}>
        <Text accessibilityRole="header" style={styles.cardTitle}>{title}</Text>
        {!!sub && <Text style={styles.cardSub}>{sub}</Text>}
      </UIThemeView>
      {right}
    </UIThemeView>
    {children}
  </UIThemeView>;
}

// kind: radio = 여럿 중 하나(기간·단위), checkbox = 여러 개 켜고 끄기(그래프 범주), button = 단순 동작
function Chip({ label, on, onPress, testID, swatch, kind = 'radio' }: { label: string; on: boolean; onPress: () => void; testID?: string; swatch?: string; kind?: 'radio' | 'checkbox' | 'button' }) {
  return <UIThemePressable testID={testID} accessibilityRole={kind} aria-checked={kind === 'button' ? undefined : on} onPress={onPress}
    style={({ pressed }) => [styles.chip, on && styles.chipOn, pressed && { opacity: 0.75 }]}>
    {!!swatch && <UIThemeView style={[styles.swatch, { backgroundColor: swatch, opacity: on ? 1 : 0.35 }]} />}
    <Text style={[styles.chipText, on && styles.chipTextOn]}>{label}</Text>
  </UIThemePressable>;
}

function Bar({ ratio, color = C.bar }: { ratio: number; color?: string }) {
  return <UIThemeView style={styles.track}><UIThemeView style={[styles.fill, { width: `${Math.max(ratio > 0 ? 2 : 0, Math.min(1, ratio) * 100)}%`, backgroundColor: color }]} /></UIThemeView>;
}

function Empty({ children }: { children: ReactNode }) {
  return <Text style={styles.empty}>{children}</Text>;
}

export function RecordAnalyticsScreen({ onBack, onOpenEntry }: Props) {
  const { accessToken, entries } = useDiary();
  const params = useLocalSearchParams<{ start?: string; end?: string; preset?: string }>();
  const { width } = useWindowDimensions();
  const wide = width >= 820;
  const [today] = useState(() => kstToday());
  // 새로고침해도 마지막으로 분석한 기간(주소의 start·end·preset)을 그대로 다시 고른다.
  const [initial] = useState(() => {
    const { start, end } = params;
    if (!start || !end || !isDateKey(start) || !isDateKey(end) || periodError(start, end, today)) {
      return { preset: 'month' as PeriodPreset, draft: presetRange('month', today), auto: false };
    }
    const p = PRESETS.some(item => item.id === params.preset) ? params.preset as PeriodPreset : 'custom';
    const matches = p !== 'custom' && presetRange(p, today).start === start && presetRange(p, today).end === end;
    return { preset: matches ? p : 'custom' as PeriodPreset, draft: { start, end }, auto: true };
  });
  const [preset, setPreset] = useState<PeriodPreset>(initial.preset);
  const [draft, setDraft] = useState(initial.draft);
  const [status, setStatus] = useState<Status>('idle');
  const [result, setResult] = useState<RecordAnalytics | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [unit, setUnit] = useState<SeriesUnit>('day');
  const [metric, setMetric] = useState<SeriesMetric>('count');
  const [visible, setVisible] = useState<ExpressionCategory[]>([...CATEGORY_ORDER]);
  const [tableView, setTableView] = useState(false);
  const [openExpression, setOpenExpression] = useState<ExpressionCategory | null>(null);
  const [openPair, setOpenPair] = useState<number | null>(null);
  const [hidden, setHidden] = useState<string[]>([]);
  const [hiddenReady, setHiddenReady] = useState(false);
  const [pdfNotice, setPdfNotice] = useState<string | null>(null);
  const request = useRef<{ id: number; controller: AbortController | null }>({ id: 0, controller: null });
  const restored = useRef(false);

  const range = preset === 'custom' ? draft : presetRange(preset, today);
  const rangeError = periodError(range.start, range.end, today);
  const stale = !!result && (result.period.start !== range.start || result.period.end !== range.end);
  const entryById = useMemo(() => new Map(entries.map(entry => [entry.id, entry])), [entries]);
  const labels = useMemo(() => Object.fromEntries((result?.expressions ?? []).map(e => [e.category, e.label])) as Record<string, string>, [result]);

  useEffect(() => {
    let alive = true;
    void loadHiddenWords().then(words => { if (alive) { setHidden(words); setHiddenReady(true); } });
    return () => { alive = false; };
  }, []);

  const run = useCallback(async (start: string, end: string, nextPreset: PeriodPreset, exclude: string[]) => {
    if (!accessToken || periodError(start, end, today)) return;
    request.current.controller?.abort();
    const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
    const id = ++request.current.id;
    request.current.controller = controller;
    setStatus('loading');
    setError(null);
    setPdfNotice(null);
    try {
      const data = await apiRecordAnalytics(accessToken, start, end, exclude, controller?.signal);
      if (request.current.id !== id) return;
      setResult(data);
      setUnit(data.time_series.default_unit);
      setOpenExpression(null);
      setOpenPair(null);
      setStatus('done');
      router.setParams({ start, end, preset: nextPreset });
    } catch (e) {
      if (request.current.id !== id || (e instanceof Error && e.name === 'AbortError')) return;
      setError(e instanceof Error ? e.message : '기록을 분석하지 못했어요.');
      setStatus('error');
    }
  }, [accessToken, today]);

  // 주소에 기간이 있으면(새로고침) 숨긴 단어를 읽은 뒤 그 기간으로 한 번 다시 분석한다.
  useEffect(() => {
    if (restored.current || !hiddenReady || !accessToken || !initial.auto) return;
    const timer = setTimeout(() => {
      restored.current = true;
      void run(initial.draft.start, initial.draft.end, initial.preset, hidden);
    }, 0);
    return () => clearTimeout(timer);
  }, [accessToken, hidden, hiddenReady, initial, run]);

  useEffect(() => () => request.current.controller?.abort(), []);

  const choosePreset = (next: PeriodPreset) => {
    if (next === 'custom' && preset !== 'custom') setDraft(range);
    setPreset(next);
  };
  const analyze = () => { void run(range.start, range.end, preset, hidden); };
  const updateHidden = (next: string[]) => {
    setHidden(next);
    void saveHiddenWords(next);
    if (result) void run(result.period.start, result.period.end, preset, next);
  };
  const savePdf = () => {
    if (!result) return;
    const outcome = exportRecordReport(result, { unit, metric });
    setPdfNotice(outcome === 'unsupported' ? 'PDF 저장은 웹 브라우저(star2day.com)에서 할 수 있어요.'
      : outcome === 'opened' ? '새 창에 보고서가 열렸어요. 위쪽 [PDF로 저장 / 인쇄] 버튼을 눌러 저장하세요.'
        : "인쇄 창에서 대상(프린터)을 'PDF로 저장'으로 고르면 파일로 저장돼요.");
  };

  const s = result?.summary;
  const empty = !!result && result.summary.total_diaries === 0;
  const buckets = result?.time_series.units[unit] ?? [];
  const units = (['day', 'week', 'month'] as const).filter(u => result?.time_series.units[u]);
  const anyExpression = !!result && result.expressions.some(e => e.count > 0);
  const wordMax = Math.max(0, ...(result?.frequent_words ?? []).map(w => w.count));
  const topicRows = result ? [
    ...result.topics.items.filter(t => t.count > 0).sort((a, b) => b.count - a.count).map(t => ({ key: t.topic, label: TOPIC_LABELS[t.topic] ?? t.topic, count: t.count, ratio: t.ratio })),
    ...(result.topics.unassigned.count ? [{ key: 'none', label: UNASSIGNED_TOPIC_LABEL, count: result.topics.unassigned.count, ratio: result.topics.unassigned.ratio }] : []),
  ] : [];
  const topicMax = Math.max(0, ...topicRows.map(t => t.count));
  const diaryTitle = (id: string) => {
    const text = entryById.get(id)?.text.trim().split(/\r?\n/)[0] ?? '';
    return text ? (text.length > 40 ? `${text.slice(0, 40)}…` : text) : '(제목 없음)';
  };
  const evidence = (items: { id: string; date: string; count?: number }[]) => <UIThemeView style={styles.evidence}>
    {items.map(item => <UIThemePressable key={item.id} accessibilityRole="link" accessibilityLabel={`${formatDate(item.date)} ${diaryTitle(item.id)} 일기 열기`}
      onPress={() => onOpenEntry(item.id)} style={({ pressed }) => [styles.evidenceRow, pressed && { opacity: 0.7 }]}>
      <Text style={styles.evidenceDate}>{formatDate(item.date)}</Text>
      <Text style={styles.evidenceTitle} numberOfLines={1}>{diaryTitle(item.id)}</Text>
      {item.count !== undefined && <Text style={styles.evidenceCount}>{formatInt(item.count)}회</Text>}
      <Text style={styles.evidenceArrow}>›</Text>
    </UIThemePressable>)}
  </UIThemeView>;
  const pdfButton = (testID: string) => <UIThemePressable testID={testID} accessibilityRole="button" onPress={savePdf}
    style={({ pressed }) => [styles.pdfButton, pressed && { opacity: 0.75 }]}>
    <Text style={styles.pdfText}>PDF로 저장</Text>
  </UIThemePressable>;

  return <UIThemeView style={styles.screen}>
    <ScrollView style={{ flex: 1 }} contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
      <UIThemeView style={styles.container}>
        <UIThemeView style={styles.header}>
          <UIThemePressable accessibilityRole="button" onPress={onBack} hitSlop={10} style={styles.back}><Text style={styles.backText}>‹ 나의 우주</Text></UIThemePressable>
          <UIThemeView style={styles.titleRow}><ChartGlyph /><Text accessibilityRole="header" style={styles.title}>나의 기록 분석</Text></UIThemeView>
          <UIThemeView style={styles.back} />
        </UIThemeView>
        <UIThemeView style={styles.intro}>
          <PlanetGlyph />
          <Text style={styles.introText}>고른 기간의 일기에서 셀 수 있는 사실(횟수·비율)만 정리해요. 감정이나 성격을 판단하지 않아요.</Text>
        </UIThemeView>

        {/* 1. 분석 기간 선택 */}
        <Card title="분석 기간" sub="분석할 기간을 선택해 주세요. 날짜는 한국 시간 기준이며 시작일과 종료일을 모두 포함해요." testID="analytics-period">
          <UIThemeView accessibilityRole="radiogroup" accessibilityLabel="분석 기간 빠른 선택" style={styles.chips}>
            {PRESETS.map(p => <Chip key={p.id} testID={`analytics-preset-${p.id}`} label={p.label} on={preset === p.id} onPress={() => choosePreset(p.id)} />)}
          </UIThemeView>
          {preset === 'custom' && <UIThemeView style={[styles.dates, !wide && { flexDirection: 'column' }]}>
            <UIThemeView style={styles.dateBox}><Text style={styles.dateLabel}>시작일</Text>
              <DateField testID="analytics-start" label="시작일" value={draft.start} max={today} onChange={start => setDraft(d => ({ ...d, start }))} /></UIThemeView>
            <UIThemeView style={styles.dateBox}><Text style={styles.dateLabel}>종료일</Text>
              <DateField testID="analytics-end" label="종료일" value={draft.end} max={today} onChange={end => setDraft(d => ({ ...d, end }))} /></UIThemeView>
          </UIThemeView>}
          <UIThemeView style={styles.rangeRow}>
            <Text style={styles.rangeText}>{isDateKey(range.start) && isDateKey(range.end) ? `${formatPeriod(range.start, range.end)}${range.start <= range.end ? ` · ${formatInt(periodDays(range.start, range.end))}일` : ''}` : '날짜를 선택해 주세요'}</Text>
          </UIThemeView>
          {!!rangeError && <Text accessibilityRole="alert" style={styles.errorText}>{rangeError}</Text>}
          {stale && !rangeError && status !== 'loading' && <Text style={styles.hint}>기간이 바뀌었어요. [분석 결과 보기]를 누르면 새 기간으로 다시 분석해요.</Text>}
          <UIThemePressable testID="analytics-run" accessibilityRole="button" disabled={!!rangeError || status === 'loading' || !accessToken}
            accessibilityState={{ disabled: !!rangeError || status === 'loading' || !accessToken }} onPress={analyze}
            style={({ pressed }) => [styles.runButton, (!!rangeError || status === 'loading') && styles.disabled, pressed && { opacity: 0.8 }]}>
            <Text style={styles.runText}>{status === 'loading' ? '분석하는 중…' : '분석 결과 보기'}</Text>
          </UIThemePressable>
        </Card>

        {status === 'loading' && <UIThemeView style={styles.loading} accessibilityLiveRegion="polite"><ActivityIndicator color={C.accent} /><Text style={styles.loadingText}>기록을 분석하는 중이에요…</Text></UIThemeView>}
        {status === 'error' && <UIThemeView style={styles.errorBox}>
          <Text accessibilityRole="alert" style={styles.errorText}>{error}</Text>
          <UIThemePressable accessibilityRole="button" onPress={analyze} style={styles.retry}><Text style={styles.retryText}>다시 시도</Text></UIThemePressable>
        </UIThemeView>}

        {result && s && <UIThemeView style={[status === 'loading' && { opacity: 0.45 }]} testID="analytics-result">
          <UIThemeView style={styles.resultHead}>
            <UIThemeView style={{ flex: 1, minWidth: 0 }}>
              <Text style={styles.resultKicker}>분석 결과</Text>
              <Text testID="analytics-result-period" style={styles.resultPeriod}>{formatPeriod(result.period.start, result.period.end)} · {formatInt(result.period.days)}일</Text>
            </UIThemeView>
            {pdfButton('analytics-pdf-top')}
          </UIThemeView>
          {!!pdfNotice && <Text accessibilityLiveRegion="polite" style={styles.notice}>{pdfNotice}</Text>}

          {empty ? <Card title="기록 활동 요약" testID="analytics-empty">
            <Text style={styles.emptyBig}>이 기간에는 작성한 일기가 없어요.</Text>
            <Text style={styles.empty}>다른 기간을 선택해 보세요. 일기가 없는 기간은 통계와 그래프를 만들지 않아요.</Text>
          </Card> : <>
            {/* 2. 기록 활동 요약 */}
            <Card title="이번 기간 기록 요약" testID="analytics-summary">
              <UIThemeView style={styles.tiles}>
                {[['작성 일기', formatInt(s.total_diaries), '건'], ['기록한 날짜', formatInt(s.active_days), '일'], ['총 작성량', formatInt(s.total_characters), '자']].map(([label, value, unitText]) =>
                  <UIThemeView key={label} style={styles.tile}><Text style={styles.tileLabel}>{label}</Text>
                    <Text style={styles.tileValue}>{value}<Text style={styles.tileUnit}> {unitText}</Text></Text></UIThemeView>)}
              </UIThemeView>
              <UIThemeView style={styles.lines}>
                <Text style={styles.lineText}>평균 일기 길이: <Text style={styles.lineStrong}>{formatInt(s.average_characters)}자</Text></Text>
                <Text style={styles.lineText}>기록한 날짜 비율: <Text style={styles.lineStrong}>{formatPercent(s.active_ratio)}</Text> ({formatInt(s.active_days)}일 / 전체 {formatInt(s.period_days)}일)</Text>
              </UIThemeView>
              <Text style={styles.caption}>글자 수는 공백·줄바꿈을 포함해요(행성 크기와 같은 기준).</Text>
              <Text style={styles.sentence}>{summarySentence(result)}</Text>
            </Card>

            {/* 3. 감정 관련 표현 통계 */}
            <Card title="감정 관련 표현 통계" sub="일기에 적힌 표현이 나온 횟수예요. 실제로 느낀 감정의 양을 뜻하지 않아요. 줄을 누르면 근거 일기를 볼 수 있어요." testID="analytics-expressions">
              <UIThemeView style={styles.tableHead}>
                <Text style={[styles.th, styles.colLabel]}>표현 범주</Text>
                <Text style={[styles.th, styles.colNum]}>사용 횟수</Text>
                <Text style={[styles.th, styles.colNum]}>포함 일기</Text>
                <Text style={[styles.th, styles.colNum]}>포함 비율</Text>
                <Text style={[styles.th, styles.colNum]}>1,000어절당</Text>
              </UIThemeView>
              {result.expressions.map(e => <UIThemeView key={e.category}>
                <UIThemePressable testID={`analytics-expression-${e.category}`} accessibilityRole="button" disabled={e.count === 0}
                  accessibilityState={{ expanded: openExpression === e.category, disabled: e.count === 0 }}
                  accessibilityLabel={`${e.label} 관련 표현 ${e.count}회, 포함 일기 ${e.diary_count}건, 포함 비율 ${formatPercent(e.diary_ratio)}`}
                  onPress={() => setOpenExpression(cur => (cur === e.category ? null : e.category))}
                  style={({ pressed }) => [styles.tr, pressed && { opacity: 0.75 }]}>
                  <UIThemeView style={[styles.colLabel, styles.labelCell]}><UIThemeView style={[styles.swatch, { backgroundColor: CATEGORY_COLORS[e.category].dark }]} />
                    <Text style={styles.td} numberOfLines={1}>{e.label} 관련</Text></UIThemeView>
                  <Text style={[styles.tdNum, styles.colNum]}>{formatInt(e.count)}회</Text>
                  <Text style={[styles.tdNum, styles.colNum]}>{formatInt(e.diary_count)}건</Text>
                  <Text style={[styles.tdNum, styles.colNum]}>{formatPercent(e.diary_ratio)}</Text>
                  <Text style={[styles.tdNum, styles.colNum]}>{formatPer1000(e.per_1000_words)}</Text>
                </UIThemePressable>
                {openExpression === e.category && <UIThemeView testID={`analytics-evidence-${e.category}`} style={styles.evidenceWrap}>
                  <Text style={styles.evidenceHead}>{e.label} 관련 표현 — 총 {formatInt(e.count)}회 · 많이 나온 표현: {e.terms.slice(0, 5).map(t => `${t.term} ${t.count}회`).join(', ')}</Text>
                  {evidence(e.diaries)}
                </UIThemeView>}
              </UIThemeView>)}
              <Text style={styles.caption}>{'포함 비율 = 표현이 나온 일기 수 ÷ 전체 일기 수. 한 일기에 여러 범주가 함께 나올 수 있어 합계가 100%가 아닐 수 있어요. 부정문("우울하지 않았다")이나 남의 말 인용도 표현 출현으로 세요.'}</Text>
            </Card>

            {/* 4. 기간별 표현 변화 */}
            <Card title="기간별 표현 변화" sub={`세로축: ${METRIC_LABELS[metric]}`} testID="analytics-trend">
              <UIThemeView style={styles.controls}>
                <UIThemeView accessibilityRole="radiogroup" accessibilityLabel="집계 단위" style={styles.segment}>{units.map(u => <Chip key={u} testID={`analytics-unit-${u}`} label={UNIT_LABELS[u]} on={unit === u} onPress={() => setUnit(u)} />)}</UIThemeView>
                <UIThemeView accessibilityRole="radiogroup" accessibilityLabel="세로축 단위" style={styles.segment}>{(['count', 'per1000'] as const).map(m => <Chip key={m} testID={`analytics-metric-${m}`} label={m === 'count' ? '사용 횟수' : '1,000어절당'} on={metric === m} onPress={() => setMetric(m)} />)}</UIThemeView>
              </UIThemeView>
              <UIThemeView style={styles.chips}>
                {CATEGORY_ORDER.map(c => <Chip key={c} kind="checkbox" testID={`analytics-series-${c}`} label={labels[c] ?? c} swatch={CATEGORY_COLORS[c].dark} on={visible.includes(c)}
                  onPress={() => setVisible(cur => (cur.includes(c) ? cur.filter(x => x !== c) : CATEGORY_ORDER.filter(x => x === c || cur.includes(x))))} />)}
              </UIThemeView>
              {!anyExpression ? <Empty>이 기간에는 감정 관련 표현이 나오지 않아 그래프를 그리지 않았어요.</Empty>
                : !visible.length ? <Empty>그래프에 표시할 범주를 하나 이상 골라주세요.</Empty>
                  : tableView ? <ScrollView horizontal style={{ marginTop: 6 }}>
                    <UIThemeView>
                      <UIThemeView style={styles.tableHead}><Text style={[styles.th, { width: 96 }]}>구간</Text>
                        {visible.map(c => <Text key={c} style={[styles.th, { width: 64, textAlign: 'right' }]}>{labels[c]}</Text>)}
                        <Text style={[styles.th, { width: 56, textAlign: 'right' }]}>일기</Text></UIThemeView>
                      {buckets.map(b => <UIThemeView key={b.start} style={styles.trPlain}>
                        <Text style={[styles.td, { width: 96 }]}>{bucketLabel(b, unit)}</Text>
                        {visible.map(c => <Text key={c} style={[styles.tdNum, { width: 64 }]}>{metric === 'count' ? formatInt(seriesValue(b, c, metric)) : formatPer1000(seriesValue(b, c, metric))}</Text>)}
                        <Text style={[styles.tdNum, { width: 56 }]}>{formatInt(b.diaries)}</Text>
                      </UIThemeView>)}
                    </UIThemeView>
                  </ScrollView>
                    : <RecordTrendChart buckets={buckets} unit={unit} metric={metric} visible={visible} labels={labels} />}
              {anyExpression && <UIThemePressable accessibilityRole="button" onPress={() => setTableView(v => !v)} style={styles.linkButton} testID="analytics-trend-table">
                <Text style={styles.linkText}>{tableView ? '그래프로 보기' : '표로 보기'}</Text>
              </UIThemePressable>}
            </Card>

            <UIThemeView style={[styles.twoCol, !wide && { flexDirection: 'column' }]}>
              {/* 5. 자주 사용한 단어 */}
              <UIThemeView style={wide ? styles.half : undefined}>
                <Card title="자주 사용한 단어" sub={`${result.basis.keyword_min_count}회 이상 나온 단어 중 최대 ${result.basis.keyword_limit}개`} testID="analytics-words">
                  {result.frequent_words.length === 0 ? <Empty>{result.basis.keyword_min_count}회 이상 나온 단어가 없어요.</Empty>
                    : result.frequent_words.map(w => <UIThemeView key={w.word} style={styles.barRow}>
                      <Text style={styles.barLabel} numberOfLines={1}>{w.word}</Text>
                      <Bar ratio={wordMax ? w.count / wordMax : 0} />
                      <Text style={styles.barValue}>{formatInt(w.count)}회</Text>
                      <UIThemePressable accessibilityRole="button" accessibilityLabel={`${w.word} 숨기기`} hitSlop={6} disabled={hidden.length >= MAX_HIDDEN_WORDS}
                        onPress={() => updateHidden([...hidden, w.word])} style={styles.hideButton}><Text style={styles.hideText}>숨기기</Text></UIThemePressable>
                    </UIThemeView>)}
                  {hidden.length > 0 && <UIThemeView style={styles.hiddenBox}>
                    <Text style={styles.caption}>숨긴 단어(이 기기에만 저장) — 누르면 다시 보여요</Text>
                    <UIThemeView style={styles.chips}>{hidden.map(word => <Chip key={word} kind="button" label={`${word} ✕`} on={false} onPress={() => updateHidden(hidden.filter(x => x !== word))} />)}</UIThemeView>
                  </UIThemeView>}
                  <Text style={styles.caption}>{"사람 이름처럼 보이고 싶지 않은 단어는 [숨기기]로 뺄 수 있어요. 이메일·전화번호·숫자와 '○○씨·○○님'은 처음부터 제외해요."}</Text>
                </Card>
              </UIThemeView>
              {/* 6. 일기 주제 분포 */}
              <UIThemeView style={wide ? styles.half : undefined}>
                <Card title="일기 주제 분포" sub={`전체 ${formatInt(s.total_diaries)}건 기준`} testID="analytics-topics">
                  {topicRows.map(t => <UIThemeView key={t.key} style={styles.barRow}>
                    <Text style={styles.barLabel} numberOfLines={1}>{t.label}</Text>
                    <Bar ratio={topicMax ? t.count / topicMax : 0} color={t.key === 'none' ? 'rgba(184,174,255,0.35)' : C.bar} />
                    <Text style={[styles.barValue, { width: 96 }]}>{formatInt(t.count)}건 · {formatPercent(t.ratio)}</Text>
                  </UIThemeView>)}
                  <Text style={styles.caption}>{"주제를 고르지 않았거나 확인할 수 없는 일기는 다른 주제로 추정하지 않고 '주제 정보 없음'으로 세요."}</Text>
                </Card>
              </UIThemeView>
            </UIThemeView>

            {/* 7. 함께 등장한 표현 */}
            <Card title="함께 등장한 표현" sub="자주 사용한 단어와 감정 관련 표현이 같은 일기에 함께 나온 일기 수(한 일기는 1건)" testID="analytics-cooccurrence">
              {result.cooccurrences.length === 0 ? <Empty>함께 등장한 단어와 감정 관련 표현이 없어요.</Empty>
                : result.cooccurrences.map((pair, i) => <UIThemeView key={`${pair.word}-${pair.category}`}>
                  <UIThemePressable accessibilityRole="button" accessibilityState={{ expanded: openPair === i }} onPress={() => setOpenPair(cur => (cur === i ? null : i))}
                    style={({ pressed }) => [styles.pairRow, pressed && { opacity: 0.75 }]}>
                    <Text style={styles.pairWord} numberOfLines={1}>{`'${pair.word}'`}</Text>
                    <Text style={styles.pairPlus}>+</Text>
                    <UIThemeView style={[styles.swatch, { backgroundColor: CATEGORY_COLORS[pair.category].dark }]} />
                    <Text style={styles.pairLabel} numberOfLines={1}>{pair.label} 관련 표현</Text>
                    <Text style={styles.pairCount}>{formatInt(pair.diary_count)}건</Text>
                  </UIThemePressable>
                  {openPair === i && <UIThemeView style={styles.evidenceWrap}>
                    <Text style={styles.evidenceHead}>{cooccurrenceSentence(pair)}</Text>
                    {evidence(pair.diary_ids.map(id => ({ id, date: result.expressions.flatMap(e => e.diaries).find(d => d.id === id)?.date ?? '' })))}
                  </UIThemeView>}
                </UIThemeView>)}
              <Text style={styles.caption}>함께 나온 횟수일 뿐, 두 표현 사이의 원인이나 관계를 뜻하지 않아요.</Text>
            </Card>

            {/* 8. 고정 문장 요약 */}
            <Card title="요약" sub="미리 정한 문장에 계산된 숫자만 넣었어요(AI 해석 없음)." testID="analytics-sentences">
              {reportSentences(result).map(line => <UIThemeView key={line} style={styles.bullet}><Text style={styles.bulletDot}>•</Text><Text style={styles.bulletText}>{line}</Text></UIThemeView>)}
            </Card>
          </>}

          {/* 9. 분석 기준 및 유의사항 */}
          <Card title="분석 기준 및 유의사항" testID="analytics-basis">
            {basisLines(result).map(b => <UIThemeView key={b.title} style={styles.basisRow}>
              <Text style={styles.basisTitle}>{b.title}</Text>
              <Text style={styles.basisBody}>{b.body}</Text>
            </UIThemeView>)}
            <Text style={styles.caption}>표현 사전: {result.basis.dictionary.map(d => `${d.label}(${d.terms.join('·')})`).join(' / ')}</Text>
          </Card>

          <UIThemeView style={styles.bottomActions}>{pdfButton('analytics-pdf')}</UIThemeView>
        </UIThemeView>}
      </UIThemeView>
    </ScrollView>
  </UIThemeView>;
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: C.bg },
  scroll: { alignItems: 'center', paddingBottom: 48 },
  container: { width: '100%', maxWidth: 980, paddingHorizontal: 16, paddingTop: 48, gap: 14 },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  back: { width: 88, minHeight: 44, justifyContent: 'center' },
  backText: { color: '#bec6d4', fontSize: 13 },
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  title: { color: C.ink, fontFamily: DesignFonts.bold, fontSize: 19 },
  intro: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 4 },
  introText: { flex: 1, color: C.ink2, fontSize: 13, lineHeight: 20 },
  card: { backgroundColor: C.card, borderWidth: 1, borderColor: C.border, borderRadius: 16, padding: 18, gap: 10 },
  cardHead: { flexDirection: 'row', alignItems: 'flex-start', gap: 10 },
  cardTitle: { color: C.ink, fontFamily: DesignFonts.bold, fontSize: 16 },
  cardSub: { color: C.muted, fontSize: 12, lineHeight: 18, marginTop: 4 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: { minHeight: 40, paddingHorizontal: 14, borderRadius: 20, borderWidth: 1, borderColor: 'rgba(184,174,255,0.28)', flexDirection: 'row', alignItems: 'center', gap: 6 },
  chipOn: { backgroundColor: C.chipOn, borderColor: C.accentDeep },
  chipText: { color: C.ink2, fontSize: 13 },
  chipTextOn: { color: C.ink },
  swatch: { width: 10, height: 10, borderRadius: 3 },
  dates: { flexDirection: 'row', gap: 12 },
  dateBox: { flex: 1, gap: 6 },
  dateLabel: { color: C.ink2, fontSize: 12 },
  rangeRow: { flexDirection: 'row', alignItems: 'center' },
  rangeText: { color: C.accent, fontSize: 14 },
  hint: { color: C.ink2, fontSize: 12, lineHeight: 18 },
  errorText: { color: C.danger, fontSize: 13, lineHeight: 19 },
  runButton: { minHeight: 48, borderRadius: 12, backgroundColor: C.accent, alignItems: 'center', justifyContent: 'center', marginTop: 4 },
  runText: { color: '#15122E', fontFamily: DesignFonts.bold, fontSize: 15 },
  disabled: { opacity: 0.45 },
  loading: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 10, paddingVertical: 18 },
  loadingText: { color: C.ink2, fontSize: 13 },
  errorBox: { backgroundColor: 'rgba(242,167,167,0.08)', borderRadius: 12, padding: 14, gap: 8, borderWidth: 1, borderColor: 'rgba(242,167,167,0.3)' },
  retry: { alignSelf: 'flex-start', minHeight: 40, paddingHorizontal: 14, justifyContent: 'center', borderRadius: 10, borderWidth: 1, borderColor: C.danger },
  retryText: { color: C.danger, fontSize: 13 },
  resultHead: { flexDirection: 'row', alignItems: 'center', gap: 12, marginTop: 6, marginBottom: 2 },
  resultKicker: { color: C.muted, fontSize: 12 },
  resultPeriod: { color: C.ink, fontFamily: DesignFonts.bold, fontSize: 17, marginTop: 2 },
  notice: { color: C.accent, fontSize: 12, lineHeight: 18, marginBottom: 6 },
  pdfButton: { minHeight: 44, paddingHorizontal: 16, borderRadius: 12, borderWidth: 1, borderColor: C.accent, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(184,174,255,0.08)' },
  pdfText: { color: C.accent, fontFamily: DesignFonts.bold, fontSize: 14 },
  tiles: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  tile: { flexGrow: 1, flexBasis: 140, backgroundColor: C.tile, borderRadius: 12, padding: 14, gap: 4 },
  tileLabel: { color: C.ink2, fontSize: 12 },
  tileValue: { color: C.ink, fontFamily: DesignFonts.bold, fontSize: 26 },
  tileUnit: { color: C.ink2, fontSize: 14 },
  lines: { gap: 4, paddingHorizontal: 2 },
  lineText: { color: C.ink2, fontSize: 13, lineHeight: 20 },
  lineStrong: { color: C.ink },
  caption: { color: C.muted, fontSize: 11, lineHeight: 17 },
  sentence: { color: C.ink, fontSize: 13, lineHeight: 21, backgroundColor: 'rgba(184,174,255,0.07)', borderLeftWidth: 3, borderLeftColor: C.accentDeep, padding: 10, borderRadius: 6 },
  tableHead: { flexDirection: 'row', alignItems: 'center', borderBottomWidth: 1, borderBottomColor: 'rgba(184,174,255,0.25)', paddingVertical: 8 },
  th: { color: C.muted, fontSize: 11 },
  tr: { flexDirection: 'row', alignItems: 'center', minHeight: 46, borderBottomWidth: 1, borderBottomColor: 'rgba(184,174,255,0.1)' },
  trPlain: { flexDirection: 'row', alignItems: 'center', minHeight: 32, borderBottomWidth: 1, borderBottomColor: 'rgba(184,174,255,0.08)' },
  colLabel: { flex: 1.35, minWidth: 0 },
  colNum: { flex: 1, textAlign: 'right' },
  labelCell: { flexDirection: 'row', alignItems: 'center', gap: 7 },
  td: { color: C.ink, fontSize: 13 },
  tdNum: { color: C.ink, fontSize: 13, textAlign: 'right' },
  evidenceWrap: { backgroundColor: 'rgba(255,255,255,0.03)', borderRadius: 10, padding: 10, marginVertical: 6, gap: 6 },
  evidenceHead: { color: C.ink2, fontSize: 12, lineHeight: 18 },
  evidence: { gap: 2 },
  evidenceRow: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 40, paddingHorizontal: 6, borderRadius: 8 },
  evidenceDate: { color: C.muted, fontSize: 12, width: 96, flexShrink: 0 },
  evidenceTitle: { flex: 1, minWidth: 0, color: C.ink, fontSize: 13 },
  evidenceCount: { color: C.ink2, fontSize: 12 },
  evidenceArrow: { color: C.accent, fontSize: 18 },
  controls: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, justifyContent: 'space-between' },
  segment: { flexDirection: 'row', gap: 6, flexWrap: 'wrap' },
  linkButton: { alignSelf: 'flex-end', minHeight: 36, justifyContent: 'center', paddingHorizontal: 6 },
  linkText: { color: C.accent, fontSize: 12, textDecorationLine: 'underline' },
  twoCol: { flexDirection: 'row', gap: 14, alignItems: 'stretch' },
  half: { flex: 1, minWidth: 0 },
  barRow: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 32 },
  barLabel: { width: 84, color: C.ink, fontSize: 13 },
  track: { flex: 1, height: 10, borderRadius: 5, backgroundColor: C.track, overflow: 'hidden' },
  fill: { height: '100%', borderRadius: 5 },
  barValue: { width: 44, textAlign: 'right', color: C.ink2, fontSize: 12 },
  hideButton: { minHeight: 32, paddingHorizontal: 6, justifyContent: 'center' },
  hideText: { color: C.muted, fontSize: 11, textDecorationLine: 'underline' },
  hiddenBox: { gap: 6, marginTop: 4 },
  pairRow: { flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 44, borderBottomWidth: 1, borderBottomColor: 'rgba(184,174,255,0.1)' },
  pairWord: { color: C.ink, fontSize: 13, maxWidth: 120 },
  pairPlus: { color: C.muted, fontSize: 13 },
  pairLabel: { flex: 1, minWidth: 0, color: C.ink2, fontSize: 13 },
  pairCount: { color: C.ink, fontSize: 13 },
  bullet: { flexDirection: 'row', gap: 8 },
  bulletDot: { color: C.accent, fontSize: 13, lineHeight: 21 },
  bulletText: { flex: 1, color: C.ink, fontSize: 13, lineHeight: 21 },
  basisRow: { gap: 2 },
  basisTitle: { color: C.ink, fontSize: 12, fontFamily: DesignFonts.bold },
  basisBody: { color: C.ink2, fontSize: 12, lineHeight: 18 },
  empty: { color: C.muted, fontSize: 13, lineHeight: 20, paddingVertical: 8 },
  emptyBig: { color: C.ink, fontSize: 15 },
  bottomActions: { alignItems: 'center', marginTop: 14 },
});
