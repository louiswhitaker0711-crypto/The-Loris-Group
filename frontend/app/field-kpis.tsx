/**
 * Field KPIs — everyone's field numbers (doors, spoken to, pitched, closed,
 * sign-ups) from their breakdowns (the Owner, 11 Nov 2026: OwnerIQ is gone).
 * One row per person: a day with a breakdown is counted once, from it; old
 * synced numbers only fill days before the breakdowns (core/kpi_rules.py).
 *
 * Controls: preset date chips + custom range + office bubbles (All + each
 * OwnerIQ company, super-admins only). Scope is role-driven by the backend:
 *   trainee → self · leader → team + self · admin → office · super → all
 *
 * Shows, for the chosen day/range/office:
 *   • group totals            • average per rep / day
 *   • reverse "ratios to one sale"  (to land 1 sale you need X doors, …)
 *   • per-rep table with exclude-from-average toggles; 0-data BAs (off that
 *     day) are auto-dropped from the average.
 */
import React, { useMemo, useState, useCallback, useEffect } from 'react';
import { HelpTip } from '../src/components/ui/HelpTip';
import { LoadingSkeleton } from '../src/components/ui/LoadingSkeleton';
import { officeFromPin, useOwnerIqCompanies } from '../src/utils/liveOps';
import { View, Text, StyleSheet, ScrollView, TouchableOpacity, ActivityIndicator, RefreshControl, Pressable, TextInput, Platform, useWindowDimensions } from 'react-native';
import { OriginModal as Modal } from '../src/components/ui/OriginModal';
import { Ionicons } from '@expo/vector-icons';
import { Stack } from 'expo-router';
import { useTabBarClearance } from '../src/customization/CustomTabBar';
import { useQuery } from '@tanstack/react-query';
import { api } from '../src/api/client';
import { useColors, fonts } from '../src/theme/ThemeContext';
import { useAuth } from '../src/auth/AuthContext';
import DateField from '../src/components/ui/DateField';
import { haptics } from '../src/utils/haptics';
import { useKeyboardInset, dismissKeyboardIfOpen } from '../src/hooks/useKeyboardInset';
import { usePullToRefresh } from '../src/components/ui/PullRefresh';
import { PillTabs, Kicker } from '../src/components/ui/PillTabs';
import { useParallaxScroll } from '../src/components/ui/Parallax';
import { APP_LOCALE } from '../src/utils/appTime';
import { KpiCoverageNote } from '../src/components/kpi/KpiCoverageNote';
import { buildKpiBulletinHtml, buildKpiSnapshotHtml, kpiBulletinLabel, previousRange, KpiBulletin } from '../src/utils/kpiBulletin';
import { exportPdfFromHtml, captureHtmlImage, isDesktopWeb, CapturedImage } from '../src/utils/deliverPdf';
import { BulletinPreview } from '../src/components/bulletin/BulletinPreview';
import { showAlert } from '../src/utils/showAlert';

// ── date helpers (local calendar day) ──────────────────────────────────────
const ymd = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const isoToday = () => ymd(new Date());
const isoDaysAgo = (n: number) => { const d = new Date(); d.setDate(d.getDate() - n); return ymd(d); };
const firstOfMonth = () => { const d = new Date(); d.setDate(1); return ymd(d); };

// ── week-ending (Sunday) helpers — mirrors the Quality tab ──────────────────
const addDaysISO = (iso: string, n: number) => {
  const d = new Date(iso + 'T00:00:00Z');
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};
const toSundayISO = (iso: string) => {
  const d = new Date(iso + 'T00:00:00Z');
  d.setUTCDate(d.getUTCDate() + ((7 - d.getUTCDay()) % 7));
  return d.toISOString().slice(0, 10);
};
const thisSundayISO = () => toSundayISO(isoToday());
const fmtSunday = (iso: string) =>
  iso ? new Date(iso + 'T00:00:00Z').toLocaleDateString(APP_LOCALE, { weekday: 'short', month: 'short', day: 'numeric', timeZone: 'UTC' }) : '';
// Last N week-ending Sundays, most recent first.
const recentSundays = (n: number) => {
  const out: string[] = [];
  let s = thisSundayISO();
  for (let i = 0; i < n; i++) { out.push(s); s = addDaysISO(s, -7); }
  return out;
};

// Unlike the Quality sheet (updated next morning), Field IQ is live intraday —
// so Today is first and the default.
const PRESETS = [
  { key: 'today', label: 'Today', from: isoToday, to: isoToday },
  { key: 'yesterday', label: 'Yesterday', from: () => isoDaysAgo(1), to: () => isoDaysAgo(1) },
  { key: '7d', label: 'Last 7d', from: () => isoDaysAgo(6), to: isoToday },
  { key: '30d', label: 'Last 30d', from: () => isoDaysAgo(29), to: isoToday },
  { key: 'mtd', label: 'MTD', from: firstOfMonth, to: isoToday },
];


const METRICS = [
  { key: 'doors_knocked', label: 'Doors knocked', short: 'Doors', icon: 'walk' as const, color: '#8b5cf6' },
  // The owner's Field IQ names: Doors / Spoken / Pitched / Closed / Sign-ups.
  { key: 'spoken_to', label: 'Spoken', short: 'Spoken', icon: 'chatbubble-ellipses' as const, color: '#06b6d4' },
  { key: 'pitches_commenced', label: 'Pitched', short: 'Pitched', icon: 'megaphone' as const, color: '#f59e0b' },
  { key: 'pitches_closed', label: 'Closed', short: 'Closed', icon: 'checkmark-done' as const, color: '#22c55e' },
  { key: 'sales', label: 'Sign-ups', short: 'Sign-ups', icon: 'cart' as const, color: '#ec4899' },
];
const RATIOS = [
  { key: 'doors_knocked', label: 'doors knocked' },
  { key: 'spoken_to', label: 'spoken' },
  { key: 'pitches_commenced', label: 'pitched' },
  { key: 'pitches_closed', label: 'closed' },
];
// Per-BA table columns, in the field scheme order (Pitched → "Closed").
const ROW_METRICS = [
  // The owner's Field IQ names ("Pres." — the per-rep column is ~45px wide).
  { key: 'doors_knocked', h: 'Doors' },
  { key: 'spoken_to', h: 'Spoken' },
  { key: 'pitches_commenced', h: 'Pitched' },
  { key: 'pitches_closed', h: 'Closed' },
  { key: 'sales', h: 'Sign-ups' },
];

// First names for the group chat; a surname initial when two share one.
const shortNames = (full: string[]) => {
  const count: Record<string, number> = {};
  full.forEach((n) => { const f = n.trim().split(' ')[0].toLowerCase(); count[f] = (count[f] || 0) + 1; });
  return full.map((n) => { const p = n.trim().split(' '); return count[p[0].toLowerCase()] > 1 && p.length > 1 ? `${p[0]} ${p[p.length - 1][0]}` : p[0]; });
};

