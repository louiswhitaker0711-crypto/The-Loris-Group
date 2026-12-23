import { lk } from '../../theme/look';
import React, { useEffect, useMemo, useState, useReducer } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { View, Text, StyleSheet, ScrollView, TouchableOpacity, Platform, Alert, TextInput, KeyboardAvoidingView, LayoutChangeEvent, useWindowDimensions, Image } from 'react-native';
import { OriginModal as Modal } from '../ui/OriginModal';
import { GestureDetector, Gesture } from 'react-native-gesture-handler';
import Animated, { useSharedValue, useAnimatedStyle, runOnJS } from 'react-native-reanimated';
import { apiService } from '../../api/client';
import { router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { colors } from '../../theme/colors';
import { lightColors } from '../../theme/ThemeContext';
import { useColors, useTheme, fonts } from '../../theme/ThemeContext';
import { useAuth } from '../../auth/AuthContext';
import { teamColor, NO_TEAM_TINT } from '../../utils/teamColors';
import { toast } from '../../utils/toast';
import { Day, Entry, MIN_AB_REASON, TIER, isInDay, dayTotal, exitedBy, appWeekEndingISO } from './types';
import { DAY_STATUS_LABEL, DAY_STATUS_PICK, NO_NUMBER_STATUSES } from '../../utils/dayStatus';
import { dayBand, dayBandLook } from '../../utils/dayBands';
import { APP_LOCALE, APP_TZ, formatMoney } from '../../utils/appTime';
import { centerNotice } from '../../utils/centerNotice';
import { showAlert } from '../../utils/showAlert';
import { APP_SHORT_NAME } from '../../theme/brand';
import { useFlip } from '../../utils/flip';
import { showWin } from '../../utils/win';
import { NEW_LOOK } from '../../theme/newLook';
import { SUPER_GREEN_WEEK_MIN, GREEN_WEEK_MIN, AMBER_WEEK_MIN, RED_WEEK_MAX, weekBandLook } from '../../utils/weekBands';

// ─────────────────────────────────────────────────────────────────────
// The weekly Bells sheet, laid out like the office's own spreadsheet.
//
//   NAME · COACH · STAGE · GOAL · LW · B/E · MON…SUN · TOTAL · DAYS · P/A ·
//   BA FEES · MC FEES (Admins only)
//
// One section per team, under a band in the team's colour:
//   • its people (the team's Coach first, starred)
//   • a Total row: the TEAM GOAL (tap to set it), last week, each day's
//     sign-ups, the week's total, days in, piece average and fees
//   • three slim rows: BAs in, Scoring BAs and Scoring ratio, day by day
// and at the foot, the same for the whole office, plus the office piece
// average per day. Each band also says what share of the office's sign-ups
// the team has brought in.
//
// Goal and LW sit in their own ruled-off block, each tinted by its weekly zone
// (Red under 8, Amber 8–14, Green 15–19, Super Green 20+: utils/weekBands).
// A day reads like the Owner's Roll Call sheet (24 Oct 2026): Gold and Silver
// side by side on gold and silver, a bar under them in the day's colour
// (1 red, 2 amber, 3 light green, 4+ dark green); a day not in the field is a
// plain colour block with no letters (grey Not scheduled, black No show,
// yellow In office, red not current, purple Shadow day). Heavy lines between
// days, a line between Goal and LW, and P/A straight after the Total, which is
// coloured by the weekly zone. On a phone a day is one number on its colour
// with a tally under it (a gold or silver mark per sign-up). Tap a day to edit
// it, a Goal or B/E to change it, a team's goal to set it.
//
// Everyone is one list, a line each, in one of two orders (a switch above it,
// remembered on the device):
//   • Team order: the Owner's team first (headed as the office, led by the
//     Owner, the Owner's own row at its top), then each team under its OwnerIQ name,
//     always in the same order — the Owner's own team (people with no named
//     team) first, then admin-led teams, then the rest A–Z. Within a team the
//     Coach comes first and their people follow in the server's sheet order
//     (newest joiner right under their Coach, a Coach's own people under them).
//   • Most sign-ups: everyone by this week's total.
// The strip on the left is their team's colour; the teams follow underneath
// as totals, then the office. On a phone it's compact so the whole team fits
// on a page.
// ─────────────────────────────────────────────────────────────────────

/** Tap-to-toggle PR / OR, provided by TableView for Admins (null = read only). */
const RecruitToggleContext = React.createContext<((e: Entry) => void) | null>(null);

/** PR (personal recruit) / OR (office recruitment) beside a name on Bells.
 *  An Admin taps it to switch PR ↔ OR (unset → PR); the shared link shows it too. */
function RecruitBadge({ e, colors, z = 1 }: { e: Entry; colors: any; z?: number }) {
  const onToggle = React.useContext(RecruitToggleContext);
  if (!e.recruit_badge && !onToggle) return null;
  const pr = e.recruit_badge === 'PR';
  const unset = !e.recruit_badge;
  const label = (
    <Text style={{ fontSize: 10 * z, fontFamily: fonts.bodyBold, letterSpacing: 0.4, paddingHorizontal: 6, paddingVertical: 2,
      borderRadius: 6, overflow: 'hidden',
      color: unset ? colors.textMuted : pr ? '#ffffff' : colors.textSecondary,
      backgroundColor: unset ? 'transparent' : pr ? colors.ink : colors.surfaceAlt,
      borderWidth: unset ? 1 : 0, borderColor: colors.border, borderStyle: unset ? 'dashed' : 'solid' }}>
      {unset ? 'PR/OR' : e.recruit_badge}
    </Text>
  );
  const a11y = unset ? 'Not set: tap to mark as a personal recruit' : pr ? `Personal recruit${e.recruited_by_name ? ` of ${e.recruited_by_name}` : ''}` : 'Office recruitment';
  if (!onToggle || !e.user_id) {
    return <View style={{ marginLeft: 6 }} accessibilityLabel={a11y}>{label}</View>;
  }
  return (
    <TouchableOpacity onPress={() => onToggle(e)} hitSlop={8} style={{ marginLeft: 6 }} accessibilityRole="button"
      accessibilityLabel={`${a11y}. Tap to switch`} testID={`bells-recruit-${e.user_id}`}>
      {label}
    </TouchableOpacity>
  );
}

/** 'first' on the day someone exited, 'after' for the days after, else false. */
function exitState(e: Entry, weekEnding: string, i: number): false | 'first' | 'after' {
  if (!exitedBy(e, weekEnding, i)) return false;
  return i > 0 && exitedBy(e, weekEnding, i - 1) ? 'after' : 'first';
}

/** The team for people who aren't in a named team yet (the Owner's own first
 *  generation): it reads as the office, "The Loris Group", never "Unassigned". */
const MINI_TEAM = APP_SHORT_NAME;
const MINI_KEY = '__no_team__';
const firstName = (n?: string | null) => (n || '').trim().split(/\s+/)[0] || '';

const DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const DAYS_LONG = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];

// Column widths at 100% zoom.
// Name is wide enough for most full names on one line (a long one wraps to
// two); Coach holds a first name.
const W = { name: 176, coach: 100, stage: 42, goal: 48, lw: 44, be: 44, day: 58, tot: 56, days: 46, pa: 50, money: 80 };
const tableWidth = (showMc: boolean) =>
  W.name + W.coach + W.stage + W.goal + W.lw + W.be + W.day * 7 + W.tot + W.days + W.pa + W.money * (showMc ? 2 : 1);

// Traffic light: a dot beside the name, from last week's sign-ups.
// Applies to everyone with ≥4 prior weeks on bells.
// The owner's weekly tiers (src/utils/weekBands.ts): Red under 8,
// Amber 8-14, Green 15-19, Super Green 20+.
// Deep red = red last week AND red the week before.
function trafficLight(e: Entry): { color: string; label: string } | undefined {
  // Admins run the office — they aren't measured by the rep traffic light.
  if ((e as any).role === 'admin') return undefined;
  const priorWeeks = (e as any).prior_weeks ?? 0;
  if (priorWeeks < 4) return undefined; // not enough history yet
  const lw = e.last_week_total;
  if (lw == null) return undefined;
  const ppw = e.prev_prev_week_total ?? null;
  if (lw >= SUPER_GREEN_WEEK_MIN) return { color: '#16a34a', label: 'Super Green last week' };
  if (lw >= GREEN_WEEK_MIN) return { color: '#4ade80', label: 'Green last week' };
  if (lw >= AMBER_WEEK_MIN) return { color: '#f59e0b', label: 'Amber last week' };
  const alsoRedPrev = ppw != null && ppw <= RED_WEEK_MAX;
  return alsoRedPrev ? { color: '#991b1b', label: 'Red two weeks running' } : { color: '#ef4444', label: 'Red last week' };
}

// The rule either side of the Goal · LW block.
const BLOCK_RULE = 2;
const blockLeft = (c: any) => ({ borderLeftWidth: BLOCK_RULE, borderLeftColor: c.text });
const blockRight = (c: any) => ({ borderRightWidth: BLOCK_RULE, borderRightColor: c.text });
// A clear line between Goal and LW, and a heavier one between days.
const goalLwRule = (c: any) => ({ borderLeftWidth: 1.5, borderLeftColor: c.textMuted });
const dayRule = (c: any, dark: boolean, z = 1) => ({ borderLeftWidth: Math.max(2, 2.5 * z), borderLeftColor: dark ? lk('#3d5a85') : lk('#9fb3cc') });

/** A team's (or the office's) week, summed from its rows. */
type Tally = {
  sales: number[]; ins: number[]; scoring: number[];
  total: number; daysIn: number; daysScoring: number; peopleIn: number; peopleScoring: number;
  lastWeek: number | null; fees: number; mc: number;
};
function tally(rows: Entry[]): Tally {
  const t: Tally = { sales: Array(7).fill(0), ins: Array(7).fill(0), scoring: Array(7).fill(0),
    total: 0, daysIn: 0, daysScoring: 0, peopleIn: 0, peopleScoring: 0, lastWeek: null, fees: 0, mc: 0 };
  for (const e of rows) {
    let anyIn = false; let anyScore = false;
    (e.days || []).slice(0, 7).forEach((d, i) => {
      if (!isInDay(d)) return;
      const n = dayTotal(d);
      t.ins[i] += 1; t.daysIn += 1; anyIn = true; t.sales[i] += n;
      if (n > 0) { t.scoring[i] += 1; t.daysScoring += 1; anyScore = true; }
    });
    if (anyIn) t.peopleIn += 1;
    if (anyScore) t.peopleScoring += 1;
    t.total += e.total_sales || 0;
    t.fees += e.earnings || 0;
    t.mc += e.mc_fees || 0;
    if (e.last_week_total != null) t.lastWeek = (t.lastWeek ?? 0) + e.last_week_total;
  }
  return t;
}
const pct = (part: number, whole: number) => (whole > 0 ? `${Math.round((part / whole) * 100)}%` : '–');
const one = (n: number) => (Math.round(n * 10) / 10).toFixed(1);

type Group = {
  key: string;            // leader_id or '__no_team__'
  team_name: string;      // e.g. the leader's team name, or "Unassigned"
  team_logo: string | null;
  leader_id: string | null;
  leader_name: string | null;
  members: Entry[];       // ordered: leader first, then trainees
  total_sales: number;
  total_earnings: number;
  crew_goal: number | null; // team_weekly_goal from the section leader's row
  // The leader's WHOLE downline's sales. A section only holds members whose
  // nearest section-leader ancestor is this leader, so a leader whose reports
  // are themselves section leaders sits alone in their section and
  // total_sales is just their personal number. The crew goal covers the whole
  // downline, so it's compared against this instead.
  crew_sales: number | null;
};

function buildGroups(entries: Entry[], miniGoal?: number | null): Group[] {
  const map = new Map<string, Group>();
  for (const e of entries) {
    const pt = e.primary_team || null;
    const key = pt?.leader_id ? pt.leader_id : '__no_team__';
    // People with no team section of their own are Mini Vertex: a team like
    // any other on the sheet, at the top, where the office's sheet has it.
    const name = pt?.team_name || MINI_TEAM;
    if (!map.has(key)) {
      map.set(key, {
        key,
        team_name: name,
        team_logo: pt?.team_logo || null,
        leader_id: pt?.leader_id || null,
        leader_name: pt?.leader_name || null,
        members: [],
        total_sales: 0,
        total_earnings: 0,
        crew_goal: null,
        crew_sales: null,
      });
    }
    const g = map.get(key)!;
    g.members.push(e);
    g.total_sales += e.total_sales || 0;
    g.total_earnings += e.earnings || 0;
    if (e.user_id && e.user_id === g.leader_id) {
      if (e.team_weekly_goal != null) g.crew_goal = e.team_weekly_goal;
      if (e.team_subtree_sales != null) g.crew_sales = e.team_subtree_sales;
    }
  }
  // NOTE: Within-section order is now produced by the server's hierarchical
  // sort (leader → leaves newest-first → branches with their sub-trees inline).
  // We intentionally DO NOT re-sort `members` here. Doing so would clobber
  // that intentional ordering.
  // SECTION order also comes from the server (admin-led teams pinned first,
  // then descending sales) — a client-side sales re-sort here would clobber
  // the admin pinning, so only lift the office's own block to the top, where
  // the office's sheet has it (stable sort keeps the server's encounter order
  // for everything else).
  // Mini Vertex has no Coach's row to carry its goal: the office keeps it.
  const mini = map.get(MINI_KEY);
  if (mini) {
    mini.crew_goal = miniGoal ?? null;
    // Admins with nothing on the sheet this week sit at the foot of the team,
    // under the people who are out working (a stable sort: the rest keep the
    // server's order).
    const idle = (e: Entry) => (e.role === 'admin' && !e.total_sales && !e.days_worked ? 1 : 0);
    mini.members = [...mini.members].sort((x, y) => idle(x) - idle(y));
  }
  // A week brought in from the roll call sheet keeps the sheet's order: teams
  // in the order they sat on the sheet, anyone the sheet didn't have after.
  const sheetPos = (g: Group) => Math.min(...g.members.map((m) => (m.sheet_order != null && m.sheet_team != null ? m.sheet_order : Infinity)));
  if (entries.some((e) => e.sheet_team != null && e.sheet_order != null)) {
    return Array.from(map.values()).sort((a, b) => sheetPos(a) - sheetPos(b));
  }
  return Array.from(map.values()).sort((a, b) => {
    if (a.key === '__no_team__' && b.key !== '__no_team__') return -1;
    if (b.key === '__no_team__' && a.key !== '__no_team__') return 1;
    return 0;
  });
}

