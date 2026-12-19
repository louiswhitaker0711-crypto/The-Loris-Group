/**
 * Collapse — a fold that glides open to its height and back (the Owner,
 * 19 Dec 2026: "no jumps"). 0.28s, eased, no overshoot; the content fades in
 * just behind the height. Once open it sizes itself normally, so content that
 * grows later isn't clipped. Content stays mounted after the first open.
 */
import React, { useEffect, useRef, useState } from 'react';
import { Animated, Easing, LayoutChangeEvent, View } from 'react-native';
import { MOTION_TRIAL } from '../../theme/motionTrial';

const EASE = Easing.bezier(0.2, 0.8, 0.2, 1);

export function Collapse({ open, children }: { open: boolean; children: React.ReactNode }) {
  const [mounted, setMounted] = useState(open);
  const [settled, setSettled] = useState(open);
  const h = useRef(0);
  const anim = useRef(new Animated.Value(open ? 1 : 0)).current;
  const [measured, setMeasured] = useState(0);

  useEffect(() => {
    if (!MOTION_TRIAL) { setMounted(open); setSettled(open); return; }
    if (open) setMounted(true);
    setSettled(false);
    Animated.timing(anim, { toValue: open ? 1 : 0, duration: open ? 280 : 200, easing: EASE, useNativeDriver: false })
      .start(({ finished }) => { if (finished) setSettled(open); });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  if (!MOTION_TRIAL) return open ? <View>{children}</View> : null;
  if (!mounted) return null;
  const onLayout = (e: LayoutChangeEvent) => {
    const nh = e.nativeEvent.layout.height;
    if (Math.abs(nh - h.current) > 1) { h.current = nh; setMeasured(nh); }
  };
  if (settled && open) return <View onLayout={onLayout}>{children}</View>;
  return (
    <Animated.View style={{ overflow: 'hidden', height: anim.interpolate({ inputRange: [0, 1], outputRange: [0, measured || 1] }) }}>
      <Animated.View onLayout={onLayout} style={{ position: 'absolute', left: 0, right: 0, top: 0,
        opacity: anim.interpolate({ inputRange: [0, 0.4, 1], outputRange: [0, 0, 1] }) }}>
        {children}
      </Animated.View>
    </Animated.View>
  );
}

export default Collapse;
