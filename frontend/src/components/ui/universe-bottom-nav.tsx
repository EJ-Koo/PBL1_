import { UIThemePressable as Pressable, UIThemeView as View } from '@/components/ui-themed';
import { useLanguage } from '@/lib/language';
import { useState } from 'react';
import { Platform, StyleSheet } from 'react-native';
import { Text } from '@/components/app-text';
import { useResponsiveLayout } from '@/hooks/use-responsive-layout';

import { BottomNavFrame } from './design-decoration';

type Props = {
  activeScreen: string;
  onDiary: () => void;
  onHome: () => void;
  onGroup: () => void;
  highlight?: 'diary' | 'home' | 'group';
};

export function UniverseBottomNav({ activeScreen, onDiary, onHome, onGroup, highlight }: Props) {
  const { t } = useLanguage();
  const { navLeft, navWidth, navBottom, navLayout } = useResponsiveLayout();
  const [pressed, setPressed] = useState<string | null>(null);
  const [hovered, setHovered] = useState<string | null>(null);
  const [focused, setFocused] = useState<string | null>(null);
  const tooltip = Platform.OS === 'web' ? navLayout.items.find(item => item.id === (hovered ?? focused)) : undefined;
  const tooltipWidth = Math.min(128, Math.max(0, navWidth - 16));
  const actions = { diary: onDiary, home: onHome, group: onGroup };
  if (navWidth <= 0) return null;
  return (
    <View
      pointerEvents="box-none"
      style={[styles.container, { left: navLeft, width: navWidth, height: navLayout.height + navBottom }]}>
      <BottomNavFrame layout={navLayout} pressed={pressed} highlighted={highlight} />
      {navLayout.items.map(item => (
        <Pressable key={item.id} accessibilityRole="button" accessibilityLabel={t(item.label)}
          aria-current={activeScreen === item.id ? 'page' : undefined}
          accessibilityState={{ selected: activeScreen === item.id }} onPress={actions[item.id]}
          onPressIn={() => setPressed(item.id)} onPressOut={() => setPressed(null)}
          onHoverIn={() => setHovered(item.id)} onHoverOut={() => setHovered(null)}
          onFocus={() => setFocused(item.id)} onBlur={() => setFocused(null)}
          style={{ position: 'absolute', left: item.hitLeft, top: navLayout.hitTop,
            width: item.hitWidth, height: navLayout.hitHeight }} />
      ))}
      {tooltip && <View testID="bottom-nav-tooltip" pointerEvents="none" role="tooltip"
        style={[styles.tooltip, { width: tooltipWidth,
          left: Math.max(8, Math.min(navWidth - tooltipWidth - 8, tooltip.hitLeft + tooltip.hitWidth / 2 - tooltipWidth / 2)),
          bottom: navLayout.height + navBottom - navLayout.hitTop + 12 }]}>
        <Text numberOfLines={1} style={styles.tooltipText}>{t(tooltip.label)}</Text>
      </View>}
    </View>
  );
}

const styles = StyleSheet.create({
  tooltip: { position: 'absolute', backgroundColor: 'rgba(20,22,29,0.95)', borderColor: '#d4d6e0', borderWidth: 1, borderRadius: 4, paddingHorizontal: 8, paddingVertical: 5, alignItems: 'center' },
  tooltipText: { color: '#fff', fontSize: 12, lineHeight: 16 },
  container: { position: 'absolute', bottom: 0, zIndex: 20, backgroundColor: '#000' },
});
