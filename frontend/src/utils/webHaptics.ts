/**
 * Haptics on the web app (the Owner, 22 Dec 2026). Android phones buzz with
 * navigator.vibrate. iPhones have no vibrate, but Safari (iOS 18+) gives a
 * light tap when a switch is flicked, so a hidden switch is flicked for us.
 * Either only works inside a tap (the browser's rule), so call it from a
 * press, never on a timer. Throttled so one tap never buzzes twice.
 */
let last = 0;

function iosTap() {
  try {
    const label = document.createElement('label');
    label.setAttribute('aria-hidden', 'true');
    label.style.display = 'none';
    const input = document.createElement('input');
    input.type = 'checkbox';
    input.setAttribute('switch', '');
    label.appendChild(input);
    document.head.appendChild(label);
    label.click();
    document.head.removeChild(label);
  } catch { /* nothing to do */ }
}

/** One light tap (or a short buzz on Android: `ms`). */
export function webBuzz(ms = 12) {
  if (typeof document === 'undefined') return;
  const now = Date.now();
  if (now - last < 70) return;
  last = now;
  const nav: any = typeof navigator !== 'undefined' ? navigator : null;
  if (nav && typeof nav.vibrate === 'function') {
    try { nav.vibrate(ms); } catch { /* blocked */ }
    return;
  }
  iosTap();
}

/** What buzzes on its own, with no screen changed: switching a tab, pill or
 *  segment; a switch or tick box; a save button; anything marked data-haptic. */
const BUZZ = '[role="tab"],[aria-selected],[role="switch"],[role="checkbox"],[role="radio"],input[type="checkbox"],[data-hub-save],[data-haptic]';

export function installWebHaptics() {
  if (typeof document === 'undefined') return;
  document.addEventListener('click', (e) => {
    const t = e.target as Element | null;
    if (!t || typeof (t as any).closest !== 'function') return;
    if (t.closest('head')) return; // our own hidden switch
    const hit = t.closest(BUZZ) as HTMLElement | null;
    if (!hit || hit.getAttribute('aria-disabled') === 'true') return;
    webBuzz(hit.hasAttribute('data-hub-save') ? 18 : 10);
  }, { capture: true });
}
