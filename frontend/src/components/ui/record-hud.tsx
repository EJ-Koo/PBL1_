// [2026-12-02] 나의 기록 분석 화면 전용 HUD 부품. 퀘스트 창(각진 패널·카드)과 OUR SPACE 상단 프레임(사선 무늬)을 따른
// 모노톤 디자인이다. 이 화면에서만 쓰므로 다른 화면의 디자인에는 영향이 없다.
// 색은 ui-themed 부품을 거쳐 그려서, 사용자가 상점에서 고른 UI 테마(파랑)도 다른 화면과 똑같이 따른다.
import { useEffect, useState, type ReactNode } from 'react';
import { Animated, Easing, Platform, StyleSheet, type LayoutChangeEvent, type StyleProp, type ViewStyle } from 'react-native';
import Svg from 'react-native-svg';

import { Text } from '@/components/app-text';
import { UIThemePath as Path, UIThemePressable as Pressable, UIThemeView as View } from '@/components/ui-themed';
import { DesignFonts } from '@/constants/ui-design';

import { BottomNavFrame } from './design-decoration';
import { GroupHeaderFrame } from './group-decoration';
import { getBottomNavLayout } from '@/lib/responsive-layout';

export const HUD = {
  bg: '#000000',
  panel: '#202124',
  card: '#292A2E',
  line: '#606168',
  lineStrong: '#D9D9D9',
  ink: '#F2F2F2',
  ink2: '#A6A6AD',
  off: '#555555',
  on: '#D9D9D9',
  onHover: '#E9E9EB',
  onInk: '#151515',
  hover: '#2C2D32',
  track: '#33343A',
  grid: 'rgba(242,242,242,0.08)',
} as const;

type Cuts = readonly [topLeft: number, topRight: number, bottomRight: number, bottomLeft: number];

/** 네 모서리를 45도로 잘라낸 외곽선(선 두께의 절반만큼 안쪽으로 그려 잘리지 않게 한다). */
function cutPath(w: number, h: number, [tl, tr, br, bl]: Cuts, i: number) {
  return `M${i + tl} ${i}H${w - i - tr}L${w - i} ${i + tr}V${h - i - br}L${w - i - br} ${h - i}H${i + bl}L${i} ${h - i - bl}V${i + tl}Z`;
}

function useSize() {
  const [size, setSize] = useState({ w: 0, h: 0 });
  const onLayout = (e: LayoutChangeEvent) => {
    const { width, height } = e.nativeEvent.layout;
    setSize(old => (old.w === width && old.h === height ? old : { w: width, h: height }));
  };
  return [size, onLayout] as const;
}

/** 부모를 꽉 채우는 각진 배경·외곽선. accent: 왼쪽 위 밝은 꺾쇠, ticks: 모서리 눈금, hatch: 오른쪽 아래 사선 무늬. */
export function HudFrame({ cuts = [14, 0, 14, 0], fill = HUD.panel, stroke = HUD.line, strokeWidth = 1, accent = false, ticks = false, hatch = false }: {
  cuts?: Cuts; fill?: string; stroke?: string; strokeWidth?: number; accent?: boolean; ticks?: boolean; hatch?: boolean;
}) {
  const [{ w, h }, onLayout] = useSize();
  const [tl, , br] = cuts;
  return <View pointerEvents="none" style={StyleSheet.absoluteFill} onLayout={onLayout}>
    {w > 0 && h > 0 && <Svg width={w} height={h} viewBox={`0 0 ${w} ${h}`} aria-hidden>
      <Path d={cutPath(w, h, cuts, strokeWidth / 2)} fill={fill} stroke={stroke} strokeWidth={strokeWidth} />
      {accent && tl > 0 && <Path d={`M1 ${tl + 22}V${tl + 1}L${tl + 1} 1H${tl + 44}`} fill="none" stroke={HUD.lineStrong} strokeWidth={2} />}
      {ticks && <Path d={`M${w - 11} 1H${w - 1}V11 M1 ${h - 11}V${h - 1}H11`} fill="none" stroke={HUD.lineStrong} strokeWidth={1.5} />}
      {hatch && w > 140 && <Path d={Array.from({ length: 6 }, (_, k) => `M${w - br - 70 + k * 9} ${h - 5}l6 -6`).join(' ')}
        stroke={HUD.line} strokeWidth={1} />}
    </Svg>}
  </View>;
}

/** 짧은 페이드·슬라이드로 열고 닫는다. 열면 바로 그리고, 닫을 때는 애니메이션이 끝난 뒤 내용을 뺀다.
 * (상태는 애니메이션 완료 콜백에서만 바꾼다: 렌더 중·effect 안에서 바로 바꾸지 않는다) */
