/**
 * The new look (the Owner, 23 Dec 2026): a trial on the Owner's own phone
 * first. On when this device has loris.newLook = '1' (Profile → Appearance,
 * Admins). Home becomes the sunrise hero and one white sheet
 * (src/components/home/SunriseHero.tsx).
 */
const KEY = 'loris.newLook';

export const NEW_LOOK: boolean = (() => {
  try { return typeof window !== 'undefined' && window.localStorage.getItem(KEY) === '1'; } catch { return false; }
})();

export function setNewLook(on: boolean) {
  try {
    if (on) window.localStorage.setItem(KEY, '1');
    else window.localStorage.removeItem(KEY);
  } catch { return; }
  try { window.location.reload(); } catch { /* native: next launch */ }
}

/** The full look's sky for every other screen's header (and the bar above it). */
export const SKY_TOP = '#2a6fb0';
export const SKY_BOT = '#5aa9d6';
