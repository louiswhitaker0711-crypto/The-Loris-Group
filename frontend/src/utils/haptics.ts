/**
 * Centralized haptic helpers — the same gestures should always feel
 * identical, so wrap expo-haptics in semantic functions.
 *
 * Usage:
 *   import { haptics } from '@/src/utils/haptics';
 *   haptics.tap();        // small tap (toggle a chip, switch a tab)
 *   haptics.success();    // saved, applied, marked complete
 *   haptics.warning();    // confirm before destructive action
 *   haptics.error();      // failure, validation error
 *   haptics.heavy();      // celebration, goal hit
 */
import { Platform } from 'react-native';
import * as Haptics from 'expo-haptics';
import { webBuzz } from './webHaptics';

// On the web app: a light tap on iPhone, a short buzz on Android
// (src/utils/webHaptics.ts; only inside a tap, as browsers require).
const safe = (fn: () => Promise<any>, webMs = 12) => {
  if (Platform.OS === 'web') { webBuzz(webMs); return; }
  try { fn(); } catch { /* ignore */ }
};

export const haptics = {
  tap: () => safe(() => Haptics.selectionAsync()),
  success: () => safe(() => Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success), 20),
  warning: () => safe(() => Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning)),
  error: () => safe(() => Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error)),
  light: () => safe(() => Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light)),
  medium: () => safe(() => Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium)),
  heavy: () => safe(() => Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Heavy), 30),
};
