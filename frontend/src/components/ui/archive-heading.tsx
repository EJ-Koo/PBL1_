import { UIThemeView as View } from '@/components/ui-themed';
import { Animated, StyleSheet } from 'react-native';
import { Text } from '@/components/app-text';
import { DesignFonts } from '@/constants/ui-design';
import { GroupHeaderFrame } from './group-decoration';

export function ArchiveHeading({ width, scale, season, flight }: {
  width: number; scale: number; season?: string; flight?: Animated.Value;
}) {
  const wide = width >= 660;
  const frameScale = wide ? scale : Math.min(0.84, width / 495);
  const title = (label: string) => <Text numberOfLines={1} adjustsFontSizeToFit style={[styles.title, {
    left: 20 * frameScale, right: 158 * frameScale, top: 12 * frameScale,
    fontSize: (wide ? 28 : 24) * frameScale, lineHeight: 38 * frameScale,
  }]}>{label}</Text>;
  return <View style={{ height: 63 * frameScale, width }} accessible accessibilityRole="header" accessibilityLabel={season ?? 'GALAXY ARCHIVE'}>
    <GroupHeaderFrame width={width} scale={frameScale} />
    {season && flight ? <>
      <Animated.View pointerEvents="none" aria-hidden style={[StyleSheet.absoluteFill, {
        opacity: flight.interpolate({ inputRange: [0, 0.35, 1], outputRange: [1, 0, 0] }),
      }]}>{title('GALAXY ARCHIVE')}</Animated.View>
      <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, {
        opacity: flight.interpolate({ inputRange: [0, 0.63, 1], outputRange: [0, 0, 1] }),
      }]}>{title(season)}</Animated.View>
    </> : title(season ?? 'GALAXY ARCHIVE')}
  </View>;
}

const styles = StyleSheet.create({
  title: { position: 'absolute', color: '#f5f5f5', fontFamily: DesignFonts.bold, letterSpacing: 0.7, includeFontPadding: false },
});
