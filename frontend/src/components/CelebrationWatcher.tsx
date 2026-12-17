/**
 * CelebrationWatcher (the Owner, 17 Dec 2026; new animations trial only,
 * src/theme/motionTrial.ts): celebrates the big moments on the person's own
 * screen with the liquid badge (RankUp, variant 'liquid'):
 *
 *   daily goal hit · a green / super green week · breakeven hit ·
 *   advancing a COD stage · a new best day · a new best week
 *
 * It asks the server where they stand (GET /celebrations/me) when the app
 * opens, comes back to the front, every couple of minutes, and just after
 * anything is saved. This phone remembers what it has already celebrated, so
 * each moment shows once. The first check only takes note of where they are
 * (switching the trial on mid-week shouldn't set off last Monday's goal).
 * Nothing is sent to anyone else. Mounted once in app/_layout.tsx.
 */
import { useEffect, useRef } from 'react';
import { api } from '../api/client';
import { useAuth } from '../auth/AuthContext';
import { MOTION_TRIAL } from '../theme/motionTrial';
import { useRankUpStore, type RankUpContent } from '../utils/rankUpStore';
import { usePreviewStore } from '../utils/previewStore';

type Standing = {
  date: string;
  week_ending: string;
  today: { signups: number; goal: number | null };
  week: { signups: number; band: string; breakeven: number | null };
  best: { day: number; week: number };
  stage: { current: number; name: string | null } | null;
};

type Seen = { keys: string[]; stage: number | null };

const KEY = (uid: string) => `loris.celebrated:${uid}`;
const POLL_MS = 120_000;

function load(uid: string): Seen | null {
  try {
    const raw = window.localStorage.getItem(KEY(uid));
    return raw ? (JSON.parse(raw) as Seen) : null;
  } catch {
    return null;
  }
}

function save(uid: string, seen: Seen) {
  try {
    // Only the last few weeks matter.
    window.localStorage.setItem(KEY(uid), JSON.stringify({ ...seen, keys: seen.keys.slice(-120) }));
  } catch { /* storage blocked: it may celebrate twice, never miss */ }
}

const plural = (n: number, w: string) => `${n} ${w}${n === 1 ? '' : 's'}`;

/** The moments in `s`, each with the key that marks it celebrated. */
export function momentsFor(s: Standing, stageBefore: number | null): { key: string; content: RankUpContent }[] {
  const out: { key: string; content: RankUpContent }[] = [];
  const t = s.today;
  const w = s.week;
  if (t.goal && t.goal > 0 && t.signups >= t.goal) {
    out.push({ key: `goal:${s.date}`, content: {
      emoji: '🎯', title: 'Daily goal hit',
      subtitle: `${plural(t.signups, 'sign-up')} against a goal of ${t.goal}. Anything more is a bonus.` } });
  }
  if (s.best.day >= 2 && t.signups > s.best.day) {
    out.push({ key: `pbday:${s.date}`, content: {
      emoji: '🏅', title: 'New best day',
      subtitle: `${plural(t.signups, 'sign-up')} today. Your best was ${s.best.day}.` } });
  }
  if (w.band === 'super_green') {
    out.push({ key: `super:${s.week_ending}`, content: {
      emoji: '💚', title: 'Super green week', subtitle: `${w.signups} sign-ups this week. That's beating the standard.` } });
  } else if (w.band === 'green') {
    out.push({ key: `green:${s.week_ending}`, content: {
      emoji: '🟢', title: 'Green week', subtitle: `${w.signups} sign-ups this week. Five more for super green.` } });
  }
  if (w.breakeven && w.breakeven > 0 && w.signups >= w.breakeven) {
    out.push({ key: `be:${s.week_ending}`, content: {
      emoji: '💷', title: 'Breakeven hit', subtitle: `${w.signups} sign-ups against a breakeven of ${w.breakeven}. Everything from here is yours.` } });
  }
  if (s.best.week >= 5 && w.signups > s.best.week) {
    out.push({ key: `pbweek:${s.week_ending}`, content: {
      emoji: '🏆', title: 'New best week', subtitle: `${w.signups} sign-ups this week. Your best was ${s.best.week}.` } });
  }
  if (s.stage && stageBefore !== null && s.stage.current > stageBefore) {
    out.push({ key: `stage:${s.stage.current}`, content: {
      emoji: '🚀', title: "You've advanced", subtitle: s.stage.name ? `Welcome to ${s.stage.name}.` : 'On to the next stage.' } });
  }
  return out;
}

export function CelebrationWatcher() {
  const { user } = useAuth();
  // Not while previewing someone else (Preview as).
  const previewing = usePreviewStore((st) => !!st.user);
  const uid = previewing ? undefined : user?.id;
  const busy = useRef(false);

  useEffect(() => {
    if (!MOTION_TRIAL || !uid || typeof window === 'undefined') return;
    let stopped = false;

    const check = async () => {
      if (busy.current || stopped) return;
      busy.current = true;
      try {
        const s: Standing = (await api.get('/celebrations/me')).data;
        if (stopped) return;
        const seen = load(uid);
        const moments = momentsFor(s, seen ? seen.stage : null);
        if (!seen) {
          // First look: take note, celebrate nothing.
          save(uid, { keys: moments.map((m) => m.key), stage: s.stage?.current ?? null });
          return;
        }
        const fresh = moments.filter((m) => !seen.keys.includes(m.key));
        // A green week turning super green the same day: just the bigger one.
        const hasSuper = fresh.some((m) => m.key.startsWith('super:'));
        const toShow = fresh.filter((m) => !(hasSuper && m.key.startsWith('green:')));
        save(uid, { keys: [...seen.keys, ...fresh.map((m) => m.key),
          ...(hasSuper ? [`green:${s.week_ending}`] : [])], stage: s.stage?.current ?? seen.stage });
        const fire = useRankUpStore.getState().fire;
        toShow.forEach((m) => fire({ ...m.content, variant: 'liquid' }));
      } catch {
        // offline or signed out: try again later
      } finally {
        busy.current = false;
      }
    };

    check();
    const timer = setInterval(check, POLL_MS);
    const onFocus = () => check();
    window.addEventListener('focus', onFocus);
    const onVisible = () => { if (document.visibilityState === 'visible') check(); };
    document.addEventListener('visibilitychange', onVisible);
    // Just after something is saved (a breakdown, a Bells day, a set-up).
    let soon: any = null;
    const hook = api.interceptors.response.use((res) => {
      const m = String(res.config?.method || 'get').toLowerCase();
      if (m !== 'get' && !/celebrations/.test(String(res.config?.url || ''))) {
        clearTimeout(soon);
        soon = setTimeout(check, 1400);
      }
      return res;
    });

    return () => {
      stopped = true;
      clearInterval(timer);
      clearTimeout(soon);
      window.removeEventListener('focus', onFocus);
      document.removeEventListener('visibilitychange', onVisible);
      api.interceptors.response.eject(hook);
    };
  }, [uid]);

  return null;
}

export default CelebrationWatcher;
