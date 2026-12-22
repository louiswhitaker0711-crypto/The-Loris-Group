/**
 * Feels like a real iPhone app (the Owner, 22 Dec 2026). Web only, always on
 * (not part of the animations switch), and no screen has to change:
 *
 *  - Haptics: a light tap on iPhone / short buzz on Android when you switch a
 *    tab or pill, flick a switch, tick a box or press a save button
 *    (src/utils/webHaptics.ts).
 *  - Tap targets: anything you can press is at least 44 × 44 to a thumb,
 *    the iPhone size, without moving anything on screen: smaller buttons get
 *    an invisible margin around them that still counts as the button (it
 *    comes before the button's own contents, so a button inside a button
 *    still gets its tap).
 *  - Frosted glass: anything marked data-glass (dataSet={{ glass: '1' }})
 *    blurs what's behind it, like iOS; pop-up and menu backdrops blur the
 *    page behind them (src/components/ui/OriginModal.tsx, AppShell).
 */
import { installWebHaptics } from './webHaptics';

const TAP = '[role="button"],[role="tab"],[role="switch"],[role="checkbox"],[role="radio"],[role="link"]:not(a),[tabindex="0"]:not(input):not(textarea):not(select)';
const CSS = `
:where(${TAP},input,textarea,select){position:relative}
:is(${TAP})::before{
  content:"";position:absolute;pointer-events:auto;
  top:min(0px,calc((100% - 44px) / 2));bottom:min(0px,calc((100% - 44px) / 2));
  left:min(0px,calc((100% - 44px) / 2));right:min(0px,calc((100% - 44px) / 2));
}
[data-glass]{-webkit-backdrop-filter:saturate(180%) blur(20px);backdrop-filter:saturate(180%) blur(20px)}
[data-glass="soft"]{-webkit-backdrop-filter:blur(6px) saturate(120%);backdrop-filter:blur(6px) saturate(120%)}
`;

let done = false;
export function installNativeFeel() {
  if (done || typeof document === 'undefined') return;
  done = true;
  try {
    const style = document.createElement('style');
    style.setAttribute('data-hub', 'native-feel');
    style.textContent = CSS;
    document.head.appendChild(style);
    installWebHaptics();
  } catch { /* ignore */ }
}

/** Frosted glass on any background colour: the same colour, see-through. */
export function glassColour(colour: string, alpha = 0.78): string {
  const m = /^#([0-9a-f]{6})$/i.exec(String(colour || '').trim());
  if (!m) return colour;
  const n = parseInt(m[1], 16);
  return `rgba(${n >> 16},${(n >> 8) & 255},${n & 255},${alpha})`;
}