export function Collapse({ open, children }: { open: boolean; children: ReactNode }) {
  const [settledOpen, setSettledOpen] = useState(open);
  const [progress] = useState(() => new Animated.Value(open ? 1 : 0));
  const [lift] = useState(() => progress.interpolate({ inputRange: [0, 1], outputRange: [-6, 0] }));
  useEffect(() => {
    const animation = Animated.timing(progress, {
      toValue: open ? 1 : 0, duration: open ? 180 : 130, easing: Easing.out(Easing.cubic), useNativeDriver: Platform.OS !== 'web',
    });
    animation.start(({ finished }) => { if (finished) setSettledOpen(open); });
    return () => animation.stop();
  }, [open, progress]);
  if (!open && !settledOpen) return null;
  return <Animated.View style={{ opacity: progress, transform: [{ translateY: lift }] }}>
    {children}
  </Animated.View>;
}

type ButtonTone = 'primary' | 'default';

/** 퀘스트 버튼과 같은 각진 HUD 버튼.
 * - 하나만 고르는 버튼(radio)·주 버튼(primary): 선택되면 밝은 회색 바탕 + 검은 글씨.
 * - 켜고 끄는 범례(checkbox): 켜지면 밝은 테두리 + 흰 글씨 + 진한 색 표식, 꺼지면 회색 테두리 + 흐린 표식(여러 개가 켜져도 무겁지 않게). */
export function HudButton({ label, onPress, tone = 'default', selected = false, disabled = false, role = 'button', icon, size = 'md', testID,
  accessibilityLabel, style, swatch }: {
  label: string; onPress: () => void; tone?: ButtonTone; selected?: boolean; disabled?: boolean;
  role?: 'button' | 'radio' | 'checkbox'; icon?: (color: string) => ReactNode; size?: 'sm' | 'md' | 'lg'; testID?: string;
  accessibilityLabel?: string; style?: StyleProp<ViewStyle>; swatch?: string;
}) {
  const [hover, setHover] = useState(false);
  const checkable = role === 'radio' || role === 'checkbox';
  const toggle = role === 'checkbox';
  const solid = tone === 'primary' || (selected && !toggle);
  const frameFill = disabled ? HUD.panel : solid ? (hover ? HUD.onHover : HUD.on) : hover ? HUD.hover : HUD.panel;
  const stroke = disabled ? HUD.off : solid || (toggle && selected) ? HUD.on : hover ? HUD.ink2 : toggle ? HUD.off : HUD.line;
  const color = disabled ? HUD.off : solid ? HUD.onInk : toggle && !selected ? HUD.ink2 : HUD.ink;
  const cut = size === 'lg' ? 12 : size === 'md' ? 9 : 7;
  return <Pressable testID={testID} accessibilityRole={role} accessibilityLabel={accessibilityLabel}
    aria-checked={checkable ? selected : undefined}
    accessibilityState={checkable ? { checked: selected, disabled } : { disabled }}
    disabled={disabled} onPress={onPress} onHoverIn={() => setHover(true)} onHoverOut={() => setHover(false)}
    style={({ pressed }) => [styles.button, size === 'lg' ? styles.buttonLg : size === 'md' ? styles.buttonMd : styles.buttonSm,
      { opacity: pressed && !disabled ? 0.8 : 1 }, style]}>
    <HudFrame cuts={[cut, 0, cut, 0]} fill={frameFill} stroke={stroke} />
    {!!swatch && <View style={[styles.swatch, { backgroundColor: swatch, opacity: selected ? 1 : 0.3 }]} />}
    {/* 웹에서 svg 는 절대 위치 배경(HudFrame) 아래에 그려지므로 View 로 감싸 위에 올린다. */}
    {!!icon && <View>{icon(color)}</View>}
    <Text numberOfLines={1} style={[styles.buttonText, size === 'lg' && styles.buttonTextLg, size === 'sm' && styles.buttonTextSm,
      toggle && !selected && styles.buttonTextOff, { color }]}>{label}</Text>
  </Pressable>;
}

export function DownloadIcon({ color, size = 16 }: { color: string; size?: number }) {
  return <Svg width={size} height={size} viewBox="0 0 16 16" pointerEvents="none" aria-hidden>
    <Path d="M8 1.5V10 M4.4 6.6L8 10.2L11.6 6.6 M2.2 11.2V14H13.8V11.2" fill="none" stroke={color} strokeWidth={1.7} />
  </Svg>;
}

export function Chevron({ open, color = HUD.ink2 }: { open: boolean; color?: string }) {
  return <Svg width={14} height={14} viewBox="0 0 14 14" pointerEvents="none" aria-hidden>
    <Path d={open ? 'M2.5 9L7 4.5L11.5 9' : 'M2.5 5L7 9.5L11.5 5'} fill="none" stroke={color} strokeWidth={1.6} />
  </Svg>;
}

