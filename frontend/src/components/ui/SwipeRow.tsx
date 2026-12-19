/**
 * SwipeRow — swipe a row left to do its one action, e.g. tick a follow-up
 * (the Owner, 19 Dec 2026). It follows the finger, settles back if let go
 * early, and slides away calmly when done. Taps still work as before, and the
 * same action is always on a button too: swiping is a shortcut, not the only way.
 */
import React, { useMemo, useRef } from 'react';
import { Animated, Easing, PanResponder, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useColors, fonts } from '../../theme/ThemeContext';
import { MOTION_TRIAL } from '../../theme/motionTrial';

const THRESHOLD = 96;
const EASE = Easing.bezier(0.2, 0.8, 0.2, 1);

export function SwipeRow({ onSwipe, label = 'Done', children }: { onSwipe: () => void; label?: string; children: React.ReactNode }) {
  const c = useColors();
  const x = useRef(new Animated.Value(0)).current;
  const pan = useMemo(() => PanResponder.create({
    onMoveShouldSetPanResponder: (_e, g) => Math.abs(g.dx) > 10 && Math.abs(g.dx) > Math.abs(g.dy) * 1.5,
    onPanResponderMove: (_e, g) => x.setValue(Math.min(0, g.dx)),
    onPanResponderRelease: (_e, g) => {
      if (g.dx < -THRESHOLD) {
        Animated.timing(x, { toValue: -420, duration: 200, easing: EASE, useNativeDriver: false }).start(() => {
          onSwipe();
          Animated.timing(x, { toValue: 0, duration: 0, useNativeDriver: false }).start();
        });
      } else {
        Animated.timing(x, { toValue: 0, duration: 220, easing: EASE, useNativeDriver: false }).start();
      }
    },
    onPanResponderTerminate: () => Animated.timing(x, { toValue: 0, duration: 220, easing: EASE, useNativeDriver: false }).start(),
  }), [onSwipe, x]);

  if (!MOTION_TRIAL) return <>{children}</>;
  return (
    <View style={s.wrap}>
      <View style={[StyleSheet.absoluteFill, s.under, { backgroundColor: c.green }]} aria-hidden>
        <Text style={s.label}>{label}</Text>
        <Ionicons name="checkmark" size={18} color="#ffffff" />
      </View>
      <Animated.View {...pan.panHandlers} style={{ backgroundColor: c.background, transform: [{ translateX: x }], touchAction: 'pan-y' } as any}>
        {children}
      </Animated.View>
    </View>
  );
}

const s = StyleSheet.create({
  wrap: { position: 'relative', overflow: 'hidden', borderRadius: 10 },
  under: { flexDirection: 'row', alignItems: 'center', justifyContent: 'flex-end', gap: 6, paddingRight: 16 },
  label: { fontFamily: fonts.bodyBold, fontSize: 14, color: '#ffffff' },
});

export default SwipeRow;
