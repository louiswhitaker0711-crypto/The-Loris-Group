/**
 * Polish (the Owner, 17 Dec 2026; part of the new animations,
 * src/theme/motionTrial.ts). Web only, and no screen has to change:
 *
 *  - Numbers count up: a big number (16px type or larger, e.g. Bells totals,
 *    KPIs, "32 / 60") ticks up to its value when it appears, and from its old
 *    value to its new one when it changes. Only the screen's text is animated;
 *    it always ends on exactly what the app wrote.
 *  - Cards arrive in turn: when three or more things land on screen at once
 *    (a screen's cards once its data has loaded, Bells rows), they slide in
 *    one after another instead of all at once.
 *  - Press feedback everywhere: every button and card sinks a touch while
 *    it's held.
 *  - The big header shrinks as you scroll: the page's scroll position feeds
 *    the header (src/components/nav/Masthead.tsx) on every screen.
 *  - Rolling numbers (the Owner, 22 Dec 2026): when a big number changes
 *    (a sign-up saved, a Bells total), it rolls up (or down) into its new
 *    value with a soft blur, like iOS, instead of just swapping.
 *  - Symbol replace (the Owner, 22 Dec 2026): when an icon changes (a tick
 *    filling in, a chevron flipping, the menu turning into a cross), the new
 *    one blurs and scales in rather than snapping.
 */
import { pageScrollY } from '../theme/pageScroll';

const COUNT_MS = 650;
const STAGGER_MS = 45;
const STAGGER_MAX = 12;
const NUM = /£?\d[\d,]*(?:\.\d+)?/g;
/** Text that is a number, a money amount, a percentage or "32 / 60", and nothing else. */
const NUMERIC = /^\s*(?:£?\d[\d,]*(?:\.\d+)?%?)(?:\s*\/\s*£?\d[\d,]*(?:\.\d+)?%?)?\s*$/;

const CSS = `
[role="button"],button,a[href]{transition:transform .16s cubic-bezier(.2,.8,.3,1)}
[role="button"]:active,button:active,a[href]:active{transform:scale(.97)}
[role="tab"]:active,[aria-selected]:active{transform:scale(.95)}
`;

// ── Numbers count up ─────────────────────────────────────────────────────────
const tweening = new WeakMap<Text, number>();
const writing = new WeakSet<Text>();

function nums(s: string): number[] {
  return (s.match(NUM) || []).map((t) => Number(t.replace(/[£,]/g, '')));
}

function render(template: string, values: number[], decimals: number[]): string {
  let i = 0;
  return template.replace(NUM, (tok) => {
    const v = values[i];
    const d = decimals[i++];
    let out = d > 0 ? v.toFixed(d) : String(Math.round(v));
    if (tok.includes(',')) out = Number(out).toLocaleString('en-GB', { minimumFractionDigits: d, maximumFractionDigits: d });
    return (tok.startsWith('£') ? '£' : '') + out;
  });
}

const EASE = 'cubic-bezier(.2,.8,.2,1)';

/** Rolling numbers: the changed number rolls in from below (up) or above (down). */
function roll(el: HTMLElement, up: boolean) {
  if (typeof el.animate !== 'function') return;
  const prev = el.style.display;
  if (getComputedStyle(el).display === 'inline') el.style.display = 'inline-block';
  const a = el.animate([
    { transform: `translateY(${up ? '0.5em' : '-0.5em'})`, opacity: 0, filter: 'blur(2px)' },
    { transform: 'none', opacity: 1, filter: 'none' },
  ], { duration: 300, easing: EASE });
  a.onfinish = () => { el.style.display = prev; };
}

const ICON_FONT = /ionicons|material|fontawesome|feather/i;
/** Symbol replace: an icon that changes blurs and scales in. */
function iconSwap(node: Text, fromText: string | null): boolean {
  const el = node.parentElement;
  if (!el || fromText === null || fromText === node.data) return false;
  if (!ICON_FONT.test(getComputedStyle(el).fontFamily || '')) return false;
  if (typeof el.animate !== 'function') return true;
  const prev = el.style.display;
  if (getComputedStyle(el).display === 'inline') el.style.display = 'inline-block';
  const a = el.animate([
    { transform: 'scale(0.4)', opacity: 0, filter: 'blur(3px)' },
    { transform: 'scale(1)', opacity: 1, filter: 'none' },
  ], { duration: 260, easing: EASE });
  a.onfinish = () => { el.style.display = prev; };
  return true;
}

function countUp(node: Text, fromText: string | null) {
  if (iconSwap(node, fromText)) return;
  const target = node.data;
  if (!NUMERIC.test(target)) return;
  const el = node.parentElement;
  if (!el) return;
  const size = parseFloat(getComputedStyle(el).fontSize || '0');
  if (size < 16) return;
  const to = nums(target);
  if (!to.length || to.some((v) => !Number.isFinite(v) || v > 1_000_000)) return;
  const changed = !!fromText && NUMERIC.test(fromText);
  const from = changed ? nums(fromText as string) : to.map(() => 0);
  if (from.length !== to.length || from.every((v, i) => v === to[i])) return;
  // A number that changes rolls into place; one that first appears counts up.
  if (changed) {
    const running = tweening.get(node);
    if (running) { cancelAnimationFrame(running); tweening.delete(node); }
    const i = to.findIndex((v, k) => v !== from[k]);
    roll(el, to[i] > from[i]);
    return;
  }
  const decimals = (target.match(NUM) || []).map((t) => (t.split('.')[1] || '').length);
  const prev = tweening.get(node);
  if (prev) cancelAnimationFrame(prev);
  const start = performance.now();
  const step = (now: number) => {
    const t = Math.min(1, (now - start) / COUNT_MS);
    const e = 1 - Math.pow(1 - t, 3);
    writing.add(node);
    node.data = t >= 1 ? target : render(target, to.map((v, i) => from[i] + (v - from[i]) * e), decimals);
    if (t < 1) tweening.set(node, requestAnimationFrame(step));
    else tweening.delete(node);
  };
  tweening.set(node, requestAnimationFrame(step));
}