type EveryoneOrder = 'team' | 'sales';
const ORDER_KEY = 'bells-everyone-order';

/** The Everyone list in either order: rows, and in Team order a header row
 *  before each team. The team order never depends on this week's numbers, so
 *  the sheet reads the same every week. */
type EveryoneItem = { kind: 'team'; g: Group } | { kind: 'row'; e: Entry; g: Group };
function everyoneList(groups: Group[], order: EveryoneOrder): EveryoneItem[] {
  if (order === 'sales') {
    return groups.flatMap((g) => g.members.map((e) => ({ kind: 'row' as const, e, g })))
      .sort((x, y) => (y.e.total_sales || 0) - (x.e.total_sales || 0) || (x.e.user_name || '').localeCompare(y.e.user_name || ''));
  }
  // A week from the roll call sheet reads exactly as the sheet had it.
  if (groups.some((g) => g.members.some((m) => m.sheet_team != null && m.sheet_order != null))) {
    const out: EveryoneItem[] = [];
    for (const g of groups) {
      out.push({ kind: 'team', g });
      for (const e of g.members) out.push({ kind: 'row', e, g });
    }
    return out;
  }
  const rank = (g: Group) => {
    if (g.key === MINI_KEY) return 0;
    const leader = g.members.find((m) => m.user_id && m.user_id === g.leader_id);
    return leader?.role === 'admin' ? 1 : 2;
  };
  // A team led by someone inside another team (Next Gen under Rockodia) sits
  // straight after that team, not in the A–Z run. The parent is the next
  // team up the chain each row carries (`teams`: own team first, then the
  // teams above it).
  const keys = new Set(groups.map((g) => g.key));
  const parentOf = (g: Group): string | null => {
    if (!g.leader_id) return null;
    const rows = [...g.members.filter((m) => m.user_id === g.leader_id), ...g.members];
    for (const m of rows) {
      const chain = m.teams || [];
      const i = chain.findIndex((t) => t.leader_id === g.leader_id);
      if (i < 0) continue;
      const up = chain.slice(i + 1).find((t) => keys.has(t.leader_id));
      return up ? up.leader_id : null;
    }
    return null;
  };
  const byName = (a: Group, b: Group) => (a.team_name || '').localeCompare(b.team_name || '');
  const kids = new Map<string, Group[]>();
  const roots: Group[] = [];
  for (const g of groups) {
    const p = parentOf(g);
    if (p && p !== g.key) {
      if (!kids.has(p)) kids.set(p, []);
      kids.get(p)!.push(g);
    } else {
      roots.push(g);
    }
  }
  const sorted: Group[] = [];
  const seen = new Set<string>();
  const walk = (g: Group) => {
    if (seen.has(g.key)) return;
    seen.add(g.key);
    sorted.push(g);
    for (const k of [...(kids.get(g.key) || [])].sort(byName)) walk(k);
  };
  [...roots].sort((a, b) => rank(a) - rank(b) || byName(a, b)).forEach(walk);
  groups.forEach(walk);   // anything left (a loop in the data): still shown
  const out: EveryoneItem[] = [];
  // The Owner's own team comes first (rank 0), headed as the office itself
  // ("The Loris Group · led by Louis", see teamTitle): the Owner (an Admin)
  // first within their team, then their people in the server's order.
  for (const g of sorted) {
    if (!g.members.length) continue;
    const isAdmin = (e: Entry) => (e.role === 'admin' ? 0 : 1);
    const rows = [...g.members].sort((a, b) => isAdmin(a) - isAdmin(b));
    out.push({ kind: 'team', g });
    for (const e of rows) out.push({ kind: 'row', e, g });
  }
  return out;
}

/** The team totals under the sheet: the Owner's Mini team goes last (the
 *  Office total sits above them all). Everything else keeps its order. */
function totalsOrder(groups: Group[]): Group[] {
  return [...groups.filter((g) => g.key !== MINI_KEY), ...groups.filter((g) => g.key === MINI_KEY)];
}

/** A team header in the Everyone list. The people with no named team are the
 *  Owner's own team, so it reads as the office ("The Loris Group"), led by the
 *  Owner; elsewhere (the Teams totals) it stays "Mini …". */
function teamTitle(g: Group): { name: string; leader: string | null } {
  if (g.key === MINI_KEY) {
    const owner = g.members.find((e) => e.role === 'admin');
    return { name: APP_SHORT_NAME, leader: owner?.user_name || null };
  }
  return { name: g.team_name, leader: g.leader_name };
}

/** The chosen order, remembered on this device (Team order by default). */
function useEveryoneOrder(): [EveryoneOrder, (o: EveryoneOrder) => void] {
  const [order, setOrder] = useState<EveryoneOrder>('team');
  useEffect(() => {
    AsyncStorage.getItem(ORDER_KEY).then((v) => { if (v === 'team' || v === 'sales') setOrder(v); }).catch(() => {});
  }, []);
  const choose = (o: EveryoneOrder) => {
    setOrder(o);
    AsyncStorage.setItem(ORDER_KEY, o).catch(() => {});
  };
  return [order, choose];
}

/** "12 Jul, 15:04" (UK time) — when an absence was signed off. */
function absDateTime(iso?: string | null): string {
  if (!iso) return '';
  const t = new Date(iso);
  if (!Number.isFinite(t.getTime())) return '';
  return t.toLocaleDateString(APP_LOCALE, { day: 'numeric', month: 'short', timeZone: APP_TZ })
    + ', ' + t.toLocaleTimeString(APP_LOCALE, { hour: '2-digit', minute: '2-digit', timeZone: APP_TZ });
}

// ── The Roll Call look (the Owner's sheet, 24 Oct 2026) ──────────────────────
// A day in the field shows its Gold and Silver sign-ups side by side on gold
// and silver, with a bar under them in the day's colour (1 red, 2 amber,
// 3 light green, 4+ dark green). A day not in the field is a plain block of
// the sheet's colour, no letters: grey Scheduled off, black No show, yellow
// In office (a shadow day too), red Exited. On a phone the day
// is one number on its colour, with a tally under it: a gold mark per Gold
// sign-up and a silver mark per Silver.
const GOLD = { bg: '#f6e3a9', fg: '#4a3608', darkBg: 'rgba(234,179,8,0.28)', darkFg: '#fde68a', strip: '#e8c25a', mark: '#c99a1e', markOnDark: '#fcd34d' };
const SILVER = { bg: '#e9ecf0', fg: '#2f3a48', darkBg: 'rgba(148,163,184,0.25)', darkFg: '#e2e8f0', strip: '#c3cad3', mark: '#8b95a3', markOnDark: '#e5e7eb' };
const BAR = { red: '#ef4444', amber: '#f59e0b', light_green: '#4ade80', dark_green: '#15803d' } as const;
const MAX_MARKS = 8;

type SheetDay =
  | { kind: 'off'; label: string }
  | { kind: 'block'; bg: string; label: string }
  | { kind: 'nums'; gold: number; silver: number; n: number; bar: string; label: string };

function sheetDay(d: Day | undefined, dark: boolean, exited: false | 'first' | 'after' = false): SheetDay {
  if (exited) return { kind: 'block', bg: exited === 'first' ? '#dc2626' : (dark ? 'rgba(220,38,38,0.55)' : 'rgba(220,38,38,0.6)'), label: 'Exited' };
  const st = d?.status || 'off';
  const gold = Number(d?.over30 || 0), silver = Number(d?.under30 || 0), n = gold + silver;
  const label = DAY_STATUS_LABEL[st] || st;
  switch (st) {
    case 'ab': return { kind: 'block', bg: dark ? '#6b7280' : '#9aa1aa', label };
    case 'ns': return { kind: 'block', bg: dark ? '#000000' : '#111111', label };
    case 'pc': return { kind: 'block', bg: '#fde047', label };
    case 'sd': return { kind: 'block', bg: '#fde047', label };
    case 'nc': return { kind: 'block', bg: dark ? '#374151' : '#e5e7eb', label };
    case 'in': return { kind: 'nums', gold, silver, n, bar: BAR[dayBand(n)], label: `${n} sign-up${n === 1 ? '' : 's'}` };
    case 'rt': return { kind: 'nums', gold, silver, n, bar: dark ? '#4b5563' : '#cbd5e1', label: `Retrain${n ? `, ${n} (not scored)` : ''}` };
    default: return { kind: 'off', label: 'Off' };
  }
}

/** A day's number coloured by the daily lights: 0–1 red, 2 amber, 3 green
 *  (4+ sits white on a filled green square). */
function dayInk(n: number, dark: boolean): string {
  if (n >= 3) return dark ? '#6ee794' : '#17693a';
  if (n === 2) return dark ? '#ffc35c' : '#b35f00';
  return dark ? '#ff8178' : '#c4271d';
}

/** The tally under a phone day: a gold mark per Gold, a silver per Silver. */
function tallyMarks(gold: number, silver: number, onDark: boolean): string[] {
  const g = onDark ? GOLD.markOnDark : GOLD.mark;
  const sv = onDark ? SILVER.markOnDark : SILVER.mark;
  return [...Array(gold).fill(g), ...Array(silver).fill(sv)];
}

