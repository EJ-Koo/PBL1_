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

// Seven Orbitron digits and two separators at the largest in-app text setting.
const COIN_COUNT_WIDTH = 124;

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
  const textOffset = wide ? 28 : 25;
  const coinX = wide ? 92 : 67;
  const coinWidth = textOffset + COIN_COUNT_WIDTH;
  const checkX = coinX + coinWidth + (wide ? 18 : 8);
  const checkCountWidth = wide ? 40 : 33;
  const statsWidth = checkX + textOffset + checkCountWidth;
  const statsLeft = (chromeWidth - statsWidth * scale) / 2;
  const stats = [
    { kind: 'star' as const, value: starCount, x: 0, width: wide ? 48 : 37 },
    { kind: 'coin' as const, value: coinCount, x: coinX, width: COIN_COUNT_WIDTH },
    { kind: 'check' as const, value: checkCount, x: checkX, width: checkCountWidth },
  ];
  const activeStat = stats.find(stat => stat.kind === hint);
  const hintWidth = Math.min(264, chromeWidth);
  const anchorX = statsLeft + ((activeStat?.x ?? 0) + 12) * scale;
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
        <View
          style={[styles.button, { left: statsLeft, top: 16 * scale, width: statsWidth * scale, height: 27 * scale }]}>
          {stats.map(({ kind, value, x, width }) => (
            <View key={kind} style={[styles.button, { left: x * scale, width: (textOffset + width) * scale, height: '100%' }]}
              pointerEvents={kind === 'coin' ? 'none' : 'box-only'}
              {...(kind !== 'coin' && {
                testID: `home-stat-${kind}`,
                tabIndex: 0,
                accessible: true,
                accessibilityLabel: `${value?.toLocaleString() ?? '…'}. ${t(statHints[kind])}`,
                onPointerEnter: (event) => { if (event.nativeEvent.pointerType === 'mouse') setHovered(kind); },
                onPointerLeave: () => setHovered(previous => previous === kind ? null : previous),
                onFocus: () => {
                  if (Platform.OS !== 'web' || document.activeElement?.matches(':focus-visible')) setFocused(kind);
                },
                onBlur: () => setFocused(previous => previous === kind ? null : previous),
              })}
            >
              <View style={[styles.button, { left: 0, top: scale }]}>
                <HudIcon kind={kind} scale={scale} />
              </View>
              <Text
                numberOfLines={1}
                adjustsFontSizeToFit
                style={[styles.count, { left: textOffset * scale, top: 3 * scale, width: width * scale, fontSize: 16 * scale, lineHeight: 22 * scale }]}>
                {value?.toLocaleString() ?? '…'}
              </Text>
            </View>
          ))}
          <TouchableOpacity accessibilityRole="button" accessibilityLabel={t('상점')} testID="home-shop-coin" onPress={onStats}
            hitSlop={{top:8,bottom:8}} style={[styles.button, { left: coinX * scale, top: 0, width: coinWidth * scale, height: 30 * scale }]} />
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
  hintAnchor: { position: 'absolute', alignItems: 'center' },
  hintBubble: { maxWidth: '100%', borderRadius: 5, borderWidth: 1, borderColor: '#505563', backgroundColor: '#14171e', paddingHorizontal: 10, paddingVertical: 5 },
  hintText: { color: DesignPaint.ink, fontSize: 12, lineHeight: 18, textAlign: 'center' },
  count: { position: 'absolute', color: DesignPaint.ink, fontFamily: DesignFonts.regular, includeFontPadding: false },
  brand: { position: 'absolute', color: DesignPaint.ink, fontFamily: DesignFonts.bold, includeFontPadding: false },
  quest: { position: 'absolute', color: DesignPaint.ink, fontFamily: DesignFonts.bold, textAlign: 'center', includeFontPadding: false },
});
