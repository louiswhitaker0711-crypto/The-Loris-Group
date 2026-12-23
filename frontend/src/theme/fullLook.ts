/**
 * The full look's house rules (the Owner, 23 Dec 2026), on the new look trial
 * device only (NEW_LOOK, Profile → Appearance). Web only. Installed once at
 * start-up from app/_layout.tsx; no screen has to change for these:
 *
 *  - Headings in normal words: small "TIMES IN CAPS" labels (textTransform
 *    uppercase, ~180 places) show as written, with no wide letter spacing.
 *  - No coloured stripe down the left of cards (borderLeftWidth 3px+).
 *  - No em dashes on screen: " — " reads as ", " and a lone "—" (no value)
 *    as "–". Display only; what people type is never changed.
 *  - No sparkle icons: Ionicons "sparkles" shows as a light bulb.
 *  - Less glass: only the frosted bar that fades in on scroll
 *    (data-glass="bar") still blurs; pop-up backdrops are a plain dim.
 *
 * The font (Figtree in place of Inter / Jakarta / Space Grotesk / Unbounded)
 * is swapped where the fonts load, in app/_layout.tsx.
 */
import { Ionicons } from '@expo/vector-icons';
import { NEW_LOOK } from './newLook';

// The grain on the sky: a tiny noise tile, very faint (the Owner: "too flat").
const GRAIN = "url(\"data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='160' height='160'><filter id='n'><feTurbulence type='fractalNoise' baseFrequency='0.85' numOctaves='2' stitchTiles='stitch'/><feColorMatrix values='0 0 0 0 1  0 0 0 0 1  0 0 0 0 1  0 0 0 0.55 0'/></filter><rect width='100%' height='100%' filter='url(%23n)'/></svg>\")";
const CSS = `
[data-glass]:not([data-glass="bar"]){-webkit-backdrop-filter:none!important;backdrop-filter:none!important}
[data-grain]{background-image:${GRAIN};opacity:.07;mix-blend-mode:overlay}
`;

const UPPER = /text-transform:\s*uppercase/i;
const FAMILY = /font-family:\s*([^;}]+)/i;

let SWAP: Record<string, string> = {};
let resweep: (() => void) | null = null;
/** Point every style rule that uses one of these font names at another
 *  (the font trial; see app/_layout.tsx). */
export function setFamilySwap(map: Record<string, string>) {
  SWAP = map;
  if (resweep) resweep();
}
const LEFT = /border-left-width:\s*(\d+(?:\.\d+)?)px/i;

function sweepRules(extra: CSSStyleSheet, seen: WeakMap<CSSStyleSheet, number>) {
  for (const sheet of Array.from(document.styleSheets)) {
    if (sheet === extra) continue;
    let rules: CSSRuleList;
    try { rules = sheet.cssRules; } catch { continue; }
    const from = seen.get(sheet) ?? 0;
    if (rules.length === from) continue;
    seen.set(sheet, rules.length);
    for (let i = from; i < rules.length; i++) {
      const r = rules[i] as CSSStyleRule;
      if (!r || !r.selectorText || !r.cssText) continue;
      const t = r.cssText;
      try {
        if (UPPER.test(t)) extra.insertRule(`${r.selectorText}{text-transform:none!important;letter-spacing:0!important}`, extra.cssRules.length);
        const f = FAMILY.exec(t);
        if (f) {
          const first = f[1].split(',')[0].trim().replace(/^["']|["']$/g, '');
          const to = SWAP[first];
          if (to) extra.insertRule(`${r.selectorText}{font-family:"${to}",${f[1]}!important}`, extra.cssRules.length);
        }
        const m = LEFT.exec(t);
        if (m && Number(m[1]) >= 3) extra.insertRule(`${r.selectorText}{border-left-width:0!important}`, extra.cssRules.length);
      } catch { /* odd selector: skip */ }
    }
  }
}

const SKIP = new Set(['INPUT', 'TEXTAREA', 'SCRIPT', 'STYLE']);
function fixText(node: Node) {
  if (node.nodeType === 3) {
    const v = node.nodeValue || '';
    if (v.indexOf('—') === -1) return;
    const p = node.parentElement;
    if (!p || SKIP.has(p.tagName) || p.isContentEditable) return;
    const next = v.trim() === '—' ? v.replace('—', '–') : v.replace(/\s*—\s*/g, ', ');
    if (next !== v) node.nodeValue = next;
    return;
  }
  if (node.nodeType === 1 && !SKIP.has((node as Element).tagName)) {
    const w = document.createTreeWalker(node, NodeFilter.SHOW_TEXT);
    let n: Node | null;
    while ((n = w.nextNode())) fixText(n);
  }
}

let done = false;
export function installFullLook() {
  if (done || !NEW_LOOK || typeof document === 'undefined') return;
  done = true;
  try {
    const gm: any = (Ionicons as any).glyphMap;
    if (gm) {
      if (gm['bulb'] != null) gm['sparkles'] = gm['bulb'];
      if (gm['bulb-outline'] != null) gm['sparkles-outline'] = gm['bulb-outline'];
      if (gm['bulb-sharp'] != null) gm['sparkles-sharp'] = gm['bulb-sharp'];
    }
  } catch { /* ignore */ }
  try {
    const style = document.createElement('style');
    style.setAttribute('data-hub', 'full-look');
    style.textContent = CSS;
    document.head.appendChild(style);
    const extra = style.sheet as CSSStyleSheet;
    let seen = new WeakMap<CSSStyleSheet, number>();
    const sweep = () => sweepRules(extra, seen);
    resweep = () => { seen = new WeakMap(); sweep(); };
    sweep();
    window.setInterval(sweep, 400);
    const start = () => {
      fixText(document.body);
      new MutationObserver((ms) => {
        for (const m of ms) {
          if (m.type === 'characterData') fixText(m.target);
          else m.addedNodes.forEach(fixText);
        }
      }).observe(document.body, { childList: true, subtree: true, characterData: true });
    };
    if (document.body) start(); else window.addEventListener('DOMContentLoaded', start);
  } catch { /* ignore */ }
}