export default function TableView({ entries, weekEnding, onRefresh, miniGoal, officeId, onShowWeek, readOnly = false }: {
  entries: Entry[]; weekEnding?: string; onRefresh?: () => void;
  /** The public share link: the same sheet, but nothing opens or edits. */
  readOnly?: boolean;
  /** Switch the sheet to a week (the This week | Last week tabs). */
  onShowWeek?: (weekEnding: string) => void;
  /** Mini Vertex's goal for the week (it has no Coach's row to live on). */
  miniGoal?: number | null;
  officeId?: string;
}) {
  useFlip(NEW_LOOK);
  const colors = useColors();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const { effective } = useTheme();
  const isDark = effective === 'dark';
  const { user } = useAuth();

  // Crew goal — whole-team weekly target on the section header. Editable by
  // the section leader themself and by admins; synced with the Weekly
  // Planner's team-goal box (same team_weekly_goal field on the leader's row).
  const canEditCrewGoal = (g: Group) =>
    (g.leader_id || '').startsWith('sheet:') ? false   // a team from the roll call sheet: history
    : g.key === MINI_KEY
      ? user?.role === 'admin'
      : !!g.leader_id && (user?.role === 'admin' || !!(user as any)?.is_super_admin || user?.id === g.leader_id);
  const [goalEdit, setGoalEdit] = useState<{ leader_id: string; team_name: string } | null>(null);
  const [goalInput, setGoalInput] = useState('');
  const [goalSaving, setGoalSaving] = useState(false);
  const openGoalEdit = (g: Group) => {
    if (readOnly) return;
    if (!g.leader_id && g.key !== MINI_KEY) return;
    setGoalInput(g.crew_goal != null ? String(g.crew_goal) : '');
    setGoalEdit({ leader_id: g.leader_id || MINI_KEY, team_name: g.team_name });
  };
  const saveCrewGoal = async () => {
    if (!goalEdit) return;
    const raw = goalInput.replace(/[^\d]/g, '');
    const n = raw ? parseInt(raw, 10) : null;
    setGoalSaving(true);
    try {
      if (goalEdit.leader_id === MINI_KEY) await apiService.setMiniTeamGoal({ goal: n, week_ending: weekEnding, office: officeId });
      else await apiService.setTeamWeeklyGoal({ team_weekly_goal: n, user_id: goalEdit.leader_id, week_ending: weekEnding });
      setGoalEdit(null);
      onRefresh?.();
    } catch (e: any) {
      Alert.alert('Error', e?.response?.data?.detail || 'Could not save the crew goal.');
    } finally {
      setGoalSaving(false);
    }
  };

  // A person's own weekly goal and break-even: tap either cell on their row.
  // A goal set here sticks: the OwnerIQ sync only fills a goal nobody has
  // typed in the app.
  const [rowEdit, setRowEdit] = useState<Entry | null>(null);
  const [rowGoal, setRowGoal] = useState('');
  const [rowBe, setRowBe] = useState('');
  const [rowSaving, setRowSaving] = useState(false);
  const [rowRec, setRowRec] = useState('');            // 'office' | a user id | '' (Admins only)
  const [recOpen, setRecOpen] = useState(false);
  const isAdmin = user?.role === 'admin';
  const viewOnly = (e: Entry) => {
    if (!e.archived) return false;
    toast.info(`${e.user_name} is from the roll call sheet: view only.`);
    return true;
  };
  const openRowEdit = (e: Entry) => {
    if (readOnly) return;
    if (!weekEnding || viewOnly(e)) return;
    setRowGoal(e.weekly_goal != null ? String(e.weekly_goal) : '');
    setRowBe(e.break_even != null ? String(e.break_even) : '');
    setRowRec(e.recruited_by || '');
    setRecOpen(false);
    setRowEdit(e);
  };
  const saveRow = async () => {
    if (!rowEdit || !weekEnding) return;
    const n = (v: string) => { const raw = v.replace(/[^\d]/g, ''); return raw ? parseInt(raw, 10) : null; };
    const days = (rowEdit.days && rowEdit.days.length === 7 ? rowEdit.days : Array.from({ length: 7 }, () => ({ over30: null, under30: null, memberships: null, status: 'off' })));
    setRowSaving(true);
    try {
      await apiService.upsertBell({
        week_ending: weekEnding, user_name: rowEdit.user_name, user_id: rowEdit.user_id, office_id: rowEdit.office_id,
        stage: null, break_even: n(rowBe), weekly_goal: n(rowGoal), days,
      });
      if (isAdmin && rowEdit.user_id && rowRec !== (rowEdit.recruited_by || '')) {
        await apiService.setRecruitedBy(rowEdit.user_id, rowRec);
      }
      setRowEdit(null);
      toast.success('Saved');
      onRefresh?.();
    } catch (e: any) {
      Alert.alert('Could not save', e?.response?.data?.detail || 'Try again');
    } finally {
      setRowSaving(false);
    }
  };

  // ── Tap-a-cell editing — the table is the sheet, so it edits like one.
  // Opens a small editor for that person+day: sign-up numbers + status.
  // Not scheduled is everyone's own call (self-employed): anyone who can
  // edit the sheet sets it directly, no approval step.
  const isAdminUser = true;
  const [cellEdit, setCellEdit] = useState<{ entry: Entry; dayIdx: number } | null>(null);
  const [, bump] = useReducer((n: number) => n + 1, 0);
  const [cellO30, setCellO30] = useState('');
  const [cellU30, setCellU30] = useState('');
  // Of the day's sign-ups, how many took The Round (the membership).
  const [cellMem, setCellMem] = useState('');
  const [cellStatus, setCellStatus] = useState('off');
  const [cellSaving, setCellSaving] = useState(false);
  // AB request sub-step: reason box shown after tapping "Request AB", so
  // the owner always gets the why alongside the who/when.
  const [cellAbMode, setCellAbMode] = useState(false);
  const [cellAbReason, setCellAbReason] = useState('');
  // A reason is mandatory — the owner decides off the back of it.
  const cellAbReasonOk = cellAbReason.trim().length >= MIN_AB_REASON;
  // Approved-absence context for the day being viewed, if any.
  const abDetail = cellEdit ? cellEdit.entry.absence_details?.[String(cellEdit.dayIdx)] : undefined;
  const openCellEdit = (entry: Entry, dayIdx: number) => {
    if (readOnly) return;
    if (!weekEnding || viewOnly(entry)) return;
    const d = entry.days?.[dayIdx] || { over30: null, under30: null, memberships: null, status: 'off' };
    setCellO30(d.over30 != null ? String(d.over30) : '');
    setCellU30(d.under30 != null ? String(d.under30) : '');
    setCellMem(d.memberships != null ? String(d.memberships) : '');
    setCellStatus(d.status || 'off');
    setCellAbMode(false);
    setCellAbReason('');
    setCellEdit({ entry, dayIdx });
  };
  const saveCell = async () => {
    if (!cellEdit || !weekEnding) return;
    const { entry, dayIdx } = cellEdit;
    const num = (s: string) => (s.trim() === '' ? null : Math.max(0, parseInt(s, 10) || 0));
    // A blank day ('off') counts as Scheduled in, so its numbers are kept.
    const clearing = cellStatus !== 'off' && NO_NUMBER_STATUSES.includes(cellStatus);
    const nextDay: Day = {
      over30: clearing ? null : num(cellO30),
      under30: clearing ? null : num(cellU30),
      memberships: clearing ? null : num(cellMem),
      status: cellStatus,
    };
    // A membership is an add-on to a sign-up: never more of them than sign-ups.
    if (nextDay.memberships != null) {
      nextDay.memberships = Math.min(nextDay.memberships, (nextDay.over30 || 0) + (nextDay.under30 || 0)) || null;
    }
    // Typing numbers on an untouched day means they worked it. A typed 0
    // counts too (the Owner, 19 Dec 2026): a 0 is a day in with no sign-ups,
    // not a blank day.
    if ((nextDay.over30 != null || nextDay.under30 != null) && (cellStatus === 'off' || !cellStatus)) {
      nextDay.status = 'in';
    }
    const days = (entry.days && entry.days.length === 7 ? [...entry.days] : Array.from({ length: 7 }, () => ({ over30: null, under30: null, memberships: null, status: 'off' })));
    days[dayIdx] = nextDay;
    // Instant (the Owner, 19 Dec 2026): the sheet shows the change straight
    // away and closes; it saves behind, and puts it back if the save fails.
    const before = entry.days;
    (entry as any).days = days;
    setCellEdit(null);
    bump();
    // End on a win (full look trial): a 4+ day gets its moment.
    {
      const n = (nextDay.over30 || 0) + (nextDay.under30 || 0);
      if (n >= 4) showWin(`${String(entry.user_name || '').split(' ')[0]}: ${n} sign-ups`, `${DAYS_LONG[dayIdx]}. Big day.`, { burst: true });
    }
    setCellSaving(true);
    const putBack = () => { (entry as any).days = before; bump(); };
    try {
      const res = await apiService.upsertBell({
        week_ending: weekEnding,
        user_name: entry.user_name,
        user_id: entry.user_id,
        office_id: entry.office_id,
        stage: null,
        break_even: (entry as any).break_even_source === 'plan' ? null : entry.break_even,
        weekly_goal: entry.weekly_goal,
        days,
      });
      if ((res.data as any)?.absence_changes_blocked) {
        putBack();
        toast.error('That day could not be changed. Try again.');
      }
      onRefresh?.();
    } catch (e: any) {
      putBack();
      Alert.alert('Could not save', e?.response?.data?.detail || 'Try again');
    } finally {
      setCellSaving(false);
    }
  };
  // Exited (the fifth status): an Admin exits them from this day. Same as
  // Admin → Exit, dated this day: red from it, off the sheet from next week.
  const realAdmin = user?.role === 'admin' || !!(user as any)?.is_super_admin;
  const exitFromCell = () => {
    if (!cellEdit || !weekEnding || !cellEdit.entry.user_id) return;
    const { entry, dayIdx } = cellEdit;
    const [y, m, d] = weekEnding.split('-').map(Number);
    const dt = new Date(Date.UTC(y, m - 1, d - (6 - dayIdx)));
    const day = dt.toISOString().slice(0, 10);
    showAlert(`Exit ${entry.user_name}?`, `From ${DAYS_LONG[dayIdx]}: their Bells read red from that day and they come off the sheet next week. Nothing in the past changes.`, [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Exit', style: 'destructive', onPress: async () => {
        setCellSaving(true);
        try {
          await apiService.deleteUser(entry.user_id!, day);
          toast.success(`${entry.user_name} exited`);
          setCellEdit(null);
          onRefresh?.();
        } catch (e: any) {
          showAlert('Could not exit', e?.response?.data?.detail || 'Try again');
        } finally {
          setCellSaving(false);
        }
      } },
    ]);
  };
  const sendAbRequestFromCell = async () => {
    if (!cellEdit || !weekEnding || !cellEdit.entry.user_id) return;
    if (!cellAbReasonOk) return;
    const { entry, dayIdx } = cellEdit;
    setCellSaving(true);
    try {
      await apiService.createAbsenceRequest({
        target_user_id: entry.user_id!,
        week_ending: weekEnding,
        day_indices: [dayIdx],
        reason: cellAbReason.trim(),
      });
      setCellEdit(null);
      centerNotice.success('Absence requested', 'The office owner has been notified and will approve or deny it.');
    } catch (e: any) {
      Alert.alert('Could not request', e?.response?.data?.detail || 'Try again');
    } finally {
      setCellSaving(false);
    }
  };

  const handleClearDay = (dayIndex: number, dayName: string) => {
    if (readOnly) return;
    if (!weekEnding) return;
    Alert.alert(
      `Clear ${dayName}?`,
      `This will mark everyone as off for ${dayName} and remove all sign-ups entered for that day. Use this if the paste was applied to the wrong date.`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Clear day',
          style: 'destructive',
          onPress: async () => {
            try {
              await apiService.clearBellsDay(weekEnding, dayIndex);
              onRefresh?.();
            } catch { /* ignore */ }
          },
        },
      ],
    );
  };

  // ── Zoom — continuous 0.35x→2x, multiplying cell widths + font sizes
  // (real relayout, so text stays crisp at every level). "Fit" snaps the
  // whole sheet into the viewport width — the page-fill view, like the
  // schedule tab's fit-to-width. On native you can also pinch: live scale
  // feedback during the gesture, committed as a relayout when you let go.
  const MIN_Z = 0.35;
  const MAX_Z = 2;
  const clampZ = (v: number) => Math.max(MIN_Z, Math.min(MAX_Z, v));
  const [z, setZ] = useState(1);
  const [vw, setVw] = useState(0);
  const { height: winH, width: winW } = useWindowDimensions();
  // A phone gets the list (PhoneSheet); anything wider gets the sheet.
  const phone = winW < 720;
  const onWrapLayout = (e: LayoutChangeEvent) => setVw(e.nativeEvent.layout.width);
  // MC fees is the office's own figure: the server only sends it to Admins.
  const showMc = entries.some((e) => e.mc_fees != null);
  const fullTableW = tableWidth(showMc);
  const fitZ = vw > 0 ? clampZ((vw - 2) / fullTableW) : MIN_Z;
  const isFit = Math.abs(z - fitZ) < 0.02;
  const isWeb = Platform.OS === 'web';

  // Native pinch → live transform while pinching, commit on release.
  const pinchLive = useSharedValue(1);
  const zRef = React.useRef(z);
  zRef.current = z;
  const commitPinch = (scaleFactor: number) => {
    setZ(clampZ(zRef.current * scaleFactor));
  };
  const pinchGesture = useMemo(() => Gesture.Pinch()
    .onUpdate((e) => { pinchLive.value = e.scale; })
    .onEnd((e) => {
      runOnJS(commitPinch)(e.scale);
      pinchLive.value = 1;
    }), []); // eslint-disable-line react-hooks/exhaustive-deps
  const pinchStyle = useAnimatedStyle(() => ({
    transform: [{ scale: pinchLive.value }] as any,
    transformOrigin: 'top left' as any,
  }));

  // Sticky positioning (web only — RN native ignores 'sticky' position)
  const HEAD_H = 34 * z;
  const stickyHeader: any = isWeb ? { position: 'sticky', top: 0, zIndex: 30, backgroundColor: colors.surface } : {};
  const stickyTeam: any = isWeb ? { position: 'sticky', top: HEAD_H, zIndex: 20 } : {};
  const stickyNameCol: any = isWeb ? { position: 'sticky', left: 0, zIndex: 25, borderRightWidth: 1, borderRightColor: colors.border } : {};
  const stickyNameColHeader: any = isWeb ? { position: 'sticky', left: 0, top: 0, zIndex: 35, backgroundColor: colors.surface, borderRightWidth: 1, borderRightColor: colors.border } : {};
  // Every width follows the zoom. At 100% on a screen wider than the sheet,
  // the columns stretch to fill it (the type stays the same size).
  const stretch = z === 1 && vw > fullTableW + 2 ? Math.min(1.35, (vw - 2) / fullTableW) : 1;
  const w = useMemo(() => Object.fromEntries(Object.entries(W).map(([k, v]) => [k, v * z * stretch])) as typeof W, [z, stretch]);
  const totalW = fullTableW * z * stretch;
  const cellFont = 13 * z;
  const headerFont = 10 * z;

  const groups = useMemo(() => buildGroups(entries, miniGoal), [entries, miniGoal]);
  const [order, setOrder] = useEveryoneOrder();
  const office = useMemo(() => tally(entries), [entries]);

  const head = (label: string, width: number, extra?: any) => (
    <View style={[styles.headerCell, { width, height: HEAD_H }, extra]}>
      <Text style={[styles.headerText, { fontSize: headerFont }]} numberOfLines={1}>{label}</Text>
    </View>
  );
  const Header = (sticky: boolean) => (
    <View style={[styles.headerRow, sticky && stickyHeader, { width: totalW }]}>
      <View style={[styles.headerCell, styles.nameCell, sticky && stickyNameColHeader, { width: w.name, height: HEAD_H }]}>
        <Text style={[styles.headerText, { fontSize: headerFont }]}>Name</Text>
      </View>
      {head('Coach', w.coach, { alignItems: 'flex-start', paddingHorizontal: 8 * z })}
      {head('Stage', w.stage)}
      {head('Goal', w.goal, blockLeft(colors))}
      {head('LW', w.lw, [blockRight(colors), goalLwRule(colors)])}
      {head('B/E', w.be)}
      {DAYS.map((d, i) => (
        <TouchableOpacity key={i} style={[styles.headerCell, dayRule(colors, isDark, z), { width: w.day, height: HEAD_H, justifyContent: 'flex-end' }]} onLongPress={() => handleClearDay(i, d)} delayLongPress={600}>
          <View style={{ flex: 1, justifyContent: 'center' }}><Text style={[styles.headerText, { fontSize: headerFont }]}>{d}</Text></View>
          {/* Gold | Silver, as the sheet has it */}
          <View style={{ flexDirection: 'row', alignSelf: 'stretch', height: 4 * z }}>
            <View style={{ flex: 1, backgroundColor: GOLD.strip }} />
            <View style={{ flex: 1, backgroundColor: SILVER.strip }} />
          </View>
        </TouchableOpacity>
      ))}
      {head('Total', w.tot, dayRule(colors, isDark, z))}
      {head('P/A', w.pa)}
      {head('Days', w.days)}
      {head('BA fees', w.money)}
      {showMc ? head('MC fees', w.money) : null}
    </View>
  );
  const body = (sticky: boolean) => (
    <BodyContent
      groups={groups} office={office} colors={colors} isDark={isDark} styles={styles} z={z} w={w} totalW={totalW} showMc={showMc} weekEnding={weekEnding}
      cellFont={cellFont} stickyNameCol={sticky ? stickyNameCol : {}} stickyTeam={sticky ? stickyTeam : {}} entries={entries} order={order}
      canEditGoal={canEditCrewGoal} onEditGoal={openGoalEdit} onCellPress={openCellEdit} onRowPress={openRowEdit}
    />
  );

  // PR / OR toggle (Admins, not on the shared view): unset → PR, PR ↔ OR.
  // A PR keeps whoever recruited them; a new PR is credited to their Coach.
  const { user: me } = useAuth();
  const toggleRecruit = (!readOnly && me?.role === 'admin') ? async (e: Entry) => {
    const prevBy = (e as any).recruited_by;
    const next = e.recruit_badge === 'PR' ? 'office'
      : (prevBy && prevBy !== 'office' ? prevBy : ((e as any).coach_id || me?.id || ''));
    try {
      await apiService.setRecruitedBy(String(e.user_id), String(next));
      onRefresh?.();
    } catch (err: any) {
      showAlert('Couldn\u2019t change it', err?.response?.data?.detail || 'Try again in a moment.');
    }
  } : null;

  return (
    <RecruitToggleContext.Provider value={toggleRecruit}>
    <View style={phone ? styles.phoneWrap : styles.wrap} onLayout={onWrapLayout}>
      {phone ? (
        <PhoneSheet
          groups={groups} office={office} entries={entries} colors={colors} isDark={isDark} styles={styles} showMc={showMc} weekEnding={weekEnding}
          onShowWeek={onShowWeek} order={order} onOrder={setOrder} readOnly={readOnly}
          canEditGoal={readOnly ? () => false : canEditCrewGoal} onEditGoal={openGoalEdit} onCellPress={openCellEdit} onRowPress={openRowEdit}
        />
      ) : (
      <>
      {/* Toolbar: what a tap does, and the zoom. */}
      <View style={styles.zoomBar}>
        <Text style={styles.zoomHint} numberOfLines={2}>
          {readOnly ? 'View only · updates every minute' : 'Tap a day to edit it · tap a Goal to change it'}{isWeb ? '' : ' · pinch to zoom'}
        </Text>
        {onShowWeek ? <WeekSwitch weekEnding={weekEnding} onShowWeek={onShowWeek} styles={styles} colors={colors} /> : null}
        <OrderSwitch order={order} onOrder={setOrder} styles={styles} colors={colors} />
        <View style={styles.zoomBtns}>
          <TouchableOpacity
            style={[styles.zoomBtn, z <= MIN_Z && styles.zoomBtnDisabled]}
            onPress={() => setZ((v) => clampZ(v / 1.15))}
            disabled={z <= MIN_Z}
            accessibilityLabel="Zoom out"
          >
            <Ionicons name="remove" size={15} color={z <= MIN_Z ? colors.textMuted : colors.text} />
          </TouchableOpacity>
          <Text style={styles.zoomLabel}>{Math.round(z * 100)}%</Text>
          <TouchableOpacity
            style={[styles.zoomBtn, z >= MAX_Z && styles.zoomBtnDisabled]}
            onPress={() => setZ((v) => clampZ(v * 1.15))}
            disabled={z >= MAX_Z}
            accessibilityLabel="Zoom in"
          >
            <Ionicons name="add" size={15} color={z >= MAX_Z ? colors.textMuted : colors.text} />
          </TouchableOpacity>
          {/* Page-fill: the whole sheet snapped into the screen width */}
          <TouchableOpacity
            style={[styles.fitBtn, isFit && styles.fitBtnActive]}
            onPress={() => setZ(isFit ? 1 : fitZ)}
            accessibilityLabel="Fit whole sheet to screen"
          >
            <Ionicons name={isFit ? 'expand' : 'contract'} size={12} color={isFit ? colors.onPrimary : colors.text} />
            <Text style={[styles.fitBtnText, isFit && { color: colors.onPrimary }]}>{isFit ? '100%' : 'Fit'}</Text>
          </TouchableOpacity>
        </View>
      </View>

      {/* Scrollable table region. On web we use a single overflow:auto box so
          position:sticky works for both axes. On native, fall back to a
          horizontal ScrollView (sticky won't work but row scrolling will). */}
      {isWeb ? (
        <View style={[styles.webScroll, { maxHeight: Math.max(440, winH - 190) }] as any}>
          {Header(true)}
          {body(true)}
        </View>
      ) : (
        <GestureDetector gesture={pinchGesture}>
        <Animated.View style={pinchStyle}>
        <ScrollView horizontal showsHorizontalScrollIndicator>
          <View>
            {Header(false)}
            {body(false)}
          </View>
        </ScrollView>
        </Animated.View>
        </GestureDetector>
      )}
      </>
      )}

      {/* A person's goal and break-even */}
      <Modal visible={!!rowEdit} transparent animationType="fade" onRequestClose={() => setRowEdit(null)}>
        <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={styles.cgBackdrop}>
          <TouchableOpacity style={StyleSheet.absoluteFill} activeOpacity={1} onPress={() => setRowEdit(null)} />
          <View style={styles.cgCard}>
            <Text style={styles.cgTitle}>{rowEdit?.user_name}</Text>
            <Text style={styles.cgSub}>Their own target for this week, and their break-even. Leave a box empty to clear it.</Text>
            <View style={styles.ceNumRow}>
              <View style={{ flex: 1 }}>
                <Text style={styles.ceNumLabel}>Weekly goal (sign-ups)</Text>
                <TextInput value={rowGoal} onChangeText={setRowGoal} style={styles.ceNumInput} keyboardType="number-pad"
                  placeholder="–" placeholderTextColor={colors.textMuted} autoFocus accessibilityLabel="Weekly goal" testID="bells-row-goal" />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.ceNumLabel}>Break-even (B/E)</Text>
                <TextInput value={rowBe} onChangeText={setRowBe} style={styles.ceNumInput} keyboardType="number-pad"
                  placeholder="–" placeholderTextColor={colors.textMuted} accessibilityLabel="Break-even" />
              </View>
            </View>
            {isAdmin && !!rowEdit?.user_id && (() => {
              const others = entries.filter((x) => x.user_id && x.user_id !== rowEdit.user_id && x.user_id !== user?.id && !x.archived)
                .sort((a, b) => (a.user_name || '').localeCompare(b.user_name || ''));
              const pickedName = rowRec && rowRec !== 'office' && rowRec !== user?.id
                ? (entries.find((x) => x.user_id === rowRec)?.user_name || rowEdit.recruited_by_name || 'Someone') : '';
              const chip = (key: string, label: string, on: boolean, onPress: () => void) => (
                <TouchableOpacity key={key} onPress={onPress} style={[styles.ceStatusChip, on && styles.ceStatusChipActive]}>
                  <Text style={[styles.ceStatusChipText, on && { color: colors.onPrimary }]}>{label}</Text>
                </TouchableOpacity>
              );
              return (
                <View style={{ marginTop: 12 }}>
                  <Text style={styles.ceNumLabel}>RECRUITED BY (PR / OR ON BELLS)</Text>
                  <View style={[styles.ceStatusRow, { marginTop: 4 }]}>
                    {chip('office', 'Office recruitment (OR)', rowRec === 'office', () => setRowRec('office'))}
                    {chip('me', 'Me (PR)', !!user?.id && rowRec === user.id, () => setRowRec(user?.id || ''))}
                    {chip('other', pickedName ? `${pickedName.split(' ')[0]} (PR)` : 'A BA or Coach (PR)', !!pickedName, () => setRecOpen(!recOpen))}
                    {!!rowRec && chip('clear', 'Not set', false, () => setRowRec(''))}
                  </View>
                  {recOpen && (
                    <ScrollView style={{ maxHeight: 150, marginTop: 6 }} nestedScrollEnabled>
                      <View style={styles.ceStatusRow}>
                        {others.map((x) => chip(x.user_id!, (x.user_name || '').split(' ').slice(0, 2).join(' '), rowRec === x.user_id,
                          () => { setRowRec(x.user_id!); setRecOpen(false); }))}
                      </View>
                    </ScrollView>
                  )}
                </View>
              );
            })()}
            <View style={styles.cgRowBtns}>
              <TouchableOpacity style={[styles.cgBtn, styles.cgBtnGhost]} onPress={() => setRowEdit(null)} disabled={rowSaving}>
                <Text style={styles.cgBtnGhostText}>Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity style={[styles.cgBtn, styles.cgBtnPrimary, rowSaving && { opacity: 0.6 }]} onPress={saveRow} disabled={rowSaving} testID="bells-row-save">
                <Text style={[styles.cgBtnPrimaryText, { color: colors.onPrimary }]}>{rowSaving ? 'Saving…' : 'Save'}</Text>
              </TouchableOpacity>
            </View>
          </View>
        </KeyboardAvoidingView>
      </Modal>

      {/* Day-cell editor — tap any day cell in the table to edit it */}
      <Modal visible={!!cellEdit} transparent animationType="fade" onRequestClose={() => setCellEdit(null)}>
        <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={[styles.cgBackdrop, NEW_LOOK && styles.sheetBackdrop]}>
          <TouchableOpacity style={StyleSheet.absoluteFill} activeOpacity={1} onPress={() => setCellEdit(null)} />
          <View style={[styles.cgCard, NEW_LOOK && styles.sheetCard]}>
            {NEW_LOOK && <View style={styles.sheetGrab} />}
            <Text style={[styles.cgTitle, NEW_LOOK && styles.sheetTitle]}>{cellEdit?.entry.user_name} · {cellEdit ? (NEW_LOOK ? DAYS_LONG[cellEdit.dayIdx] : DAYS[cellEdit.dayIdx]) : ''}</Text>

            {/* Why this AB was granted + when the owner signed it off. Shown
                to admins and leaders alike so the sheet explains itself. */}
            {cellEdit && cellStatus === 'ab' && !!abDetail && (
              <View style={styles.abDetailBox}>
                <View style={styles.abDetailHead}>
                  <Ionicons name="calendar-outline" size={13} color="#b45309" />
                  <Text style={styles.abDetailHeadText}>Scheduled off</Text>
                </View>
                {!!abDetail.reason && <Text style={styles.abDetailReason}>“{abDetail.reason}”</Text>}
                <Text style={styles.abDetailMeta}>
                  {abDetail.decided_by_name ? `Set by ${abDetail.decided_by_name}` : 'Set'}
                  {abDetail.decided_at ? ` · ${absDateTime(abDetail.decided_at)}` : ''}
                </Text>
                {!!abDetail.requested_by && (
                  <Text style={styles.abDetailMeta}>Requested by {abDetail.requested_by}</Text>
                )}
                {!!abDetail.decision_note && (
                  <Text style={styles.abDetailMeta}>Note — “{abDetail.decision_note}”</Text>
                )}
              </View>
            )}

            {cellEdit && cellStatus === 'ab' && !isAdminUser ? (
              <Text style={styles.cgSub}>
                Approved absence — only the office owner can change this day. Everything else on the row stays editable.
              </Text>
            ) : (
              <>
                <View style={[styles.ceNumRow, NEW_LOOK && { flexDirection: 'column', gap: 0 }]}>
                  {([
                    { label: TIER.over30.long, short: TIER.over30.short, noun: 'sign-ups', value: cellO30, set: setCellO30 },
                    { label: TIER.under30.long, short: TIER.under30.short, noun: 'sign-ups', value: cellU30, set: setCellU30 },
                    { label: TIER.memberships.long, short: TIER.memberships.short, noun: 'members', value: cellMem, set: setCellMem },
                  ] as const).map((f) => NEW_LOOK ? (
                    <View key={f.label} style={styles.stepRow}>
                      <Text style={styles.stepLabel}>{f.label}</Text>
                      <TouchableOpacity style={styles.stepBtn} accessibilityRole="button" accessibilityLabel={`One fewer ${f.short}`}
                        onPress={() => f.set(String(Math.max(0, (parseInt(f.value, 10) || 0) - 1)))}
                        disabled={!(cellStatus === 'off' || !NO_NUMBER_STATUSES.includes(cellStatus))}>
                        <Text style={styles.stepBtnText}>−</Text>
                      </TouchableOpacity>
                      <TextInput value={f.value} onChangeText={f.set} style={styles.stepInput} keyboardType="number-pad" placeholder="0"
                        placeholderTextColor={colors.textMuted} selectTextOnFocus
                        accessibilityLabel={`${cellEdit ? DAYS_LONG[cellEdit.dayIdx] : ''} ${f.short} ${f.noun}`}
                        editable={cellStatus === 'off' || !NO_NUMBER_STATUSES.includes(cellStatus)} />
                      <TouchableOpacity style={styles.stepBtn} accessibilityRole="button" accessibilityLabel={`One more ${f.short}`}
                        onPress={() => f.set(String((parseInt(f.value, 10) || 0) + 1))}
                        disabled={!(cellStatus === 'off' || !NO_NUMBER_STATUSES.includes(cellStatus))}>
                        <Text style={styles.stepBtnText}>+</Text>
                      </TouchableOpacity>
                    </View>
                  ) : (
                    <View key={f.label} style={{ flex: 1 }}>
                      <Text style={styles.ceNumLabel}>{f.label}</Text>
                      <TextInput
                        value={f.value}
                        onChangeText={f.set}
                        accessibilityLabel={`${cellEdit ? DAYS_LONG[cellEdit.dayIdx] : ''} ${f.short} ${f.noun}`}
                        style={styles.ceNumInput}
                        keyboardType="number-pad"
                        placeholder="—"
                        placeholderTextColor={colors.textMuted}
                        editable={cellStatus === 'off' || !NO_NUMBER_STATUSES.includes(cellStatus)}
                      />
                    </View>
                  ))}
                </View>
                <View style={styles.ceStatusRow}>
                  {/* The five (the Owner, 29 Oct 2026): Scheduled in, Scheduled
                      off, No show, In office, and Exited (Admins only). An
                      older status on a past day still shows, selected. */}
                  {([...DAY_STATUS_PICK, ...(DAY_STATUS_PICK as readonly string[]).includes(cellStatus) || cellStatus === 'off' ? [] : [cellStatus]] as string[]).map((s) => {
                    const on = cellStatus === s || (s === 'in' && cellStatus === 'off');
                    return (
                      <TouchableOpacity
                        key={s}
                        style={[styles.ceStatusChip, on && styles.ceStatusChipActive]}
                        onPress={() => setCellStatus(s)}
                      >
                        <Text style={[styles.ceStatusChipText, on && { color: colors.onPrimary }]}>{DAY_STATUS_LABEL[s] || s.toUpperCase()}</Text>
                      </TouchableOpacity>
                    );
                  })}
                  {realAdmin && cellEdit && !!cellEdit.entry.user_id && (
                    <TouchableOpacity
                      style={[styles.ceStatusChip, { borderColor: '#dc2626' }]}
                      onPress={() => exitFromCell()}
                      accessibilityRole="button"
                      accessibilityLabel={`Exit ${cellEdit.entry.user_name} from ${DAYS_LONG[cellEdit.dayIdx]}`}
                    >
                      <Text style={[styles.ceStatusChipText, { color: '#dc2626' }]}>Exited</Text>
                    </TouchableOpacity>
                  )}
                </View>
                {/* Non-admins request absences instead of writing them —
                    with a reason box so the owner gets the why. */}
                {!isAdminUser && cellEdit && cellEdit.dayIdx <= 5 && !!cellEdit.entry.user_id && (
                  !cellAbMode ? (
                    <TouchableOpacity style={styles.ceAbBtn} onPress={() => setCellAbMode(true)}>
                      <Ionicons name="hourglass-outline" size={14} color="#b45309" />
                      <Text style={styles.ceAbBtnText}>Request AB — owner approves</Text>
                    </TouchableOpacity>
                  ) : (
                    <View style={styles.ceAbBox}>
                      <Text style={styles.ceNumLabel}>Reason for absence — required, the owner sees this</Text>
                      <TextInput
                        value={cellAbReason}
                        onChangeText={setCellAbReason}
                        style={styles.ceAbReasonInput}
                        placeholder="e.g. Doctor's appointment"
                        placeholderTextColor={colors.textMuted}
                        multiline
                        autoFocus
                      />
                      {!cellAbReasonOk && (
                        <Text style={styles.ceAbHint}>Add a reason before sending — the owner needs it to decide.</Text>
                      )}
                      <View style={{ flexDirection: 'row', gap: 8 }}>
                        <TouchableOpacity style={[styles.cgBtn, styles.cgBtnGhost, { flex: 1, minWidth: 0 }]} onPress={() => setCellAbMode(false)} disabled={cellSaving}>
                          <Text style={styles.cgBtnGhostText}>Back</Text>
                        </TouchableOpacity>
                        <TouchableOpacity
                          style={[styles.cgBtn, { flex: 2, minWidth: 0, backgroundColor: '#b45309' }, (cellSaving || !cellAbReasonOk) && { opacity: 0.5 }]}
                          onPress={sendAbRequestFromCell}
                          disabled={cellSaving || !cellAbReasonOk}
                        >
                          <Text style={styles.cgBtnPrimaryText}>{cellSaving ? 'Sending…' : 'Send AB request'}</Text>
                        </TouchableOpacity>
                      </View>
                    </View>
                  )
                )}
              </>
            )}
            <View style={[styles.cgRowBtns, NEW_LOOK && { flexDirection: 'column-reverse', alignItems: 'stretch', marginTop: 8 }]}>
              <TouchableOpacity style={[styles.cgBtn, styles.cgBtnGhost]} onPress={() => setCellEdit(null)} disabled={cellSaving}>
                <Text style={styles.cgBtnGhostText}>Cancel</Text>
              </TouchableOpacity>
              {!(cellStatus === 'ab' && !isAdminUser) && (
                <TouchableOpacity style={[styles.cgBtn, styles.cgBtnPrimary, NEW_LOOK && styles.sheetSave, cellSaving && { opacity: 0.6 }]} onPress={saveCell} disabled={cellSaving}>
                  <Text style={[styles.cgBtnPrimaryText, { color: colors.onPrimary }]}>{cellSaving ? 'Saving…' : 'Save'}</Text>
                </TouchableOpacity>
              )}
            </View>
          </View>
        </KeyboardAvoidingView>
      </Modal>

      {/* Crew goal editor — same field the Weekly Planner's team-goal box edits */}
      <Modal visible={!!goalEdit} transparent animationType="fade" onRequestClose={() => setGoalEdit(null)}>
        <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={styles.cgBackdrop}>
          <TouchableOpacity style={StyleSheet.absoluteFill} activeOpacity={1} onPress={() => setGoalEdit(null)} />
          <View style={styles.cgCard}>
            <Text style={styles.cgTitle}>Team goal — {goalEdit?.team_name}</Text>
            <Text style={styles.cgSub}>
              {goalEdit?.leader_id === MINI_KEY
                ? "The sign-up target this week for the people who aren't in a named team yet. It shows on the team's band and Total row. Leave empty to clear."
                : "The team's sign-up target for this week. It shows on the team's band and Total row here, on the Coach's Home and in their Weekly Plan. Leave empty to clear."}
            </Text>
            <TextInput
              value={goalInput}
              onChangeText={setGoalInput}
              style={styles.cgInput}
              keyboardType="number-pad"
              placeholder="e.g. 40"
              placeholderTextColor={colors.textMuted}
              autoFocus
            />
            <View style={styles.cgRowBtns}>
              <TouchableOpacity style={[styles.cgBtn, styles.cgBtnGhost]} onPress={() => setGoalEdit(null)} disabled={goalSaving}>
                <Text style={styles.cgBtnGhostText}>Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity style={[styles.cgBtn, styles.cgBtnPrimary, goalSaving && { opacity: 0.6 }]} onPress={saveCrewGoal} disabled={goalSaving}>
                <Text style={[styles.cgBtnPrimaryText, { color: colors.onPrimary }]}>{goalSaving ? 'Saving…' : 'Save'}</Text>
              </TouchableOpacity>
            </View>
          </View>
        </KeyboardAvoidingView>
      </Modal>
    </View>
    </RecruitToggleContext.Provider>
  );
}

