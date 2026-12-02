import { UIThemePressable as Pressable, UIThemeView as View, UIThemeCircle as Circle } from '@/components/ui-themed';
// [2026-11-30] 나의 기록 분석 — 기간별 감정 관련 표현 변화(꺾은선). 세로축은 한 가지 단위만(사용 횟수 또는 1,000어절당).
// 마우스를 올리거나(웹) 누르면 그 구간의 범주별 값이 이름과 함께 나온다(색만으로 구분하지 않음).
// [2026-12-02] 모노톤 HUD 디자인: 어두운 배경, 얇은 격자, 각진 말풍선. 감정 범주 6색은 그대로.
import { useState } from 'react';
import { Platform, StyleSheet, type LayoutChangeEvent } from 'react-native';
import Svg, { Line, Polyline, Text as SvgText } from 'react-native-svg';

import { Text } from '@/components/app-text';
import { WebFonts } from '@/constants/ui-design';
import {
  axisTicks, bucketLabel, CATEGORY_COLORS, formatInt, formatPer1000, labelEvery, seriesMax, seriesValue,
  type ExpressionCategory, type SeriesBucket, type SeriesMetric, type SeriesUnit,
} from '@/lib/record-analytics';

type Props = {
  buckets: SeriesBucket[];
  unit: SeriesUnit;
  metric: SeriesMetric;
  visible: readonly ExpressionCategory[];
  labels: Record<string, string>;
  height?: number;
};

const INK = { grid: 'rgba(242,242,242,0.08)', axis: '#606168', text: '#A6A6AD', cursor: 'rgba(242,242,242,0.4)', surface: '#202124' } as const;
const PAD = { left: 38, right: 12, top: 12, bottom: 30 };
const AXIS_FONT = Platform.OS === 'web' ? WebFonts.regular : undefined;

