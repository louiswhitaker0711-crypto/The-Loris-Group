/**
 * Button to progress (the Owner, 17 Dec 2026; new animations trial only,
 * src/theme/motionTrial.ts): every save button in the Hub fills while it
 * saves, then turns into a tick (or flashes red if it didn't save).
 *
 * No screen has to change: the API client tells us when a save (POST, PUT,
 * PATCH, DELETE) starts and ends, and the button is whichever one was tapped
 * just before it started. The look is plain CSS on a data attribute, which
 * React never touches, so the button's own re-renders can't wipe it.
 * Web only (the Hub is an installed web app); a no-op anywhere else.
 */
import type { AxiosInstance, InternalAxiosRequestConfig } from 'axios';
import { MOTION_TRIAL } from '../theme/motionTrial';

const ATTR = 'data-hub-save';
const TAP_WINDOW_MS = 800;
const MIN_BUSY_MS = 380;
const SKIP = /\/(auth\/|celebrations|me\/streak|notifications\/seen|analytics|push)/;

let pressed: { el: HTMLElement; at: number } | null = null;
const busy = new Map<HTMLElement, { n: number; since: number; failed: boolean }>();

const CSS = `
[${ATTR}]{position:relative!important;overflow:hidden!important}
[${ATTR}]::before{content:'';position:absolute;left:0;top:0;bottom:0;width:0;background:rgba(128,128,128,.28);pointer-events:none;border-radius:inherit}
[${ATTR}="busy"]::before{animation:hubSaveFill 2.6s cubic-bezier(.2,.7,.3,1) forwards}
[${ATTR}="done"]::before{width:100%}
[${ATTR}="done"]::after,[${ATTR}="fail"]::after{position:absolute;inset:0;display:flex;align-items:center;justify-content:center;color:#fff;font:800 18px/1 system-ui,-apple-system,sans-serif;border-radius:inherit;pointer-events:none;animation:hubSaveTick .95s ease forwards}
[${ATTR}="done"]::after{content:'✓';background:#16a34a}
[${ATTR}="fail"]::after{content:'!';background:#dc2626}
@keyframes hubSaveFill{from{width:0}to{width:88%}}
@keyframes hubSaveTick{0%{opacity:0;transform:scale(.7)}16%{opacity:1;transform:scale(1.04)}26%{transform:scale(1)}78%{opacity:1}100%{opacity:0}}
`;

function buttonFrom(target: EventTarget | null): HTMLElement | null {
  const t = target as HTMLElement | null;
  if (!t || typeof t.closest !== 'function') return null;
  if (t.closest('[role="tab"],input,textarea,select')) return null;
  const el = t.closest('button,[role="button"],[tabindex="0"]') as HTMLElement | null;
  if (!el) return null;
  const r = el.getBoundingClientRect();
  // Buttons, not whole cards or rows.
  if (r.height > 84 || r.width < 24) return null;
  return el;
}

function begin(config: InternalAxiosRequestConfig) {
  const method = String(config.method || 'get').toLowerCase();
  if (method === 'get' || method === 'head' || method === 'options') return;
  if (SKIP.test(String(config.url || ''))) return;
  if (!pressed || Date.now() - pressed.at > TAP_WINDOW_MS || !pressed.el.isConnected) return;
  const el = pressed.el;
  const b = busy.get(el);
  if (b) b.n += 1;
  else busy.set(el, { n: 1, since: Date.now(), failed: false });
  el.setAttribute(ATTR, 'busy');
  (config as any).__saveEl = el;
}

function end(config: any, ok: boolean) {
  const el: HTMLElement | undefined = config?.__saveEl;
  if (!el) return;
  const b = busy.get(el);
  if (!b) return;
  b.n -= 1;
  if (!ok) b.failed = true;
  if (b.n > 0) return;
  busy.delete(el);
  const wait = Math.max(0, MIN_BUSY_MS - (Date.now() - b.since));
  setTimeout(() => {
    if (!el.isConnected) return;
    el.setAttribute(ATTR, b.failed ? 'fail' : 'done');
    setTimeout(() => { if (!busy.has(el)) el.removeAttribute(ATTR); }, 950);
  }, wait);
}

export function installSaveProgress(client: AxiosInstance) {
  if (!MOTION_TRIAL || typeof document === 'undefined') return;
  try {
    const style = document.createElement('style');
    style.setAttribute('data-hub', 'save-progress');
    style.textContent = CSS;
    document.head.appendChild(style);
    document.addEventListener('pointerdown', (e) => {
      const el = buttonFrom(e.target);
      pressed = el ? { el, at: Date.now() } : null;
    }, true);
    // Enter in a form counts as tapping its button too: keep the last one.
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && pressed) pressed.at = Date.now();
    }, true);
  } catch {
    return;
  }
  client.interceptors.request.use((config) => { try { begin(config); } catch { /* never block a save */ } return config; });
  client.interceptors.response.use(
    (res) => { try { end(res.config, true); } catch { /* ignore */ } return res; },
    (err) => { try { end(err?.config, false); } catch { /* ignore */ } return Promise.reject(err); },
  );
}