// Pulled out so the same body markup serves both the web (sticky) and the
// native (horizontal-scroll) paths above.
// Coaches and Admins tap a name to open that person's page.
function useOpenPerson() {
  const { user } = useAuth();
  const can = user?.role === 'leader' || user?.role === 'admin';
  return (e: Entry) => (can && e.user_id ? () => router.push(`/person/${e.user_id}` as never) : undefined);
}

function BodyContent({ groups, office, colors, isDark, styles, z, w, totalW, showMc, weekEnding, cellFont, stickyNameCol, stickyTeam, entries, order, canEditGoal, onEditGoal, onCellPress, onRowPress }: any) {
  const openPerson = useOpenPerson();
  const rowH = 38 * z;
  const slimH = 26 * z;
  const small = 11 * z;
  const num = (text: string | number, width: number, style?: any) => (
    <View style={[styles.cell, { width, height: rowH }]}>
      <Text style={[styles.cellText, { fontSize: cellFont }, style]} numberOfLines={1}>{text}</Text>
    </View>
  );
  // The three slim rows under a Total row: who was in, who scored, and the ratio.
  const slim = (label: string, days: (string | number)[], tot: string | number, daysCell: string | number, key: string, pa?: string) => (
    <View key={key} style={[styles.slimRow, { width: totalW, height: slimH }]}>
      <View style={[styles.cell, styles.nameCell, stickyNameCol, { width: w.name, height: slimH, backgroundColor: colors.surface }]}>
        <Text style={[styles.slimLabel, { fontSize: small }]} numberOfLines={1}>{label}</Text>
      </View>
      <View style={{ width: w.coach + w.stage }} />
      <View style={[{ width: w.goal + w.lw, height: slimH }, blockLeft(colors), blockRight(colors)]} />
      <View style={{ width: w.be }} />
      {days.map((v, i) => (
        <View key={i} style={[styles.cell, dayRule(colors, isDark, z), { width: w.day, height: slimH }]}><Text style={[styles.slimText, { fontSize: small }]}>{v}</Text></View>
      ))}
      <View style={[styles.cell, dayRule(colors, isDark, z), { width: w.tot, height: slimH }]}><Text style={[styles.slimText, { fontSize: small }]}>{tot}</Text></View>
      <View style={[styles.cell, { width: w.pa, height: slimH }]}><Text style={[styles.slimText, { fontSize: small, fontFamily: fonts.bodySemibold }]}>{pa ?? ''}</Text></View>
      <View style={[styles.cell, { width: w.days, height: slimH }]}><Text style={[styles.slimText, { fontSize: small }]}>{daysCell}</Text></View>
    </View>
  );
  const totalRow = (label: string, t: Tally, goal: React.ReactNode, key: string) => (
    <View key={key} style={[styles.totalRow, { width: totalW }]}>
      <View style={[styles.cell, styles.nameCell, stickyNameCol, { width: w.name, height: rowH, backgroundColor: colors.surfaceAlt }]}>
        <Text style={[styles.totalLabel, { fontSize: cellFont }]} numberOfLines={1}>{label}</Text>
      </View>
      <View style={{ width: w.coach + w.stage }} />
      <View style={[styles.cell, { width: w.goal, height: rowH }, blockLeft(colors)]}>{goal}</View>
      <View style={[styles.cell, { width: w.lw, height: rowH }, blockRight(colors), goalLwRule(colors)]}>
        <Text style={[styles.cellText, { fontSize: cellFont }, styles.totalText]} numberOfLines={1}>{t.lastWeek ?? '–'}</Text>
      </View>
      <View style={{ width: w.be }} />
      {t.sales.map((v, i) => (
        <View key={i} style={[styles.cell, dayRule(colors, isDark, z), { width: w.day, height: rowH }]}>
          <Text style={[styles.cellText, { fontSize: cellFont }, styles.totalText]} numberOfLines={1}>{v}</Text>
        </View>
      ))}
      <View style={[styles.cell, dayRule(colors, isDark, z), { width: w.tot, height: rowH }]}>
        <Text style={[styles.cellText, { fontSize: cellFont }, styles.totalBig]} numberOfLines={1}>{t.total}</Text>
      </View>
      {num(t.daysIn > 0 ? one(t.total / t.daysIn) : '–', w.pa, styles.totalText)}
      {num(t.daysIn, w.days, styles.totalText)}
      {num(formatMoney(t.fees), w.money, styles.totalText)}
      {showMc ? num(formatMoney(t.mc), w.money, styles.totalText) : null}
    </View>
  );
  // One person's row (the leader star comes from their team).
  const personRow = (e: Entry, idx: number, g: Group) => {
                  const isLeader = e.user_id === g.leader_id;
                  const light = trafficLight(e);
                  // Goal and LW tinted by the weekly zone they fall in.
                  const goalLook = e.weekly_goal != null ? weekBandLook(Number(e.weekly_goal) || 0, !!isDark) : null;
                  const lwLook = e.last_week_total != null ? weekBandLook(Number(e.last_week_total) || 0, !!isDark) : null;
                  return (
                    <View key={e.user_id || idx} style={[styles.bodyRow, { width: totalW }]} {...({ dataSet: { flip: e.user_id || '' } } as any)}>
                      {/* The frozen name cell is OPAQUE, always, or the scrolling
                          day columns show through it. */}
                      <View style={[styles.cell, styles.nameCell, stickyNameCol, { width: w.name, height: rowH, backgroundColor: colors.background }]}>
                        {light ? <View style={[styles.lightDot, { backgroundColor: light.color }]} accessibilityLabel={light.label} /> : <View style={styles.lightDot} />}
                        {isLeader && <Ionicons name="star" size={10 * z} color={colors.primary} style={{ marginRight: 4 }} />}
                        {/* The whole name, always: a long one takes a second line. */}
                        <TouchableOpacity onPress={openPerson(e)} disabled={!openPerson(e)} activeOpacity={0.6} style={{ flexShrink: 1 }}
                          accessibilityRole="link" accessibilityLabel={`Open ${e.user_name}`}>
                          <Text style={[styles.nameText, { fontSize: cellFont, lineHeight: 15.5 * z, fontFamily: isLeader ? fonts.bodyBold : fonts.bodySemibold }]} numberOfLines={2}>{e.user_name}</Text>
                        </TouchableOpacity>
                        <RecruitBadge e={e} colors={colors} z={z} />
                      </View>
                      <View style={[styles.cell, { width: w.coach, height: rowH, alignItems: 'flex-start', paddingHorizontal: 8 * z }]}>
                        <Text style={[styles.softText, { fontSize: 12 * z }]} numberOfLines={1}>{firstName(e.coach_name) || '–'}</Text>
                      </View>
                      {num(e.stage_label || '–', w.stage, styles.softText)}
                      <TouchableOpacity style={[styles.cell, { width: w.goal, height: rowH }, blockLeft(colors), goalLook && { backgroundColor: goalLook.bg }]}
                        onPress={() => onRowPress?.(e)} activeOpacity={0.6}
                        accessibilityLabel={`${e.user_name}'s goal: ${e.weekly_goal ?? 'not set'}. Tap to change`} testID={`bells-goal-${e.user_id || idx}`}>
                        <Text style={[styles.cellText, { fontSize: cellFont }, e.weekly_goal == null && styles.softText, goalLook && { color: goalLook.fg }]}>{e.weekly_goal != null ? String(e.weekly_goal) : '–'}</Text>
                      </TouchableOpacity>
                      <View style={[styles.cell, { width: w.lw, height: rowH }, blockRight(colors), goalLwRule(colors), lwLook && { backgroundColor: lwLook.bg }]}
                        accessibilityLabel={`Last week: ${e.last_week_total ?? 'none'}`}>
                        <Text style={[styles.cellText, { fontSize: cellFont }, lwLook ? { color: lwLook.fg } : styles.softText]} numberOfLines={1}>
                          {e.last_week_total != null ? String(e.last_week_total) : '–'}
                        </Text>
                      </View>
                      <TouchableOpacity style={[styles.cell, { width: w.be, height: rowH }]} onPress={() => onRowPress?.(e)} activeOpacity={0.6}
                        accessibilityLabel={`${e.user_name}'s break-even: ${e.break_even ?? 'not set'}. Tap to change`}>
                        <Text style={[styles.cellText, styles.softText, { fontSize: cellFont }]}>{e.break_even != null ? String(e.break_even) : '–'}</Text>
                      </TouchableOpacity>
                      {Array.from({ length: 7 }, (_, i) => (e.days || [])[i]).map((d: Day | undefined, i: number) => {
                        const sd = sheetDay(d, !!isDark, exitState(e, weekEnding, i));
                        const gBg = isDark ? GOLD.darkBg : GOLD.bg, gFg = isDark ? GOLD.darkFg : GOLD.fg;
                        const sBg = isDark ? SILVER.darkBg : SILVER.bg, sFg = isDark ? SILVER.darkFg : SILVER.fg;
                        return (
                          <TouchableOpacity key={i} style={[styles.cell, dayRule(colors, isDark, z), { width: w.day, height: rowH, alignItems: 'stretch' }]}
                            onPress={() => onCellPress?.(e, i)} activeOpacity={0.6}
                            accessibilityLabel={`${e.user_name}, ${DAYS_LONG[i]}: ${sd.kind === 'nums' ? `${sd.gold} Gold, ${sd.silver} Silver` : sd.label}. Tap to edit`}>
                            {sd.kind === 'block' ? <View style={{ flex: 1, backgroundColor: sd.bg }} /> : null}
                            {sd.kind === 'nums' ? (
                              <View style={{ flex: 1 }}>
                                <View style={{ flex: 1, flexDirection: 'row' }}>
                                  {sd.n === 0 ? (
                                    <View style={[styles.gsHalf, { backgroundColor: sBg }]}><Text style={[styles.dayText, { fontSize: cellFont, color: sFg }]}>0</Text></View>
                                  ) : (
                                    <>
                                      <View style={[styles.gsHalf, { backgroundColor: gBg }]}><Text style={[styles.dayText, { fontSize: cellFont, color: gFg }]}>{sd.gold || ''}</Text></View>
                                      <View style={[styles.gsHalf, { backgroundColor: sBg, borderLeftWidth: 1, borderLeftColor: colors.background }]}><Text style={[styles.dayText, { fontSize: cellFont, color: sFg }]}>{sd.silver || ''}</Text></View>
                                    </>
                                  )}
                                </View>
                                <View style={{ height: 4 * z, backgroundColor: sd.bar }} />
                              </View>
                            ) : null}
                          </TouchableOpacity>
                        );
                      })}
                      {(() => {
                        const tl = weekBandLook(Number(e.total_sales) || 0, !!isDark);
                        return (
                          <View style={[styles.cell, dayRule(colors, isDark, z), { width: w.tot, height: rowH }]}>
                            <Text style={[styles.totChip, { fontSize: cellFont, color: tl.fg, backgroundColor: tl.bg, borderRadius: 6 * z, paddingHorizontal: 6 * z }]}
                              numberOfLines={1}>{e.total_sales}</Text>
                          </View>
                        );
                      })()}
                      {num(e.piece_average.toFixed(1), w.pa, { fontFamily: fonts.bodySemibold })}
                      {num(e.days_worked, w.days, styles.softText)}
                      {num(formatMoney(e.earnings || 0), w.money)}
                      {showMc ? num(formatMoney(e.mc_fees || 0), w.money, styles.softText) : null}
                    </View>
                  );
                };
  // Everyone on one list (Team order or most sign-ups); the teams follow, as totals.
  const everyone = everyoneList(groups, order || 'team');
  // In Team order, a slim header in the team's colour before each team.
  const teamRow = (g: Group) => {
    const tint = g.key === '__no_team__' ? NO_TEAM_TINT : teamColor(g.leader_id || g.team_name);
    const bandBg = isDark ? tint.border + '26' : tint.pill;
    const bandText = isDark ? tint.pill : tint.text;
    return (
      <View key={`team-${g.key}`} style={[styles.teamHeader, { backgroundColor: bandBg, borderLeftColor: tint.border, width: totalW, minHeight: 26 * z, paddingVertical: 4 }]}>
        <View style={[styles.teamHeaderLeft, isWebSticky(stickyNameCol) && ({ position: 'sticky', left: 10 } as any)]}>
          <Text style={[styles.teamHeaderText, { color: bandText, fontSize: 12 * z }]} numberOfLines={1}>{teamTitle(g).name}</Text>
          {teamTitle(g).leader ? <Text style={[styles.teamHeaderLeader, { color: bandText, fontSize: 11 * z }]} numberOfLines={1}>led by {firstName(teamTitle(g).leader)}</Text> : null}
        </View>
      </View>
    );
  };
  return (
    <>
          {everyone.length > 0 && (
            <View style={[styles.teamHeader, stickyTeam, styles.officeBand, { width: totalW }]}>
              <View style={[styles.teamHeaderLeft, isWebSticky(stickyNameCol) && ({ position: 'sticky', left: 10 } as any)]}>
                <Text style={[styles.teamHeaderText, { color: colors.onPrimary, fontSize: 13 * z }]}>Everyone</Text>
                <Text style={[styles.teamHeaderLeader, { color: colors.onPrimary, fontSize: 11 * z }]}>{order === 'sales' ? 'most sign-ups first' : 'by team'}</Text>
              </View>
            </View>
          )}
          {everyone.map((it: EveryoneItem, idx: number) => (it.kind === 'team' ? teamRow(it.g) : personRow(it.e, idx, it.g)))}
          {/* The whole office */}
          {entries.length > 0 && (
            <View>
              <View style={[styles.teamHeader, stickyTeam, styles.officeBand, { width: totalW }]}>
                <View style={[styles.teamHeaderLeft, isWebSticky(stickyNameCol) && ({ position: 'sticky', left: 10 } as any)]}>
                  <Text style={[styles.teamHeaderText, { color: colors.onPrimary, fontSize: 13 * z }]}>Office</Text>
                  <Text style={[styles.teamHeaderLeader, { color: colors.onPrimary, fontSize: 11 * z }]}>{entries.length} people on the sheet</Text>
                </View>
              </View>
              {totalRow('Office total', office, <Text style={[styles.softText, { fontSize: cellFont }]}>–</Text>, 'total-office')}
              {slim('BAs in', office.ins, office.peopleIn, office.daysIn, 'in-office')}
              {slim('Scoring BAs', office.scoring, office.peopleScoring, office.daysScoring, 'sc-office')}
              {slim('Scoring ratio', office.ins.map((n: number, i: number) => pct(office.scoring[i], n)), pct(office.daysScoring, office.daysIn), '', 'ratio-office')}
              {slim('Piece average', office.ins.map((n: number, i: number) => (n > 0 ? one(office.sales[i] / n) : '–')), '', '', 'pa-office', office.daysIn > 0 ? one(office.total / office.daysIn) : '–')}
            </View>
          )}
          {totalsOrder(groups).map((g: Group) => {
            const tint = g.key === '__no_team__' ? NO_TEAM_TINT : teamColor(g.leader_id || g.team_name);
            // Dark theme: the pastel pill would read as a paper island floating on
            // the ink sheet, so the band becomes a tinted ink bar and the pale tone
            // moves to the type (both are 6-digit hex from teamColors — safe to
            // concat alpha onto; never onto a theme token).
            const bandBg = isDark ? tint.border + '26' : tint.pill;
            const bandText = isDark ? tint.pill : tint.text;
            const t = tally(g.members);
            // The goal covers the Coach's whole downline, so it is measured
            // against that when the server sends it.
            const hit = g.crew_sales ?? g.total_sales;
            const canGoal = !!canEditGoal?.(g);
            return (
              <View key={g.key}>
                {/* Team band — sticky under the header on web */}
                <View style={[styles.teamHeader, stickyTeam, { backgroundColor: bandBg, borderLeftColor: tint.border, width: totalW }]}>
                  <View style={[styles.teamHeaderLeft, isWebSticky(stickyNameCol) && ({ position: 'sticky', left: 10 } as any)]}>
                    {g.team_logo ? <Image source={{ uri: g.team_logo }} style={[styles.teamLogo, { width: 20 * z, height: 20 * z, borderRadius: 6 * z }]} /> : null}
                    <Text style={[styles.teamHeaderText, { color: bandText, fontSize: 13 * z }]} numberOfLines={1}>{g.team_name}</Text>
                    {g.leader_name ? (
                      <Text style={[styles.teamHeaderLeader, { color: bandText, fontSize: 11 * z }]} numberOfLines={1}>led by {firstName(g.leader_name)}</Text>
                    ) : null}
                    <View style={[styles.bandChip, { borderColor: bandText }]}>
                      <Text style={[styles.bandChipText, { color: bandText, fontSize: 11 * z }]}>
                        {g.crew_goal != null ? `${hit} / ${g.crew_goal} goal${hit >= g.crew_goal ? ' ✓' : ''}` : `${g.total_sales} sign-up${g.total_sales === 1 ? '' : 's'}`}
                      </Text>
                    </View>
                    <View style={[styles.bandChip, { borderColor: bandText }]}>
                      <Text style={[styles.bandChipText, { color: bandText, fontSize: 11 * z }]}>{pct(g.total_sales, office.total)} of office</Text>
                    </View>
                  </View>
                </View>

                {/* The team's Total row, with its goal */}
                {totalRow('Total', t, (
                  <TouchableOpacity disabled={!canGoal} onPress={() => onEditGoal?.(g)} style={styles.goalBtn} hitSlop={{ top: 8, bottom: 8, left: 6, right: 6 }}
                    accessibilityLabel={`Team goal for ${g.team_name}: ${g.crew_goal ?? 'not set'}${canGoal ? '. Tap to set' : ''}`} testID={`bells-team-goal-${g.key}`}>
                    <Text style={[styles.totalText, { fontSize: cellFont }, g.crew_goal == null && { color: colors.primary }]}>{g.crew_goal != null ? String(g.crew_goal) : canGoal ? 'Set' : '–'}</Text>
                    {canGoal && g.crew_goal != null ? <Ionicons name="pencil" size={9 * z} color={colors.primary} /> : null}
                  </TouchableOpacity>
                ), `total-${g.key}`)}
                {slim("BAs in", t.ins, t.peopleIn, t.daysIn, `in-${g.key}`)}
                {slim('Scoring BAs', t.scoring, t.peopleScoring, t.daysScoring, `sc-${g.key}`)}
                {slim('Scoring ratio', t.ins.map((n: number, i: number) => pct(t.scoring[i], n)), pct(t.daysScoring, t.daysIn), '', `ratio-${g.key}`)}
              </View>
            );
          })}

          {entries.length === 0 && (
            <View style={styles.emptyRow}>
              <Text style={styles.emptyText}>No entries this week.</Text>
            </View>
          )}
    </>
  );
}
const isWebSticky = (sticky: any) => !!sticky && sticky.position === 'sticky';

