/**
 * Undo, don't confirm (the Owner, 19 Dec 2026). An action happens straight
 * away and a quiet bar at the bottom offers Undo for a few seconds, instead of
 * an "Are you sure?" pop-up first.
 *
 *   showUndo('Follow-up deleted', { undo: () => restore(), commit: () => api.delete(id) });
 *
 * `commit` (optional) runs when the bar goes without Undo being pressed: use it
 * for deletes, so nothing is really gone until then. `undo` puts things back.
 * A new action commits the one before it. Mount <UndoBar /> once at the root.
 */
import { glassColour } from './nativeFeel';
import React, { useEffect, useRef, useState } from 'react';
import { Animated, Easing, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useColors, fonts } from '../theme/ThemeContext';

type Pending = { id: number; text: string; undo: () => void; commit?: () => void };
const MS = 5000;
let current: Pending | null = null;
let timer: any = null;
let seq = 0;
const listeners = new Set<(p: Pending | null) => void>();
const emit = () => listeners.forEach((l) => l(current));

function finish(commit: boolean) {
  clearTimeout(timer);
  const p = current;
  current = null;
  emit();
  if (p && commit) { try { p.commit?.(); } catch { /* the action shows its own error */ } }
}

export function showUndo(text: string, opts: { undo: () => void; commit?: () => void }) {
  if (current) finish(true);
  current = { id: ++seq, text, undo: opts.undo, commit: opts.commit };
  emit();
  timer = setTimeout(() => finish(true), MS);
}

// Leaving the page commits what's waiting, so a delete isn't lost.
if (typeof window !== 'undefined') {
  try { window.addEventListener('pagehide', () => finish(true)); } catch { /* ignore */ }
}

export function UndoBar() {
  const c = useColors();
  const insets = useSafeAreaInsets();
  const [p, setP] = useState<Pending | null>(current);
  const [shown, setShown] = useState<Pending | null>(current);
  const anim = useRef(new Animated.Value(0)).current;
  useEffect(() => { listeners.add(setP); return () => { listeners.delete(setP); }; }, []);
  useEffect(() => {
    if (p) setShown(p);
    Animated.timing(anim, { toValue: p ? 1 : 0, duration: p ? 220 : 150, easing: Easing.bezier(0.2, 0.8, 0.2, 1), useNativeDriver: false })
      .start(({ finished }) => { if (finished && !p) setShown(null); });
  }, [p, anim]);
  if (!shown) return null;
  return (
    <Animated.View pointerEvents={p ? 'box-none' : 'none'} style={[s.wrap, { bottom: 16 + insets.bottom,
      opacity: anim, transform: [{ translateY: anim.interpolate({ inputRange: [0, 1], outputRange: [12, 0] }) }] }]}>
      <View {...({ dataSet: { glass: '1' } } as any)} style={[s.bar, { backgroundColor: glassColour(c.text, 0.86) }]} accessibilityRole="alert" testID="undo-bar">
        <Text style={[s.text, { color: c.background }]} numberOfLines={1}>{shown.text}</Text>
        <Pressable onPress={() => { const q = current; clearTimeout(timer); current = null; emit(); q?.undo(); }} hitSlop={8}
          style={s.btn} accessibilityRole="button" testID="undo-button">
          <Text style={[s.btnText, { color: c.accent }]}>Undo</Text>
        </Pressable>
      </View>
    </Animated.View>
  );
}

const s = StyleSheet.create({
  wrap: { position: 'absolute', left: 16, right: 16, alignItems: 'center', zIndex: 9999 },
  bar: { width: '100%', maxWidth: 480, minHeight: 52, borderRadius: 14, flexDirection: 'row', alignItems: 'center', paddingLeft: 16, paddingRight: 4,
    shadowColor: '#000', shadowOpacity: 0.2, shadowRadius: 16, shadowOffset: { width: 0, height: 6 } },
  text: { flex: 1, fontFamily: fonts.bodyMedium, fontSize: 15 },
  btn: { paddingHorizontal: 14, paddingVertical: 12 },
  btnText: { fontFamily: fonts.bodyBold, fontSize: 15 },
});