/** 패널 머리 아래 구분선(퀘스트 창 머리 구분선처럼 오른쪽 끝에 짧은 사선 무늬). */
export function HudDivider() {
  return <View style={styles.divider} pointerEvents="none">
    <View style={styles.dividerLine} />
    <Svg width={58} height={8} viewBox="0 0 58 8" aria-hidden>
      <Path d={Array.from({ length: 6 }, (_, k) => `M${2 + k * 9.5} 7.5l6 -7`).join(' ')} stroke={HUD.line} strokeWidth={1} />
    </Svg>
  </View>;
}

/** 번호가 붙은 분석 패널. collapsible 이면 머리를 눌러 접고 펼친다. */
export function HudSection({ index, code, title, sub, right, children, testID, collapsible = false, open = true, onToggle, toggleTestID, compact = false, style }: {
  index: string; code: string; title: string; sub?: string; right?: ReactNode; children: ReactNode; testID?: string;
  collapsible?: boolean; open?: boolean; onToggle?: () => void; toggleTestID?: string; compact?: boolean; style?: StyleProp<ViewStyle>;
}) {
  const [hover, setHover] = useState(false);
  const head = <View style={styles.sectionHeadText}>
    <Text style={styles.sectionCode}>{index} / {code}</Text>
    <Text accessibilityRole="header" style={styles.sectionTitle}>{title}</Text>
    {!!sub && <Text style={styles.sectionSub}>{sub}</Text>}
  </View>;
  return <View testID={testID} style={[styles.section, compact && styles.sectionCompact, style]}>
    <HudFrame cuts={[16, 0, 16, 0]} accent hatch />
    {collapsible
      ? <Pressable testID={toggleTestID} accessibilityRole="button" aria-expanded={open} accessibilityState={{ expanded: open }}
        accessibilityHint={open ? '눌러서 접기' : '눌러서 펼치기'} onPress={onToggle}
        onHoverIn={() => setHover(true)} onHoverOut={() => setHover(false)}
        style={({ pressed }) => [styles.sectionHead, { opacity: pressed ? 0.75 : 1 }]}>
        {head}
        <View style={[styles.toggle, compact && styles.toggleIcon, hover && { borderColor: HUD.ink2, backgroundColor: HUD.hover }]}>
          {!compact && <Text style={styles.toggleText}>{open ? '접기' : '펼치기'}</Text>}
          <Chevron open={open} color={hover ? HUD.ink : HUD.ink2} />
        </View>
      </Pressable>
      : <View style={styles.sectionHead}>{head}{right}</View>}
    <Collapse open={!collapsible || open}>
      <View style={styles.sectionBody}>
        <HudDivider />
        {children}
      </View>
    </Collapse>
  </View>;
}

/** 기록 요약 카드: 항목명(작게) · 숫자(크게, SF 숫자 글꼴) · 단위. */
export function HudStat({ label, value, unit, note, large = true }: { label: string; value: string; unit: string; note?: string; large?: boolean }) {
  return <View style={styles.stat} accessible accessibilityLabel={`${label} ${value}${unit}${note ? `, ${note}` : ''}`}>
    <HudFrame cuts={[10, 0, 10, 0]} fill={HUD.card} ticks />
    <Text style={styles.statLabel}>{label}</Text>
    <Text style={[styles.statValue, !large && styles.statValueSmall]}>{value}<Text style={styles.statUnit}> {unit}</Text></Text>
    {!!note && <Text style={styles.statNote}>{note}</Text>}
  </View>;
}

/** 직사각형 가로 막대(둥근 끝 없음). */
export function HudBar({ ratio, color = HUD.on }: { ratio: number; color?: string }) {
  const pct = Math.max(ratio > 0 ? 2 : 0, Math.min(1, ratio) * 100);
  return <View style={styles.track}><View style={[styles.fill, { width: `${pct}%`, backgroundColor: color }]} /></View>;
}

/** OUR SPACE 와 같은 상단 타이틀 프레임. 영문 타이틀은 프레임 안, 한글 페이지명은 오른쪽 아래 홈에 둔다. */
export function HudPageTitle({ width, scale, title, label }: { width: number; scale: number; title: string; label: string }) {
  // 오른쪽 위 사선 무늬(폭 약 153)를 가리지 않는 폭 안에서 한 줄로 들어가게 글자 크기를 정한다(Orbitron 대문자 ≈ 0.8em).
  const room = width - 181 * scale;
  const fontSize = Math.max(15, Math.min(28 * scale, room / (title.length * 0.8)));
  return <View accessible accessibilityRole="header" accessibilityLabel={`${label} (${title})`} style={{ width, height: 63 * scale }}>
    <GroupHeaderFrame scale={scale} width={width} />
    <Text numberOfLines={1} style={[styles.pageTitle, { left: 18 * scale, top: (63 * scale - fontSize * 1.3) / 2 - 2 * scale, maxWidth: room, fontSize, lineHeight: fontSize * 1.3 }]}>{title}</Text>
    <Text numberOfLines={1} style={[styles.pageLabel, { right: 12 * scale, top: 40 * scale, fontSize: Math.max(13, 13 * scale), lineHeight: Math.max(18, 18 * scale) }]}>{label}</Text>
  </View>;
}

