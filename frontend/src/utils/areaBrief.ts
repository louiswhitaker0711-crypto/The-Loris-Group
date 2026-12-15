/**
 * Area briefs (the Owner, 15 Dec 2026): which postcode sectors a sector's
 * postcode covers. Mirrors brief_key() in backend/core/area_brief.py:
 * 'HX6 2AB' → 'HX6 2', 'HX6 2' stays, a bare district ('HX6') has none.
 * Two joined postcodes in the same sector give that sector once.
 */
import { APP_LOCALE, APP_TZ } from './appTime';

export function briefKey(pc: string): string {
  const t = String(pc || '').toUpperCase().replace(/[^A-Z0-9 ]/g, '').replace(/\s+/g, ' ').trim();
  let s = t;
  if (!s.includes(' ') && s.length >= 5 && s.length <= 7 && /\d/.test(s[s.length - 3])) s = `${s.slice(0, -3)} ${s.slice(-3)}`;
  const m = s.match(/^([A-Z]{1,2}\d[A-Z\d]?) (\d)[A-Z]{0,2}$/);
  return m ? `${m[1]} ${m[2]}` : '';
}

export function briefKeys(postcodes: string[]): string[] {
  return Array.from(new Set(postcodes.map(briefKey).filter(Boolean)));
}

export function uk(iso: string | null | undefined): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleDateString(APP_LOCALE, { day: 'numeric', month: 'short', year: 'numeric', timeZone: APP_TZ });
}
