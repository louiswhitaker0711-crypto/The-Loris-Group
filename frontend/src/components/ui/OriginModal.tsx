/**
 * OriginModal — React Native's Modal, but with the new animations trial on
 * (src/theme/motionTrial.ts) the pop-up's card grows out of the spot you
 * tapped and shrinks back into it when it closes, while the dimmed backdrop
 * just fades in where it is (the Owner, 17 Dec 2026: growing the backdrop
 * too looked like a dark window opening).
 *
 * A drop-in for `Modal` from 'react-native' (same props). With the trial off
 * it IS the plain Modal, so nothing changes for anyone else.
 *
 * The card is found on the page (web): the first thing inside the pop-up
 * that doesn't fill the screen (a centred card, or a bottom sheet). While it
 * closes, the last open content is kept on screen, so a pop-up whose contents
 * read state that's just been cleared can't crash on the way out.
 */
import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Modal as RNModal, ModalProps, StyleSheet, View } from 'react-native';
import { MOTION_TRIAL, recentTap } from '../../theme/motionTrial';

export function OriginModal(props: ModalProps & { children?: React.ReactNode }) {
  if (!MOTION_TRIAL) return <RNModal {...props} />;
  return <GrowingModal {...props} />;
}

// Calm (the Owner, 19 Dec 2026: high end, not aggressive, no jumps): the card
// starts at 96% just below where it sits and eases in; no overshoot. Closing
// is quicker than opening.
const OPEN_MS = 200;
const CLOSE_MS = 130;
const EASE = 'cubic-bezier(.2,.8,.2,1)';

/** The pop-up's card: the first element inside that doesn't fill the screen. */
function findCard(root: HTMLElement | null): HTMLElement | null {
  if (!root || typeof window === 'undefined') return null;
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  const queue: HTMLElement[] = Array.from(root.children) as HTMLElement[];
  while (queue.length) {
    const el = queue.shift()!;
    const r = el.getBoundingClientRect();
    if (r.width > 40 && r.height > 40 && (r.width < vw * 0.97 || r.height < vh * 0.9)) return el;
    queue.push(...(Array.from(el.children) as HTMLElement[]));
  }
  return null;
}

/** Frosted glass (the Owner, 22 Dec 2026): the dimmed backdrop behind a
 *  pop-up also softly blurs the page behind it, like iOS. The backdrop is the
 *  first screen-filling element with a see-through colour. */
function frostBackdrop(root: HTMLElement) {
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  const queue: { el: HTMLElement; d: number }[] = [{ el: root, d: 0 }];
  while (queue.length) {
    const { el, d } = queue.shift()!;
    const r = el.getBoundingClientRect();
    if (r.width >= vw * 0.97 && r.height >= vh * 0.9) {
      const m = /rgba\([^)]*,\s*([\d.]+)\)/.exec(getComputedStyle(el).backgroundColor || '');
      if (m && Number(m[1]) > 0.05 && Number(m[1]) < 0.95) { el.setAttribute('data-glass', 'soft'); return; }
    }
    if (d < 5) (Array.from(el.children) as HTMLElement[]).forEach((c) => queue.push({ el: c, d: d + 1 }));
  }
}

function GrowingModal({ visible = true, children, animationType: _ignored, ...rest }: ModalProps & { children?: React.ReactNode }) {
  const [shown, setShown] = useState(visible);
  const wrap = useRef<any>(null);
  const tap = useRef<{ x: number; y: number } | null>(null);
  const kept = useRef<React.ReactNode>(children);
  if (visible) kept.current = children;

  useEffect(() => {
    if (visible) { tap.current = recentTap(); setShown(true); }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible]);

  const run = (opening: boolean, done?: () => void) => {
    const root: HTMLElement | null = wrap.current;
    if (!root || typeof root.animate !== 'function') {
      if (root) root.style.opacity = '1';
      done?.();
      return;
    }
    root.style.opacity = '1';
    const card = findCard(root);
    if (opening) frostBackdrop(root);
    const ms = opening ? OPEN_MS : CLOSE_MS;
    const fade = [{ opacity: 0 }, { opacity: 1 }];
    root.animate(opening ? fade : [...fade].reverse(), { duration: ms, easing: 'ease-out', fill: 'forwards' });
    if (card) {
      const r = card.getBoundingClientRect();
      const t = tap.current;
      const origin = t ? `${t.x - r.left}px ${t.y - r.top}px` : '50% 50%';
      const from = { transform: 'translateY(6px) scale(0.96)', opacity: 0, transformOrigin: origin };
      const to = { transform: 'scale(1)', opacity: 1, transformOrigin: origin };
      card.animate(opening ? [from, to] : [to, from], { duration: ms, easing: opening ? EASE : 'ease-in', fill: 'forwards' });
    }
    if (done) setTimeout(done, ms);
  };

  // Opening: before the first paint, so it never flashes in full.
  useLayoutEffect(() => {
    if (!(visible && shown)) return;
    // The pop-up's page can mount a frame late: try for a few frames.
    let tries = 0;
    const go = () => {
      if (wrap.current || tries > 6) { run(true); return; }
      tries += 1;
      requestAnimationFrame(go);
    };
    go();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [shown]);

  // Closing: shrink back into the tap, then take it away.
  useEffect(() => {
    if (!visible && shown) run(false, () => setShown(false));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible]);

  return (
    <RNModal {...rest} visible={shown} animationType="none">
      <View ref={wrap} style={[StyleSheet.absoluteFill, { opacity: 0 }]}>
        {visible ? children : kept.current}
      </View>
    </RNModal>
  );
}

export default OriginModal;
