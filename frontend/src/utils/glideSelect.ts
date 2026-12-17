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
 *  2. the rest of the screen cross-fades from the old view to the new one
 *     (the browser's View Transitions, where the phone has them: iOS 18+),
 *     while the row of options itself stays crisp.
 *
 * PillTabs / SlidingSegments draw their own gliding tile; here they only get
 * the cross-fade.
 */
const SPRING = 'cubic-bezier(.25,1.2,.4,1)';
const GLIDE_MS = 300;
const WAIT_MS = 700;
const GROUP_NAME = 'hub-options';

const CSS = `
::view-transition-old(root),::view-transition-new(root){animation-duration:.22s;animation-timing-function:ease-out}
::view-transition-old(${GROUP_NAME}){display:none}
::view-transition-new(${GROUP_NAME}){animation:none}
`;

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
  try {
    const style = document.createElement('style');
    style.setAttribute('data-hub', 'glide-select');
    style.textContent = CSS;
    document.head.appendChild(style);
  } catch { return; }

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

    const vt = (document as any).startViewTransition as undefined | ((cb: () => Promise<void>) => any);
    if (typeof vt === 'function') {
      // The options row keeps its own live look; the rest of the screen cross-fades.
      parent.style.setProperty('view-transition-name', GROUP_NAME);
      try {
        const tr = vt.call(document, async () => {
          const ok = await chosen();
          if (ok && pending) glide(pending);
        });
        const tidy = () => parent.style.removeProperty('view-transition-name');
        tr?.finished?.then(tidy, tidy);
      } catch {
        parent.style.removeProperty('view-transition-name');
      }
    } else {
      chosen().then((ok) => { if (ok && pending) glide(pending); });
    }
  }, true);
}
