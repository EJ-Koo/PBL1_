import { useEffect, useRef } from 'react';
import { AppState, Platform, type PointerEvent as NativePointerEvent } from 'react-native';
import type { OrbitInput } from '@/lib/universe-controls';

export function useOrbitInput(enabled: boolean) {
  const input = useRef<OrbitInput>({ pointers: new Set(), lastInputMs: 0 });
  useEffect(() => {
    if (!enabled) return;
    const state = input.current;
    const pause = () => { state.lastInputMs = performance.now(); };
    const reset = () => { state.pointers.clear(); pause(); };
    reset();
    const subscription = AppState.addEventListener('change', reset);
    if (Platform.OS !== 'web') return () => subscription?.remove();

    const down = (event: PointerEvent) => { state.pointers.add(event.pointerId); pause(); };
    const up = (event: PointerEvent) => { state.pointers.delete(event.pointerId); pause(); };
    window.addEventListener('pointerdown', down, true);
    window.addEventListener('pointerup', up, true);
    window.addEventListener('pointercancel', up, true);
    window.addEventListener('wheel', pause, { capture: true, passive: true });
    window.addEventListener('blur', reset);
    return () => {
      subscription?.remove();
      window.removeEventListener('pointerdown', down, true);
      window.removeEventListener('pointerup', up, true);
      window.removeEventListener('pointercancel', up, true);
      window.removeEventListener('wheel', pause, true);
      window.removeEventListener('blur', reset);
    };
  }, [enabled]);

  const release = (event: NativePointerEvent) => {
    input.current.pointers.delete(event.nativeEvent.pointerId);
    input.current.lastInputMs = performance.now();
  };
  const nativeHandlers = Platform.OS === 'web' || !enabled ? {} : {
    onPointerDownCapture: (event: NativePointerEvent) => {
      input.current.pointers.add(event.nativeEvent.pointerId);
      input.current.lastInputMs = performance.now();
    },
    onPointerUpCapture: release,
    onPointerCancelCapture: release,
  };
  return { orbitInput: enabled ? input : undefined, nativeHandlers };
}
