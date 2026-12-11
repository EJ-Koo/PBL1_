import { useContext, useEffect, useMemo, useState } from 'react';
import { Animated, Easing, StyleSheet, Text, View } from 'react-native';

import { ShopArt } from '@/components/shop-art';
import { MotionPreference } from '@/components/ui/motion';
import { UfoSprite } from '@/components/ufo-sprite';
import type { CursorEffect } from '@/lib/cursor-items';

const orbitProgress = Array.from({ length: 33 }, (_, index) => index / 32);
const orbit = orbitProgress.map((progress) => {
  const angle = Math.PI + progress * Math.PI * 2;
  return {
    x: 0.5 + 0.34 * Math.cos(angle),
    y: 0.5 + 0.28 * Math.sin(angle) + 0.06 * Math.sin(angle * 2),
    tilt: `${7 * Math.sin(angle)}deg`,
  };
});

const orbitTilt = orbit.map((point) => point.tilt);
const sparkleGlyphs = { stardust: '✦', dots: '•', diamond: '◆' } as const;

export function SpaceFriendLayer({ effect, top, bottom }: { effect: CursorEffect; top: number; bottom: number }) {
  const reducedMotion = useContext(MotionPreference);
  const [progress] = useState(() => new Animated.Value(0));
  const [bounds, setBounds] = useState({ width: 0, height: 0 });
  const canDraw = bounds.width > 0 && bounds.height > 0;
  const size = Math.min(48, bounds.width * 0.13, bounds.height * 0.28);

  const transform = useMemo(() => [
    { translateX: progress.interpolate({ inputRange: orbitProgress, outputRange: orbit.map(({ x }) => x * (bounds.width - size)) }) },
    { translateY: progress.interpolate({ inputRange: orbitProgress, outputRange: orbit.map(({ y }) => y * (bounds.height - size)) }) },
    { rotate: progress.interpolate({ inputRange: orbitProgress, outputRange: orbitTilt }) },
  ], [bounds.width, bounds.height, progress, size]);

  useEffect(() => {
    progress.setValue(0);
    if (!canDraw || reducedMotion) return;
    const flight = Animated.loop(Animated.timing(progress, {
      toValue: 1,
      duration: 28000,
      easing: Easing.linear,
      useNativeDriver: true,
      isInteraction: false,
    }));
    flight.start();
    return () => flight.stop();
  }, [canDraw, progress, reducedMotion]);

  const { style, color } = effect;
  let art;
  if (style === 'ufo_mint') {
    art = <UfoSprite pose={reducedMotion ? 'idle' : 'swim'} size={size} />;
  } else if (style === 'astronaut_blue' || style === 'astronaut_pink') {
    art = <ShopArt art={style} size={size} />;
  } else {
    art = <Text style={[styles.sparkle, { color, textShadowColor: color, fontSize: size * 0.45 }]}>{sparkleGlyphs[style]}</Text>;
  }

  return (
    <View testID="space-friend-layer" pointerEvents="none" importantForAccessibility="no-hide-descendants"
      style={[styles.layer, { top, bottom }]}
      onLayout={({ nativeEvent: { layout: { width, height } } }) => setBounds({ width, height })}>
      {canDraw && <Animated.View style={[styles.friend, { width: size, height: size, transform }]}>{art}</Animated.View>}
    </View>
  );
}

const styles = StyleSheet.create({
  layer: { position: 'absolute', left: 0, right: 0 },
  friend: { position: 'absolute', left: 0, top: 0, alignItems: 'center', justifyContent: 'center' },
  sparkle: { textShadowOffset: { width: 0, height: 0 }, textShadowRadius: 5 },
});