/** Team order | Most sign-ups — how the Everyone list is sorted. */
function OrderSwitch({ order, onOrder, styles, colors }: { order: EveryoneOrder; onOrder: (o: EveryoneOrder) => void; styles: any; colors: any }) {
  const opt = (o: EveryoneOrder, label: string) => {
    const on = order === o;
    return (
      <TouchableOpacity key={o} onPress={() => onOrder(o)} style={[styles.orderBtn, on && { backgroundColor: colors.ink }]}
        accessibilityRole="button" accessibilityState={{ selected: on }} aria-selected={on} accessibilityLabel={`Sort by ${label}`} testID={`bells-order-${o}`}>
        <Text style={[styles.orderText, { color: on ? '#ffffff' : colors.textSecondary }]}>{label}</Text>
      </TouchableOpacity>
    );
  };
  return <View style={styles.orderWrap}>{opt('team', 'Teams')}{opt('sales', 'Top')}</View>;
}

/** This week | Last week, at the top of Bells. */
function WeekSwitch({ weekEnding, onShowWeek, styles, colors }: { weekEnding?: string; onShowWeek: (we: string) => void; styles: any; colors: any }) {
  const thisWeek = appWeekEndingISO();
  const d = new Date(thisWeek + 'T00:00:00Z'); d.setUTCDate(d.getUTCDate() - 7);
  const lastWeek = d.toISOString().slice(0, 10);
  const opt = (we: string, label: string) => {
    const on = weekEnding === we;
    return (
      <TouchableOpacity key={we} onPress={() => onShowWeek(we)} style={[styles.orderBtn, on && { backgroundColor: colors.ink }]}
        accessibilityRole="tab" accessibilityState={{ selected: on }} aria-selected={on} testID={`bells-week-${label === 'This week' ? 'this' : 'last'}`}>
        <Text style={[styles.orderText, { color: on ? '#ffffff' : colors.textSecondary }]}>{label}</Text>
      </TouchableOpacity>
    );
  };
  return <View style={styles.orderWrap}>{opt(thisWeek, 'This week')}{opt(lastWeek, 'Last week')}</View>;
}

