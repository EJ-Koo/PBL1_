import { Easing } from 'react-native';
export { Stack } from 'expo-router/js-stack';

export const pageTransition = {
  animation: 'fade_from_right',
  cardStyle: { backgroundColor: '#000' },
  transitionSpec: {
    open: { animation: 'timing', config: { duration: 240, easing: Easing.out(Easing.cubic) } },
    close: { animation: 'timing', config: { duration: 170, easing: Easing.in(Easing.quad) } },
  },
} as const;
