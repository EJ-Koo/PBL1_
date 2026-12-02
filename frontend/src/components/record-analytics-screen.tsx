// [2026-11-30] 나의 기록 분석 화면(/records/analytics). 메뉴의 '나의 기록 분석'(예전 '일기 내보내기' 자리)에서 열린다.
// 기간을 고르고 [분석 결과 보기]를 눌렀을 때만 서버에서 분석한다. 같은 결과로 웹 표·그래프와 PDF 를 만든다.
// 실제 기록에서 센 숫자만 보여주고, 감정·성격을 판단하는 문장은 만들지 않는다(문장은 고정 템플릿).
// [2026-12-02] 디자인: 퀘스트 창·OUR SPACE 와 같은 모노톤 SF HUD(우주 관측소의 데이터 분석 시스템).
// 분석 전에는 기간 선택 패널을 가운데에, 분석 후에는 위쪽 가로 패널로 두고 결과를 대시보드(01~08)로 보여준다.
// 분석 로직·API·PDF 내용은 그대로이고 화면 배치와 모양만 바꿨다.
import { router, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { ActivityIndicator, Platform, StyleSheet, useWindowDimensions, type StyleProp, type TextStyle } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { ScrollView } from '@/components/app-scroll-view';
import { Text } from '@/components/app-text';
import { UIThemePressable as Pressable, UIThemeView as View } from '@/components/ui-themed';
import { DateField } from '@/components/ui/date-field';
import {
  Collapse, DownloadIcon, HUD, HudBar, HudButton, HudFooter, hudFooterHeight, HudFrame, HudPageTitle, HudSection, HudStat,
} from '@/components/ui/record-hud';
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

const PRESETS: { id: PeriodPreset; label: string }[] = [
  { id: 'week', label: '최근 7일' },
  { id: 'month', label: '최근 30일' },
  { id: 'quarter', label: '최근 3개월' },
  { id: 'custom', label: '직접 선택' },
];

type Props = { onBack: () => void; onOpenEntry: (id: string) => void };
type Status = 'idle' | 'loading' | 'done' | 'error';

const MAX_WIDTH = 1200;
// 공통 스크롤 영역(app-scroll-view)은 웹에서 스크롤바 자리로 오른쪽을 -8 넓힌다. 이 화면은 창 전체 폭이라 그만큼 되돌려 가로로 밀리지 않게 한다.
const WEB_SCROLL_MARGIN = Platform.OS === 'web' ? 8 : 0;

// 요약 문장에서 계산된 숫자(단위 포함)만 굵게 보여준다. 문장 내용은 PDF 와 같다.
const NUMBER_RUN = /(\d[\d,]*(?:\.\d+)?(?:%|건|일|자|회|개)?)/g;
function Emphasized({ text, style }: { text: string; style: StyleProp<TextStyle> }) {
  return <Text style={style}>{text.split(NUMBER_RUN).map((part, i) => (i % 2 ? <Text key={i} style={styles.strong}>{part}</Text> : part))}</Text>;
}

/** 숫자는 SF 숫자 글꼴, 단위는 작게. 오른쪽 정렬로 열을 맞춘다. */
function Num({ value, unit, width, style }: { value: string; unit?: string; width?: number; style?: StyleProp<TextStyle> }) {
  return <Text numberOfLines={1} style={[styles.num, width !== undefined && { width }, style]}>{value}{!!unit && <Text style={styles.numUnit}>{unit}</Text>}</Text>;
}

function Readout({ label, children, full = false }: { label: string; children: ReactNode; full?: boolean }) {
  return <View style={[styles.readout, full && { flexBasis: '100%' }]}>
    <Text style={styles.readoutLabel}>{label}</Text>
    {children}
  </View>;
}

function ValueBox({ children, testID }: { children: ReactNode; testID?: string }) {
  return <View testID={testID} style={styles.valueBox}>{children}</View>;
}

function Notice({ children, tone = 'info' }: { children: ReactNode; tone?: 'info' | 'alert' }) {
  return <View style={styles.notice}>
    <View style={[styles.noticeMark, tone === 'alert' && styles.noticeMarkAlert]}><Text style={styles.noticeMarkText}>{tone === 'alert' ? '!' : 'i'}</Text></View>
    <Text accessibilityRole={tone === 'alert' ? 'alert' : undefined} accessibilityLiveRegion="polite" style={styles.noticeText}>{children}</Text>
  </View>;
}

function TextButton({ label, onPress, disabled, accessibilityLabel }: { label: string; onPress: () => void; disabled?: boolean; accessibilityLabel?: string }) {
  const [hover, setHover] = useState(false);
  return <Pressable accessibilityRole="button" accessibilityLabel={accessibilityLabel} hitSlop={6} disabled={disabled} onPress={onPress}
    onHoverIn={() => setHover(true)} onHoverOut={() => setHover(false)}
    style={({ pressed }) => [styles.textButton, hover && { borderColor: HUD.ink2, backgroundColor: HUD.hover }, { opacity: disabled ? 0.4 : pressed ? 0.7 : 1 }]}>
    <Text style={[styles.textButtonText, hover && { color: HUD.ink }]}>{label}</Text>
  </Pressable>;
}

function EvidenceRow({ date, title, count, onPress, label }: { date: string; title: string; count?: number; onPress: () => void; label: string }) {
  const [hover, setHover] = useState(false);
  return <Pressable accessibilityRole="link" accessibilityLabel={label} onPress={onPress}
    onHoverIn={() => setHover(true)} onHoverOut={() => setHover(false)}
    style={({ pressed }) => [styles.evidenceRow, hover && { backgroundColor: HUD.hover }, pressed && { opacity: 0.7 }]}>
    <Text style={styles.evidenceDate}>{date}</Text>
    <Text style={styles.evidenceTitle} numberOfLines={1}>{title}</Text>
    {count !== undefined && <Num value={formatInt(count)} unit="회" />}
    <Text style={[styles.evidenceArrow, hover && { color: HUD.ink }]}>›</Text>
  </Pressable>;
}

function TableRowButton({ children, expanded, disabled, onPress, testID, label }: {
  children: ReactNode; expanded: boolean; disabled: boolean; onPress: () => void; testID?: string; label: string;
}) {
  const [hover, setHover] = useState(false);
  return <Pressable testID={testID} accessibilityRole="button" disabled={disabled} accessibilityLabel={label}
    accessibilityState={{ expanded, disabled }} onPress={onPress} onHoverIn={() => setHover(true)} onHoverOut={() => setHover(false)}
    style={({ pressed }) => [styles.tr, (hover || expanded) && !disabled && { backgroundColor: HUD.hover }, pressed && { opacity: 0.8 }]}>
    {children}
  </Pressable>;
}

export function RecordAnalyticsScreen({ onBack, onOpenEntry }: Props) {
  const { accessToken, entries } = useDiary();
  const params = useLocalSearchParams<{ start?: string; end?: string; preset?: string }>();
  const { width } = useWindowDimensions();
  const insets = useSafeAreaInsets();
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
  const [panels, setPanels] = useState({ expressions: true, pairs: true, basis: false });
  const [hidden, setHidden] = useState<string[]>([]);
  const [hiddenReady, setHiddenReady] = useState(false);
  const [pdfNotice, setPdfNotice] = useState<string | null>(null);
  const [measured, setMeasured] = useState(0);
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
  const togglePanel = (key: keyof typeof panels) => setPanels(cur => ({ ...cur, [key]: !cur[key] }));

  // ---- 화면 크기별 배치(PC: 요약 4열·세부 패널 2열 / 태블릿: 요약 2열 / 휴대폰: 패널 1열)
  const avail = Math.max(0, width - insets.left - insets.right);
  const pad = avail >= 700 ? 24 : 16;
  // 실제 본문 폭(웹 스크롤바 자리를 뺀 값)을 재서 쓴다. 처음 한 번은 창 폭으로 어림한다.
  const inner = measured || Math.max(0, Math.min(MAX_WIDTH, avail - pad * 2));
  const desktop = inner >= 960;
  const twoCol = inner >= 760;
  const narrow = inner < 480;
  const tableWide = inner >= 620;
  const statCols = desktop ? 4 : 2;
  const cardGap = desktop ? 16 : 12;
  const titleScale = Math.min(1.15, inner / 393);
  const footerHeight = hudFooterHeight(avail) + insets.bottom;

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
  const evidence = (items: { id: string; date: string; count?: number }[]) => <View style={styles.evidence}>
    {items.map(item => <EvidenceRow key={item.id} date={formatDate(item.date)} title={diaryTitle(item.id)} count={item.count}
      label={`${formatDate(item.date)} ${diaryTitle(item.id)} 일기 열기`} onPress={() => onOpenEntry(item.id)} />)}
  </View>;
  const rangeReady = isDateKey(range.start) && isDateKey(range.end);
  const rangeDays = rangeReady && range.start <= range.end ? formatInt(periodDays(range.start, range.end)) : '—';
  const busy = status === 'loading';

  // ---- 분석 기간 패널(분석 전: 가운데 큰 패널 / 분석 후: 위쪽 가로형 패널)
  const periodPanel = (compact: boolean) => {
    const row = compact && desktop;
    const presets = <View accessibilityRole="radiogroup" accessibilityLabel="분석 기간 빠른 선택" style={[styles.presets, row && { flexGrow: 0, flexBasis: 'auto' }]}>
      {PRESETS.map(p => <HudButton key={p.id} testID={`analytics-preset-${p.id}`} role="radio" size={compact ? 'sm' : 'md'} label={p.label}
        selected={preset === p.id} onPress={() => choosePreset(p.id)}
        style={row ? undefined : { flexGrow: 1, flexBasis: narrow ? '46%' : 0 }} />)}
    </View>;
    const stackDates = narrow && preset === 'custom';
    const readouts = <View style={[styles.readouts, row && { flexGrow: 1, flexBasis: 420 }]}>
      <Readout label="시작일" full={stackDates}>
        {preset === 'custom'
          ? <DateField testID="analytics-start" label="시작일" value={draft.start} max={today} onChange={start => setDraft(d => ({ ...d, start }))} />
          : <ValueBox><Num value={rangeReady ? formatDate(range.start) : '—'} style={styles.readoutValue} /></ValueBox>}
      </Readout>
      <Readout label="종료일" full={stackDates}>
        {preset === 'custom'
          ? <DateField testID="analytics-end" label="종료일" value={draft.end} max={today} onChange={end => setDraft(d => ({ ...d, end }))} />
          : <ValueBox><Num value={rangeReady ? formatDate(range.end) : '—'} style={styles.readoutValue} /></ValueBox>}
      </Readout>
      <View style={[styles.readout, styles.readoutDays]}>
        <Text style={styles.readoutLabel}>전체 기간</Text>
        <ValueBox testID="analytics-range-days"><Num value={rangeDays} unit={rangeDays === '—' ? undefined : '일'} style={styles.readoutValue} /></ValueBox>
      </View>
    </View>;
    const runButton = <HudButton testID="analytics-run" tone="primary" size="lg" label={busy ? '분석하는 중…' : '분석 결과 보기'}
      disabled={!!rangeError || busy || !accessToken} onPress={analyze}
      style={row ? { alignSelf: 'flex-end', minWidth: 168 } : { alignSelf: 'stretch' }} />;
    return <View testID="analytics-period" style={[styles.period, compact ? styles.periodCompact : styles.periodFull]}>
      <HudFrame cuts={[16, 0, 16, 0]} accent hatch={!compact} />
      {compact
        ? <Text style={styles.code}>00 / OBSERVATION PERIOD · 분석 기간</Text>
        : <View style={styles.periodHead}>
          <Text style={styles.code}>00 / OBSERVATION PERIOD</Text>
          <Text accessibilityRole="header" style={styles.periodTitle}>분석 기간</Text>
          <Text style={styles.sub}>분석할 기간을 선택해 주세요. 날짜는 한국 시간 기준이며 시작일과 종료일을 모두 포함해요.</Text>
        </View>}
      <View style={row ? styles.periodRow : styles.periodStack}>
        {presets}
        {readouts}
        {runButton}
      </View>
      {!!rangeError && <Notice tone="alert">{rangeError}</Notice>}
      {stale && !rangeError && !busy && <Notice>기간이 바뀌었어요. [분석 결과 보기]를 누르면 새 기간으로 다시 분석해요.</Notice>}
    </View>;
  };

  const statusBlock = <>
    {busy && !result && <View style={styles.loading} accessibilityLiveRegion="polite"><ActivityIndicator color={HUD.on} /><Text style={styles.loadingText}>기록을 분석하는 중이에요…</Text></View>}
    {status === 'error' && <View style={styles.errorBox}>
      <Notice tone="alert">{error}</Notice>
      <HudButton label="다시 시도" size="sm" onPress={analyze} style={{ alignSelf: 'flex-start' }} />
    </View>}
  </>;

  const overview = result && s && <HudSection compact={narrow} index="01" code="RECORD OVERVIEW" title="기록 요약" testID="analytics-summary">
    {chunk([
      { label: '작성한 일기 수', value: formatInt(s.total_diaries), unit: '건' },
      { label: '기록한 날짜', value: formatInt(s.active_days), unit: '일', note: `기록한 날짜 비율 ${formatPercent(s.active_ratio)}
${formatInt(s.active_days)}일 / 전체 ${formatInt(s.period_days)}일` },
      { label: '총 작성량', value: formatInt(s.total_characters), unit: '자', note: '공백·줄바꿈 포함' },
      { label: '평균 일기 길이', value: formatInt(s.average_characters), unit: '자' },
    ], statCols).map((rowItems, i) => <View key={i} style={[styles.statRow, { gap: cardGap }]}>
      {rowItems.map(item => <HudStat key={item.label} {...item} large={!narrow} />)}
    </View>)}
    <Text style={styles.caption}>글자 수는 공백·줄바꿈을 포함해요(행성 크기와 같은 기준).</Text>
    <View style={styles.sentence}><Emphasized style={styles.sentenceText} text={summarySentence(result)} /></View>
  </HudSection>;

  const trend = result && <HudSection compact={narrow} index="02" code="EXPRESSION TREND" title="기간별 표현 변화" sub={`세로축: ${METRIC_LABELS[metric]}`} testID="analytics-trend"
    right={<View accessibilityRole="radiogroup" accessibilityLabel="집계 단위" style={styles.segment}>
      {units.map(u => <HudButton key={u} testID={`analytics-unit-${u}`} role="radio" size="sm" label={UNIT_LABELS[u]} selected={unit === u} onPress={() => setUnit(u)} />)}
    </View>}>
    <View style={styles.trendBar}>
      <View accessibilityRole="radiogroup" accessibilityLabel="세로축 단위" style={styles.segment}>
        {(['count', 'per1000'] as const).map(m => <HudButton key={m} testID={`analytics-metric-${m}`} role="radio" size="sm"
          label={m === 'count' ? '사용 횟수' : '1,000어절당'} selected={metric === m} onPress={() => setMetric(m)} />)}
      </View>
      <View accessibilityLabel="그래프 범례(눌러서 켜고 끄기)" style={styles.legend}>
        {CATEGORY_ORDER.map(c => <HudButton key={c} role="checkbox" size="sm" testID={`analytics-series-${c}`} label={labels[c] ?? c}
          swatch={CATEGORY_COLORS[c].dark} selected={visible.includes(c)}
          onPress={() => setVisible(cur => (cur.includes(c) ? cur.filter(x => x !== c) : CATEGORY_ORDER.filter(x => x === c || cur.includes(x))))} />)}
      </View>
    </View>
    {!anyExpression ? <Text style={styles.empty}>이 기간에는 감정 관련 표현이 나오지 않아 그래프를 그리지 않았어요.</Text>
      : !visible.length ? <Text style={styles.empty}>그래프에 표시할 범주를 하나 이상 골라주세요.</Text>
        : tableView ? <ScrollView horizontal>
          <View>
            <View style={styles.tableHead}><Text style={[styles.th, { width: 104 }]}>구간</Text>
              {visible.map(c => <Text key={c} style={[styles.th, styles.thNum, { width: 72 }]}>{labels[c]}</Text>)}
              <Text style={[styles.th, styles.thNum, { width: 64 }]}>일기</Text></View>
            {buckets.map(b => <View key={b.start} style={styles.trPlain}>
              <Text style={[styles.td, { width: 104 }]}>{bucketLabel(b, unit)}</Text>
              {visible.map(c => <Num key={c} width={72} value={metric === 'count' ? formatInt(seriesValue(b, c, metric)) : formatPer1000(seriesValue(b, c, metric))} />)}
              <Num width={64} value={formatInt(b.diaries)} />
            </View>)}
          </View>
        </ScrollView>
          : <RecordTrendChart buckets={buckets} unit={unit} metric={metric} visible={visible} labels={labels} height={desktop ? 280 : 240} />}
    {anyExpression && <View style={styles.trendFoot}>
      <HudButton testID="analytics-trend-table" size="sm" label={tableView ? '그래프로 보기' : '표로 보기'} onPress={() => setTableView(v => !v)} />
    </View>}
  </HudSection>;

  const keywords = result && <HudSection compact={narrow} index="03" code="KEYWORDS" title="자주 사용한 단어" style={twoCol ? { flexGrow: 1 } : undefined}
    sub={`${result.basis.keyword_min_count}회 이상 나온 단어 중 최대 ${result.basis.keyword_limit}개`} testID="analytics-words">
    {result.frequent_words.length === 0 ? <Text style={styles.empty}>{result.basis.keyword_min_count}회 이상 나온 단어가 없어요.</Text>
      : <View style={styles.bars}>{result.frequent_words.map(w => <View key={w.word} style={styles.barRow}>
        <Text style={styles.barLabel} numberOfLines={1}>{w.word}</Text>
        <HudBar ratio={wordMax ? w.count / wordMax : 0} />
        <Num width={52} value={formatInt(w.count)} unit="회" />
        <TextButton label="숨기기" accessibilityLabel={`${w.word} 숨기기`} disabled={hidden.length >= MAX_HIDDEN_WORDS} onPress={() => updateHidden([...hidden, w.word])} />
      </View>)}</View>}
    {hidden.length > 0 && <View style={styles.hiddenBox}>
      <Text style={styles.caption}>숨긴 단어(이 기기에만 저장) — 누르면 다시 보여요</Text>
      <View style={styles.chips}>{hidden.map(word => <HudButton key={word} size="sm" label={`${word} ✕`} accessibilityLabel={`${word} 다시 보이기`}
        onPress={() => updateHidden(hidden.filter(x => x !== word))} />)}</View>
    </View>}
    <Text style={styles.caption}>{"사람 이름처럼 보이고 싶지 않은 단어는 [숨기기]로 뺄 수 있어요. 이메일·전화번호·숫자와 '○○씨·○○님'은 처음부터 제외해요."}</Text>
  </HudSection>;

  const topics = result && s && <HudSection compact={narrow} index="04" code="TOPIC DISTRIBUTION" title="일기 주제 분포" style={twoCol ? { flexGrow: 1 } : undefined}
    sub={`전체 ${formatInt(s.total_diaries)}건 기준`} testID="analytics-topics">
    <View style={styles.bars}>{topicRows.map(t => <View key={t.key} style={styles.barRow}>
      <Text style={[styles.barLabel, { width: 104 }]} numberOfLines={1}>{t.label}</Text>
      <HudBar ratio={topicMax ? t.count / topicMax : 0} color={t.key === 'none' ? HUD.line : HUD.on} />
      <Num width={44} value={formatInt(t.count)} unit="건" />
      <Num width={58} value={formatPercent(t.ratio)} style={styles.numMuted} />
    </View>)}</View>
    <Text style={styles.caption}>{"주제를 고르지 않았거나 확인할 수 없는 일기는 다른 주제로 추정하지 않고 '주제 정보 없음'으로 세요."}</Text>
  </HudSection>;

  const expressionTable = result && <HudSection compact={narrow} index="05" code="EXPRESSION STATISTICS" title="감정 관련 표현 통계" testID="analytics-expressions"
    sub="일기에 적힌 표현이 나온 횟수예요. 실제로 느낀 감정의 양을 뜻하지 않아요. 줄을 누르면 근거 일기를 볼 수 있어요."
    collapsible open={panels.expressions} onToggle={() => togglePanel('expressions')} toggleTestID="analytics-expressions-toggle">
    <View>
      {tableWide && <View style={styles.tableHead}>
        <Text style={[styles.th, styles.colLabel]}>표현 범주</Text>
        <Text style={[styles.th, styles.thNum, styles.colNum]}>사용 횟수</Text>
        <Text style={[styles.th, styles.thNum, styles.colNum]}>포함 일기</Text>
        <Text style={[styles.th, styles.thNum, styles.colNum]}>포함 비율</Text>
        <Text style={[styles.th, styles.thNum, styles.colNum]}>1,000어절당</Text>
        <View style={styles.colChevron} />
      </View>}
      {result.expressions.map(e => <View key={e.category}>
        <TableRowButton testID={`analytics-expression-${e.category}`} disabled={e.count === 0} expanded={openExpression === e.category}
          label={`${e.label} 관련 표현 ${e.count}회, 포함 일기 ${e.diary_count}건, 포함 비율 ${formatPercent(e.diary_ratio)}`}
          onPress={() => setOpenExpression(cur => (cur === e.category ? null : e.category))}>
          {tableWide ? <>
            <View style={[styles.colLabel, styles.labelCell]}><View style={[styles.indicator, { backgroundColor: CATEGORY_COLORS[e.category].dark }]} />
              <Text style={styles.td} numberOfLines={1}>{e.label} 관련</Text></View>
            <Num style={styles.colNum} value={formatInt(e.count)} unit="회" />
            <Num style={styles.colNum} value={formatInt(e.diary_count)} unit="건" />
            <Num style={styles.colNum} value={formatPercent(e.diary_ratio)} />
            <Num style={styles.colNum} value={formatPer1000(e.per_1000_words)} />
            <View style={styles.colChevron}>{e.count > 0 && <Text style={styles.rowArrow}>{openExpression === e.category ? '−' : '+'}</Text>}</View>
          </> : <View style={styles.stackRow}>
            <View style={styles.stackTop}>
              <View style={[styles.labelCell, { flex: 1, minWidth: 0 }]}><View style={[styles.indicator, { backgroundColor: CATEGORY_COLORS[e.category].dark }]} />
                <Text style={styles.td} numberOfLines={1}>{e.label} 관련</Text></View>
              <Num value={formatInt(e.count)} unit="회" />
              {e.count > 0 && <Text style={styles.rowArrow}>{openExpression === e.category ? '−' : '+'}</Text>}
            </View>
            <Text style={styles.stackMeta}>포함 일기 {formatInt(e.diary_count)}건 · 포함 비율 {formatPercent(e.diary_ratio)} · 1,000어절당 {formatPer1000(e.per_1000_words)}</Text>
          </View>}
        </TableRowButton>
        <Collapse open={openExpression === e.category}>
          <View testID={`analytics-evidence-${e.category}`} style={styles.evidenceWrap}>
            <Text style={styles.evidenceHead}>{e.label} 관련 표현 — 총 {formatInt(e.count)}회 · 많이 나온 표현: {e.terms.slice(0, 5).map(t => `${t.term} ${t.count}회`).join(', ')}</Text>
            {evidence(e.diaries)}
          </View>
        </Collapse>
      </View>)}
    </View>
    <Text style={styles.caption}>{'포함 비율 = 표현이 나온 일기 수 ÷ 전체 일기 수. 한 일기에 여러 범주가 함께 나올 수 있어 합계가 100%가 아닐 수 있어요. 부정문("우울하지 않았다")이나 남의 말 인용도 표현 출현으로 세요.'}</Text>
  </HudSection>;

  const pairs = result && <HudSection compact={narrow} index="06" code="RELATED EXPRESSIONS" title="함께 등장한 표현" testID="analytics-cooccurrence"
    sub="자주 사용한 단어와 감정 관련 표현이 같은 일기에 함께 나온 일기 수(한 일기는 1건)"
    collapsible open={panels.pairs} onToggle={() => togglePanel('pairs')} toggleTestID="analytics-cooccurrence-toggle">
    {result.cooccurrences.length === 0 ? <Text style={styles.empty}>함께 등장한 단어와 감정 관련 표현이 없어요.</Text> : <View>
      <View style={styles.tableHead}>
        <Text style={[styles.th, styles.pairWordCol]}>단어</Text>
        <Text style={[styles.th, { flex: 1 }]}>감정 관련 표현</Text>
        <Text style={[styles.th, styles.thNum, { width: 96 }]}>함께 나온 일기</Text>
        <View style={styles.colChevron} />
      </View>
      {result.cooccurrences.map((pair, i) => <View key={`${pair.word}-${pair.category}`}>
        <TableRowButton expanded={openPair === i} disabled={false} label={cooccurrenceSentence(pair)} onPress={() => setOpenPair(cur => (cur === i ? null : i))}>
          <Text style={[styles.td, styles.pairWordCol]} numberOfLines={1}>{`'${pair.word}'`}</Text>
          <View style={[styles.labelCell, { flex: 1, minWidth: 0 }]}>
            <View style={[styles.indicator, { backgroundColor: CATEGORY_COLORS[pair.category].dark }]} />
            <Text style={styles.td} numberOfLines={1}>{pair.label} 관련 표현</Text>
          </View>
          <Num width={96} value={formatInt(pair.diary_count)} unit="건" />
          <View style={styles.colChevron}><Text style={styles.rowArrow}>{openPair === i ? '−' : '+'}</Text></View>
        </TableRowButton>
        <Collapse open={openPair === i}>
          <View style={styles.evidenceWrap}>
            <Text style={styles.evidenceHead}>{cooccurrenceSentence(pair)}</Text>
            {evidence(pair.diary_ids.map(id => ({ id, date: result.expressions.flatMap(e => e.diaries).find(d => d.id === id)?.date ?? '' })))}
          </View>
        </Collapse>
      </View>)}
    </View>}
    <Text style={styles.caption}>함께 나온 횟수일 뿐, 두 표현 사이의 원인이나 관계를 뜻하지 않아요.</Text>
  </HudSection>;

  const summary = result && <HudSection compact={narrow} index="07" code="REPORT SUMMARY" title="분석 요약" sub="미리 정한 문장에 계산된 숫자만 넣었어요(AI 해석 없음)." testID="analytics-sentences">
    <View style={styles.bullets}>
      {reportSentences(result).map(line => <View key={line} style={styles.bullet}>
        <View style={styles.bulletMark} />
        <Emphasized style={styles.bulletText} text={line} />
      </View>)}
    </View>
  </HudSection>;

  const basis = result && <HudSection compact={narrow} index="08" code="ANALYSIS CRITERIA" title="분석 기준 및 유의사항" testID="analytics-basis"
    sub={panels.basis ? undefined : '분석 대상·기간·표현 사전 등 계산 기준이에요. 눌러서 펼쳐 보세요. PDF 에는 항상 모두 들어가요.'}
    collapsible open={panels.basis} onToggle={() => togglePanel('basis')} toggleTestID="analytics-basis-toggle">
    <View style={[styles.basisGrid, desktop && styles.basisGridWide]}>
      {basisLines(result).map(b => <View key={b.title} style={[styles.basisRow, desktop && styles.basisRowWide]}>
        <Text style={styles.basisTitle}>{b.title}</Text>
        <Text style={styles.basisBody}>{b.body}</Text>
      </View>)}
    </View>
    <Text style={styles.caption}>표현 사전: {result.basis.dictionary.map(d => `${d.label}(${d.terms.join('·')})`).join(' / ')}</Text>
  </HudSection>;

  // 상단 바(뒤로 가기·PDF 저장)는 스크롤 영역 안의 고정 머리로 둬서, 스크롤바 폭과 관계없이 본문과 좌우 끝이 맞는다.
  // 스크롤 영역은 하단 HUD 위에서 끝나므로 내용·스크롤바가 하단 프레임에 가리지 않는다.
  return <View style={[styles.screen, { paddingTop: insets.top }]}>
    <ScrollView style={{ flex: 1, marginBottom: footerHeight, marginRight: WEB_SCROLL_MARGIN }} keyboardShouldPersistTaps="handled"
      stickyHeaderIndices={[0]} contentContainerStyle={[styles.scroll, { paddingHorizontal: pad }]}>
      <View style={styles.topbarWrap}>
        <View style={[styles.topbar, styles.frameWidth]}>
          <Pressable accessibilityRole="button" accessibilityLabel="이전 화면으로" onPress={onBack} hitSlop={10}
            style={({ pressed }) => [styles.back, { opacity: pressed ? 0.6 : 1 }]}>
            <Text style={styles.backText}>‹ 뒤로</Text>
          </Pressable>
          <View style={styles.topRight}>
            {(!result || !narrow) && <Text numberOfLines={1} style={styles.telemetry}>STAR2DAY / OBSERVATION LOG</Text>}
            {result && <HudButton testID="analytics-pdf-top" size="sm" label="PDF로 저장" accessibilityLabel="분석 결과를 PDF로 저장"
              icon={color => <DownloadIcon color={color} />} onPress={savePdf} />}
          </View>
        </View>
      </View>
      <View style={[styles.container, styles.frameWidth]} onLayout={e => {
        const next = Math.round(e.nativeEvent.layout.width);
        setMeasured(old => (old === next ? old : next));
      }}>
        <View style={styles.titleBlock}>
          <HudPageTitle width={inner} scale={titleScale} title="RECORD ANALYSIS" label="나의 기록 분석" />
          <Text style={styles.intro}>고른 기간의 일기에서 셀 수 있는 사실(횟수·비율)만 정리해요. 감정이나 성격을 판단하지 않아요.</Text>
        </View>

        {!result ? <View style={styles.stage}>
          <View style={styles.stagePanel}>
            {periodPanel(false)}
            {statusBlock}
          </View>
        </View> : <>
          {periodPanel(true)}
          {statusBlock}
          <View testID="analytics-result" style={[styles.result, busy && { opacity: 0.45 }]}>
            <View style={styles.resultHead}>
              <Text style={styles.code}>ANALYSIS RESULT</Text>
              <Text testID="analytics-result-period" style={styles.resultPeriod}>{formatPeriod(result.period.start, result.period.end)} · {formatInt(result.period.days)}일</Text>
              {busy && <View style={styles.inlineLoading} accessibilityLiveRegion="polite"><ActivityIndicator size="small" color={HUD.on} /><Text style={styles.loadingText}>기록을 분석하는 중이에요…</Text></View>}
            </View>
            {!!pdfNotice && <Notice>{pdfNotice}</Notice>}

            {empty ? <HudSection compact={narrow} index="01" code="RECORD OVERVIEW" title="기록 요약" testID="analytics-empty">
              <Text style={styles.emptyBig}>이 기간에는 작성한 일기가 없어요.</Text>
              <Text style={styles.empty}>다른 기간을 선택해 보세요. 일기가 없는 기간은 통계와 그래프를 만들지 않아요.</Text>
            </HudSection> : <>
              {overview}
              {trend}
              <View style={[styles.cols, !twoCol && { flexDirection: 'column' }]}>
                <View style={twoCol ? styles.col : undefined}>{keywords}</View>
                <View style={twoCol ? styles.col : undefined}>{topics}</View>
              </View>
              {expressionTable}
              {pairs}
              {summary}
            </>}
            {basis}
          </View>
        </>}
      </View>
    </ScrollView>

    <HudFooter width={avail} label="RECORD ANALYSIS" />
  </View>;
}

function chunk<T>(items: T[], size: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < items.length; i += size) out.push(items.slice(i, i + size));
  return out;
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: HUD.bg },
  topbarWrap: { alignSelf: 'stretch', alignItems: 'center', backgroundColor: HUD.bg, zIndex: 5 },
  frameWidth: { width: '100%', maxWidth: MAX_WIDTH },
  topbar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12, minHeight: 52, borderBottomWidth: 1, borderBottomColor: '#55565E' },
  back: { minHeight: 44, justifyContent: 'center', paddingHorizontal: 6 },
  backText: { color: '#EEEEEE', fontFamily: DesignFonts.regular, fontSize: 16 },
  topRight: { flexDirection: 'row', alignItems: 'center', gap: 14, flexShrink: 1, minWidth: 0 },
  telemetry: { color: '#999BA5', fontSize: 12, letterSpacing: 1.2, flexShrink: 1 },
  scroll: { flexGrow: 1, paddingBottom: 28 },
  container: { flexGrow: 1, gap: 22, marginTop: 18, alignSelf: 'center' },
  titleBlock: { gap: 12 },
  intro: { color: HUD.ink2, fontSize: 14, lineHeight: 22, paddingHorizontal: 4 },
  stage: { flexGrow: 1, justifyContent: 'center', alignItems: 'center', paddingVertical: 12 },
  stagePanel: { width: '100%', maxWidth: 680, gap: 16 },
  period: { gap: 16 },
  periodFull: { padding: 24 },
  periodCompact: { paddingHorizontal: 20, paddingVertical: 16, gap: 12 },
  periodHead: { gap: 4 },
  periodTitle: { color: HUD.ink, fontFamily: DesignFonts.bold, fontSize: 22, lineHeight: 30 },
  periodRow: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'flex-end', gap: 16 },
  periodStack: { gap: 16 },
  presets: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  readouts: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  readout: { flexGrow: 1, flexBasis: 140, minWidth: 0, gap: 6 },
  readoutDays: { flexBasis: 96 },
  readoutLabel: { color: HUD.ink2, fontSize: 12, lineHeight: 16 },
  readoutValue: { fontSize: 15, textAlign: 'left' },
  valueBox: { height: 44, justifyContent: 'center', paddingHorizontal: 12, borderWidth: 1, borderColor: HUD.line, backgroundColor: HUD.card },
  code: { color: HUD.ink2, fontFamily: DesignFonts.regular, fontSize: 12, lineHeight: 16, letterSpacing: 1.6 },
  sub: { color: HUD.ink2, fontSize: 13, lineHeight: 20, marginTop: 2 },
  notice: { flexDirection: 'row', alignItems: 'flex-start', gap: 10 },
  noticeMark: { width: 20, height: 20, borderWidth: 1, borderColor: HUD.line, alignItems: 'center', justifyContent: 'center', marginTop: 1 },
  noticeMarkAlert: { borderColor: HUD.lineStrong, backgroundColor: HUD.lineStrong },
  noticeMarkText: { color: HUD.ink2, fontFamily: DesignFonts.bold, fontSize: 11, lineHeight: 14 },
  noticeText: { flex: 1, color: HUD.ink, fontSize: 13, lineHeight: 21 },
  loading: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 10, paddingVertical: 8 },
  inlineLoading: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  loadingText: { color: HUD.ink2, fontSize: 13 },
  errorBox: { gap: 10, padding: 16, borderWidth: 1, borderColor: HUD.line, backgroundColor: HUD.panel },
  result: { gap: 20 },
  resultHead: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', columnGap: 14, rowGap: 4, paddingHorizontal: 2 },
  resultPeriod: { color: HUD.ink, fontFamily: DesignFonts.bold, fontSize: 16, lineHeight: 22 },
  statRow: { flexDirection: 'row', alignItems: 'stretch' },
  caption: { color: HUD.ink2, fontSize: 12, lineHeight: 19 },
  sentence: { borderLeftWidth: 2, borderLeftColor: HUD.lineStrong, backgroundColor: HUD.card, paddingVertical: 12, paddingHorizontal: 14 },
  sentenceText: { color: HUD.ink, fontSize: 14, lineHeight: 23 },
  strong: { color: HUD.ink, fontFamily: DesignFonts.bold },
  segment: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, maxWidth: '100%' },
  trendBar: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 12 },
  legend: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, maxWidth: '100%', flexShrink: 1 },
  trendFoot: { alignItems: 'flex-end' },
  cols: { flexDirection: 'row', alignItems: 'stretch', gap: 20 },
  col: { flex: 1, minWidth: 0 },
  bars: { gap: 4 },
  barRow: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 36 },
  barLabel: { width: 88, color: HUD.ink, fontSize: 14, lineHeight: 20 },
  num: { color: HUD.ink, fontFamily: DesignFonts.regular, fontSize: 14, lineHeight: 20, textAlign: 'right' },
  numUnit: { color: HUD.ink2, fontSize: 12 },
  numMuted: { color: HUD.ink2 },
  textButton: { minHeight: 30, justifyContent: 'center', paddingHorizontal: 8, borderWidth: 1, borderColor: 'transparent' },
  textButtonText: { color: HUD.ink2, fontSize: 12, lineHeight: 16, textDecorationLine: 'underline' },
  hiddenBox: { gap: 8 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  tableHead: { flexDirection: 'row', alignItems: 'center', minHeight: 36, borderBottomWidth: 1, borderBottomColor: HUD.line, paddingHorizontal: 8, gap: 8 },
  th: { color: HUD.ink2, fontSize: 12, lineHeight: 16 },
  thNum: { textAlign: 'right' },
  tr: { flexDirection: 'row', alignItems: 'center', minHeight: 46, borderBottomWidth: 1, borderBottomColor: '#3A3B41', paddingHorizontal: 8, gap: 8 },
  trPlain: { flexDirection: 'row', alignItems: 'center', minHeight: 36, borderBottomWidth: 1, borderBottomColor: '#3A3B41', paddingHorizontal: 8, gap: 8 },
  colLabel: { flex: 1.4, minWidth: 0 },
  colNum: { flex: 1, minWidth: 0 },
  colChevron: { width: 20, alignItems: 'center' },
  rowArrow: { color: HUD.ink2, fontFamily: DesignFonts.regular, fontSize: 16, lineHeight: 20 },
  labelCell: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  indicator: { width: 10, height: 10 },
  td: { color: HUD.ink, fontSize: 14, lineHeight: 20, flexShrink: 1 },
  stackRow: { flex: 1, gap: 4, paddingVertical: 8 },
  stackTop: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  stackMeta: { color: HUD.ink2, fontSize: 12, lineHeight: 18, paddingLeft: 20 },
  pairWordCol: { width: 120 },
  evidenceWrap: { backgroundColor: HUD.card, borderLeftWidth: 2, borderLeftColor: HUD.lineStrong, paddingVertical: 10, paddingHorizontal: 12, marginVertical: 8, gap: 6 },
  evidenceHead: { color: HUD.ink2, fontSize: 13, lineHeight: 20 },
  evidence: { gap: 2 },
  evidenceRow: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 40, paddingHorizontal: 8 },
  evidenceDate: { color: HUD.ink2, fontFamily: DesignFonts.regular, fontSize: 13, width: 96, flexShrink: 0 },
  evidenceTitle: { flex: 1, minWidth: 0, color: HUD.ink, fontSize: 14 },
  evidenceArrow: { color: HUD.ink2, fontSize: 18 },
  bullets: { gap: 12 },
  bullet: { flexDirection: 'row', gap: 12, alignItems: 'flex-start' },
  bulletMark: { width: 6, height: 6, backgroundColor: HUD.lineStrong, marginTop: 9 },
  bulletText: { flex: 1, color: HUD.ink2, fontSize: 14, lineHeight: 24 },
  basisGrid: { gap: 14 },
  basisGridWide: { flexDirection: 'row', flexWrap: 'wrap', columnGap: 28, rowGap: 16 },
  basisRow: { gap: 4 },
  basisRowWide: { width: '47%', flexGrow: 1 },
  basisTitle: { color: HUD.ink, fontSize: 14, lineHeight: 20, fontFamily: DesignFonts.bold },
  basisBody: { color: HUD.ink2, fontSize: 13, lineHeight: 21 },
  empty: { color: HUD.ink2, fontSize: 14, lineHeight: 22, paddingVertical: 8 },
  emptyBig: { color: HUD.ink, fontSize: 16, lineHeight: 24 },
});