function textNodesIn(el: Node, out: Text[] = []): Text[] {
  if (el.nodeType === 3) { out.push(el as Text); return out; }
  el.childNodes.forEach((c) => textNodesIn(c, out));
  return out;
}

// ── Cards arrive in turn ─────────────────────────────────────────────────────
function stagger(parent: Element, added: HTMLElement[]) {
  const vh = window.innerHeight;
  let i = 0;
  for (const el of added) {
    if (i >= STAGGER_MAX) break;
    if (typeof el.animate !== 'function') continue;
    const r = el.getBoundingClientRect();
    if (r.height < 8 || r.top > vh || r.bottom < 0) continue;
    el.animate(
      [{ opacity: 0, transform: 'translateY(8px)' }, { opacity: 1, transform: 'none' }],
      { duration: 300, delay: i * STAGGER_MS, easing: 'cubic-bezier(.2,.8,.2,1)', fill: 'backwards' },
    );
    i += 1;
  }
}

// ── Header shrinks on scroll ─────────────────────────────────────────────────
/** Back keeps your place (the Owner, 19 Dec 2026): each screen's last scroll
 *  position, by route, for AppShell to put back if a screen comes back at the top. */
export const scrollMemory = new Map<string, number>();
let currentPath = '';
export function setScrollPath(p: string) { currentPath = p; }

/** The screen's own scroller inside `root`: the biggest visible vertical one. */
export function pageScroller(root: HTMLElement | null): HTMLElement | null {
  if (!root) return null;
  let best: HTMLElement | null = null;
  root.querySelectorAll<HTMLElement>('*').forEach((el) => {
    if (el.scrollHeight <= el.clientHeight + 4 || el.clientHeight < window.innerHeight * 0.45 || !el.offsetParent) return;
    const oy = getComputedStyle(el).overflowY;
    if (oy !== 'auto' && oy !== 'scroll') return;
    if (!best || el.clientHeight > best.clientHeight) best = el;
  });
  return best;
}

function onScroll(e: Event) {
  const t = e.target as HTMLElement | null;
  if (!t || t.nodeType !== 1) return;
  // The page's own scroller: tall and vertical, not a picker or a sideways row.
  if (t.clientHeight < window.innerHeight * 0.45 || t.scrollHeight <= t.clientHeight + 4) return;
  if (t.closest('[aria-modal="true"]')) return;
  pageScrollY.value = t.scrollTop;
  if (currentPath) scrollMemory.set(currentPath, t.scrollTop);
}

export function installPolish() {
  if (typeof document === 'undefined' || typeof MutationObserver === 'undefined') return;
  try {
    const style = document.createElement('style');
    style.setAttribute('data-hub', 'polish');
    style.textContent = CSS;
    document.head.appendChild(style);
    // iOS only shows :active once the page listens for touches.
    document.addEventListener('touchstart', () => {}, { passive: true });
    document.addEventListener('scroll', onScroll, { capture: true, passive: true });
  } catch { return; }

  const obs = new MutationObserver((records) => {
    const batches = new Map<Element, HTMLElement[]>();
    for (const r of records) {
      if (r.type === 'characterData') {
        const node = r.target as Text;
        if (writing.has(node)) { writing.delete(node); continue; }
        countUp(node, r.oldValue);
        continue;
      }
      // React often swaps a text node for a new one: count from the old one.
      const removedText = Array.from(r.removedNodes).find((n) => n.nodeType === 3) as Text | undefined;
      r.addedNodes.forEach((n) => {
        if (n.nodeType === 3) { countUp(n as Text, removedText ? removedText.data : null); return; }
        if (n.nodeType !== 1) return;
        const el = n as HTMLElement;
        if (el.closest('[data-hub-nostagger]')) return;
        textNodesIn(el).forEach((t) => countUp(t, null));
        const p = r.target as Element;
        const list = batches.get(p) || [];
        list.push(el);
        batches.set(p, list);
      });
    }
    batches.forEach((added, parent) => {
      if (added.length >= 3) { stagger(parent, added); return; }
      // A card that turns up on its own (data just loaded) fades in instead
      // of popping in (the Owner, 19 Dec 2026: "no jumps").
      const vw = window.innerWidth;
      added.forEach((el) => {
        if (typeof el.animate !== 'function') return;
        const r = el.getBoundingClientRect();
        if (r.height < 48 || r.width < vw * 0.6 || r.top > window.innerHeight || r.bottom < 0) return;
        el.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 240, easing: 'ease-out' });
      });
    });
  });
  const start = () => obs.observe(document.body, { childList: true, subtree: true, characterData: true, characterDataOldValue: true });
  if (document.body) start(); else document.addEventListener('DOMContentLoaded', start);
}