// ── The phone's Bells: the same sections as a list ───────────────────────────
function PhoneSheet({ groups, office, entries, colors, isDark, styles, showMc, weekEnding, onShowWeek, readOnly, order, onOrder, canEditGoal, onEditGoal, onCellPress, onRowPress }: any) {
  const openPerson = useOpenPerson();
  // Sunday only shows when someone worked it this week, or when you open it
  // to type Sunday numbers in (the Owner, 2 Nov 2026).
  const sunHasData = (entries as Entry[]).some((e) => {
    const d: any = (e.days || [])[6];
    return !!d && (d.status === 'in' || Number(d.over30 || 0) + Number(d.under30 || 0) > 0);
  });
  const [sunOpen, setSunOpen] = useState(false);
  const [keyOpen, setKeyOpen] = useState(false);
  const dayIdx = sunHasData || sunOpen ? [0, 1, 2, 3, 4, 5, 6] : [0, 1, 2, 3, 4, 5];
  // A label and seven cells, lined up under the day letters.
  const statRow = (label: string, vals: (string | number)[], strong?: boolean) => (
    <View style={styles.pStatRow}>
      <Text style={styles.pStatLabel} numberOfLines={1}>{label}</Text>
      {vals.map((v, i) => <Text key={i} style={[styles.pStat, strong && styles.pStatStrong]}>{v}</Text>)}
    </View>
  );
  const summary = (label: string, t: Tally, goal: React.ReactNode, extra?: React.ReactNode, afterSales?: React.ReactNode) => (
    <View style={styles.pTotal}>
      <View style={styles.pHead}>
        <Text style={styles.pTotalLabel}>{label}</Text>
        {goal}
        <View style={{ flex: 1 }} />
        <Text style={styles.pTotalNum}>{t.total}</Text>
        <Text style={styles.pTotalUnit}>sign-ups</Text>
      </View>
      {statRow('', DAYS.map((d) => d.charAt(0)))}
      {statRow('Sign-ups', t.sales, true)}
      {afterSales}
      {statRow('BAs in', t.ins)}
      {statRow('Scoring BAs', t.scoring)}
      {statRow('Scoring ratio', t.ins.map((n: number, i: number) => pct(t.scoring[i], n)))}
      {extra}
      <Text style={styles.pMeta}>
        {[`Days in ${t.daysIn}`, `P/A ${t.daysIn > 0 ? one(t.total / t.daysIn) : '–'}`, t.lastWeek != null ? `Last week ${t.lastWeek}` : null,
          `BA fees ${formatMoney(t.fees)}`, showMc ? `MC fees ${formatMoney(t.mc)}` : null].filter(Boolean).join('  ·  ')}
      </Text>
    </View>
  );
  // Everyone on one list, a line each (Team order or most sign-ups); the teams follow.
  const everyone = everyoneList(groups, order || 'team');
  return (
    <View>
      <View style={[styles.pTopRow, { flexWrap: 'wrap' }]}>
        {onShowWeek ? <WeekSwitch weekEnding={weekEnding} onShowWeek={onShowWeek} styles={styles} colors={colors} /> : null}
        <OrderSwitch order={order || 'team'} onOrder={onOrder} styles={styles} colors={colors} />
        <View style={{ flex: 1 }} />
        {!sunHasData ? (
          <TouchableOpacity onPress={() => setSunOpen((v) => !v)} style={[styles.nChip, sunOpen && styles.nChipOn]} accessibilityRole="button"
            accessibilityLabel={sunOpen ? 'Hide Sunday' : 'Show Sunday'} testID="bells-sunday-toggle">
            <Text style={[styles.nChipText, sunOpen && { color: '#ffffff' }]}>{sunOpen ? '− Sun' : '+ Sun'}</Text>
          </TouchableOpacity>
        ) : null}
        <TouchableOpacity onPress={() => setKeyOpen((v) => !v)} style={styles.nInfo} accessibilityRole="button" accessibilityLabel="What the colours mean" testID="bells-key">
          <Ionicons name={keyOpen ? 'close' : 'information-circle-outline'} size={18} color={colors.textMuted} />
        </TouchableOpacity>
      </View>
      {keyOpen ? (
        <View style={styles.nKey}>
          {[
            ['#fde047', 'In office'], [isDark ? '#6b7280' : '#cfd6df', 'Off'], [isDark ? '#000000' : '#334155', 'No show'], ['#f87171', 'Exited'],
          ].map(([c, l]) => (
            <View key={l} style={styles.nKeyItem}><View style={[styles.nKeySwatch, { backgroundColor: c }]} /><Text style={styles.nKeyText}>{l}</Text></View>
          ))}
          <View style={styles.nKeyItem}><View style={[styles.lightDot, { backgroundColor: '#f59e0b', marginRight: 0 }]} /><Text style={styles.nKeyText}>Dot: last week's light</Text></View>
          <Text style={[styles.nKeyText, { width: '100%' }]}>{readOnly ? 'View only · updates every minute.' : 'Tap a day to edit it (Gold and Silver are in there), the goal under a name to change it.'}</Text>
        </View>
      ) : null}
      {everyone.length > 0 && (
        <View style={styles.pSection}>
          <View style={styles.nRow}>
            <Text style={[styles.lHead, { flex: 1, textAlign: 'left', paddingLeft: 8 }]}>Name</Text>
            {dayIdx.map((i) => <Text key={i} style={[styles.lHead, styles.nDayW, styles.nGrid, { paddingVertical: 8 }]}>{DAYS[i].charAt(0)}</Text>)}
            <Text style={[styles.lHead, styles.lTotW, styles.nGrid, { textAlign: 'right', paddingVertical: 8 }]}>Tot</Text>
          </View>
          {everyone.map((it: EveryoneItem, idx: number) => {
            const g = it.g;
            const tint = g.key === '__no_team__' ? NO_TEAM_TINT : teamColor(g.leader_id || g.team_name);
            if (it.kind === 'team') {
              return (
                <View key={`team-${g.key}`} style={styles.nTeam}>
                  {g.team_logo ? (
                    <Image source={{ uri: g.team_logo }} style={styles.nTeamLogo} />
                  ) : (
                    <View style={[styles.nTeamLogo, { backgroundColor: isDark ? tint.border + '40' : tint.pill, alignItems: 'center', justifyContent: 'center' }]}>
                      <Text style={[styles.nTeamInitial, { color: isDark ? tint.pill : tint.text }]}>{(teamTitle(g).name || '?').charAt(0).toUpperCase()}</Text>
                    </View>
                  )}
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <Text style={styles.nTeamName} numberOfLines={1}>{teamTitle(g).name}</Text>
                    {teamTitle(g).leader ? <Text style={styles.nTeamLead} numberOfLines={1}>led by {firstName(teamTitle(g).leader)}</Text> : null}
                  </View>
                  <Text style={styles.nTeamTotal}>{g.crew_goal != null ? `${g.crew_sales ?? g.total_sales} / ${g.crew_goal}` : g.total_sales}</Text>
                </View>
              );
            }
            const e = it.e;
            const light = trafficLight(e);
            const tl = weekBandLook(Number(e.total_sales) || 0, !!isDark);
            return (
              <View key={e.user_id || idx} style={styles.nRow} {...({ dataSet: { flip: e.user_id || '' } } as any)}>
                <View style={styles.nNameWrap}>
                  <View style={[styles.lightDot, { backgroundColor: light ? light.color : 'transparent', marginRight: 8 }]}
                    accessibilityLabel={light?.label} />
                  <View style={{ flexShrink: 1, minWidth: 0 }}>
                    <TouchableOpacity onPress={openPerson(e) || (() => onRowPress?.(e))} activeOpacity={0.6}
                      accessibilityRole="link" accessibilityLabel={`Open ${e.user_name}`}>
                      <Text style={styles.nName} numberOfLines={1}>{firstName(e.user_name) || e.user_name}</Text>
                    </TouchableOpacity>
                    <TouchableOpacity onPress={() => onRowPress?.(e)} activeOpacity={0.6} hitSlop={6}
                      accessibilityLabel={`${e.user_name}: goal ${e.weekly_goal ?? 'not set'}. Tap to change`} testID={`bells-goal-${e.user_id || idx}`}>
                      <Text style={styles.nGoal} numberOfLines={1}>{e.weekly_goal != null ? `Goal ${e.weekly_goal}` : 'No goal yet'}</Text>
                    </TouchableOpacity>
                  </View>
                  <RecruitBadge e={e} colors={colors} />
                </View>
                {dayIdx.map((i) => {
                  const d: Day | undefined = (e.days || [])[i];
                  const sd = sheetDay(d, !!isDark, exitState(e, weekEnding, i));
                  const ink = sd.kind === 'nums' ? dayInk(sd.n, !!isDark) : null;
                  const cellStyle = sd.kind === 'block'
                    ? { backgroundColor: sd.bg }
                    : sd.kind === 'nums' && sd.n >= 4 ? { backgroundColor: '#1f9d4c' }
                    : sd.kind === 'off' ? { backgroundColor: isDark ? 'rgba(255,255,255,0.05)' : lk('#f1f4f8') } : null;
                  return (
                    <TouchableOpacity key={i} style={[styles.nDayW, styles.nGrid, { alignItems: 'center', justifyContent: 'center', height: 52 }]}
                      onPress={() => onCellPress?.(e, i)} activeOpacity={0.6}
                      accessibilityLabel={`${e.user_name}, ${DAYS_LONG[i]}: ${sd.kind === 'nums' ? `${sd.gold} Gold, ${sd.silver} Silver` : sd.label}. Tap to edit`}>
                      <View style={[styles.nCell, cellStyle]}>
                        {sd.kind === 'nums' ? <Text style={[styles.nCellText, { color: sd.n >= 4 ? '#ffffff' : ink! }]}>{sd.n}</Text> : null}
                      </View>
                    </TouchableOpacity>
                  );
                })}
                <View style={[styles.lTotW, styles.nGrid, { alignItems: 'flex-end', justifyContent: 'center', alignSelf: 'stretch' }]}>
                  <Text style={[styles.nTot, { color: tl.fg }]}>{e.total_sales}</Text>
                </View>
              </View>
            );
          })}
        </View>
      )}
      {entries.length > 0 ? (
        <View style={styles.pSection}>
          <View style={[styles.pBand, styles.officeBand]}>
            <Text style={[styles.teamHeaderText, { color: colors.onPrimary, fontSize: 13, flex: 1 }]}>Office</Text>
            <Text style={[styles.teamHeaderLeader, { color: colors.onPrimary, fontSize: 11 }]}>{entries.length} people</Text>
          </View>
          {summary('Office total', office, null, null,
            statRow('Piece average', office.ins.map((n: number, i: number) => (n > 0 ? one(office.sales[i] / n) : '–')), true))}
        </View>
      ) : (
        <View style={styles.emptyRow}><Text style={styles.emptyText}>No entries this week.</Text></View>
      )}
      {groups.length > 0 && <Text style={styles.lTeamsHead}>Teams</Text>}
      {totalsOrder(groups).map((g: Group) => {
        const tint = g.key === '__no_team__' ? NO_TEAM_TINT : teamColor(g.leader_id || g.team_name);
        const bandBg = isDark ? tint.border + '26' : tint.pill;
        const bandText = isDark ? tint.pill : tint.text;
        const t = tally(g.members);
        const hit = g.crew_sales ?? g.total_sales;
        const canGoal = !!canEditGoal?.(g);
        return (
          <View key={g.key} style={styles.pSection}>
            <View style={[styles.pBand, { backgroundColor: bandBg, borderLeftColor: tint.border }]}>
              {g.team_logo ? <Image source={{ uri: g.team_logo }} style={[styles.teamLogo, { width: 26, height: 26, borderRadius: 8, marginRight: 8 }]} /> : null}
              <View style={{ flex: 1, minWidth: 0 }}>
                <Text style={[styles.teamHeaderText, { color: bandText, fontSize: 13 }]} numberOfLines={1}>{g.team_name}</Text>
                {g.leader_name ? <Text style={[styles.teamHeaderLeader, { color: bandText, fontSize: 11 }]} numberOfLines={1}>led by {firstName(g.leader_name)}</Text> : null}
              </View>
              <View style={[styles.bandChip, { borderColor: bandText }]}>
                <Text style={[styles.bandChipText, { color: bandText, fontSize: 11 }]}>
                  {g.crew_goal != null ? `${hit} / ${g.crew_goal}${hit >= g.crew_goal ? ' ✓' : ''}` : `${g.total_sales}`}
                </Text>
              </View>
              <View style={[styles.bandChip, { borderColor: bandText }]}>
                <Text style={[styles.bandChipText, { color: bandText, fontSize: 11 }]}>{pct(g.total_sales, office.total)}</Text>
              </View>
            </View>

            {summary('Team total', t, (
              <TouchableOpacity disabled={!canGoal} onPress={() => onEditGoal?.(g)} style={styles.pGoal} hitSlop={{ top: 8, bottom: 8, left: 6, right: 6 }}
                accessibilityLabel={`Team goal for ${g.team_name}: ${g.crew_goal ?? 'not set'}${canGoal ? '. Tap to set' : ''}`} testID={`bells-team-goal-${g.key}`}>
                <Text style={styles.pGoalText}>{g.crew_goal != null ? `Team goal ${g.crew_goal}` : canGoal ? 'Set team goal' : 'No team goal'}</Text>
              </TouchableOpacity>
            ))}
          </View>
        );
      })}
    </View>
  );
}

