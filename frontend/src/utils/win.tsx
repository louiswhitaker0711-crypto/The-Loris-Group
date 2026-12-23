/**
 * End on a win (the Owner, 23 Dec 2026, full look; the peak-end rule): after
 * a save that matters, the app finishes on a moment instead of just closing.
 * A green tick grows in the middle of the screen with one line ("Day done:
 * 4 sign-ups, aim hit"), and a big day gets a small burst of confetti. It
 * goes by itself after about 2 seconds, or on a tap. Calm: eased, no bounce.
 *
 *   showWin('Day done', '4 sign-ups, aim hit', { burst: true });
 *
 * Mount <WinLayer /> once at the root. Trial only (NEW_LOOK): elsewhere
 * showWin does nothing.
 */
import React, { useEffect, useRef, useState } from 'react';
import { Animated, Easing, Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { fonts, useColors } from '../theme/ThemeContext';
import { NEW_LOOK } from '../theme/newLook';
import { ParticleConfetti } from '../components/ui/ParticleConfetti';

type Win = { id: number; title: string; line?: string; burst?: boolean };
let seq = 0;
const listeners = new Set<(w: Win | null) => void>();

export function showWin(title: string, line?: string, opts: { burst?: boolean } = {}) {
  if (!NEW_LOOK) return;
  const w = { id: ++seq, title, line, burst: !!opts.burst };
  listeners.forEach((l) => l(w));
}

export function WinLayer() {
  const c = useColors();
  const [win, setWin] = useState<Win | null>(null);
  const a = useRef(new Animated.Value(0)).current;
  const timer = useRef<any>(null);

  useEffect(() => {
    const l = (w: Win | null) => setWin(w);
    listeners.add(l);
    return () => { listeners.delete(l); };
  }, []);

  useEffect(() => {
    if (!win) return;
    a.setValue(0);
    Animated.timing(a, { toValue: 1, duration: 280, easing: Easing.bezier(0.2, 0.8, 0.2, 1), useNativeDriver: true }).start();
    clearTimeout(timer.current);
    timer.current = setTimeout(close, 2100);
    return () => clearTimeout(timer.current);
  }, [win?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const close = () => {
    Animated.timing(a, { toValue: 0, duration: 180, easing: Easing.in(Easing.quad), useNativeDriver: true }).start(() => setWin(null));
  };

  if (!win) return null;
  const scale = a.interpolate({ inputRange: [0, 1], outputRange: [0.92, 1] });
  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="box-none">
      {win.burst ? <ParticleConfetti burstKey={win.id} count={40} durationMs={2200} /> : null}
      <Pressable style={st.wrap} onPress={close} accessibilityRole="alert" accessibilityLabel={`${win.title}. ${win.line || ''}`} testID="win-layer">
        <Animated.View style={[st.card, { backgroundColor: c.background, opacity: a, transform: [{ scale }] }]}>
          <View style={[st.tick, { backgroundColor: c.green }]}><Ionicons name="checkmark" size={34} color="#ffffff" /></View>
          <Text style={[st.title, { color: c.text }]}>{win.title}</Text>
          {win.line ? <Text style={[st.line, { color: c.textMuted }]}>{win.line}</Text> : null}
        </Animated.View>
      </Pressable>
    </View>
  );
}

const st = StyleSheet.create({
  wrap: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 32 },
  card: { alignItems: 'center', paddingVertical: 26, paddingHorizontal: 30, borderRadius: 28, minWidth: 240, maxWidth: 340,
    shadowColor: '#0c2340', shadowOpacity: 0.18, shadowRadius: 30, shadowOffset: { width: 0, height: 12 }, elevation: 10 },
  tick: { width: 64, height: 64, borderRadius: 32, alignItems: 'center', justifyContent: 'center', marginBottom: 12 },
  title: { fontFamily: fonts.displayBlack, fontSize: 24, textAlign: 'center' },
  line: { fontFamily: fonts.body, fontSize: 16, textAlign: 'center', marginTop: 4 },
});
