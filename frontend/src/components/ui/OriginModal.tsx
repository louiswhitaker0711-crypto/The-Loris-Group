/**
 * OriginModal — React Native's Modal, but with the new animations trial on
 * (src/theme/motionTrial.ts) the pop-up grows out of the spot you tapped and
 * shrinks back into it when it closes (the Owner, 17 Dec 2026).
 *
 * A drop-in for `Modal` from 'react-native' (same props). With the trial off
 * it IS the plain Modal, so nothing changes for anyone else.
 *
 * While it closes, the last open content is kept on screen, so a pop-up whose
 * contents read state that's just been cleared (`visible={!!rowEdit}`) can't
 * crash on the way out.
 */
import React, { useEffect, useRef, useState } from 'react';
import { Animated, Easing, Modal as RNModal, ModalProps, Platform, StyleSheet, useWindowDimensions } from 'react-native';
import { MOTION_TRIAL, recentTap } from '../../theme/motionTrial';

export function OriginModal(props: ModalProps & { children?: React.ReactNode }) {
  if (!MOTION_TRIAL) return <RNModal {...props} />;
  return <GrowingModal {...props} />;
}

function GrowingModal({ visible = true, children, animationType: _ignored, ...rest }: ModalProps & { children?: React.ReactNode }) {
  const { width, height } = useWindowDimensions();
  const [shown, setShown] = useState(visible);
  const [origin, setOrigin] = useState<{ x: number; y: number } | null>(null);
  const anim = useRef(new Animated.Value(visible ? 1 : 0)).current;
  const kept = useRef<React.ReactNode>(children);
  if (visible) kept.current = children;

  useEffect(() => {
    if (visible) {
      setOrigin(recentTap());
      setShown(true);
      anim.setValue(0);
      Animated.spring(anim, { toValue: 1, damping: 20, stiffness: 260, mass: 0.8, useNativeDriver: Platform.OS !== 'web' }).start();
    } else if (shown) {
      Animated.timing(anim, { toValue: 0, duration: 150, easing: Easing.in(Easing.cubic), useNativeDriver: Platform.OS !== 'web' })
        .start(() => setShown(false));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible]);

  const ox = origin ? origin.x : width / 2;
  const oy = origin ? origin.y : height / 2;
  const style = {
    opacity: anim.interpolate({ inputRange: [0, 0.5, 1], outputRange: [0, 0.9, 1] }),
    transform: [{ scale: anim.interpolate({ inputRange: [0, 1], outputRange: [origin ? 0.35 : 0.9, 1] }) }],
    transformOrigin: `${ox}px ${oy}px`,
  } as any;

  return (
    <RNModal {...rest} visible={shown} animationType="none">
      <Animated.View style={[StyleSheet.absoluteFill, style]}>
        {visible ? children : kept.current}
      </Animated.View>
    </RNModal>
  );
}

export default OriginModal;
