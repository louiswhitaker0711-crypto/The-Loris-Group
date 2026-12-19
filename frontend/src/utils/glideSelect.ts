/**
 * Fluid switching inside a screen (the Owner, 17 Dec 2026; new animations
 * trial only, src/theme/motionTrial.ts). Web only, and no screen has to change.
 *
 * Whenever you tap an option in a row of options (anything marked selected /
 * not selected: tabs, segment buttons like the sector map's Move map · Plan
 * areas · Mark done, Bells | Spider):
 *
 *  1. the highlight glides from the old option to the new one (a coloured
 *     tile slid underneath, even across a wrapped second row);
 *  (A screen cross-fade with View Transitions was tried and taken out: while
 *  a transition runs the browser swallows the tap, so the option never
 *  changed. Buttons need `aria-selected` as well as accessibilityState, as
 *  react-native-web only turns aria-selected into the page's attribute.)
 *
 * PillTabs / SlidingSegments draw their own gliding tile.
 */
const SPRING = 'cubic-bezier(.2,.8,.2,1)'; // eased, no overshoot (the Owner, 19 Dec 2026)
const GLIDE_MS = 280;
const WAIT_MS = 700;

type Pending = {
  el: HTMLElement;
  parent: HTMLElement;
  from: { l: number; t: number; w: number; h: number };
  bg: string;
  radius: string;
};

const clear = (c: string) => !c || c === 'transparent' || /rgba\(\s*0,\s*0,\s*0,\s*0\s*\)/.test(c);

function box(el: HTMLElement) {
  return { l: el.offsetLeft, t: el.offsetTop, w: el.offsetWidth, h: el.offsetHeight };
}

/** Slide a tile of the old option's colour from where it was to the new option. */
function glide(p: Pending) {
  const to = box(p.el);
  const ghost = document.createElement('div');
  Object.assign(ghost.style, {
    position: 'absolute', left: `${p.from.l}px`, top: `${p.from.t}px`, width: `${p.from.w}px`, height: `${p.from.h}px`,
    background: p.bg, borderRadius: p.radius, pointerEvents: 'none', zIndex: '0',
  } as CSSStyleDeclaration);
  p.parent.insertBefore(ghost, p.parent.firstChild);
  const keep = p.el.style.backgroundColor;
  p.el.style.backgroundColor = 'transparent';
  const anim = ghost.animate([
    { left: `${p.from.l}px`, top: `${p.from.t}px`, width: `${p.from.w}px`, height: `${p.from.h}px` },
    { left: `${to.l}px`, top: `${to.t}px`, width: `${to.w}px`, height: `${to.h}px` },
  ], { duration: GLIDE_MS, easing: SPRING, fill: 'forwards' });
  const done = () => { p.el.style.backgroundColor = keep; ghost.remove(); };
  anim.onfinish = done;
  anim.oncancel = done;
}

export function installGlideSelect() {
  if (typeof document === 'undefined') return;
  document.addEventListener('pointerdown', (e) => {
    const t = e.target as HTMLElement | null;
    const el = t && typeof t.closest === 'function' ? (t.closest('[aria-selected]') as HTMLElement | null) : null;
    if (!el || el.getAttribute('aria-selected') === 'true') return;
    const parent = el.parentElement;
    if (!parent) return;
    const old = Array.from(parent.children).find(
      (c) => c !== el && (c as HTMLElement).getAttribute?.('aria-selected') === 'true') as HTMLElement | undefined;
    if (!old) return;
    const cs = getComputedStyle(old);
    const pending: Pending | null = clear(cs.backgroundColor) || getComputedStyle(parent).position === 'static'
      ? null
      : { el, parent, from: box(old), bg: cs.backgroundColor, radius: cs.borderRadius };

    let released = false;
    const release = () => { released = true; };
    document.addEventListener('pointerup', release, { once: true, capture: true });
    document.addEventListener('pointercancel', release, { once: true, capture: true });

    // Wait for the tap to land and the new option to be chosen.
    const chosen = () => new Promise<boolean>((resolve) => {
      const start = Date.now();
      const tick = () => {
        if (el.getAttribute('aria-selected') === 'true') return resolve(true);
        if (Date.now() - start > WAIT_MS || (released && Date.now() - start > 250)) return resolve(false);
        requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
    });

    chosen().then((ok) => { if (ok && pending) glide(pending); });
  }, true);
}