/** 우주 화면 하단 HUD 프레임(가운데 내비게이션 버튼 없이 선·사선 띠만). 화면 맨 아래에 고정하고 내용은 그 위까지만 스크롤한다. */
export function HudFooter({ width, label }: { width: number; label: string }) {
  const layout = getBottomNavLayout(width, 0.72);
  if (layout.scale === 0) return null;
  const labelTop = layout.artworkTop + 66.5 * layout.scale;
  // 양쪽 사선 띠 사이(뷰박스 160~617) 빈칸에 들어갈 때만 글씨를 둔다(좁은 화면에서는 띠와 겹치므로 생략).
  const room = 457 * layout.scale;
  const fits = room >= label.length * 11 + 24;
  return <View pointerEvents="none" style={[styles.footer, { height: layout.height }]} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
    <BottomNavFrame layout={{ ...layout, items: [] }} />
    {fits && <Text numberOfLines={1} style={[styles.footerText, { top: labelTop - 9 }]}>{label}</Text>}
  </View>;
}

export function hudFooterHeight(width: number) {
  return getBottomNavLayout(width, 0.72).height;
}

const styles = StyleSheet.create({
  button: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, minWidth: 0 },
  buttonSm: { minHeight: 36, paddingHorizontal: 12 },
  buttonMd: { minHeight: 44, paddingHorizontal: 16 },
  buttonLg: { minHeight: 52, paddingHorizontal: 24 },
  buttonText: { fontFamily: DesignFonts.bold, fontSize: 14, lineHeight: 20, textAlign: 'center', flexShrink: 1 },
  buttonTextLg: { fontSize: 16, lineHeight: 22, letterSpacing: 0.5 },
  buttonTextSm: { fontSize: 13, lineHeight: 18 },
  buttonTextOff: { textDecorationLine: 'line-through' },
  swatch: { width: 10, height: 10 },
  divider: { flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 4 },
  dividerLine: { flex: 1, height: 1, backgroundColor: HUD.line },
  section: { padding: 22, gap: 14 },
  sectionCompact: { padding: 16 },
  sectionHead: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'flex-start', justifyContent: 'space-between', gap: 12 },
  sectionHeadText: { flexGrow: 1, flexShrink: 1, flexBasis: 220, minWidth: 0, gap: 4 },
  sectionCode: { color: HUD.ink2, fontFamily: DesignFonts.regular, fontSize: 12, lineHeight: 16, letterSpacing: 1.2 },
  sectionTitle: { color: HUD.ink, fontFamily: DesignFonts.bold, fontSize: 19, lineHeight: 26 },
  sectionSub: { color: HUD.ink2, fontSize: 13, lineHeight: 20, marginTop: 2 },
  sectionBody: { gap: 14 },
  toggle: { flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 36, paddingHorizontal: 12, borderWidth: 1, borderColor: HUD.line, alignSelf: 'center' },
  toggleText: { color: HUD.ink2, fontSize: 13, lineHeight: 18 },
  toggleIcon: { width: 40, minHeight: 40, paddingHorizontal: 0, justifyContent: 'center' },
  stat: { flex: 1, minWidth: 0, paddingHorizontal: 18, paddingVertical: 16, gap: 6 },
  statLabel: { color: HUD.ink2, fontSize: 13, lineHeight: 18 },
  statValue: { color: HUD.ink, fontFamily: DesignFonts.bold, fontSize: 34, lineHeight: 44 },
  statValueSmall: { fontSize: 26, lineHeight: 34 },
  statUnit: { color: HUD.ink2, fontSize: 14, fontFamily: DesignFonts.regular },
  statNote: { color: HUD.ink2, fontSize: 12, lineHeight: 18 },
  track: { flex: 1, height: 10, backgroundColor: HUD.track, overflow: 'hidden' },
  fill: { height: '100%' },
  pageTitle: { position: 'absolute', color: HUD.ink, fontFamily: DesignFonts.bold, includeFontPadding: false },
  pageLabel: { position: 'absolute', color: '#C1C1C1', fontFamily: DesignFonts.bold },
  footer: { position: 'absolute', left: 0, right: 0, bottom: 0, backgroundColor: HUD.bg },
  footerText: { position: 'absolute', left: 0, right: 0, textAlign: 'center', color: HUD.ink2, fontFamily: DesignFonts.regular, fontSize: 12, lineHeight: 18, letterSpacing: 1.6 },
});
