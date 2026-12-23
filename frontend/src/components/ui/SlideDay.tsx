/**
 * Slide direction (the Owner, 23 Dec 2026, full look): when you move to the
 * next day or week the new one comes in from the right, going back it comes
 * from the left, so you can feel which way you went. Calm: 0.24s, eased, a
 * short 24px drift with a fade. `k` is what changed (the day or week); `dir`
 * is +1 forwards, -1 back.
 */
import React, { useEffect, useRef } from 'react';
import { Animated, Easing } from 'react-native';

function reduceMotion(): boolean {
  try { return typeof window !== 'undefined' && !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches; } catch { return false; }
}

export function useSlideDir(value: number | string): number {
  const prev = useRef(value);
  const dir = useRef(1);
  if (prev.current !== value) {
    const a = typeof prev.current === 'number' ? prev.current : String(prev.current);
    const b = typeof value === 'number' ? value : String(value);
    dir.current = b > a ? 1 : -1;
    prev.current = value;
  }
  return dir.current;
}

export default function SlideDay({ k, dir, children }: { k: string; dir: number; children: React.ReactNode }) {
  const x = useRef(new Animated.Value(0)).current;
  const o = useRef(new Animated.Value(1)).current;
  const first = useRef(true);
  useEffect(() => {
    if (first.current) { first.current = false; return; }
    if (reduceMotion()) return;
    x.setValue(24 * dir); o.setValue(0);
    Animated.parallel([
      Animated.timing(x, { toValue: 0, duration: 240, easing: Easing.bezier(0.2, 0.8, 0.2, 1), useNativeDriver: true }),
      Animated.timing(o, { toValue: 1, duration: 200, easing: Easing.out(Easing.quad), useNativeDriver: true }),
    ]).start();
  }, [k]); // eslint-disable-line react-hooks/exhaustive-deps
  return <Animated.View style={{ opacity: o, transform: [{ translateX: x }] }}>{children}</Animated.View>;
}
