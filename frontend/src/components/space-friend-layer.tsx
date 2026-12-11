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

function createFlightPath() {
  const points = [restingPosition, ...Array.from({ length: 7 }, (_, i) => ({
    x: (i % 2 === 0 ? 0.62 : 0.14) + Math.random() * 0.24,
    y: 0.23 + Math.random() * 0.49,
  })), restingPosition];
  const times = [0];
  for (let i = 1; i < points.length; i++) {
    times.push(times[i - 1] + 4500 + Math.random() * 2600);
  }
  const duration = times[times.length - 1];
  const facingProgress = [0];
  const facingDirections = [-1];
  // Turn around the endpoint, even across the wrap back to the first leg.
  const halfTurn = 25 / duration;
  for (let i = 1; i < times.length; i++) {
    const endpoint = times[i] / duration;
    const nextDirection = i % 2 === 0 ? -1 : 1;
    facingProgress.push(endpoint - halfTurn, Math.min(1, endpoint + halfTurn));
    facingDirections.push(-nextDirection, nextDirection);
  }
  return { points, progress: times.map(time => time / duration), duration, facingProgress, facingDirections };
}

export function SpaceFriendLayer({ effect, top, bottom }: { effect: CursorEffect; top: number; bottom: number }) {
  const reducedMotion = useContext(MotionPreference);
  const [progress] = useState(() => new Animated.Value(0));
  const [bob] = useState(() => new Animated.Value(0));
  const [flightPath] = useState(createFlightPath);
  const [bounds, setBounds] = useState({ width: 0, height: 0 });
  const canDraw = bounds.width > 0 && bounds.height > 0;
  const size = Math.min(48, bounds.width * 0.13, bounds.height * 0.28);
  const { style, color } = effect;
  const isAstronaut = style === 'astronaut_blue' || style === 'astronaut_pink';
  const swimming = canDraw && !reducedMotion;

  const transform = useMemo(() => {
    const travelHeight = Math.max(0, bounds.height - size);
    const bobAmplitude = Math.min(3, travelHeight * 0.2);
    return [
      { translateX: progress.interpolate({ inputRange: flightPath.progress, outputRange: flightPath.points.map(point => point.x * (bounds.width - size)) }) },
      { translateY: Animated.add(
        progress.interpolate({ inputRange: flightPath.progress, outputRange: flightPath.points.map(point => point.y * travelHeight) }),
        bob.interpolate({ inputRange: bobProgress, outputRange: bobOffsets.map(offset => offset * bobAmplitude) }),
      ) },
      ...(swimming && isAstronaut ? [{ scaleX: progress.interpolate({
        inputRange: flightPath.facingProgress, outputRange: flightPath.facingDirections,
      }) }] : []),
    ];
  }, [bob, bounds.width, bounds.height, flightPath, isAstronaut, progress, size, swimming]);

  useEffect(() => {
    if (!canDraw || reducedMotion) return;
    const flight = Animated.loop(Animated.timing(progress, {
      toValue: 1,
      duration: flightPath.duration,
      easing: Easing.linear,
      useNativeDriver: true,
      isInteraction: false,
    }));
    const float = Animated.loop(Animated.timing(bob, {
      toValue: 1,
      duration: 3400,
      easing: Easing.linear,
      useNativeDriver: true,
      isInteraction: false,
    }));
    flight.start();
    float.start();
    return () => {
      flight.stop();
      float.stop();
      progress.setValue(0);
      bob.setValue(0);
    };
  }, [bob, canDraw, flightPath.duration, progress, reducedMotion]);

  let art;
  if (style === 'ufo_mint') {
    art = <UfoSprite pose={swimming ? 'swim' : 'idle'} size={size} />;
  } else if (isAstronaut) {
    art = swimming ? (
      <Image source={astronautSwimArt[style]} contentFit="contain" accessible={false}
        style={{ width: size, height: size }} />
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
