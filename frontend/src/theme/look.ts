/**
 * Look (the Owner, 1 Dec 2026): a trial of a new colour scheme, "Phthalo &
 * Blossom", that the Owner can switch on for their own device only (Profile →
 * Appearance) and switch off again. Everyone else keeps the Loris look.
 *
 * How it works: the choice is kept on this device (web localStorage) and read
 * once when the app loads, before any screen's styles are built. Every brand
 * colour in the app goes through `lk()`, which returns the colour unchanged in
 * the Loris look and its Phthalo & Blossom match in the trial look. Switching
 * reloads the app so every screen picks it up.
 *
 * Phthalo & Blossom: deep phthalo green in place of the navy, teal in place of
 * the blue, the same cyan, and soft blossom pink in place of the warm amber
 * (main buttons, Gold, wins). Status colours (traffic lights, Bells statuses)
 * never change.
 *
 * This file imports nothing, so anything can use it.
 */

export type Look = 'loris' | 'blossom' | 'teal' | 'navy';

const LOOKS: readonly Look[] = ['loris', 'blossom', 'teal', 'navy'];
const asLook = (v: unknown): Look | null => (LOOKS.includes(v as Look) ? (v as Look) : null);

export const LOOK_KEY = 'loris.look';

/** The office's look, as this device last heard it from the server (Profile → Appearance → Launch). */
export const OFFICE_LOOK_KEY = 'loris.look.office';

function readLook(): Look {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      // This device's own choice wins; otherwise the office's look; otherwise Loris.
      const own = asLook(window.localStorage.getItem(LOOK_KEY));
      if (own) return own;
      return asLook(window.localStorage.getItem(OFFICE_LOOK_KEY)) ?? 'loris';
    }
  } catch {
    // storage blocked: the default look
  }
  return 'loris';
}

/** The look this device loaded with. */
export const LOOK: Look = readLook();
/**
 * Either trial look (Phthalo & Blossom, or Teal & Blossom): the green logo on a
 * white tile, blossom-pink highlights and buttons, phthalo ink.
 */
export const IS_BLOSSOM = LOOK !== 'loris';
/**
 * Sea Blue & Blossom (the Owner, 3 Dec 2026; key 'teal', it replaced Teal &
 * Blossom): the navy surfaces become a bright cyan-into-sea-blue, halfway
 * between the teal and a cyan-led blue, so the app keeps the teal's energy but
 * reads as blue. The original blue logo, the pale sunrise negative on the
 * bands, blossom-pink accents with navy text. Light surfaces and ink stay Loris.
 */
export const IS_TEAL = LOOK === 'teal';
/**
 * Navy & Blossom (the Owner, 2 Dec 2026, the final pick): the Loris navy and
 * blues unchanged, the original blue logo, the soft-sunrise negative (soft
 * cyan into blossom) on dark, and blossom pink as the accent in place of cyan.
 */
export const IS_NAVY = LOOK === 'navy';
/** The trial looks built on the green logo (Phthalo & Blossom, Teal & Blossom). */
export const IS_GREEN_LOGO = IS_BLOSSOM && !IS_NAVY && !IS_TEAL;

/** Switch this device's look and reload so every screen picks it up. */
export function setLook(next: Look) {
  try {
    window.localStorage.setItem(LOOK_KEY, next);
  } catch {
    return;
  }
  try { window.location.reload(); } catch { /* native: takes effect next launch */ }
}

/**
 * The office's look from the server (settings.look). Kept on the device so the
 * next load starts in it; when it changes and this device has no choice of its
 * own, the app reloads once to show it.
 */
export function syncOfficeLook(officeLook: unknown) {
  if (typeof window === 'undefined') return;
  const next: Look = asLook(officeLook) ?? 'loris';
  try {
    const had = asLook(window.localStorage.getItem(OFFICE_LOOK_KEY)) ?? 'loris';
    if (had === next) return;
    if (next !== 'loris') window.localStorage.setItem(OFFICE_LOOK_KEY, next);
    else window.localStorage.removeItem(OFFICE_LOOK_KEY);
    const own = asLook(window.localStorage.getItem(LOOK_KEY));
    if (!own && next !== LOOK) window.location.reload();
  } catch { /* storage blocked */ }
}

// ── Phthalo & Blossom ────────────────────────────────────────────────────────
export const BLOSSOM = {
  phthalo: '#11403d',
  teal: '#0f6f70',
  blossom: '#f4a7bf',
  blossomDeep: '#e98fae',
  blossomSoft: '#f8c3d3',
  onBlossom: IS_NAVY || IS_TEAL ? '#12294a' : '#11403d',
} as const;

/** A main-button fill: the colour given in the Loris look, blossom in the trial. */
export const cta = (loris: string): string => (IS_BLOSSOM ? BLOSSOM.blossom : loris);

