import { createContext, memo, useContext, useEffect, useLayoutEffect, useState, type ComponentProps, type ReactNode } from 'react';
import { AccessibilityInfo, Animated, Easing, Modal, Platform, StyleSheet, type ModalProps, type ViewStyle, type StyleProp } from 'react-native';
import { UIThemeAnimatedView } from '@/components/ui-themed';

export const MotionPreference = createContext(true);

export function useSystemReducedMotion() {
  const [reduced, setReduced] = useState(() =>
    typeof window !== 'undefined' && window.matchMedia ? window.matchMedia('(prefers-reduced-motion: reduce)').matches : true);
  useEffect(() => {
    let pending = true;
    const subscription = AccessibilityInfo.addEventListener('reduceMotionChanged', value => {
      pending = false;
      setReduced(value);
    });
    void AccessibilityInfo.isReduceMotionEnabled().then(value => { if (pending) setReduced(value); }).catch(() => {});
    return () => { pending = false; subscription?.remove(); };
  }, []);
  return reduced;
}

const Progress = createContext<Animated.Value | null>(null);
type Motion = 'dialog' | 'left' | 'right' | 'page' | 'zoom';

function movement(progress: Animated.Value, motion: Motion) {
  const from = (start: number, end: number) => progress.interpolate({ inputRange: [0, 1], outputRange: [start, end] });
  if (motion === 'left' || motion === 'right') return [{ translateX: from(motion === 'left' ? -26 : 26, 0) }];
  if (motion === 'page') return [{ translateY: from(12, 0) }];
  if (motion === 'zoom') return [{ scale: from(0.95, 1) }];
  return [{ translateY: from(10, 0) }, { scale: from(0.965, 1) }];
}

// Animate the card separately so its hit area and backdrop still span the full screen.
export function MotionSurface({ motion = 'dialog', style, ...props }: ComponentProps<typeof UIThemeAnimatedView> & { motion?: Motion }) {
  const progress = useContext(Progress);
  return <UIThemeAnimatedView {...props} style={[style, progress && { transform: movement(progress, motion) }]} />;
}

// The caller may clear the selected photo, planet or group as soon as it closes.
const RetainedContent = memo(function RetainedContent({ children }: { visible: boolean; children: ReactNode }) {
  return <>{children}</>;
}, (_, next) => !next.visible);

type LayerProps = {
  visible: boolean;
  children: ReactNode;
  style?: StyleProp<ViewStyle>;
  motion?: Motion;
  keepMounted?: boolean;
  modalProps?: Omit<ModalProps, 'visible' | 'children' | 'animationType'>;
};

export function MotionLayer({ visible, children, style, motion, keepMounted, modalProps }: LayerProps) {
  const reduced = useContext(MotionPreference);
  const [progress] = useState(() => new Animated.Value(reduced && visible ? 1 : 0));
  const [present, setPresent] = useState(visible);

  if (present !== visible && (visible || reduced)) setPresent(visible);

  useLayoutEffect(() => {
    if (reduced || !present) {
      progress.setValue(visible ? 1 : 0);
      return;
    }
    const useNativeDriver = Platform.OS !== 'web';
    const animation = visible
      ? Animated.spring(progress, { toValue: 1, stiffness: 340, damping: 29, mass: 0.8, restSpeedThreshold: 0.03, restDisplacementThreshold: 0.003, useNativeDriver })
      : Animated.timing(progress, { toValue: 0, duration: 150, easing: Easing.in(Easing.quad), useNativeDriver });
    animation.start(({ finished }) => { if (finished && !visible) setPresent(false); });
    return () => animation.stop();
  }, [visible, present, reduced, progress]);

  const displayed = visible || (present && !reduced);
  if (!displayed && !keepMounted) return null;
  const layer = <Progress.Provider value={reduced ? null : progress}>
    <Animated.View {...(Platform.OS === 'web' ? { inert: !visible } : {})} pointerEvents={visible ? 'box-none' : 'none'} aria-hidden={!visible}
      importantForAccessibility={visible ? 'auto' : 'no-hide-descendants'}
      style={[style, !reduced && { opacity: progress.interpolate({ inputRange: [0, 1], outputRange: [0, 1], extrapolate: 'clamp' }),
        transform: motion ? movement(progress, motion) : undefined }, !displayed && { display: 'none' }]}>
      <RetainedContent visible={visible || !!keepMounted}>{children}</RetainedContent>
    </Animated.View>
  </Progress.Provider>;
  return modalProps ? <Modal backdropColor="#000" {...modalProps} onRequestClose={visible ? modalProps.onRequestClose : undefined} visible={displayed} animationType="none">{layer}</Modal> : layer;
}

export function MotionModal({ visible = true, children, motion, ...modalProps }: Omit<ModalProps, 'animationType'> & { motion?: Motion }) {
  return <MotionLayer visible={visible} modalProps={modalProps} motion={motion} style={styles.fill}>{children}</MotionLayer>;
}

const styles = StyleSheet.create({ fill: { flex: 1 } });
