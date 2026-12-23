/**
 * Rows slide to their new place (the Owner, 23 Dec 2026, full look): when a
 * list re-orders (someone's total changes on Bells and they move up), each
 * row marked `dataSet={{ flip: id }}` glides from where it was to where it is
 * now instead of jumping. Web only; calm (0.28s, eased, no overshoot).
 */
import { useLayoutEffect, useRef } from 'react';

export function useFlip(enabled: boolean) {
  const last = useRef<Map<string, number>>(new Map());
  useLayoutEffect(() => {
    if (!enabled || typeof document === 'undefined') return;
    const now = new Map<string, number>();
    const els = Array.from(document.querySelectorAll<HTMLElement>('[data-flip]'));
    for (const el of els) {
      const id = el.getAttribute('data-flip') || '';
      if (!id) continue;
      const top = el.getBoundingClientRect().top + (window.scrollY || 0);
      now.set(id, top);
      const before = last.current.get(id);
      if (before == null) continue;
      const dy = before - top;
      if (Math.abs(dy) < 2 || Math.abs(dy) > 2000) continue;
      el.style.transition = 'none';
      el.style.transform = `translateY(${dy}px)`;
      requestAnimationFrame(() => {
        el.style.transition = 'transform 280ms cubic-bezier(.2,.8,.2,1)';
        el.style.transform = '';
      });
    }
    last.current = now;
  });
}
