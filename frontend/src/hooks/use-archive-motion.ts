import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type RefObject } from 'react';
import { Animated, Platform, type View } from 'react-native';
import { motionGain, PARALLAX } from '@/lib/archive-galaxy';

const easeTo = (from: number, to: number, alpha: number) =>
  Math.abs(to - from) < 0.0004 ? to : from + (to - from) * alpha;

export type ArchiveMotion = ReturnType<typeof useArchiveMotion>;

// The annual canvas advances this clock before its other frame callbacks. The
// SVG fallback takes over the same clock if GL is unavailable. The season's
// arrival reads the last map pose even when it renders in a different canvas.
export function useArchiveMotion(stage: RefObject<View | null>, visible: boolean, interactive: boolean, reduced: boolean, travel: RefObject<number>) {
  const frame = useRef({ seconds: 0, strength: 0, x: 0, y: 0, targetX: 0, targetY: 0, focus: [0, 0, 0, 0] });
  const [offset] = useState(() => new Animated.ValueXY());
  const lastOffset = useRef({ x: 0, y: 0 });
  useLayoutEffect(() => {
    if (reduced) {
      Object.assign(frame.current, { strength: 0, x: 0, y: 0, targetX: 0, targetY: 0 });
      lastOffset.current = { x: 0, y: 0 };
      offset.setValue(lastOffset.current);
    }
  }, [reduced, offset]);
  useEffect(() => {
    if (Platform.OS !== 'web' || !visible || !interactive || reduced) return;
    const element = stage.current as unknown as HTMLElement | null;
    if (!element) return;
    const current = frame.current;
    const center = () => { current.targetX = 0; current.targetY = 0; };
    const pointer = (event: PointerEvent) => {
      if (event.pointerType !== 'mouse') return;
      const r = element.getBoundingClientRect();
      if (!r.width || !r.height) return;
      const x = 2 * (event.clientX - r.left) / r.width - 1;
      const y = 2 * (event.clientY - r.top) / r.height - 1;
      const length = Math.max(1, Math.hypot(x, y));
      current.targetX = x / length;
      current.targetY = y / length;
    };
    element.addEventListener('pointermove', pointer, { passive: true });
    element.addEventListener('pointerleave', center);
    element.addEventListener('pointercancel', center);
    window.addEventListener('blur', center);
    return () => {
      element.removeEventListener('pointermove', pointer);
      element.removeEventListener('pointerleave', center);
      element.removeEventListener('pointercancel', center);
      window.removeEventListener('blur', center);
      center();
    };
  }, [stage, interactive, visible, reduced]);
  const setFocus = useCallback((quarter: number, value: number) => {
    frame.current.focus[quarter - 1] = value;
  }, []);
  const step = useCallback((delta: number) => {
    if (reduced || !visible) return;
    const dt = Math.min(Math.max(0, delta), 0.10);
    const f = frame.current;
    f.seconds += dt;
    f.strength = Math.min(1, f.strength + dt * 1.5);
    const alpha = 1 - Math.exp(-7 * dt);
    f.x = easeTo(f.x, f.targetX, alpha);
    f.y = easeTo(f.y, f.targetY, alpha);
    const gain = PARALLAX.planets * motionGain(travel.current);
    const x = f.x * gain, y = f.y * gain;
    if (x !== lastOffset.current.x || y !== lastOffset.current.y) {
      lastOffset.current = { x, y };
      offset.setValue(lastOffset.current);
    }
  }, [offset, reduced, visible, travel]);
  return useMemo(() => ({ frame, offset, step, setFocus }), [offset, step, setFocus]);
}
