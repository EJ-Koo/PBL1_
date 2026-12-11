import { MotionLayer } from '@/components/ui/motion';
import { UIThemeTouchableOpacity as TouchableOpacity, UIThemeView as View } from '@/components/ui-themed';
import { useLanguage } from '@/lib/language';
import { Text } from '@/components/app-text';
import { useEffect, useState } from 'react';
import { Platform, StyleSheet } from 'react-native';

import { HomeHudFrame, HudIcon, QuestFrame } from './design-decoration';
import { HomeMenuPanel } from './home-menu-panel';
import type { HomeHudProps as Props } from './home-hud.types';

import { DesignFonts, DesignPaint } from '@/constants/ui-design';
import { useResponsiveLayout } from '@/hooks/use-responsive-layout';

const statHints = {
  star: '현재까지 작성한 일기 수입니다.',
  check: '현재 연속 일기 작성 일수입니다.',
};
type HintKind = keyof typeof statHints;

const coinUnits = [[1e12, 't'], [1e9, 'b'], [1e6, 'm'], [1e3, 'k']] as const;

function formatCoinCount(amount: number) {
  const unit = coinUnits.find(([threshold]) => Math.abs(amount) >= threshold);
  if (!unit) return amount.toLocaleString();
  const [threshold, suffix] = unit;
  return `${Math.trunc(amount / (threshold / 10)) / 10}${suffix}`;
}

