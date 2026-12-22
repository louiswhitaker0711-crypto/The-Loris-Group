/**
 * New animations (the Owner, 17 Dec 2026): tried by the Owner, then launched
 * for everyone the same evening. On for every device unless switched off in
 * Profile → Appearance (Admins see the switch; '0' in loris.motionTrial = off).
 * When it's on:
 *
 *  - pop-ups, sheets and the side menu grow out of the spot you tapped
 *    (src/components/ui/OriginModal.tsx, the side menu)
 *  - the chosen pill glides between tabs, and the screen cross-fades when you
 *    switch view (PillTabs, SlidingSegments, src/utils/glideSelect.ts)
 *  - screens open out of where you tapped; Back slides back (src/nav/AppShell.tsx)
 *  - every save button fills while it saves, then turns into a tick
 *    (src/utils/saveProgress.ts, driven by the API client)
 *  - loading screens show the shape of the page instead of a spinner
 *    (src/components/ui/PageSkeleton.tsx)
 *  - numbers count up, cards arrive in turn, buttons sink when pressed, and
 *    the big header shrinks as you scroll (src/utils/polish.ts)
 *  - the big moments are celebrated: daily goal hit, a green / super green
 *    week, breakeven, advancing a COD stage, a new best day or week
 *    (src/components/CelebrationWatcher.tsx)
 *
 */
import { installGlideSelect } from '../utils/glideSelect';
import { installPolish } from '../utils/polish';
import { installNativeFeel } from '../utils/nativeFeel';

export const MOTION_TRIAL_KEY = 'loris.motionTrial';

function read(): boolean {
  try {
    return typeof window !== 'undefined' && !!window.localStorage
      && window.localStorage.getItem(MOTION_TRIAL_KEY) !== '0';
  } catch {
    return false;
  }
}

/** Whether this device loaded with the new animations on. */
export const MOTION_TRIAL: boolean = read();

/** Switch the trial on or off for this device and reload so every screen picks it up. */
export function setMotionTrial(on: boolean) {
  try {
    if (on) window.localStorage.removeItem(MOTION_TRIAL_KEY);
    else window.localStorage.setItem(MOTION_TRIAL_KEY, '0');
  } catch {
    return;
  }
  try { window.location.reload(); } catch { /* native: next launch */ }
}

/** Where the last tap landed (screen coordinates), for things that grow out of it. */
export const lastTap = { x: 0, y: 0, at: 0 };

// Haptics, tap targets and frosted glass are always on (not animations).
installNativeFeel();

if (MOTION_TRIAL && typeof document !== 'undefined') {
  try {
    document.addEventListener('pointerdown', (e: PointerEvent) => {
      lastTap.x = e.clientX;
      lastTap.y = e.clientY;
      lastTap.at = Date.now();
    }, true);
    installGlideSelect();
    installPolish();
  } catch { /* ignore */ }
}

/** The last tap if it was just now (a pop-up opening from it), else null. */
export function recentTap(withinMs = 1200): { x: number; y: number } | null {
  return lastTap.at && Date.now() - lastTap.at < withinMs ? { x: lastTap.x, y: lastTap.y } : null;
}
