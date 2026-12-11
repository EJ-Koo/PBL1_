import { Image } from 'expo-image';
import { useContext, useEffect, useMemo, useState } from 'react';
import { Animated, Easing, StyleSheet, Text, View } from 'react-native';

import { ShopArt } from '@/components/shop-art';
import { MotionPreference } from '@/components/ui/motion';
import { UfoSprite } from '@/components/ufo-sprite';
import type { CursorEffect } from '@/lib/cursor-items';

const restingPosition = { x: 0.2, y: 0.54 };
const bobProgress = Array.from({ length: 17 }, (_, index) => index / 16);
const bobOffsets = bobProgress.map((progress) => -Math.sin(progress * Math.PI * 2));
const sparkleGlyphs = { stardust: '✦', dots: '•', diamond: '◆' } as const;
const astronautSwimArt = {
  astronaut_blue: require('../../public/cursors/astronaut-blue-swim.png'),
  astronaut_pink: require('../../public/cursors/astronaut-pink-swim.png'),
};

export function SpaceFriendLayer({ effect, top, bottom }: { effect: CursorEffect; top: number; bottom: number }) {
  const reducedMotion = useContext(MotionPreference);
  const [position] = useState(() => new Animated.ValueXY(restingPosition));
  const [bob] = useState(() => new Animated.Value(0));
  const [heading, setHeading] = useState<'left' | 'right' | null>(null);
  const [bounds, setBounds] = useState({ width: 0, height: 0 });
  const canDraw = bounds.width > 0 && bounds.height > 0;
  const size = Math.min(48, bounds.width * 0.13, bounds.height * 0.28);
  const { style, color } = effect;
  const isAstronaut = style === 'astronaut_blue' || style === 'astronaut_pink';
  const swimming = heading !== null && !reducedMotion;

  const transform = useMemo(() => {
    const travelHeight = Math.max(0, bounds.height - size);
    const bobAmplitude = Math.min(3, travelHeight * 0.2);
    return [
      { translateX: Animated.multiply(position.x, bounds.width - size) },
      { translateY: Animated.add(Animated.multiply(position.y, travelHeight),
        bob.interpolate({ inputRange: bobProgress, outputRange: bobOffsets.map(offset => offset * bobAmplitude) })) },
    ];
  }, [bob, bounds.width, bounds.height, position, size]);

  useEffect(() => {
    if (!canDraw || reducedMotion) return;
    position.setValue(restingPosition);
    bob.setValue(0);
    const float = Animated.loop(Animated.timing(bob, {
      toValue: 1,
      duration: 3400,
      easing: Easing.linear,
      useNativeDriver: true,
      isInteraction: false,
    }));
    float.start();

    let current = restingPosition;
    let active = true;
    let flight: Animated.CompositeAnimation | undefined;
    const travel = () => {
      const right = current.x < 0.5;
      const next = { x: (right ? 0.62 : 0.14) + Math.random() * 0.24, y: 0.23 + Math.random() * 0.49 };
      setHeading(right ? 'right' : 'left');
      flight = Animated.timing(position, {
        toValue: next,
        duration: 4500 + Math.random() * 2600,
        easing: Easing.inOut(Easing.sin),
        useNativeDriver: true,
        isInteraction: false,
      });
      flight.start(({ finished }) => {
        if (!active || !finished) return;
        current = next;
        setHeading(null);
        rest = setTimeout(travel, 950 + Math.random() * 1600);
      });
    };
    let rest = setTimeout(travel, 800);
    return () => {
      active = false;
      clearTimeout(rest);
      flight?.stop();
      float.stop();
      bob.setValue(0);
      setHeading(null);
    };
  }, [bob, canDraw, position, reducedMotion]);

  let art;
  if (style === 'ufo_mint') {
    art = <UfoSprite pose={swimming ? 'swim' : 'idle'} size={size} />;
  } else if (isAstronaut) {
    art = swimming ? (
      <Image source={astronautSwimArt[style]} contentFit="contain" accessible={false}
        style={{ width: size, height: size, transform: [{ scaleX: heading === 'right' ? -1 : 1 }] }} />
    ) : (
      <ShopArt art={style} size={size} />
    );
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
