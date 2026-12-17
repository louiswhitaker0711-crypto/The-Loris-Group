/**
 * LoadingSkeleton — a screen's "still loading" spot (the Owner, 17 Dec 2026).
 * With the new animations trial on (src/theme/motionTrial.ts) it shows the
 * shape of what's coming (shimmering cards or rows) instead of a spinner, so
 * the screen feels like it's arriving rather than waiting. With it off it's
 * exactly the ActivityIndicator it replaced (same props).
 */
import React from 'react';
import { ActivityIndicator, ActivityIndicatorProps, View } from 'react-native';
import { MOTION_TRIAL } from '../../theme/motionTrial';
import { Skeleton } from './Skeleton';

export function LoadingSkeleton({ kind = 'page', ...props }: ActivityIndicatorProps & { kind?: 'page' | 'rows' }) {
  if (!MOTION_TRIAL) return <ActivityIndicator {...props} />;
  return (
    <View style={[{ alignSelf: 'stretch', width: '100%', paddingHorizontal: kind === 'page' ? 16 : 0, paddingVertical: 8 }, props.style]}
      accessibilityLabel={props.accessibilityLabel ?? 'Loading'} accessibilityRole="progressbar">
      <Skeleton.List kind={kind === 'page' ? 'card' : 'row'} count={3} />
    </View>
  );
}

export default LoadingSkeleton;