/** The logo on dark surfaces in the trial look: cyan into blossom (phthalo would vanish). */
/** Teal & Blossom: the pale sunrise (ice-cyan into blossom), so the top doesn't melt into the teal. */
/** Navy & Blossom: the soft sunrise (soft cyan into blossom). */
export const MARK_GRADIENT_INK = (IS_TEAL
  ? ['#c9f6fb', '#f3eef3', '#f4a7bf']
  : IS_NAVY
  ? ['#5cdcef', '#b3e2ec', '#f4a7bf']
  : ['#22d0ec', '#7fd6e6', '#f4a7bf']) as readonly [string, string, string];

/** Loris colour (lower case) → its Phthalo & Blossom match. */
const HEX: Record<string, string> = {
  // Navy surfaces → phthalo
  '#0c2340': '#11403d', // forest
  '#081a30': '#0a2a28', // deep
  '#12305c': '#13524f',
  '#0e2748': '#0f4441',
  '#163e7a': '#115351',
  '#0f2d57': '#104b49',
  '#12356f': '#105451',
  '#0b1e38': '#0a312f',
  '#08172b': '#0a2a28',
  '#040b15': '#030f0f',
  // Brand blues → teal
  '#1d4fa8': '#0f6f70', // mid / primary
  '#2864d9': '#11807f', // leaf
  '#245dca': '#11807f',
  '#2259c0': '#0f7574',
  '#225bc3': '#0f7a79',
  '#2563a8': '#11807f', // info
  '#0a9bcb': '#0aa5b5', // cyan for graphics on light
  '#086381': '#0d6461', // text-safe accent
  '#0c8eb9': '#0c9aa0', // dark-mode primary
  '#7fb2e5': '#7fd0cc',
  // Ink and text
  '#12294a': '#123e3b',
  '#2a425e': '#2b4542',
  '#51657f': '#52665f',
  // Light surfaces and lines
  '#eef4fa': '#eef4f2',
  '#f8fbfe': '#f8fbfa',
  '#f3f6fb': '#f1f5f4',
  '#f6f8fc': '#f5f8f7',
  '#f0f5fa': '#eff5f3',
  '#e6edf6': '#e4eeec',
  '#e3e9f1': '#e1e9e7',
  '#dbe6f0': '#d9e7e4',
  '#d1deeb': '#d0e0dc',
  '#ddeaf6': '#dcece9',
  '#cbd8e6': '#cbdcd8',
  '#c3cfdd': '#c2d2ce',
  '#9eb4ce': '#9ebdb7',
  // Soft text on dark
  '#b3c5da': '#b3cdc8', // sage
  '#d6e3f1': '#d5e7e3',
  '#9fd8ea': '#a6e3e8',
  '#c0cfdd': '#c0d6d2',
  '#9cabbe': '#9cb6b1',
  // Dark mode surfaces
  '#060e1a': '#061816',
  '#0b1c30': '#0c312f',
  '#11325f': '#15504d',
  '#091727': '#0a2421',
  '#1a4a96': '#1a5a57',
  '#375880': '#3a6b66',
  // Secondary blues: tints, panels, coins, ribbons, planner, posters
  '#e7f0f9': '#e5f0ed',
  '#8ea8c8': '#8eb0a9',
  '#dbe9f6': '#d9ebe7',
  '#10315d': '#14504d',
  '#e4eef8': '#e2eeeb',
  '#0c4a6e': '#0d5855',
  '#07121e': '#061916',
  '#e0f2fe': '#e0f5f2',
  '#7dd3fc': '#8fdcd6',
  '#0e7490': '#0f6f70',
  '#0891b2': '#0a8f95',
  '#f4f8fc': '#f3f8f6',
  '#d6e6f5': '#d4e8e3',
  '#0a8fb0': '#0a9196',
  '#ccdff2': '#cbe2dd',
  '#f8fbfd': '#f7fbfa',
  '#0c1c31': '#0c2b29',
  '#0a1e37': '#0a2f2c',
  '#0284c7': '#0a8f95',
  '#1f53ad': '#0f6f70',
  '#0ea5d7': '#0aa5b5',
  '#0ea5e9': '#0aa5b5',
  '#dfe8f1': '#dde9e6',
  '#b8c5d6': '#b6cbc6',
  '#e6eefc': '#e4efec',
  '#d3e0ed': '#d1e2de',
  '#0b4f63': '#0c5854',
  '#107a94': '#0f7a79',
  '#0d6a86': '#0d6a69',
  '#3d5a85': '#3d635e',
  '#9fb3cc': '#9fbab4',
  '#f1f4f8': '#f0f5f3',
  '#0b223e': '#0a322f',
  '#8fa7c4': '#8fb0a9',
  '#a0b1c6': '#a0b8b2',
  '#3b4e66': '#3b5651',
  '#445f81': '#44665f',
  '#2f5fb3': '#0f7574',
  '#060e19': '#061816',
  '#a8b6c7': '#a8bdb8',
  '#4f6e94': '#4f7570',
  '#184589': '#0f5f60',
  '#eaf2fa': '#e8f2ef',
  // Highlights on dark: cyan → blossom (the Owner, 1 Dec 2026)
  '#22d0ec': '#f4a7bf',
  '#22d3ee': '#f4a7bf',
  // Warm accent → blossom
  '#e7b65c': '#f4a7bf',
};

