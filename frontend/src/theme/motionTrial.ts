/**
 * New animations trial (the Owner, 17 Dec 2026): Profile → Appearance, Admins
 * only, this device only, like the colour scheme trial. When it's on:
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
 *  - the big moments are celebrated: daily goal hit, a green / super green
 *    week, breakeven, advancing a COD stage, a new best day or week
 *    (src/components/CelebrationWatcher.tsx)
 *
 * Off for everyone else until the Owner launches it.
 */
import { installGlideSelect } from '../utils/glideSelect';

export const MOTION_TRIAL_KEY = 'loris.motionTrial';

function read(): boolean {
  try {
    return typeof window !== 'undefined' && !!window.localStorage
      && window.localStorage.getItem(MOTION_TRIAL_KEY) === '1';
  } catch {
    return false;
  }
}

/** Whether this device loaded with the new animations on. */
export const MOTION_TRIAL: boolean = read();

/** Switch the trial on or off for this device and reload so every screen picks it up. */
export function setMotionTrial(on: boolean) {
  try {
    if (on) window.localStorage.setItem(MOTION_TRIAL_KEY, '1');
    else window.localStorage.removeItem(MOTION_TRIAL_KEY);
  } catch {
    return;
  }
  try { window.location.reload(); } catch { /* native: next launch */ }
}

/** Where the last tap landed (screen coordinates), for things that grow out of it. */
export const lastTap = { x: 0, y: 0, at: 0 };

if (MOTION_TRIAL && typeof document !== 'undefined') {
  try {
    document.addEventListener('pointerdown', (e: PointerEvent) => {
      lastTap.x = e.clientX;
      lastTap.y = e.clientY;
      lastTap.at = Date.now();
    }, true);
    installGlideSelect();
  } catch { /* ignore */ }
}

/** The last tap if it was just now (a pop-up opening from it), else null. */
export function recentTap(withinMs = 1200): { x: number; y: number } | null {
  return lastTap.at && Date.now() - lastTap.at < withinMs ? { x: lastTap.x, y: lastTap.y } : null;
}