const fmt = (n: any) => (n === null || n === undefined ? '—' : Number(n).toLocaleString(APP_LOCALE));
const fmt1 = (n: any) => (n === null || n === undefined ? '—' : Number(n).toFixed(n >= 100 ? 0 : 1));
const hexToRgba = (hex: string, a: number) => {
  const h = hex.replace('#', '');
  const r = parseInt(h.slice(0, 2), 16), g = parseInt(h.slice(2, 4), 16), b = parseInt(h.slice(4, 6), 16);
  return `rgba(${r},${g},${b},${a})`;
};

// In-memory tab state — survives navigating away and back (the screen unmounts
// on tab switch), and resets only when the app is force-closed (module reload).
let saved: {
  preset: string; from: string; to: string; office: string; weekEnding: string;
  search: string; avgOpen: boolean; ratioOpen: boolean; excluded: string[]; repFilter: string[];
} | null = null;

export default function FieldKpisScreen() {
  const colors = useColors();
  const tabBarClearance = useTabBarClearance();
  const kbInset = useKeyboardInset();
  const wide = useWindowDimensions().width >= 1100;
  const styles = useMemo(() => createStyles(colors), [colors]);
  const { user } = useAuth();

  const role = user?.role;
  const isAdmin = role === 'admin';
  const isSuper = !!user?.is_super_admin;   // only super-admins span offices
  const canManage = role === 'admin' || role === 'leader';
  const scopeLabel = isAdmin || !!user?.coach_plus ? 'Your office' : role === 'leader' ? 'Your team' : 'Your figures';

  // Restore the last in-session view (survives leaving/re-entering the tab).
  const [preset, setPreset] = useState(() => saved?.preset ?? 'today');
  const [from, setFrom] = useState(() => saved?.from ?? isoToday());
  const [to, setTo] = useState(() => saved?.to ?? isoToday());
  const [office, setOffice] = useState(() => saved?.office ?? '');   // '' = all, else an OwnerIQ company pin
  // Office bubbles come from the deployment's OwnerIQ companies. `key` can't
  // be '' (the liquid indicator keys on it), so 'all' stands in for the empty
  // pin and is mapped back on change.
  const companies = useOwnerIqCompanies();
  const OFFICE_SEGMENTS: { key: string; label: string }[] = useMemo(
    () => [{ key: 'all', label: 'All offices' }, ...companies.map((c) => ({ key: c.pin, label: c.name }))],
    [companies],
  );
  const OFFICE_NAME = (pin?: string | null) => officeFromPin(pin, companies) || (pin || '—');
  const [excluded, setExcluded] = useState<Set<string>>(() => new Set(saved?.excluded ?? []));
  const [weekEnding, setWeekEnding] = useState(() => saved?.weekEnding ?? thisSundayISO());
  const [weekPickerOpen, setWeekPickerOpen] = useState(false);
  // Per-BA rows opened to show that person's average per day and what it
  // takes them to land 1 sign-up.
  const [openReps, setOpenReps] = useState<Set<string>>(() => new Set());
  const toggleRep = useCallback((key: string) => {
    setOpenReps((s) => { const n = new Set(s); if (n.has(key)) n.delete(key); else n.add(key); return n; });
  }, []);
  const [search, setSearch] = useState(() => saved?.search ?? '');
  const [avgOpen, setAvgOpen] = useState(() => saved?.avgOpen ?? true);
  const [ratioOpen, setRatioOpen] = useState(() => saved?.ratioOpen ?? true);
  const [repFilter, setRepFilter] = useState<Set<string>>(() => new Set(saved?.repFilter ?? []));
  const [filterOpen, setFilterOpen] = useState(false);
  // Sharing (the Owner, 9 Dec 2026): Share KPIs (this screen as a picture,
  // with a message) and Generate bulletin (AI-written, edited first). Admins.
  const [shareOpen, setShareOpen] = useState(false);
  const [shareMsg, setShareMsg] = useState('');
  const [bulletinOpen, setBulletinOpen] = useState(false);
  const [bulletin, setBulletin] = useState<KpiBulletin | null>(null);
  const [writing, setWriting] = useState(false);
  const [making, setMaking] = useState(false);
  const [preview, setPreview] = useState<(CapturedImage & { title: string; html: string }) | null>(null);

  // Persist to the module store on any change (cleared on app force-close).
  useEffect(() => {
    saved = { preset, from, to, office, weekEnding, search, avgOpen, ratioOpen,
      excluded: Array.from(excluded), repFilter: Array.from(repFilter) };
  }, [preset, from, to, office, weekEnding, search, avgOpen, ratioOpen, excluded, repFilter]);

  const applyPreset = (key: string) => {
    const p = PRESETS.find((x) => x.key === key);
    if (!p) return;
    setPreset(key);
    setFrom(p.from());
    setTo(p.to());
  };

  // Week ending on `sun` (Sunday) → the field week Mon..Sat.
  const applyWeek = (sun: string) => {
    setPreset('week');
    setWeekEnding(sun);
    setFrom(addDaysISO(sun, -6));
    setTo(addDaysISO(sun, -1));
  };
  const stepWeek = (delta: -1 | 1) => {
    const next = addDaysISO(weekEnding, delta * 7);
    if (delta > 0 && next > thisSundayISO()) return;   // don't go past this week
    applyWeek(next);
  };

  const excludeParam = useMemo(() => Array.from(excluded).join(','), [excluded]);
  const singleDay = from === to;
  // Office filter is a super-admin-only control. Never apply it for anyone else
  // (e.g. previewing as a leader) even if a value persisted from a prior view.
  const activeOffice = isSuper ? office : '';

  const summaryQ = useQuery({
    queryKey: ['owneriq-summary', from, to, activeOffice, excludeParam],
    queryFn: async () => {
      // include_zero stays false — 0-data BAs never count toward the average.
      const { data } = await api.get('/owneriq/summary', {
        params: {
          from_date: from, to_date: to,
          mc_pin: activeOffice || undefined,
          exclude: excludeParam || undefined,
        },
      });
      return data;
    },
  });

  // Tap the eye to include/exclude a rep from the average. (0-data reps are
  // always excluded automatically and can't be toggled.)
  const toggleExclude = useCallback((key: string) => {
    haptics.medium?.();
    setExcluded((s) => {
      const n = new Set(s);
      if (n.has(key)) n.delete(key); else n.add(key);
      return n;
    });
  }, []);

  // Pull-to-refresh just reloads the numbers (they come from the breakdowns).
  const onRefresh = useCallback(() => { summaryQ.refetch(); }, [summaryQ]);

  // Web pull-to-refresh (react-native-web's RefreshControl is a no-op).
  const { pullIndicator } = usePullToRefresh(onRefresh);

  // Feeds the global page scroll phase (masthead condense, card sheens).
  const { onScroll } = useParallaxScroll();

  const data = summaryQ.data;
  const reps: any[] = data?.reps || [];

  // When reps are selected via the filter, the whole view (hero/totals/average/
  // ratios + table) recomputes for just that selection — mirroring the Quality
  // tab. With no selection, use the server's office/team aggregates as-is.
  const RK = ['doors_knocked', 'spoken_to', 'pitches_commenced', 'pitches_closed', 'sales'];
  const view = useMemo(() => {
    const hasFilter = repFilter.size > 0;
    const selected = hasFilter ? reps.filter((r) => repFilter.has(r.key)) : reps;
    const sorted = [...selected].sort((a, b) =>
      (b.totals?.sales || 0) - (a.totals?.sales || 0) || (b.totals?.doors_knocked || 0) - (a.totals?.doors_knocked || 0));
    if (!hasFilter) {
      return {
        reps: sorted,
        totals: data?.group_totals || {},
        avgDay: data?.avg_per_rep_day || {},
        ratios: data?.ratios_to_one_sale || {},
        includedCount: data?.included_count || 0,
        excludedCount: data?.excluded_count || 0,
      };
    }
    const incl = selected.filter((r) => !r.zero && !r.excluded);   // same rules as server
    const totals: any = {}; RK.forEach((k) => (totals[k] = incl.reduce((s, r) => s + (r.totals?.[k] || 0), 0)));
    const days = incl.reduce((s, r) => s + (r.active_days || 0), 0);
    const avgDay: any = {}; RK.forEach((k) => (avgDay[k] = days ? +(totals[k] / days).toFixed(2) : 0));
    const ratios: any = {};
    ['doors_knocked', 'spoken_to', 'pitches_commenced', 'pitches_closed'].forEach(
      (k) => (ratios[k] = totals.sales ? +(totals[k] / totals.sales).toFixed(2) : null));
    return { reps: sorted, totals, avgDay, ratios, includedCount: incl.length, excludedCount: selected.length - incl.length };
  }, [data, reps, repFilter]);

  const prevQ = useQuery({
    queryKey: ['owneriq-summary-prev', from, to, excludeParam],
    enabled: shareOpen,
    queryFn: async () => {
      const pr = previousRange(from, to);
      const { data } = await api.get('/owneriq/summary', { params: { from_date: pr.from, to_date: pr.to, exclude: excludeParam || undefined } });
      return data;
    },
  });
  // Picture out: a preview on a laptop, the share sheet on a phone.
  const deliver = async (html: string, title: string, filename: string) => {
    setMaking(true);
    try {
      if (isDesktopWeb()) {
        const img = await captureHtmlImage(html, { filename, width: 612, sizeToContent: true });
        setPreview({ ...img, title, html });
      } else {
        await exportPdfFromHtml(html, { filename, dialogTitle: title, width: 612, sizeToContent: true });
      }
      return true;
    } catch (e: any) {
      showAlert('Could not make the picture', e?.message || 'Try again.');
      return false;
    } finally { setMaking(false); }
  };
  const shareKpis = async () => {
    const active = view.reps.filter((r: any) => !r.zero);
    const names = shortNames(active.map((r: any) => r.rep_name || r.badge_number || 'Someone'));
    // The period before, for the trend arrows (fetched when the sheet opens,
    // so the share sheet still opens straight from the tap on a phone).
    const p = prevQ.data;
    const before = repFilter.size === 0 && p?.group_totals?.doors_knocked
      ? { range: previousRange(from, to), avgDay: p.avg_per_rep_day || {} } : null;
    const html = buildKpiSnapshotHtml({ before,
      range: { from, to }, totals: { ...totals, ...(coverage ? { sales: coverage.bells_sales } : {}) },
      avgDay, ratios, includedCount: view.includedCount, message: shareMsg,
      reps: active.map((r: any, i: number) => ({ name: names[i], days: r.active_days || 0, totals: r.totals || {}, excluded: r.excluded })),
    });
    if (await deliver(html, `Field KPIs ${kpiBulletinLabel({ from, to })}`, `field-kpis-${from}-${to}.pdf`)) setShareOpen(false);
  };
  const writeBulletin = async () => {
    setWriting(true);
    try {
      const { data } = await api.post('/kpi-bulletin', { from_date: from, to_date: to, exclude: excludeParam || undefined });
      setBulletin(data);
    } catch (e: any) {
      showAlert('Could not write the bulletin', e?.response?.data?.detail || e?.message || 'Try again.');
      setBulletinOpen(false);
    } finally { setWriting(false); }
  };
  const openBulletin = () => { setBulletin(null); setBulletinOpen(true); writeBulletin(); };
  const editLine = (list: 'good' | 'work_on', i: number, v: string | null) => setBulletin((b) => {
    if (!b) return b;
    const lines = [...b.writing[list]];
    if (v === null) lines.splice(i, 1); else if (i >= lines.length) lines.push(v); else lines[i] = v;
    return { ...b, writing: { ...b.writing, [list]: lines } };
  });
  const shareBulletin = async () => {
    if (!bulletin) return;
    if (await deliver(buildKpiBulletinHtml(bulletin), `KPI Bulletin ${kpiBulletinLabel(bulletin.range)}`, `kpi-bulletin-${from}-${to}.pdf`)) setBulletinOpen(false);
  };

  const shownReps = view.reps;
  const totals = view.totals;
  const avgDay = view.avgDay;
  const ratios = view.ratios;
  // Bells' count leads, but only for the whole view (not a picked few).
  const coverage = repFilter.size === 0 ? data?.coverage : null;


  return (
    <View style={{ flex: 1 }}>
      {pullIndicator}
      <Stack.Screen options={{ title: 'Field KPIs', headerTitleStyle: { fontFamily: fonts.display, color: colors.text } }} />
      <ScrollView
        onScroll={onScroll}
        scrollEventThrottle={16}
        contentContainerStyle={{ paddingBottom: 32 + tabBarClearance }}
        refreshControl={
          <RefreshControl
            refreshing={summaryQ.isFetching}
            onRefresh={onRefresh}
            tintColor={colors.primary}
            title="Syncing live from Field IQ…"
            titleColor={colors.textMuted}
          />
        }
      >
        <View style={styles.shell}>
        {/* The range: quick picks, or any two dates. A custom range selects
            none of the quick picks, which is why these are plain chips. */}
        <View style={styles.controls}>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.presetScroll} contentContainerStyle={styles.presets}>
            {PRESETS.map((p) => (
              <TouchableOpacity key={p.key} onPress={() => applyPreset(p.key)} style={[styles.presetChip, preset === p.key && styles.presetChipActive]}
                accessibilityRole="button" accessibilityState={{ selected: preset === p.key }} aria-selected={preset === p.key}>
                <Text style={[styles.presetText, preset === p.key && styles.presetTextActive]}>{p.label}</Text>
              </TouchableOpacity>
            ))}
            <TouchableOpacity onPress={() => applyWeek(thisSundayISO())} style={[styles.presetChip, preset === 'week' && styles.presetChipActive]}
              accessibilityRole="button" accessibilityState={{ selected: preset === 'week' }} aria-selected={preset === 'week'}>
              <Text style={[styles.presetText, preset === 'week' && styles.presetTextActive]}>Week</Text>
            </TouchableOpacity>
          </ScrollView>
          <View style={styles.dateRow}>
            <View style={styles.dateBox}>
              <Text style={styles.dateLabel}>From</Text>
              <DateField value={from} onChange={(v) => { setFrom(v); setPreset('custom'); }} maxDate={to || undefined} />
            </View>
            <View style={styles.dateBox}>
              <Text style={styles.dateLabel}>To</Text>
              <DateField value={to} onChange={(v) => { setTo(v); setPreset('custom'); }} minDate={from || undefined} maxDate={isoToday()} />
            </View>
          </View>
        </View>

        {/* week-ending stepper (mirrors Quality) */}
        {preset === 'week' && (
          <View style={styles.weekRow}>
            <TouchableOpacity onPress={() => stepWeek(-1)} style={styles.weekChev} hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }} accessibilityLabel="Week before">
              <Ionicons name="chevron-back" size={16} color={colors.text} />
            </TouchableOpacity>
            <TouchableOpacity onPress={() => setWeekPickerOpen(true)} style={styles.weekPill}>
              <Ionicons name="calendar-outline" size={13} color={colors.primary} />
              <Text style={styles.weekPillTxt}>Week ending {fmtSunday(weekEnding)}</Text>
              <Ionicons name="chevron-down" size={12} color={colors.textMuted} />
            </TouchableOpacity>
            <TouchableOpacity
              onPress={() => stepWeek(1)}
              disabled={weekEnding >= thisSundayISO()}
              style={[styles.weekChev, weekEnding >= thisSundayISO() && { opacity: 0.3 }]}
              hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
              accessibilityLabel="Week after"
            >
              <Ionicons name="chevron-forward" size={16} color={colors.text} />
            </TouchableOpacity>
          </View>
        )}

        {/* office bubbles — only super-admins span offices; office admins are
            auto-scoped to their own office, leaders/trainees to their tree. */}
        {isSuper && companies.length > 1 && (
          <PillTabs
            style={styles.officeRow}
            items={OFFICE_SEGMENTS.map((o) => ({ key: o.key, label: o.label }))}
            value={office || 'all'}
            onChange={(k) => setOffice(k === 'all' ? '' : k)}
          />
        )}

        {/* Whose numbers these are, who is in them, and how fresh they are. */}
        <View style={styles.metaRow}>
          <View style={styles.scopePill}>
            <Ionicons name="speedometer-outline" size={13} color={colors.primary} />
            <Text style={styles.scopeText}>{scopeLabel}</Text>
          </View>
          {reps.length > 0 && (
            <TouchableOpacity style={[styles.filterBtn, repFilter.size > 0 && styles.filterBtnOn]} onPress={() => setFilterOpen(true)}>
              <Ionicons name={repFilter.size > 0 ? 'funnel' : 'funnel-outline'} size={13} color={repFilter.size > 0 ? colors.onPrimary : colors.text} />
              <Text style={[styles.filterBtnTxt, repFilter.size > 0 && { color: colors.onPrimary }]}>
                {repFilter.size > 0 ? `${repFilter.size} selected` : 'Filter people'}
              </Text>
            </TouchableOpacity>
          )}
          {repFilter.size > 0 && (
            <TouchableOpacity onPress={() => setRepFilter(new Set())} style={styles.filterClear}>
              <Text style={styles.filterClearTxt}>Clear</Text>
            </TouchableOpacity>
          )}
          <View style={{ flex: 1 }} />
        </View>

        <View>
          {summaryQ.isLoading ? (
            <LoadingSkeleton kind="page" style={{ marginTop: 40 }} color={colors.primary} />
          ) : summaryQ.isError ? (
            <Text style={styles.errTxt}>Couldn’t load KPIs. Pull to retry.</Text>
          ) : reps.length === 0 ? (
            <View style={styles.empty}>
              <Ionicons name="cloud-offline-outline" size={26} color={colors.textMuted} />
              <Text style={styles.emptyTxt}>
                No field data for {OFFICE_NAME(activeOffice) === '—' ? 'this selection' : OFFICE_NAME(activeOffice)}, {singleDay ? 'this day' : 'this range'}.
              </Text>
            </View>
          ) : (
            <>
              {isAdmin && (
                <View style={styles.shareRow}>
                  <TouchableOpacity style={styles.shareBtn} onPress={() => setShareOpen(true)} accessibilityRole="button" testID="kpi-share">
                    <Ionicons name="share-outline" size={15} color={colors.primary} />
                    <Text style={styles.shareTxt}>Share KPIs</Text>
                  </TouchableOpacity>
                  <TouchableOpacity style={[styles.shareBtn, styles.shareBtnOn]} onPress={openBulletin} accessibilityRole="button" testID="kpi-bulletin">
                    <Ionicons name="sparkles-outline" size={15} color={colors.onPrimary} />
                    <Text style={[styles.shareTxt, { color: colors.onPrimary }]}>Generate bulletin</Text>
                  </TouchableOpacity>
                </View>
              )}
              {/* Totals: the headline sign-ups, then every step of the day. */}
              <Kicker style={styles.sectionHead} count={`${view.includedCount} in the field`}>Totals</Kicker>
              <View style={styles.grid}>
                {/* Sign-ups lead; the steps that got there follow in order. */}
                {[...METRICS.filter((m) => m.key === 'sales'), ...METRICS.filter((m) => m.key !== 'sales')].map((m) => {
                  const lead = m.key === 'sales';
                  return (
                    <View key={m.key} style={[styles.tile, lead && styles.tileLead]}>
                      <View style={styles.tileHead}>
                        <Ionicons name={m.icon} size={14} color={lead ? colors.onPrimary : colors.primary} />
                        <Text style={[styles.tileLbl, lead && { color: colors.onPrimary }]} numberOfLines={1}>{m.label}</Text>
                      </View>
                      <Text style={[styles.tileNum, lead && { color: colors.onPrimary }]} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.6}>{fmt(lead && coverage ? coverage.bells_sales : totals[m.key])}</Text>
                    </View>
                  );
                })}
              </View>
              {/* Sign-ups come from Bells; the KPIs only cover who posted. */}
              <KpiCoverageNote coverage={coverage} style={{ marginHorizontal: 2, marginBottom: 6 }} />

              <View style={[styles.pair, wide && { flexDirection: 'row', alignItems: 'flex-start' }]}>
                {/* Average per BA per day (collapsible) */}
                <View style={wide ? { flex: 1.3, minWidth: 0 } : undefined}>
                  <TouchableOpacity style={styles.collHead} activeOpacity={0.7} onPress={() => setAvgOpen((v) => !v)}>
                    <Kicker style={styles.collTitle}>Average per BA per day</Kicker>
                    <Ionicons name={avgOpen ? 'chevron-up' : 'chevron-down'} size={16} color={colors.textMuted} />
                  </TouchableOpacity>
                  {avgOpen && (
                    <>
                      <View style={styles.avgCard}>
                        {METRICS.map((m, i) => (
                          <View key={m.key} style={[styles.avgItem, i < METRICS.length - 1 && styles.avgDivider]}>
                            <Text style={styles.avgNum} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.6}>{fmt1(avgDay[m.key])}</Text>
                            <Text style={styles.avgLbl} numberOfLines={1}>{m.short}</Text>
                          </View>
                        ))}
                      </View>
                      <Text style={styles.helpTxt}>
                        Across {view.includedCount} active {view.includedCount === 1 ? 'BA' : 'BAs'}
                        {view.excludedCount ? ` · ${view.excludedCount} left out` : ''}.
                      </Text>
                    </>
                  )}
                </View>

                {/* What it takes to land 1 sign-up (collapsible) */}
                <View style={wide ? { flex: 1, minWidth: 0 } : undefined}>
                  <TouchableOpacity style={styles.collHead} activeOpacity={0.7} onPress={() => setRatioOpen((v) => !v)}>
                    <Kicker style={styles.collTitle}>What it takes to land 1 sign-up</Kicker>
                    <Ionicons name={ratioOpen ? 'chevron-up' : 'chevron-down'} size={16} color={colors.textMuted} />
                  </TouchableOpacity>
                  {ratioOpen && (
                    <View style={styles.avgCard}>
                      {totals.sales ? RATIOS.map((r, i) => (
                        <View key={r.key} style={[styles.avgItem, i < RATIOS.length - 1 && styles.avgDivider]}>
                          <Text style={styles.avgNum} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.6}>{fmt1(ratios[r.key])}</Text>
                          <Text style={styles.avgLbl} numberOfLines={2}>{r.label}</Text>
                        </View>
                      )) : <Text style={[styles.helpTxt, { marginTop: 0, paddingHorizontal: 14 }]}>No sign-ups in this {singleDay ? 'day' : 'range'}, so no ratio yet.</Text>}
                    </View>
                  )}
                </View>
              </View>

              {/* per-BA table — the full funnel per person, in scheme order */}
              <View style={styles.collHead}>
                <Kicker style={styles.collTitle} count={repFilter.size > 0 ? `${repFilter.size} selected` : shownReps.length}>Per BA</Kicker>
                <TouchableOpacity
                  onPress={() => setOpenReps(openReps.size >= shownReps.length && shownReps.length > 0
                    ? new Set() : new Set(shownReps.map((r) => r.key)))}
                  style={styles.perBaFilter}
                  accessibilityRole="button"
                >
                  <Ionicons name="stats-chart-outline" size={14} color={colors.primary} />
                  <Text style={styles.perBaFilterTxt}>
                    {openReps.size >= shownReps.length && shownReps.length > 0 ? 'Hide averages' : 'Show averages'}
                  </Text>
                </TouchableOpacity>
                <TouchableOpacity onPress={() => setFilterOpen(true)} style={styles.perBaFilter}>
                  <Ionicons name={repFilter.size > 0 ? 'funnel' : 'funnel-outline'} size={14} color={colors.primary} />
                  <Text style={styles.perBaFilterTxt}>Filter</Text>
                </TouchableOpacity>
              </View>
              <Text style={styles.tableHint}>Tap a name for their average per day and what it takes them to land 1 sign-up.</Text>
              {canManage && (
                <Text style={styles.tableHint}>Tap the eye to leave someone out of the average, or put them back.</Text>
              )}
              <View style={styles.tableCard}>
              <View style={styles.tableHead}>
                <Text style={[styles.thRep]}>BA</Text>
                {ROW_METRICS.map((m) => (
                  <Text key={m.key} style={styles.thCell}>{m.h}</Text>
                ))}
              </View>
              {shownReps.length === 0 && (
                <Text style={[styles.helpTxt, { padding: 14, marginTop: 0 }]}>Nobody selected has data for this {singleDay ? 'day' : 'range'}.</Text>
              )}
              {shownReps.map((rep, i) => {
                const off = rep.excluded;
                const isOpen = openReps.has(rep.key);
                const last = i === shownReps.length - 1;
                const days = rep.active_days || 0;
                const signUps = rep.totals?.sales || 0;
                return (
                  <View key={rep.key}>
                  <View
                    style={[styles.trRow, (last && !isOpen) && { borderBottomWidth: 0 }, isOpen && { borderBottomWidth: 0 }, off && styles.repRowOff]}
                  >
                    <View style={styles.trRepCell}>
                      {canManage && (
                        <TouchableOpacity
                          onPress={rep.zero ? undefined : () => toggleExclude(rep.key)}
                          disabled={rep.zero}
                          hitSlop={{ top: 10, bottom: 10, left: 8, right: 8 }}
                          style={{ marginRight: 8, padding: 2 }}
                          accessibilityRole="button"
                          accessibilityLabel={`${off ? 'Show' : 'Hide'} ${rep.rep_name || 'this BA'} in the average`}
                        >
                          <Ionicons name={off ? 'eye-off-outline' : 'eye-outline'} size={17}
                            color={off ? colors.textMuted : colors.primary} />
                        </TouchableOpacity>
                      )}
                      <Pressable style={{ flex: 1, minWidth: 0 }} onPress={() => toggleRep(rep.key)}
                        accessibilityRole="button" accessibilityState={{ expanded: isOpen }}
                        accessibilityLabel={`${rep.rep_name || 'This BA'}: ${isOpen ? 'hide' : 'show'} averages`}>
                        <Text style={[styles.repName, off && styles.repDim]} numberOfLines={2}>
                          {rep.rep_name || rep.badge_number || 'Unknown'}{' '}
                          <Ionicons name={isOpen ? 'chevron-up' : 'chevron-down'} size={11} color={colors.textMuted} />
                        </Text>
                        <Text style={styles.repMeta} numberOfLines={1}>
                          {rep.badge_number || 'no badge'} · {OFFICE_NAME(rep.mc_pin)}
                          {rep.zero ? ' · off' : ''}{!rep.cg1_user_id ? ' · unlinked' : ''}
                        </Text>
                      </Pressable>
                    </View>
                    {ROW_METRICS.map((m) => (
                      <Text
                        key={m.key}
                        style={[styles.tdCell, m.key === 'sales' && styles.tdSales, off && styles.repDim]}
                      >
                        {fmt(rep.totals?.[m.key])}
                      </Text>
                    ))}
                  </View>
                  {isOpen && (
                    <View style={[styles.subWrap, last && { borderBottomWidth: 0 }]}>
                      <View style={styles.subRow}>
                        <View style={styles.subLblCell}>
                          <Text style={styles.subLbl}>Average per day</Text>
                          <Text style={styles.subMeta}>{days} {days === 1 ? 'day' : 'days'} in the field</Text>
                        </View>
                        {ROW_METRICS.map((m) => (
                          <Text key={m.key} style={[styles.subCell, m.key === 'sales' && styles.tdSales]}>
                            {days ? fmt1((rep.totals?.[m.key] || 0) / days) : '—'}
                          </Text>
                        ))}
                      </View>
                      <View style={styles.subRow}>
                        <View style={styles.subLblCell}>
                          <Text style={styles.subLbl}>For 1 sign-up</Text>
                          <Text style={styles.subMeta}>{signUps ? 'what it took' : 'no sign-ups yet'}</Text>
                        </View>
                        {ROW_METRICS.map((m) => (
                          <Text key={m.key} style={styles.subCell}>
                            {m.key === 'sales' ? (signUps ? '1' : '—') : signUps ? fmt1((rep.totals?.[m.key] || 0) / signUps) : '—'}
                          </Text>
                        ))}
                      </View>
                    </View>
                  )}
                  </View>
                );
              })}
              </View>
            </>
          )}
        </View>
        </View>
      </ScrollView>

      {/* Share KPIs: the screen as a picture, with a message on top */}
      <Modal visible={shareOpen} transparent animationType="slide" onRequestClose={() => setShareOpen(false)}>
        <Pressable style={styles.backdrop} onPress={() => { if (!dismissKeyboardIfOpen(kbInset)) setShareOpen(false); }}>
          <Pressable style={[styles.sheet, { paddingBottom: 32 + kbInset }]} onPress={(e) => e.stopPropagation?.()}>
            <Text style={styles.sheetTitle}>Share KPIs · {kpiBulletinLabel({ from, to })}</Text>
            <HelpTip id="field-kpis-a-picture-of-these-kpis" style={styles.helpTxt}>A picture of these KPIs for the group chat. Add a message to go on top, or leave it blank.</HelpTip>
            <TextInput style={styles.msgInput} value={shareMsg} onChangeText={setShareMsg} multiline
              placeholder="e.g. Great Monday team, let's push pitched tomorrow" placeholderTextColor={colors.textMuted} />
            <TouchableOpacity style={[styles.doneBtn, making && { opacity: 0.6 }]} disabled={making} onPress={shareKpis}>
              {making ? <ActivityIndicator color={colors.onPrimary} /> : <Text style={styles.doneTxt}>Make picture</Text>}
            </TouchableOpacity>
          </Pressable>
        </Pressable>
      </Modal>

      {/* Generate bulletin: AI-written, edited here, then made into a picture */}
      <Modal visible={bulletinOpen} transparent animationType="slide" onRequestClose={() => setBulletinOpen(false)}>
        <Pressable style={styles.backdrop} onPress={() => { if (!dismissKeyboardIfOpen(kbInset)) setBulletinOpen(false); }}>
          <Pressable style={[styles.sheet, { maxHeight: '90%', paddingBottom: 32 + kbInset }]} onPress={(e) => e.stopPropagation?.()}>
            <Text style={styles.sheetTitle}>KPI Bulletin · {kpiBulletinLabel({ from, to })}</Text>
            {writing || !bulletin ? (
              <View style={{ paddingVertical: 36, alignItems: 'center', gap: 10 }}>
                <ActivityIndicator color={colors.primary} />
                <Text style={styles.helpTxt}>Writing it from your numbers…</Text>
              </View>
            ) : (
              <>
                <ScrollView keyboardShouldPersistTaps="handled" style={{ flexGrow: 0 }}>
                  <Text style={styles.dateLabel}>Headline</Text>
                  <TextInput style={styles.lineInput} value={bulletin.writing.headline}
                    onChangeText={(v) => setBulletin({ ...bulletin, writing: { ...bulletin.writing, headline: v } })} />
                  {([['good', "What's good"], ['work_on', 'What to work on']] as const).map(([list, label]) => (
                    <View key={list} style={{ marginTop: 14 }}>
                      <Text style={styles.dateLabel}>{label}</Text>
                      {bulletin.writing[list].map((line, i) => (
                        <View key={i} style={styles.lineRow}>
                          <TextInput style={[styles.lineInput, { flex: 1 }]} value={line} multiline onChangeText={(v) => editLine(list, i, v)} />
                          <TouchableOpacity onPress={() => editLine(list, i, null)} hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }} accessibilityLabel="Remove line">
                            <Ionicons name="close-circle" size={20} color={colors.textMuted} />
                          </TouchableOpacity>
                        </View>
                      ))}
                      <TouchableOpacity onPress={() => editLine(list, bulletin.writing[list].length, '')} style={{ paddingVertical: 6 }}>
                        <Text style={styles.filterAction}>+ Add a line</Text>
                      </TouchableOpacity>
                    </View>
                  ))}
                  <Text style={[styles.helpTxt, { marginTop: 12 }]}>
                    Standouts: {bulletin.standouts.length ? bulletin.standouts.map((s) => `${s.title} ${s.name}`).join(' · ') : 'nobody at or above good yet'}.
                    {bulletin.ai ? '' : ' (Written from the numbers: the AI could not be reached.)'}
                  </Text>
                </ScrollView>
                <View style={{ flexDirection: 'row', gap: 8, marginTop: 12 }}>
                  <TouchableOpacity style={[styles.doneBtn, styles.againBtn]} onPress={writeBulletin} disabled={making}>
                    <Text style={[styles.doneTxt, { color: colors.primary }]}>Write it again</Text>
                  </TouchableOpacity>
                  <TouchableOpacity style={[styles.doneBtn, { flex: 1 }, making && { opacity: 0.6 }]} disabled={making} onPress={shareBulletin}>
                    {making ? <ActivityIndicator color={colors.onPrimary} /> : <Text style={styles.doneTxt}>Make picture</Text>}
                  </TouchableOpacity>
                </View>
              </>
            )}
          </Pressable>
        </Pressable>
      </Modal>
      {preview && <BulletinPreview img={preview} onClose={() => setPreview(null)} />}

      {/* week-ending scroll picker */}
      <Modal visible={weekPickerOpen} transparent animationType="fade" onRequestClose={() => setWeekPickerOpen(false)}>
        <Pressable style={styles.backdrop} onPress={() => setWeekPickerOpen(false)}>
          <Pressable style={styles.sheet} onPress={(e) => e.stopPropagation?.()}>
            <Text style={styles.sheetTitle}>Pick a week ending</Text>
            <ScrollView style={{ maxHeight: 360 }}>
              {recentSundays(16).map((s) => {
                const on = s === weekEnding && preset === 'week';
                return (
                  <TouchableOpacity key={s} onPress={() => { applyWeek(s); setWeekPickerOpen(false); }} style={[styles.sheetRow, on && styles.sheetRowOn]}>
                    <Text style={[styles.sheetTxt, on && styles.sheetTxtOn]}>Week ending {fmtSunday(s)}</Text>
                    {on && <Ionicons name="checkmark" size={18} color={colors.primary} />}
                  </TouchableOpacity>
                );
              })}
            </ScrollView>
          </Pressable>
        </Pressable>
      </Modal>

      {/* rep multi-select filter */}
      <Modal visible={filterOpen} transparent animationType="slide" onRequestClose={() => setFilterOpen(false)}>
        {/* First backdrop tap only closes the keyboard (keeps the typed search) */}
        <Pressable style={styles.backdrop} onPress={() => { if (!dismissKeyboardIfOpen(kbInset)) setFilterOpen(false); }}>
          <Pressable style={[styles.sheet, { maxHeight: '82%', paddingBottom: 32 + kbInset }]} onPress={(e) => e.stopPropagation?.()}>
            <View style={styles.filterHead}>
              <Text style={styles.sheetTitle}>Filter reps</Text>
              <View style={{ flexDirection: 'row', gap: 14 }}>
                <TouchableOpacity onPress={() => setRepFilter(new Set(reps.map((r) => r.key)))}>
                  <Text style={styles.filterAction}>Select all</Text>
                </TouchableOpacity>
                <TouchableOpacity onPress={() => setRepFilter(new Set())}>
                  <Text style={[styles.filterAction, { color: colors.textMuted }]}>Clear</Text>
                </TouchableOpacity>
              </View>
            </View>
            <View style={styles.searchBox}>
              <Ionicons name="search" size={15} color={colors.textMuted} />
              <TextInput style={styles.searchInput} value={search} onChangeText={setSearch}
                placeholder="Search name or badge…" placeholderTextColor={colors.textMuted}
                autoCapitalize="none" autoCorrect={false} />
              {search ? (
                <TouchableOpacity onPress={() => setSearch('')} hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}>
                  <Ionicons name="close-circle" size={16} color={colors.textMuted} />
                </TouchableOpacity>
              ) : null}
            </View>
            <ScrollView style={{ marginTop: 8 }} keyboardShouldPersistTaps="handled">
              {reps
                .filter((r) => {
                  const q = search.trim().toLowerCase();
                  return !q || (r.rep_name || '').toLowerCase().includes(q) || (r.badge_number || '').toLowerCase().includes(q);
                })
                .map((r) => {
                  const on = repFilter.has(r.key);
                  return (
                    <TouchableOpacity key={r.key} style={styles.pickRow} onPress={() =>
                      setRepFilter((s) => { const n = new Set(s); on ? n.delete(r.key) : n.add(r.key); return n; })}>
                      <Ionicons name={on ? 'checkbox' : 'square-outline'} size={20} color={on ? colors.primary : colors.textMuted} />
                      <View style={{ flex: 1 }}>
                        <Text style={styles.pickName} numberOfLines={1}>{r.rep_name || r.badge_number || 'Unknown'}</Text>
                        <Text style={styles.pickSub}>{r.badge_number || 'no badge'} · {fmt(r.totals?.sales)} sign-ups</Text>
                      </View>
                    </TouchableOpacity>
                  );
                })}
            </ScrollView>
            <TouchableOpacity style={styles.doneBtn} onPress={() => setFilterOpen(false)}>
              <Text style={styles.doneTxt}>{repFilter.size > 0 ? `Show ${repFilter.size} selected` : 'Done'}</Text>
            </TouchableOpacity>
          </Pressable>
        </Pressable>
      </Modal>
    </View>
  );
}

