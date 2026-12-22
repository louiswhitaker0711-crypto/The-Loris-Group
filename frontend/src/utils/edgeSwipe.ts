/**
 * Swipe back from the left edge (the Owner, 22 Dec 2026). The Hub installed
 * on an iPhone has no edge swipe of its own, so this adds one: put your thumb
 * on the left edge and drag right; the screen follows your finger, and past
 * a third of the way (or a quick flick) it goes back, with a light tap.
 * Let go early and it slides back into place.
 *
 * iPhone/iPad installed app only: in Safari the browser has its own swipe,
 * and Android has the system back gesture. Not on maps, drawing canvases,
 * sideways scrollers starting at the edge, or while a pop-up or the menu is
 * open (anything inside [data-no-edge-swipe] is left alone too).
 */
import { useEffect } from 'react';
import { webBuzz } from './webHaptics';

const EDGE = 22;          // px from the left edge where a swipe can start
const COMMIT = 0.33;      // share of the width to go back
const FLICK = 0.55;       // px/ms
const EASE = 'cubic-bezier(.2,.8,.2,1)';

function isInstalledIOS(): boolean {
  if (typeof window === 'undefined' || typeof navigator === 'undefined') return false;
  const ua = navigator.userAgent || '';
  const ios = /iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && (navigator as any).maxTouchPoints > 1);
  const standalone = (navigator as any).standalone === true
    || (typeof window.matchMedia === 'function' && window.matchMedia('(display-mode: standalone)').matches);
  return ios && standalone;
}

function blocked(target: EventTarget | null): boolean {
  const el = target as Element | null;
  if (!el || typeof (el as any).closest !== 'function') return false;
  if (document.querySelector('[aria-modal="true"]')) return true;
  return !!el.closest('canvas,svg,.maplibregl-map,.leaflet-container,.mapboxgl-map,input,textarea,[contenteditable="true"],[data-no-edge-swipe]');
}

export function useEdgeSwipeBack(screenRef: { current: any }, canGoBack: () => boolean, goBack: () => void, enabled = true) {
  useEffect(() => {
    if (!enabled || !isInstalledIOS()) return;
    let startX = 0, startY = 0, startT = 0, dx = 0;
    let tracking = false, locked = false;

    const el = (): HTMLElement | null => screenRef.current || null;
    const reset = (anim: boolean) => {
      const s = el();
      if (!s) return;
      if (anim && typeof s.animate === 'function' && dx > 0) {
        s.animate([{ transform: `translateX(${dx}px)` }, { transform: 'none' }], { duration: 220, easing: EASE });
      }
      s.style.transform = '';
      s.style.boxShadow = '';
    };

    const onStart = (e: TouchEvent) => {
      const t = e.touches[0];
      tracking = false; locked = false; dx = 0;
      if (!t || e.touches.length > 1 || t.clientX > EDGE || !canGoBack() || blocked(e.target)) return;
      tracking = true; startX = t.clientX; startY = t.clientY; startT = Date.now();
    };
    const onMove = (e: TouchEvent) => {
      if (!tracking) return;
      const t = e.touches[0];
      const mx = t.clientX - startX, my = t.clientY - startY;
      if (!locked) {
        if (Math.abs(my) > 10 && Math.abs(my) > Math.abs(mx)) { tracking = false; return; }
        if (mx < 8) return;
        locked = true;
      }
      e.preventDefault();
      dx = Math.max(0, mx);
      const s = el();
      if (s) { s.style.transform = `translateX(${dx}px)`; s.style.boxShadow = '-12px 0 30px rgba(0,0,0,0.18)'; }
    };
    const onEnd = () => {
      if (!tracking) return;
      tracking = false;
      if (!locked) return;
      const w = window.innerWidth || 1;
      const v = dx / Math.max(1, Date.now() - startT);
      const s = el();
      if (dx > w * COMMIT || (v > FLICK && dx > 40)) {
        webBuzz(10);
        if (s && typeof s.animate === 'function') {
          const a = s.animate([{ transform: `translateX(${dx}px)`, opacity: 1 }, { transform: `translateX(${w}px)`, opacity: 0.6 }],
            { duration: 180, easing: 'ease-out', fill: 'forwards' });
          a.onfinish = () => {
            // Hide it while the screen underneath takes over (AppShell's back
            // transition fades the new screen in), with a safety net.
            s.style.opacity = '0';
            a.cancel(); reset(false);
            goBack();
            setTimeout(() => { s.style.opacity = ''; }, 450);
          };
        } else { goBack(); reset(false); }
      } else {
        reset(true);
      }
      dx = 0;
    };

    document.addEventListener('touchstart', onStart, { passive: true });
    document.addEventListener('touchmove', onMove, { passive: false });
    document.addEventListener('touchend', onEnd);
    document.addEventListener('touchcancel', onEnd);
    return () => {
      document.removeEventListener('touchstart', onStart);
      document.removeEventListener('touchmove', onMove);
      document.removeEventListener('touchend', onEnd);
      document.removeEventListener('touchcancel', onEnd);
    };
  }, [enabled, screenRef, canGoBack, goBack]);
}
