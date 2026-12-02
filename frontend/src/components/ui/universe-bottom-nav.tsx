import { UIThemePressable as Pressable, UIThemeView as View } from '@/components/ui-themed';
import { useLanguage } from '@/lib/language';
import { useState } from 'react';
import { useFontScale } from '@/hooks/use-font-scale';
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
  const { navLeft, navWidth, navBottom, navLayout, scale } = useResponsiveLayout();
  const [pressed, setPressed] = useState<string | null>(null);
  const [hovered, setHovered] = useState<string | null>(null);
  const [focused, setFocused] = useState<string | null>(null);
  const tooltip = Platform.OS === 'web' ? navLayout.items.find(item => item.id === (hovered ?? focused)) : undefined;
  const fontScale = useFontScale();
  const tooltipWidth = Math.min(88, Math.max(0, navWidth - 16));
  // Keep the original position above each navigation target; shrink the hint only.
  const tooltipHeight = 18;
  const tooltipLeft = tooltip ? Math.max(8, Math.min(navWidth-tooltipWidth-8,tooltip.hitLeft+tooltip.hitWidth/2-tooltipWidth/2)) : 0;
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
      {tooltip && tooltipWidth >= 48 && <View testID="bottom-nav-tooltip" pointerEvents="none" role="tooltip"
        style={[styles.tooltip, { width: tooltipWidth,
          left: tooltipLeft, top: Math.max(navLayout.hitTop-12-tooltipHeight,-12*scale+2), height: tooltipHeight }]}>
        <Text numberOfLines={1} style={[styles.tooltipText,{fontSize:11/fontScale,lineHeight:14/fontScale}]}>{t(tooltip.label)}</Text>
      </View>}
    </View>
  );
}

const styles = StyleSheet.create({
  tooltip: { position: 'absolute', backgroundColor: 'rgba(20,22,29,0.95)', borderColor: '#d4d6e0', borderWidth: 1, borderRadius: 4, paddingHorizontal: 4, paddingVertical: 1, alignItems: 'center' },
  tooltipText: { color: '#fff', fontSize: 12, lineHeight: 15, textAlign: 'center' },
  container: { position: 'absolute', bottom: 0, zIndex: 20, backgroundColor: '#000' },
});