export function HomeHud({ scale: contentScale, starCount, coinCount, checkCount, onStats, onQuest, menuVisible, onToggleMenu, onCloseMenu, menuProps, highlight }: Props) {
  const { t } = useLanguage();
  const { chromeLeft, chromeWidth, headerTop, wide, hudScale: scale } = useResponsiveLayout();
  const [hovered, setHovered] = useState<HintKind | null>(null);
  const [focused, setFocused] = useState<HintKind | null>(null);
  const hint = hovered ?? focused;
  useEffect(() => {
    if (!hint || Platform.OS !== 'web') return;
    const dismiss = (event: KeyboardEvent) => {
      if (event.key === 'Escape') { setHovered(null); setFocused(null); }
    };
    window.addEventListener('keydown', dismiss);
    return () => window.removeEventListener('keydown', dismiss);
  }, [hint]);
  const showLabels = wide && chromeWidth >= 700 * scale;
  const statWidth = wide ? 110 : 94;
  const statsWidth = statWidth * 3;
  const statsLeft = (chromeWidth - statsWidth * scale) / 2;
  const stats = [
    { kind: 'star', value: starCount },
    { kind: 'coin', value: coinCount },
    { kind: 'check', value: checkCount },
  ] as const;
  const hintWidth = Math.min(264, chromeWidth);
  const anchorX = statsLeft + (hint === 'check' ? 2.5 : 0.5) * statWidth * scale;
  const statStyle = [styles.stat, { width: statWidth * scale, gap: 4 * scale }];
  return (
    <>
      <View
        pointerEvents="box-none"
        style={[styles.container, { left: chromeLeft, top: headerTop, width: chromeWidth, height: 75 * scale }]}>
        <HomeHudFrame scale={scale} width={chromeWidth} statsWidth={statsWidth} wide={wide} highlightMenu={highlight==='menu'} />
        <TouchableOpacity
          accessibilityLabel={t("메뉴")}
          hitSlop={{ top: 6, bottom: 6 }}
          onPress={onToggleMenu}
          style={[styles.button, { left: 15 * scale, top: 10 * scale, width: 51 * scale, height: Math.max(44, 38 * scale) }]}
        />
        {showLabels && <Text pointerEvents="none" numberOfLines={1} adjustsFontSizeToFit
          style={[styles.brand, { left: 88 * scale, top: 16 * scale,
            width: Math.max(0, statsLeft - 104 * scale),
            fontSize: 20 * scale, lineHeight: 30 * scale, letterSpacing: 2 * scale }]}>STAR2DAY</Text>}
        <View pointerEvents="box-none"
          style={[styles.stats, { left: statsLeft, top: 16 * scale, width: statsWidth * scale, height: 27 * scale }]}>
          {stats.map(({ kind, value }) => {
            const fullCount = value?.toLocaleString() ?? '…';
            const content = (
              <>
                <HudIcon kind={kind} scale={scale} />
                <Text numberOfLines={1} adjustsFontSizeToFit
                  style={[styles.count, { maxWidth: (statWidth - 28) * scale, fontSize: 16 * scale, lineHeight: 22 * scale }]}>
                  {kind === 'coin' && value !== null ? formatCoinCount(value) : fullCount}
                </Text>
              </>
            );
            if (kind === 'coin') return (
              <TouchableOpacity key={kind} style={statStyle} accessibilityRole="button"
                accessibilityLabel={value === null ? t('상점') : t('상점 · 코인 {count}개', { count: fullCount })}
                testID="home-shop-coin" onPress={onStats} hitSlop={{ top: 8, bottom: 8 }}>
                {content}
              </TouchableOpacity>
            );
            return (
              <View key={kind} style={statStyle} pointerEvents="box-only" testID={`home-stat-${kind}`}
                tabIndex={0} accessible accessibilityLabel={`${fullCount}. ${t(statHints[kind])}`}
                onPointerEnter={event => { if (event.nativeEvent.pointerType === 'mouse') setHovered(kind); }}
                onPointerLeave={() => setHovered(previous => previous === kind ? null : previous)}
                onFocus={() => {
                  if (Platform.OS !== 'web' || document.activeElement?.matches(':focus-visible')) setFocused(kind);
                }}
                onBlur={() => setFocused(previous => previous === kind ? null : previous)}>
                {content}
              </View>
            );
          })}
        </View>
        <TouchableOpacity
          accessibilityLabel={t("퀘스트")}
          hitSlop={{ top: 6, bottom: 6 }}
          onPress={() => {
            onCloseMenu();
            onQuest();
          }}
          style={[styles.button, { right: 13 * scale, top: 9 * scale, width: 77 * scale, height: Math.max(44, 38 * scale) }]}>
          <QuestFrame scale={scale} highlighted={highlight==='quest'} />
          <Text style={[styles.quest, { top: 8 * scale, width: 77 * scale, fontSize: 16 * scale, lineHeight: 22 * scale }]}>Quest</Text>
        </TouchableOpacity>
        {hint && (
          <View pointerEvents="none" style={[styles.hintAnchor, {
            top: 53 * scale, width: hintWidth,
            left: Math.max(0, Math.min(anchorX - hintWidth / 2, chromeWidth - hintWidth)),
          }]}>
            <View role="tooltip" style={styles.hintBubble}>
              <Text style={styles.hintText}>{t(statHints[hint])}</Text>
            </View>
          </View>
        )}
      </View>
      <MotionLayer visible={menuVisible} style={styles.menuLayer}>
        <HomeMenuPanel {...menuProps} scale={contentScale} onClose={onCloseMenu} />
      </MotionLayer>
    </>
  );
}

const styles = StyleSheet.create({
  menuLayer: { ...StyleSheet.absoluteFill, zIndex: 5 },
  container: { position: 'absolute', zIndex: 10 },
  button: { position: 'absolute' },
  stats: { position: 'absolute', flexDirection: 'row' },
  stat: { flexDirection: 'row', justifyContent: 'center', alignItems: 'center' },
  hintAnchor: { position: 'absolute', alignItems: 'center' },
  hintBubble: { maxWidth: '100%', borderRadius: 5, borderWidth: 1, borderColor: '#505563', backgroundColor: '#14171e', paddingHorizontal: 10, paddingVertical: 5 },
  hintText: { color: DesignPaint.ink, fontSize: 12, lineHeight: 18, textAlign: 'center' },
  count: { color: DesignPaint.ink, fontFamily: DesignFonts.regular, includeFontPadding: false },
  brand: { position: 'absolute', color: DesignPaint.ink, fontFamily: DesignFonts.bold, includeFontPadding: false },
  quest: { position: 'absolute', color: DesignPaint.ink, fontFamily: DesignFonts.bold, textAlign: 'center', includeFontPadding: false },
});
