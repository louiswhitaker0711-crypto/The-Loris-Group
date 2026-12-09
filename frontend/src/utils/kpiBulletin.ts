// The KPI Bulletin (the Owner, 9 Dec 2026): where the office is for the days
// picked on Field KPIs, as a picture for the group chat. The numbers and
// standouts come from POST /kpi-bulletin (core/kpi_bulletin.py); the words
// (headline, what's good, what to work on) are the AI's, edited by the Admin.
import { POSTER } from './bulletinWeek';
import { ORG_NAME } from '../theme/brand';
import { APP_LOCALE } from './appTime';

export type KpiBulletin = {
  range: { from?: string; to?: string };
  people_count: number;
  office_steps: { key: string; label: string; target: number; per_day: number; total: number; rag: Rag }[];
  office_rates: { key: string; label: string; rate: number | null; target: number; rag: Rag }[];
  standouts: { kind: 'volume' | 'ratio'; title: string; name: string; value: string; detail: string }[];
  writing: { headline: string; good: string[]; work_on: string[] };
  ai?: boolean;
};
type Rag = 'green' | 'amber' | 'red' | null;

const RAG = {
  green: { fg: '#166534', bg: '#dcfce7' },
  amber: { fg: '#92400e', bg: '#fef3c7' },
  red: { fg: '#991b1b', bg: '#fee2e2' },
  none: { fg: POSTER.muted, bg: POSTER.card },
};
const esc = (t: string) => (t || '').replace(/[&<>"]/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[ch] || ch));

const day = (iso?: string) => iso
  ? new Date(iso + 'T00:00:00Z').toLocaleDateString(APP_LOCALE, { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' })
  : '';
export function kpiBulletinLabel(r: { from?: string; to?: string }) {
  return r.from === r.to ? day(r.from) : `${day(r.from)} to ${day(r.to)}`;
}

export function buildKpiBulletinHtml(d: KpiBulletin): string {
  const P = POSTER;
  const look = (r: Rag) => RAG[(r || 'none') as keyof typeof RAG];
  const section = (t: string) => `<div style="font-family:${P.mono};font-size:9pt;letter-spacing:1pt;text-transform:uppercase;color:${P.mid};font-weight:700;margin:16pt 0 8pt;">${esc(t)}</div>`;
  const oneDay = d.range.from === d.range.to;

  const steps = d.office_steps.map((s) => {
    const k = look(s.rag);
    return `<div style="flex:1;min-width:0;background:${k.bg};border-radius:10pt;padding:9pt 10pt;">
      <div style="font-family:${P.mono};font-size:8pt;letter-spacing:0.6pt;text-transform:uppercase;color:${P.ink};">${esc(s.label)}</div>
      <div style="font-size:22pt;font-weight:900;color:${k.fg};line-height:1.15;">${s.per_day.toLocaleString(APP_LOCALE)}</div>
      <div style="font-size:8.5pt;color:${P.muted};">Aim ${s.target}${s.key === 'sales' ? '+' : ''} · ${s.total.toLocaleString(APP_LOCALE)} in all</div>
    </div>`;
  }).join('');

  const rates = d.office_rates.map((r) => {
    const k = look(r.rag);
    return `<div style="flex:1;min-width:110pt;background:${k.bg};border-radius:10pt;padding:8pt 11pt;">
      <div style="font-size:9pt;color:${P.ink};font-weight:700;">${esc(r.label)}</div>
      <div style="font-size:17pt;font-weight:900;color:${k.fg};line-height:1.2;">${r.rate == null ? '–' : `${r.rate}%`}</div>
      <div style="font-size:8.5pt;color:${P.muted};">Good is ${r.target}%</div>
    </div>`;
  }).join('');

  const list = (items: string[], mark: string, color: string) => items.filter((t) => t.trim()).map((t) =>
    `<div style="display:flex;gap:8pt;align-items:flex-start;margin:0 0 6pt;"><div style="flex:none;width:18pt;height:18pt;border-radius:9pt;background:${color};color:#fff;font-weight:900;font-size:10pt;text-align:center;line-height:18pt;">${mark}</div><div style="font-size:11.5pt;line-height:1.4;color:${P.ink};">${esc(t)}</div></div>`).join('');
  const good = list(d.writing.good, '✓', '#16a34a');
  const work = list(d.writing.work_on, '→', '#d97706');

  const stars = d.standouts.map((st) => `
    <div style="flex:1 1 30%;min-width:150pt;box-sizing:border-box;background:${P.card};border:1pt solid ${P.rule};border-radius:10pt;padding:9pt 12pt;">
      <div style="font-family:${P.mono};font-size:8pt;letter-spacing:0.6pt;text-transform:uppercase;color:${P.mid};">⭐ ${esc(st.title)}</div>
      <div style="font-size:16pt;font-weight:900;color:${P.ink};margin-top:3pt;">${esc(st.name)}</div>
      <div style="font-size:13pt;font-weight:800;color:${P.limeDark};">${esc(st.value)}</div>
      <div style="font-size:9.5pt;color:${P.muted};">${esc(st.detail)}</div>
    </div>`).join('');

  return `<!doctype html><html><head><meta charset="utf-8"><style>body{margin:0;background:${P.paper};font-family:-apple-system,'Segoe UI',Roboto,Arial,sans-serif;-webkit-print-color-adjust:exact;print-color-adjust:exact;}</style></head>
  <body><div style="width:612pt;box-sizing:border-box;padding:26pt 28pt 22pt;background:${P.paper};">
    <div style="background:${P.forest};color:${P.paper};border-radius:14pt;padding:16pt 18pt;">
      <div style="font-family:${P.mono};font-size:9pt;letter-spacing:1.2pt;color:${P.lime};text-transform:uppercase;">${esc(ORG_NAME)}</div>
      <div style="font-family:${P.font};font-size:30pt;font-weight:900;line-height:1.05;margin-top:4pt;">KPI Bulletin</div>
      <div style="font-family:${P.mono};font-size:10pt;letter-spacing:0.8pt;margin-top:6pt;text-transform:uppercase;">${esc(kpiBulletinLabel(d.range))} · ${d.people_count} in the field</div>
      ${d.writing.headline ? `<div style="font-size:15pt;font-weight:700;margin-top:10pt;color:#fff;">${esc(d.writing.headline)}</div>` : ''}
    </div>
    ${section(oneDay ? 'Average per BA' : 'Average per BA per day')}
    <div style="display:flex;gap:7pt;">${steps}</div>
    ${section('Step by step')}
    <div style="display:flex;flex-wrap:wrap;gap:7pt;">${rates}</div>
    ${good ? section("What's good") + good : ''}
    ${work ? section('What to work on') + work : ''}
    ${stars ? section('Standouts') + `<div style="display:flex;flex-wrap:wrap;gap:8pt;">${stars}</div>` : ''}
    <div style="font-size:8pt;color:${P.muted};margin-top:12pt;">Judged against our Law of Averages: 120 doors · 70 spoken to · 25 pitched · 15 closed · 4+ sign-ups.</div>
  </div></body></html>`;
}

// Share KPIs (the Owner, 9 Dec 2026): the Field KPIs screen as a picture,
// instead of screenshots, with an optional message from the Admin on top. No
// AI: exactly what's on the screen for the days picked.
export type KpiSnapshot = {
  range: { from?: string; to?: string };
  totals: Record<string, number>;
  avgDay: Record<string, number>;
  ratios: Record<string, number | null>;
  includedCount: number;
  reps: { name: string; days: number; totals: Record<string, number>; excluded?: boolean }[];
  message?: string;
};
const SNAP_STEPS = [
  { key: 'doors_knocked', label: 'Doors', aim: 120 },
  { key: 'spoken_to', label: 'Spoken to', aim: 70 },
  { key: 'pitches_commenced', label: 'Pitched', aim: 25 },
  { key: 'pitches_closed', label: 'Closed', aim: 15 },
  { key: 'sales', label: 'Sign-ups', aim: 4 },
];
const one = (n: number | null | undefined) => (n == null ? '–' : (Math.round(n * 10) / 10).toLocaleString(APP_LOCALE));
const dayRag = (v: number, aim: number): Rag => (v >= aim ? 'green' : v >= aim * 0.85 ? 'amber' : 'red');

export function buildKpiSnapshotHtml(d: KpiSnapshot): string {
  const P = POSTER;
  const oneDay = d.range.from === d.range.to;
  const section = (t: string) => `<div style="font-family:${P.mono};font-size:9pt;letter-spacing:1pt;text-transform:uppercase;color:${P.mid};font-weight:700;margin:16pt 0 8pt;">${esc(t)}</div>`;
  const totals = SNAP_STEPS.map((s) => {
    const lead = s.key === 'sales';
    return `<div style="flex:1;min-width:0;background:${lead ? P.forest : P.card};border:1pt solid ${lead ? P.forest : P.rule};border-radius:10pt;padding:9pt 10pt;">
      <div style="font-family:${P.mono};font-size:8pt;letter-spacing:0.6pt;text-transform:uppercase;color:${lead ? P.lime : P.muted};">${esc(s.label)}</div>
      <div style="font-size:22pt;font-weight:900;color:${lead ? '#fff' : P.ink};line-height:1.15;">${(d.totals[s.key] || 0).toLocaleString(APP_LOCALE)}</div>
    </div>`;
  }).join('');
  const avg = SNAP_STEPS.map((s) => {
    const v = d.avgDay[s.key] || 0;
    const k = RAG[dayRag(v, s.aim) || 'none'];
    return `<div style="flex:1;min-width:0;background:${k.bg};border-radius:10pt;padding:8pt 10pt;">
      <div style="font-family:${P.mono};font-size:8pt;letter-spacing:0.6pt;text-transform:uppercase;color:${P.ink};">${esc(s.label)}</div>
      <div style="font-size:18pt;font-weight:900;color:${k.fg};line-height:1.2;">${one(v)}</div>
      <div style="font-size:8.5pt;color:${P.muted};">Aim ${s.aim}${s.key === 'sales' ? '+' : ''}</div>
    </div>`;
  }).join('');
  const ratio = d.totals.sales
    ? SNAP_STEPS.filter((s) => s.key !== 'sales').map((s) => `<div style="flex:1;text-align:center;padding:6pt 4pt;"><div style="font-size:17pt;font-weight:900;color:${P.ink};">${one(d.ratios[s.key])}</div><div style="font-size:9pt;color:${P.muted};">${esc(s.label.toLowerCase())}</div></div>`).join(`<div style="width:1pt;background:${P.rule};"></div>`)
    : '';
  const head = `<tr><th style="text-align:left;font-family:${P.mono};font-size:7.5pt;color:${P.muted};padding:3pt 4pt;">BA</th>${SNAP_STEPS.map((s) => `<th style="font-family:${P.mono};font-size:7.5pt;color:${P.muted};text-transform:uppercase;padding:3pt 2pt;">${esc(s.label)}</th>`).join('')}${oneDay ? '' : `<th style="font-family:${P.mono};font-size:7.5pt;color:${P.muted};text-transform:uppercase;padding:3pt 2pt;">Per day</th>`}</tr>`;
  const rows = d.reps.map((r) => `<tr style="border-top:1pt solid ${P.rule};${r.excluded ? 'opacity:0.5;' : ''}"><td style="padding:5pt 4pt;font-size:10pt;font-weight:700;color:${P.ink};">${esc(r.name)}${!oneDay ? `<span style="font-weight:400;color:${P.muted};font-size:8.5pt;"> · ${r.days} ${r.days === 1 ? 'day' : 'days'}</span>` : ''}</td>${SNAP_STEPS.map((s) => `<td style="text-align:center;font-size:10pt;color:${P.ink};${s.key === 'sales' ? 'font-weight:900;' : ''}">${(r.totals[s.key] || 0).toLocaleString(APP_LOCALE)}</td>`).join('')}${oneDay ? '' : `<td style="text-align:center;font-size:10pt;color:${P.mid};font-weight:700;">${r.days ? one((r.totals.sales || 0) / r.days) : '–'}</td>`}</tr>`).join('');

  return `<!doctype html><html><head><meta charset="utf-8"><style>body{margin:0;background:${P.paper};font-family:-apple-system,'Segoe UI',Roboto,Arial,sans-serif;-webkit-print-color-adjust:exact;print-color-adjust:exact;}table{border-collapse:collapse;width:100%;}</style></head>
  <body><div style="width:612pt;box-sizing:border-box;padding:26pt 28pt 22pt;background:${P.paper};">
    <div style="background:${P.forest};color:${P.paper};border-radius:14pt;padding:16pt 18pt;">
      <div style="font-family:${P.mono};font-size:9pt;letter-spacing:1.2pt;color:${P.lime};text-transform:uppercase;">${esc(ORG_NAME)}</div>
      <div style="font-family:${P.font};font-size:30pt;font-weight:900;line-height:1.05;margin-top:4pt;">Field KPIs</div>
      <div style="font-family:${P.mono};font-size:10pt;letter-spacing:0.8pt;margin-top:6pt;text-transform:uppercase;">${esc(kpiBulletinLabel(d.range))} · ${d.includedCount} in the field</div>
    </div>
    ${d.message?.trim() ? `<div style="margin-top:12pt;background:${P.card};border-left:4pt solid ${P.lime};border-radius:6pt;padding:10pt 13pt;font-size:12pt;line-height:1.45;color:${P.ink};white-space:pre-wrap;">${esc(d.message.trim())}</div>` : ''}
    ${section('Totals')}
    <div style="display:flex;gap:7pt;">${totals}</div>
    ${section(oneDay ? 'Average per BA' : 'Average per BA per day')}
    <div style="display:flex;gap:7pt;">${avg}</div>
    ${ratio ? section('What it takes to land 1 sign-up') + `<div style="display:flex;background:${P.card};border:1pt solid ${P.rule};border-radius:10pt;">${ratio}</div>` : ''}
    ${rows ? section('Every BA') + `<table>${head}${rows}</table>` : ''}
  </div></body></html>`;
}