export function RecordTrendChart({ buckets, unit, metric, visible, labels, height: HEIGHT = 240 }: Props) {
  const [width, setWidth] = useState(0);
  const [active, setActive] = useState<number | null>(null);
  const onLayout = (e: LayoutChangeEvent) => setWidth(Math.round(e.nativeEvent.layout.width));
  const plotW = Math.max(1, width - PAD.left - PAD.right);
  const plotH = HEIGHT - PAD.top - PAD.bottom;
  const ticks = axisTicks(seriesMax(buckets, visible, metric), metric);
  const yMax = ticks[ticks.length - 1] || 1;
  const n = buckets.length;
  const x = (i: number) => PAD.left + (n <= 1 ? plotW / 2 : (plotW * i) / (n - 1));
  const y = (v: number) => PAD.top + plotH - (plotH * v) / yMax;
  const fmt = (v: number) => (metric === 'count' ? formatInt(v) : formatPer1000(v));
  // 양 끝 x축 글자가 그래프 밖으로 잘리지 않게 가운데 정렬 위치를 안쪽으로만 민다(글자 폭은 11px 기준 어림값).
  const labelX = (i: number, text: string) => { const half = text.length * 3.3 + 2; return Math.min(Math.max(x(i), half), width - half); };
  const every = labelEvery(n, Math.max(2, Math.floor(plotW / (unit === 'week' ? 86 : 52))));
  const column = n <= 1 ? plotW : plotW / (n - 1);
  const activeBucket = active !== null ? buckets[active] : null;
  const tipW = 168;
  const tipLeft = active !== null ? Math.min(Math.max(x(active) - tipW / 2, 0), Math.max(0, width - tipW)) : 0;

  return <View onLayout={onLayout} style={{ height: HEIGHT, width: '100%' }}>
    {width > 0 && <>
      <Svg width={width} height={HEIGHT} accessibilityLabel="기간별 감정 관련 표현 그래프">
        {ticks.map(t => <Line key={`g${t}`} x1={PAD.left} x2={width - PAD.right} y1={y(t)} y2={y(t)} stroke={INK.grid} strokeWidth={1} />)}
        {ticks.map(t => <SvgText key={`t${t}`} x={PAD.left - 6} y={y(t) + 3.5} fontSize={11} fill={INK.text} textAnchor="end" fontFamily={AXIS_FONT}>{fmt(t)}</SvgText>)}
        <Line x1={PAD.left} x2={width - PAD.right} y1={y(0)} y2={y(0)} stroke={INK.axis} strokeWidth={1} />
        {buckets.map((b, i) => (i % every === 0 && (i === n - 1 || n - 1 - i >= every)) || i === n - 1
          ? <SvgText key={`x${b.start}`} x={labelX(i, bucketLabel(b, unit))} y={HEIGHT - PAD.bottom + 16} fontSize={11} fill={INK.text}
              textAnchor="middle" fontFamily={AXIS_FONT}>{bucketLabel(b, unit)}</SvgText>
          : null)}
        {active !== null && <Line x1={x(active)} x2={x(active)} y1={PAD.top} y2={y(0)} stroke={INK.cursor} strokeWidth={1} />}
        {visible.map(c => <Polyline key={c} points={buckets.map((b, i) => `${x(i)},${y(seriesValue(b, c, metric))}`).join(' ')}
          fill="none" stroke={CATEGORY_COLORS[c].dark} strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />)}
        {visible.map(c => buckets.map((b, i) => ((n <= 31 && seriesValue(b, c, metric) > 0) || i === active)
          ? <Circle key={`${c}${i}`} cx={x(i)} cy={y(seriesValue(b, c, metric))} r={i === active ? 4.5 : 3}
              fill={CATEGORY_COLORS[c].dark} stroke={INK.surface} strokeWidth={2} />
          : null))}
      </Svg>
      <View style={[StyleSheet.absoluteFill, { left: PAD.left - column / 2, right: undefined, width: plotW + column, top: PAD.top, height: plotH, flexDirection: 'row' }]}>
        {buckets.map((b, i) => <Pressable key={b.start} accessibilityRole="button"
          accessibilityLabel={`${bucketLabel(b, unit)} ${visible.map(c => `${labels[c] ?? c} ${fmt(seriesValue(b, c, metric))}`).join(', ')}`}
          onHoverIn={() => setActive(i)} onHoverOut={() => setActive(current => (current === i ? null : current))}
          onPress={() => setActive(current => (current === i ? null : i))} style={{ width: column, height: '100%' }} />)}
      </View>
      {activeBucket && <View pointerEvents="none" style={[styles.tip, { left: tipLeft, width: tipW }]}>
        <Text style={styles.tipTitle}>{bucketLabel(activeBucket, unit)}</Text>
        {visible.map(c => <View key={c} style={styles.tipRow}>
          <View style={[styles.swatch, { backgroundColor: CATEGORY_COLORS[c].dark }]} />
          <Text style={styles.tipLabel}>{labels[c] ?? c}</Text>
          <Text style={styles.tipValue}>{fmt(seriesValue(activeBucket, c, metric))}</Text>
        </View>)}
        <Text style={styles.tipFoot}>일기 {formatInt(activeBucket.diaries)}건 · {formatInt(activeBucket.words)}어절</Text>
      </View>}
    </>}
  </View>;
}

const styles = StyleSheet.create({
  tip: { position: 'absolute', top: 0, padding: 10, backgroundColor: 'rgba(21,21,21,0.96)', borderWidth: 1, borderColor: '#606168', gap: 3 },
  tipTitle: { color: '#F2F2F2', fontSize: 12, marginBottom: 2 },
  tipRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  swatch: { width: 8, height: 8 },
  tipLabel: { flex: 1, color: '#A6A6AD', fontSize: 12 },
  tipValue: { color: '#F2F2F2', fontSize: 12 },
  tipFoot: { color: '#A6A6AD', fontSize: 12, marginTop: 3 },
});