const createStyles = (c: any) => StyleSheet.create({
  shell: { width: '100%', maxWidth: 1240, alignSelf: 'center', paddingHorizontal: 16, paddingTop: 14 },
  controls: { flexDirection: 'row', alignItems: 'flex-end', flexWrap: 'wrap', gap: 10, marginBottom: 10 },
  presetScroll: { flexGrow: 0, flexShrink: 1 },
  presets: { gap: 6, alignItems: 'center' },
  presetChip: { minHeight: 34, paddingHorizontal: 14, borderRadius: 18, justifyContent: 'center', borderWidth: 1, borderColor: c.border, backgroundColor: c.background },
  presetChipActive: { backgroundColor: c.primary, borderColor: c.primary },
  presetText: { fontFamily: fonts.bodySemibold, fontSize: 13, color: c.textSecondary },
  presetTextActive: { color: c.onPrimary },
  metaRow: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 8, marginBottom: 4 },
  scopePill: { flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 32, paddingHorizontal: 12, borderRadius: 10, backgroundColor: c.surfaceAlt },
  scopeText: { fontFamily: fonts.bodySemibold, fontSize: 13, color: c.text },
  syncText: { fontFamily: fonts.mono, fontSize: 11, color: c.textMuted },

  weekRow: { flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 10, alignSelf: 'flex-start' },
  weekChev: { width: 34, height: 34, borderRadius: 10, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: c.border, backgroundColor: c.background },
  weekPill: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, minHeight: 34, paddingHorizontal: 12, borderRadius: 10, borderWidth: 1, borderColor: c.border, backgroundColor: c.background },
  weekPillTxt: { fontFamily: fonts.bodySemibold, fontSize: 13, color: c.text },

  backdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.5)', justifyContent: 'flex-end' },
  sheet: { backgroundColor: c.surface, borderTopLeftRadius: 20, borderTopRightRadius: 20, padding: 16, paddingBottom: 32 },
  sheetTitle: { fontFamily: fonts.display, fontSize: 16, color: c.text, marginBottom: 10 },
  sheetRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: 14, borderBottomWidth: 1, borderBottomColor: c.border },
  sheetRowOn: {},
  sheetTxt: { fontFamily: fonts.bodyMedium, fontSize: 14, color: c.textSecondary },
  sheetTxtOn: { fontFamily: fonts.bodyBold, color: c.primary },

  searchBox: { flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: c.surface, borderWidth: 1, borderColor: c.border, borderRadius: 10, paddingHorizontal: 10, paddingVertical: 8, marginBottom: 4 },
  searchInput: { flex: 1, fontFamily: fonts.body, fontSize: 13, color: c.text, padding: 0 },

  filterBtn: { flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 32, borderWidth: 1, borderColor: c.border, borderRadius: 10, paddingHorizontal: 12, backgroundColor: c.background },
  filterBtnOn: { backgroundColor: c.primary, borderColor: c.primary },
  filterBtnTxt: { fontFamily: fonts.bodySemibold, fontSize: 13, color: c.text },
  filterClear: { paddingVertical: 6, paddingHorizontal: 4 },
  filterClearTxt: { fontFamily: fonts.bodySemibold, fontSize: 12, color: c.textMuted },
  perBaFilter: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  perBaFilterTxt: { fontFamily: fonts.bodySemibold, fontSize: 12, color: c.primary },

  filterHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 10 },
  filterAction: { fontFamily: fonts.bodyBold, fontSize: 13, color: c.primary },
  pickRow: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: c.border },
  pickName: { fontFamily: fonts.bodySemibold, fontSize: 14, color: c.text },
  pickSub: { fontFamily: fonts.body, fontSize: 11, color: c.textMuted, marginTop: 1 },
  doneBtn: { backgroundColor: c.primary, borderRadius: 12, paddingVertical: 14, alignItems: 'center', marginTop: 12 },
  doneTxt: { fontFamily: fonts.bodyBold, fontSize: 14, color: c.onPrimary },

  dateRow: { flexDirection: 'row', gap: 8 },
  dateBox: { width: 158 },
  dateLabel: { fontFamily: fonts.mono, fontSize: 10, color: c.textMuted, letterSpacing: 1, textTransform: 'uppercase', marginBottom: 4 },

  officeRow: { marginBottom: 10 },

  sectionHead: { marginTop: 18, marginBottom: 10 },
  collTitle: { flex: 1, marginBottom: 0 },
  collHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10, minHeight: 32, marginTop: 18, marginBottom: 8 },
  pair: { columnGap: 14 },

  // Totals: six slim tiles; the sign-ups tile is the one filled in.
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  tile: { flexGrow: 1, flexBasis: 150, minWidth: 104, paddingVertical: 12, paddingHorizontal: 12, borderRadius: 14, borderWidth: 1, borderColor: c.border, backgroundColor: c.background },
  tileLead: { backgroundColor: c.primary, borderColor: c.primary },
  tileHead: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  tileLbl: { flex: 1, fontFamily: fonts.bodySemibold, fontSize: 12, color: c.textMuted },
  tileNum: { fontFamily: fonts.display, fontSize: 24, lineHeight: 30, letterSpacing: -0.6, color: c.text, marginTop: 4, fontVariant: ['tabular-nums'] as any },

  avgCard: { flexDirection: 'row', alignItems: 'center', minHeight: 72, borderRadius: 14, paddingVertical: 12, borderWidth: 1, borderColor: c.border, backgroundColor: c.background },
  avgItem: { flex: 1, alignItems: 'center', paddingHorizontal: 4 },
  avgDivider: { borderRightWidth: 1, borderRightColor: c.border },
  avgNum: { fontFamily: fonts.display, fontSize: 20, lineHeight: 24, letterSpacing: -0.4, color: c.text, textAlign: 'center', fontVariant: ['tabular-nums'] as any },
  avgLbl: { fontFamily: fonts.body, fontSize: 11, color: c.textMuted, marginTop: 4, textAlign: 'center' },

  repRowOff: { opacity: 0.5 },
  repName: { fontFamily: fonts.bodySemibold, fontSize: 13, color: c.text },
  repMeta: { fontFamily: fonts.body, fontSize: 10, color: c.textMuted, marginTop: 1 },
  repDim: { color: c.textMuted },

  // per-BA table
  tableCard: { borderRadius: 14, borderWidth: 1, borderColor: c.border, backgroundColor: c.background, overflow: 'hidden' },
  tableHint: { fontFamily: fonts.body, fontSize: 12, color: c.textMuted, marginTop: -2, marginBottom: 8 },
  tableHead: { flexDirection: 'row', alignItems: 'center', minHeight: 34, paddingHorizontal: 12, backgroundColor: c.surface, borderBottomWidth: 1, borderBottomColor: c.border },
  thRep: { flex: 2.2, fontFamily: fonts.mono, fontSize: 10, letterSpacing: 0.8, textTransform: 'uppercase', color: c.textMuted },
  thCell: { flex: 1, fontFamily: fonts.mono, fontSize: 10, letterSpacing: 0.6, textTransform: 'uppercase', color: c.textMuted, textAlign: 'center' },
  trRow: { flexDirection: 'row', alignItems: 'center', minHeight: 48, paddingVertical: 6, paddingHorizontal: 12, borderBottomWidth: 1, borderBottomColor: c.border },
  trRepCell: { flex: 2.2, flexDirection: 'row', alignItems: 'center', paddingRight: 6, minWidth: 0 },
  tdCell: { flex: 1, fontFamily: fonts.body, fontSize: 13, color: c.textSecondary, textAlign: 'center', fontVariant: ['tabular-nums'] as any },
  tdSales: { fontFamily: fonts.bodyBold, color: c.text },
  subWrap: { paddingHorizontal: 12, paddingBottom: 8, backgroundColor: c.surface, borderBottomWidth: 1, borderBottomColor: c.border },
  subRow: { flexDirection: 'row', alignItems: 'center', minHeight: 34, paddingTop: 6 },
  subLblCell: { flex: 2.2, paddingRight: 6, minWidth: 0 },
  subLbl: { fontFamily: fonts.bodySemibold, fontSize: 12, color: c.textSecondary },
  subMeta: { fontFamily: fonts.body, fontSize: 10, color: c.textMuted },
  subCell: { flex: 1, fontFamily: fonts.body, fontSize: 13, color: c.textSecondary, textAlign: 'center', fontVariant: ['tabular-nums'] as any },

  shareRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 14 },
  shareBtn: { flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 36, paddingHorizontal: 14, borderRadius: 18, borderWidth: 1, borderColor: c.border, backgroundColor: c.background },
  shareBtnOn: { backgroundColor: c.primary, borderColor: c.primary },
  shareTxt: { fontFamily: fonts.bodySemibold, fontSize: 13, color: c.primary },
  msgInput: { minHeight: 90, marginTop: 10, borderWidth: 1, borderColor: c.border, borderRadius: 10, padding: 10, fontFamily: fonts.body, fontSize: 14, color: c.text, textAlignVertical: 'top' },
  lineRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 6 },
  lineInput: { borderWidth: 1, borderColor: c.border, borderRadius: 10, paddingHorizontal: 10, paddingVertical: 8, fontFamily: fonts.body, fontSize: 14, color: c.text, marginTop: 4 },
  againBtn: { paddingHorizontal: 16, backgroundColor: c.background, borderWidth: 1, borderColor: c.border },
  helpTxt: { fontFamily: fonts.body, fontSize: 12, color: c.textMuted, marginTop: 8 },
  errTxt: { fontFamily: fonts.body, fontSize: 13, color: c.textSecondary, textAlign: 'center', marginTop: 40 },
  empty: { alignItems: 'center', marginTop: 16, paddingVertical: 32, paddingHorizontal: 24, borderRadius: 14, borderWidth: 1, borderColor: c.border, backgroundColor: c.background, gap: 10 },
  emptyTxt: { fontFamily: fonts.body, fontSize: 14, color: c.textSecondary, textAlign: 'center' },
});