/**
 * Teal & Blossom: the navy surfaces as teal-cyan (checked before HEX). Every
 * shade still carries white text; the lightest (#22b5c4) only at the bright
 * corner of a gradient whose deep end (#0f7c80) sits under the big numbers.
 * Dark mode keeps the phthalo surfaces from HEX.
 */
const TEAL_HEX: Record<string, string> = {
  '#0c2340': '#125a77', // forest: bars, dark cards
  '#081a30': '#0f4d68', // deep
  '#12305c': '#1772a0',
  '#0e2748': '#14668c',
  '#163e7a': '#1a7fae',
  '#0f2d57': '#156a92',
  '#12356f': '#1772a0',
  '#0b1e38': '#115270',
  '#08172b': '#0f4d68',
  '#0b223e': '#125673',
  '#0a1e37': '#115270',
  '#0c1c31': '#0f4a64',
  '#10315d': '#1772a0',
  '#184589': '#1a7fae',
  '#1d4fa8': '#1772a0', // mid
};

/** The teal-cyan hero gradient: bright corner, deep end under the white numbers. */
export const TEAL_HERO = ['#1dbcd2', '#1898bc', '#1772a0'] as const;

const TEAL_RGB: Record<string, string> = {
  '12,35,64': '18,90,119',
  '8,26,48': '15,77,104',
  '16,32,58': '17,82,112',
  '11,27,47': '17,82,112',
  '9,29,53': '17,82,112',
  '5,12,21': '10,55,75', // glass panels on the bands
};

/** Navy & Blossom: only the accent changes (cyan and the warm amber → blossom); navy, blues and glows stay. */
const NAVY_HEX: Record<string, string> = {
  '#22d0ec': '#f4a7bf',
  '#22d3ee': '#f4a7bf',
  '#e7b65c': '#f4a7bf',
};

/** Loris "r,g,b" → its Phthalo & Blossom match (for rgba() strings). */
const RGB: Record<string, string> = {
  '12,35,64': '17,64,61',
  '8,26,48': '10,42,40',
  '16,32,58': '13,50,49',
  '29,79,168': '15,111,112',
  '40,100,217': '17,128,127',
  '10,155,203': '10,165,181',
  '238,244,250': '238,244,242',
  '231,182,92': '244,167,191',
  // see-through cyan (glows, washes) stays a cool teal-cyan: a pink mist on phthalo looks muddy
  '34,208,236': '20,176,186',
  '34,211,238': '20,176,186',
  '231,240,249': '229,240,237',
  '5,12,21': '4,18,16',
  '160,177,198': '160,184,178',
  '9,22,38': '9,33,31',
  '9,29,53': '10,44,43',
  '8,20,34': '7,28,27',
  '6,14,24': '6,21,19',
  '7,17,29': '7,25,24',
  '11,27,47': '12,41,40',
  '37,99,168': '15,111,112',
  '8,19,33': '7,28,27',
  '36,94,206': '17,128,127',
};

/**
 * A brand colour in this device's look. Pass the Loris colour (a hex or an
 * rgba() string); in the Loris look it comes back unchanged.
 */
export function lk(color: string): string {
  if (!IS_BLOSSOM || typeof color !== 'string') return color;
  const key = color.toLowerCase();
  if (IS_NAVY) return NAVY_HEX[key] ?? color;
  if (IS_TEAL && !TEAL_HEX[key] && !/^rgba?\(/i.test(color.trim())) return NAVY_HEX[key] ?? color;
  const hex = (IS_TEAL && TEAL_HEX[key]) || HEX[key];
  if (hex) return hex;
  const m = /^rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)\s*(,.*)?\)$/i.exec(color.trim());
  if (m) {
    const k = `${m[1]},${m[2]},${m[3]}`;
    const swap = IS_TEAL ? TEAL_RGB[k] : RGB[k];
    if (swap) return m[4] ? `rgba(${swap}${m[4]})` : `rgb(${swap})`;
  }
  return color;
}

/**
 * Every brand colour inside a longer piece of text (a CSS string such as
 * "1px solid #0c2340", a gradient, or an HTML template for a bulletin or PDF)
 * in this device's look. In the Loris look it comes back unchanged.
 */
export function lks(text: string): string {
  if (!IS_BLOSSOM || typeof text !== 'string') return text;
  return text
    .replace(/#[0-9a-fA-F]{6}\b/g, (h) => lk(h))
    .replace(/rgba?\(\s*\d+\s*,\s*\d+\s*,\s*\d+\s*(,[^()]*)?\)/gi, (c) => lk(c));
}