const createStyles = (colors: any) => StyleSheet.create({
  // The sheet wrapper keeps its opaque `surface` fill + overflow clip (the
  // sticky header/name column scroll inside it), so it is NOT a DepthCard;
  // on web it borrows the depth shadow string directly (a CSS box-shadow is
  // not clipped by the element's own overflow).
  wrap: {
    marginTop: 10,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 20,
    overflow: 'hidden',
  },
  webScroll: ({ overflow: 'auto', WebkitOverflowScrolling: 'touch' } as any),
  zoomBar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 12, paddingVertical: 8, backgroundColor: colors.surface, borderBottomWidth: 1, borderBottomColor: colors.border, gap: 8 },
  zoomHint: { flex: 1, fontSize: 12, color: colors.textMuted, fontFamily: fonts.body },
  zoomBtns: { flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: colors.background, borderWidth: 1, borderColor: colors.border, borderRadius: 10, paddingHorizontal: 4, paddingVertical: 2 },
  zoomBtn: { width: 26, height: 26, borderRadius: 8, alignItems: 'center', justifyContent: 'center' },
  zoomBtnDisabled: { opacity: 0.4 },
  zoomLabel: { fontSize: 11, fontFamily: fonts.bodySemibold, color: colors.text, minWidth: 36, textAlign: 'center', fontVariant: ['tabular-nums'] as any },
  fitBtn: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 8, height: 26, borderRadius: 8, borderWidth: 1, borderColor: colors.border, marginLeft: 2 },
  fitBtnActive: { backgroundColor: colors.primary, borderColor: colors.primary },
  fitBtnText: { fontSize: 11, fontFamily: fonts.bodyBold, color: colors.text },
  // Day-cell editor
  ceNumRow: { flexDirection: 'row', gap: 8, marginBottom: 12 },
  ceNumLabel: { fontSize: 10, fontWeight: '800', color: colors.textMuted, letterSpacing: 0.3, marginBottom: 4 },
  ceNumInput: { borderWidth: 1, borderColor: colors.border, backgroundColor: colors.background, color: colors.text, borderRadius: 10, paddingHorizontal: 10, paddingVertical: 10, fontSize: 16, textAlign: 'center', fontVariant: ['tabular-nums'] as any },
  ceStatusRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginBottom: 12 },
  ceStatusChip: { paddingHorizontal: 12, paddingVertical: 8, borderRadius: 8, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.background },
  ceStatusChipActive: { backgroundColor: colors.primary, borderColor: colors.primary },
  ceStatusChipText: { fontSize: 11, fontWeight: '800', color: colors.textSecondary },
  ceAbBtn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, paddingVertical: 10, borderRadius: 10, borderWidth: 1, borderColor: '#fde68a', backgroundColor: '#fef3c7', marginBottom: 4 },
  ceAbBtnText: { fontSize: 12, fontWeight: '800', color: '#92400e' },
  ceAbBox: { borderRadius: 10, borderWidth: 1, borderColor: '#fde68a', backgroundColor: '#fffbeb', padding: 10, marginBottom: 4, gap: 8 },
  ceAbReasonInput: { borderWidth: 1, borderColor: '#fde68a', backgroundColor: '#fff', color: '#0A0610', borderRadius: 8, paddingHorizontal: 10, paddingVertical: 8, fontSize: 13, minHeight: 44, textAlignVertical: 'top' },
  ceAbHint: { fontSize: 11, color: '#b45309', marginTop: 6, marginBottom: 2, fontWeight: '600' },
  abDetailBox: { backgroundColor: '#fffbeb', borderWidth: 1, borderColor: '#fde68a', borderRadius: 10, padding: 10, marginTop: 10, marginBottom: 2, gap: 4 },
  abDetailHead: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  abDetailHeadText: { fontSize: 10, fontWeight: '900', color: '#b45309', letterSpacing: 0.4, textTransform: 'uppercase' },
  abDetailReason: { fontSize: 13, color: '#0A0610', lineHeight: 18, marginTop: 2 },
  abDetailMeta: { fontSize: 11, color: '#92400e', lineHeight: 15 },
  headerRow: { flexDirection: 'row', backgroundColor: colors.surface, borderBottomWidth: 1, borderBottomColor: colors.border },
  headerCell: { justifyContent: 'center', alignItems: 'center' },
  headerText: { color: colors.textMuted, fontFamily: fonts.mono, letterSpacing: 0.8, textTransform: 'uppercase' },
  // A cell: no vertical rules, so the sheet reads as rows.
  cell: { justifyContent: 'center', alignItems: 'center' },
  nameCell: { flexDirection: 'row', alignItems: 'center', justifyContent: 'flex-start', paddingLeft: 10, paddingRight: 6 },
  bodyRow: { flexDirection: 'row', borderBottomWidth: 1, borderBottomColor: colors.border, backgroundColor: colors.background },
  nameText: { flex: 1, color: colors.text },
  lightDot: { width: 7, height: 7, borderRadius: 4, marginRight: 8 },
  teamLogo: { marginRight: 6, backgroundColor: '#ffffff' },
  cellText: { fontFamily: fonts.body, color: colors.text, fontVariant: ['tabular-nums'] as any },
  softText: { fontFamily: fonts.body, color: colors.textMuted, fontVariant: ['tabular-nums'] as any },
  strongText: { fontFamily: fonts.bodyBold, color: colors.text },
  dayPill: { alignItems: 'center', justifyContent: 'center', paddingHorizontal: 4 },
  gsHalf: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  totChip: { fontFamily: fonts.bodyBold, fontVariant: ['tabular-nums'] as any, minWidth: 26, textAlign: 'center', paddingVertical: 2, overflow: 'hidden' },
  marks: { flexDirection: 'row', alignItems: 'stretch', height: 6, gap: 2, marginTop: 2 },
  mark: { width: 2, borderRadius: 1 },
  markMore: { fontFamily: fonts.bodyBold, fontSize: 9, lineHeight: 8, marginLeft: 1 },
  dayText: { fontFamily: fonts.bodyBold, fontVariant: ['tabular-nums'] as any },

  // Team band
  teamHeader: { flexDirection: 'row', alignItems: 'center', minHeight: 32, paddingHorizontal: 10, paddingVertical: 6, borderLeftWidth: 4, borderLeftColor: 'transparent' },
  teamHeaderLeft: { flexDirection: 'row', alignItems: 'center', gap: 8, minWidth: 0 },
  teamHeaderText: { fontFamily: fonts.displayWide, letterSpacing: 0.6, textTransform: 'uppercase' },
  teamHeaderLeader: { fontFamily: fonts.body, opacity: 0.85, flexShrink: 1 },
  bandChip: { paddingHorizontal: 8, paddingVertical: 2, borderRadius: 999, borderWidth: 1, opacity: 0.9 },
  bandChipText: { fontFamily: fonts.bodySemibold, fontVariant: ['tabular-nums'] as any },
  officeBand: { backgroundColor: colors.primary, borderLeftColor: colors.primary },

  // ── Phone list ──
  phoneWrap: { marginTop: 10 },
  pHint: { fontFamily: fonts.body, fontSize: 12, color: colors.textMuted, marginBottom: 8, marginLeft: 2 },
  pTopRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 8 },
  orderWrap: { flexDirection: 'row', backgroundColor: colors.surfaceAlt, borderRadius: 12, padding: 4, gap: 2 },
  orderBtn: { paddingHorizontal: 12, paddingVertical: 8, borderRadius: 10 },
  orderText: { fontFamily: fonts.bodySemibold, fontSize: 13 },
  lTeamHead: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 8, paddingVertical: 4, borderLeftWidth: 4, borderTopWidth: 1, borderTopColor: colors.border },
  lTeamHeadText: { fontFamily: fonts.bodyBold, fontSize: 12, letterSpacing: 0.3, textTransform: 'uppercase', flexShrink: 1 },
  lTeamHeadLeader: { fontFamily: fonts.body, fontSize: 11 },
  pSection: { marginBottom: 14, borderRadius: 20, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.background, overflow: 'hidden' },
  pBand: { flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 44, paddingHorizontal: 12, paddingVertical: 8, borderLeftWidth: 4, borderLeftColor: 'transparent' },
  lRow: { flexDirection: 'row', alignItems: 'center', gap: 2, paddingHorizontal: 6, paddingVertical: 2, borderTopWidth: 1, borderTopColor: colors.border, minHeight: 30 },
  lHead: { fontFamily: fonts.bodyBold, fontSize: 11, color: colors.textMuted, textAlign: 'center' },
  lTeam: { width: 3, alignSelf: 'stretch', borderRadius: 2, marginRight: 4 },
  lNameWrap: { flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'center', paddingVertical: 4 },
  lLine: { flexDirection: 'row', alignItems: 'center', minWidth: 0 },
  lPill: { fontFamily: fonts.bodySemibold, fontSize: 10, paddingHorizontal: 4, paddingVertical: 1, borderRadius: 4, overflow: 'hidden' },
  lName: { flexShrink: 1, fontFamily: fonts.bodySemibold, fontSize: 13, color: colors.text },
  lGoal: { fontFamily: fonts.body, fontSize: 11, color: colors.textMuted, marginLeft: 2 },
  lDayW: { width: 30 },
  lTotW: { width: 32 },
  lDay: { height: 34, alignItems: 'center', justifyContent: 'center', borderLeftWidth: 2 },
  lDayText: { fontFamily: fonts.bodyBold, fontSize: 12 },
  lTot: { fontFamily: fonts.bodyBold, fontSize: 14, color: colors.text, textAlign: 'center' },
  // Cleaner phone sheet (Nov 2026)
  nRow: { flexDirection: 'row', alignItems: 'center', paddingRight: 8, borderTopWidth: 1, borderTopColor: colors.border, minHeight: 34 },
  nNameWrap: { flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'center', paddingLeft: 10, paddingVertical: 6 },
  nName: { fontFamily: fonts.bodySemibold, fontSize: 14, color: colors.text },
  nGoal: { fontFamily: fonts.body, fontSize: 11, color: colors.textMuted, marginTop: 1 },
  nDayW: { width: 32 },
  // The light grid between the days (the Owner, 2 Nov 2026: the sheet needs its grid).
  nGrid: { borderLeftWidth: 1, borderLeftColor: colors.border, alignSelf: 'stretch' },
  nCell: { width: 26, height: 26, borderRadius: 8, alignItems: 'center', justifyContent: 'center' },
  nCellText: { fontFamily: fonts.displayBlack, fontSize: 14 },
  nTot: { fontFamily: fonts.displayBlack, fontSize: 16 },
  nTeam: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 12, paddingVertical: 10, backgroundColor: colors.surface, borderTopWidth: 1, borderTopColor: colors.border },
  nTeamLogo: { width: 28, height: 28, borderRadius: 10 },
  nTeamInitial: { fontFamily: fonts.displayBlack, fontSize: 13 },
  nTeamName: { fontFamily: fonts.displayBlack, fontSize: 14, color: colors.text },
  nTeamLead: { fontFamily: fonts.body, fontSize: 11, color: colors.textMuted },
  nTeamTotal: { fontFamily: fonts.displayBlack, fontSize: 16, color: colors.text },
  nChip: { height: 32, paddingHorizontal: 10, borderRadius: 10, backgroundColor: colors.surfaceAlt, alignItems: 'center', justifyContent: 'center' },
  nChipOn: { backgroundColor: colors.ink },
  nChipText: { fontFamily: fonts.bodySemibold, fontSize: 12, color: colors.textSecondary },
  nInfo: { width: 34, height: 34, borderRadius: 10, backgroundColor: colors.background, borderWidth: 1, borderColor: colors.border, alignItems: 'center', justifyContent: 'center' },
  nKey: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, padding: 12, marginBottom: 10, borderRadius: 16, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.background },
  nKeyItem: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  nKeySwatch: { width: 14, height: 14, borderRadius: 4 },
  nKeyText: { fontFamily: fonts.body, fontSize: 12, color: colors.textSecondary },
  lTeamsHead: { fontFamily: fonts.bodyBold, fontSize: 12, letterSpacing: 0.6, textTransform: 'uppercase', color: colors.textMuted, marginTop: 14, marginBottom: 4, paddingHorizontal: 4 },
  pCard: { paddingHorizontal: 12, paddingVertical: 10, borderTopWidth: 1, borderTopColor: colors.border },
  pHead: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  pName: { flex: 1, fontSize: 15, color: colors.text },
  pGoal: { minHeight: 26, paddingHorizontal: 10, borderRadius: 14, justifyContent: 'center', borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface },
  pGoalText: { fontFamily: fonts.bodySemibold, fontSize: 12, color: colors.primary },
  pTot: { minWidth: 30, textAlign: 'right', fontFamily: fonts.display, fontSize: 20, color: colors.text, fontVariant: ['tabular-nums'] as any },
  pPills: { flexDirection: 'row', gap: 6, marginTop: 8 },
  // 44px tall: a comfortable thumb target.
  pPill: { flex: 1, height: 44, borderRadius: 10, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface },
  pPillDay: { fontFamily: fonts.mono, fontSize: 9, color: colors.textMuted },
  pPillNum: { fontFamily: fonts.bodyBold, fontSize: 14, marginTop: 1, fontVariant: ['tabular-nums'] as any },
  pMeta: { fontFamily: fonts.body, fontSize: 12, lineHeight: 16, color: colors.textMuted, marginTop: 8 },
  pTotal: { paddingHorizontal: 12, paddingVertical: 10, borderTopWidth: 1, borderTopColor: colors.border, backgroundColor: colors.surfaceAlt },
  pTotalLabel: { fontFamily: fonts.bodyBold, fontSize: 14, color: colors.text, marginRight: 4 },
  pTotalNum: { fontFamily: fonts.display, fontSize: 20, color: colors.text, fontVariant: ['tabular-nums'] as any },
  pTotalUnit: { fontFamily: fonts.body, fontSize: 11, color: colors.textMuted },
  pStatRow: { flexDirection: 'row', alignItems: 'center', minHeight: 22, marginTop: 2 },
  pStatLabel: { width: 86, fontFamily: fonts.body, fontSize: 11, color: colors.textMuted },
  pStat: { flex: 1, textAlign: 'center', fontFamily: fonts.body, fontSize: 12, color: colors.textMuted, fontVariant: ['tabular-nums'] as any },
  pStatStrong: { fontFamily: fonts.bodyBold, fontSize: 13, color: colors.text },

  // Total row + the three slim rows under it
  totalRow: { flexDirection: 'row', backgroundColor: colors.surfaceAlt, borderBottomWidth: 1, borderBottomColor: colors.border },
  totalLabel: { fontFamily: fonts.bodyBold, color: colors.text, marginLeft: 14 },
  totalText: { fontFamily: fonts.bodyBold, color: colors.text, fontVariant: ['tabular-nums'] as any },
  totalBig: { fontFamily: fonts.display, color: colors.text },
  goalBtn: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  slimRow: { flexDirection: 'row', backgroundColor: colors.surface, borderBottomWidth: 1, borderBottomColor: colors.border },
  slimLabel: { fontFamily: fonts.body, color: colors.textMuted, marginLeft: 14 },
  slimText: { fontFamily: fonts.body, color: colors.textMuted, fontVariant: ['tabular-nums'] as any },
  // Crew goal editor modal
  sheetBackdrop: { justifyContent: 'flex-end', paddingHorizontal: 0 },
  sheetCard: { maxWidth: 560, borderRadius: 0, borderTopLeftRadius: 30, borderTopRightRadius: 30, paddingTop: 10, paddingBottom: 34, backgroundColor: colors.background },
  sheetGrab: { alignSelf: 'center', width: 40, height: 5, borderRadius: 3, backgroundColor: colors.border, marginBottom: 14 },
  sheetTitle: { fontFamily: fonts.displayBlack, fontSize: 24, marginBottom: 10 },
  sheetSave: { borderRadius: 999, paddingVertical: 16 },
  stepRow: { flexDirection: 'row', alignItems: 'center', minHeight: 60, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.border, gap: 8 },
  stepLabel: { flex: 1, fontFamily: fonts.bodySemibold, fontSize: 17, color: colors.text },
  stepBtn: { width: 42, height: 42, borderRadius: 21, backgroundColor: colors.surfaceAlt, alignItems: 'center', justifyContent: 'center' },
  stepBtnText: { fontFamily: fonts.bodySemibold, fontSize: 22, color: colors.text, lineHeight: 24 },
  stepInput: { width: 56, textAlign: 'center', fontFamily: fonts.displayBlack, fontSize: 26, color: colors.text, paddingVertical: 4, fontVariant: ['tabular-nums'] as any },
  cgBackdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.55)', justifyContent: 'center', alignItems: 'center', paddingHorizontal: 24 },
  cgCard: { width: '100%', maxWidth: 380, backgroundColor: colors.surface, borderRadius: 16, padding: 22, shadowColor: '#000', shadowOpacity: 0.2, shadowRadius: 18, shadowOffset: { width: 0, height: 8 }, elevation: 12 },
  cgTitle: { fontSize: 18, fontFamily: fonts.display, color: colors.text, marginBottom: 6 },
  cgSub: { fontSize: 13, color: colors.textSecondary, lineHeight: 18, marginBottom: 16 },
  cgInput: { borderWidth: 1, borderColor: colors.border, backgroundColor: colors.background, color: colors.text, borderRadius: 10, paddingHorizontal: 14, paddingVertical: 12, fontSize: 16, marginBottom: 18 },
  cgRowBtns: { flexDirection: 'row', justifyContent: 'flex-end', gap: 10 },
  cgBtn: { paddingHorizontal: 18, paddingVertical: 12, borderRadius: 10, minWidth: 88, alignItems: 'center', justifyContent: 'center' },
  cgBtnGhost: { backgroundColor: 'transparent', borderWidth: 1, borderColor: colors.border },
  cgBtnGhostText: { color: colors.text, fontWeight: '700', fontSize: 15 },
  cgBtnPrimary: { backgroundColor: colors.primary },
  cgBtnPrimaryText: { color: '#fff', fontWeight: '800', fontSize: 15 },

  emptyRow: { paddingVertical: 32, alignItems: 'center' },
  emptyText: { color: colors.textMuted, fontSize: 12 },

  hint: { fontSize: 10, color: colors.textMuted, textAlign: 'center', paddingVertical: 6, fontStyle: 'italic', backgroundColor: colors.surface },
});

/* __theme_static_fallback__ */
// Fallback static styles (used if a sub-component didn't pick up the
// useColors hook). Always light-mode — won't react to theme changes.
const styles = createStyles(lightColors);
