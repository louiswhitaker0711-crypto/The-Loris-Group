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

/**
 * The sky follows the real daylight (the Owner, 23 Dec 2026: "in the UK at the
 * moment it's dark"): how high the sun is over the office (West Yorkshire)
 * right now, worked out from the date and time (NOAA's short formula, good to
 * a degree or so). Negative = below the horizon.
 */
const LAT = 53.8;
const LON = -1.8;
export function sunElevation(d: Date = new Date()): number {
  const rad = Math.PI / 180;
  const t = d.getTime() / 86400000 + 2440587.5 - 2451545.0; // days since J2000
  const g = (357.529 + 0.98560028 * t) * rad;                 // mean anomaly
  const q = 280.459 + 0.98564736 * t;                          // mean longitude
  const L = (q + 1.915 * Math.sin(g) + 0.020 * Math.sin(2 * g)) * rad;
  const e = (23.439 - 0.00000036 * t) * rad;
  const ra = Math.atan2(Math.cos(e) * Math.sin(L), Math.cos(L));
  const dec = Math.asin(Math.sin(e) * Math.sin(L));
  const gmst = (18.697374558 + 24.06570982441908 * t) % 24;
  const lst = (gmst * 15 + LON) * rad;
  const ha = lst - ra;
  const sinAlt = Math.sin(LAT * rad) * Math.sin(dec) + Math.cos(LAT * rad) * Math.cos(dec) * Math.cos(ha);
  return Math.asin(sinAlt) / rad;
}

export type SkyNow = { top: string; bottom: string; stars: number; phase: 'night' | 'twilight' | 'golden' | 'day' };
/** Two sky colours for the sun's height now, and how bright the stars are. */
export function skyNow(d: Date = new Date()): SkyNow {
  const el = sunElevation(d);
  const morning = d.getHours() < 12;
  if (el < -10) return { top: '#060f22', bottom: '#1b2c52', stars: 0.85, phase: 'night' };
  if (el < -3) return { top: '#0c2340', bottom: morning ? '#5d4a86' : '#4a3a74', stars: 0.5, phase: 'twilight' };
  if (el < 3) return { top: '#1d3563', bottom: morning ? '#e39ab3' : '#d9785f', stars: 0.15, phase: 'twilight' };
  if (el < 12) return { top: '#27467e', bottom: morning ? '#f0b6c4' : '#e8a17d', stars: 0, phase: 'golden' };
  return { top: '#2a6fb0', bottom: '#7cc4e4', stars: 0, phase: 'day' };
}

/** The full look's sky for every other screen's header (and the bar above it):
 *  the same daylight as Home's, worked out when the app opens. */
const SKY_AT_LOAD = skyNow();
export const SKY_TOP = SKY_AT_LOAD.top;
export const SKY_BOT = SKY_AT_LOAD.phase === 'day' ? '#5aa9d6' : SKY_AT_LOAD.phase === 'golden' ? '#4f6fa8' : SKY_AT_LOAD.top === '#060f22' ? '#16284a' : '#2c3f72';
