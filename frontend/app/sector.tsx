// Sector set-up and breakdown, in the office's WhatsApp layout. Breakdown
// numbers are typed in here (sign-ups pre-fill from Bells); tomorrow's set-up is prompted from
// today's "Change". Share either to the group in one tap, and send each person
// their own set-up as a notification. (backend routes/sector.py)
import React, { useEffect, useMemo, useState } from 'react';
import { HelpTip } from '../src/components/ui/HelpTip';
import { LoadingSkeleton } from '../src/components/ui/LoadingSkeleton';
import { View, Text, StyleSheet, ScrollView, TextInput, Pressable, ActivityIndicator, Platform } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useColors, fonts } from '../src/theme/ThemeContext';
import { api, apiService, Cod2Day } from '../src/api/client';
import PostcodePair from '../src/components/sector/PostcodePair';
import AreaBrief from '../src/components/sector/AreaBrief';
import { splitPostcodes } from '../src/utils/postcodes';
import { toast } from '../src/utils/toast';
import { showAlert } from '../src/utils/showAlert';
import { useKeyboardInset } from '../src/hooks/useKeyboardInset';
import { todayISO } from '../src/utils/calendarDates';
import { APP_LOCALE, APP_TZ } from '../src/utils/appTime';
import { openInWhatsApp, copyText } from '../src/utils/whatsapp';
import { SectorPicker } from '../src/components/sector/SectorPicker';
import { SectorMap } from '../src/components/sector/SectorMap';
import BreakdownPrimetime from '../src/components/sector/BreakdownPrimetime';
import AiFocusSuggest from '../src/components/ai/AiFocusSuggest';
import { NEW_LOOK } from '../src/theme/newLook';
import { showWin } from '../src/utils/win';
import { Collapse } from '../src/components/ui/Collapse';

type Setup = { goal: number | null; kpi_metric: string | null; kpi_target: number | null; kpi_ratio?: number | null; focus: string; positive?: string; cod_module_id?: string | null; watching?: string;
  teacher_id?: string | null; example_module_id?: string | null; example_text?: string };
type WeekFocus = { module_id: string; topic: string; stage: number } | null;
type CodItem = { id: string; stage: number; topic: string; category?: string };
type CodDay = { stages: number[]; pick: CodItem | null; observed: { by_name: string; date: string } | null };
type Breakdown = { doors: number | null; spoken: number | null; pitched: number | null; closed: number | null;
  note: string; goal: number | null; hit: number | null; proud: string; change: string;
  silver?: number | null; gold?: number | null; round?: number | null; cod_note?: string;
  proud2?: string; proud3?: string; gap?: string; why?: string; primetime?: string; noticed?: string; watch_tally?: number | null;
  know_metric?: string | null; know_target?: number | null; know_ratio?: number | null; gap_target?: number | null };
type Person = { user_id: string; user_name: string; setup: Setup | null; breakdown: Breakdown | null;
  prefill: Partial<Record<'doors' | 'spoken' | 'pitched' | 'closed' | 'hit' | 'silver' | 'gold' | 'round', number>>;
  yesterday: { change: string; proud: string; goal: number | null; kpi: { kpi_metric: string; kpi_target: number | null; kpi_ratio?: number | null } | null };
  cod?: CodDay;
  /** Stage 3+: "What I'm being an example of" instead of learning. */
  example_mode?: boolean; week_focus?: WeekFocus; teacher_name?: string; example?: string;
  /** Shadow day: watching a hop, no sales goal or KPI. `hop` says who with. */
  shadow?: boolean; hop?: string | null;
  /** The COD 2 calendar: that day's items and what's behind (the Owner, 23 Nov 2026). */
  cod2?: Cod2Day | null };
type Mode = 'setup' | 'breakdown';
const errText = (e: any, f: string) => (typeof e?.response?.data?.detail === 'string' ? e.response.data.detail : f);

function addDays(iso: string, n: number) {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10);
}
function label(iso: string) {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(y, m - 1, d).toLocaleDateString(APP_LOCALE, { weekday: 'long', day: 'numeric', month: 'short' });
}
// The office does no breakdown on a Saturday (field 10:00–17:00, no Primetime after).
function isSaturday(iso: string) {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay() === 6;
}
const num = (v: string) => (v.trim() === '' ? null : Math.max(0, parseInt(v, 10) || 0));

// Ratio KPIs (the Owner, 17 Dec 2026): a ratio gap's aim is "1 in X", e.g.
// 1 sign-up in every 4 closes (25%), and it becomes tomorrow's KPI. The list
// comes from the server (opts.ratio_kpis, RATIO_GAPS in routes/sector.py).
type RatioKpi = { key: string; label: string; top: string; bottom: string; top_word: string; bottom_word: string; loa: number };
const ratioNum = (v: string) => { const x = Math.round(parseFloat(v) * 10) / 10; return Number.isFinite(x) && x >= 1 && x <= 50 ? x : null; };
const ratioFmt = (x: number) => String(Math.round(x * 10) / 10);
const ratioText = (r: RatioKpi, x: number) => `1 ${r.top_word} in every ${ratioFmt(x)} ${r.bottom_word} (${Math.round(100 / x)}%)`;
/** What the numbers say: e.g. 12 closes, 3 sign-ups = 1 in 4. */
function ratioActual(r: RatioKpi, v: Record<string, number | null | undefined>) {
  const top = v[r.top];
  const bottom = v[r.bottom];
  if (top == null || bottom == null) return null;
  const x = top > 0 ? bottom / top : null;
  const PLURAL: Record<string, string> = { 'sign-up': 'sign-ups', close: 'closes', pitch: 'pitches', 'spoken to': 'spoken to' };
  const word = top === 1 ? r.top_word : PLURAL[r.top_word] || `${r.top_word}s`;
  return { top, bottom, x, text: `${bottom} ${r.bottom_word}, ${top} ${word}${x != null ? ` = 1 in ${ratioFmt(x)}` : ''}` };
}

/** Errors that explain the fix, as you type (the Owner, 19 Dec 2026): the
 *  first number that can't be right, said gently under the boxes. */
function numbersHint(v: { doors: number | null; spoken: number | null; pitched: number | null; closed: number | null; hit: number | null; round: number | null }): string {
  const { doors, spoken, pitched, closed, hit, round } = v;
  if (doors != null && spoken != null && spoken > doors) return `Spoken to can't be more than doors (${doors}). Check the doors number.`;
  if (spoken != null && pitched != null && pitched > spoken) return `Pitched can't be more than spoken to (${spoken}).`;
  if (pitched != null && closed != null && closed > pitched) return `Closed can't be more than pitched (${pitched}).`;
  if (closed != null && hit != null && hit > closed) return `Sign-ups (${hit}) can't be more than closes (${closed}). Was it more closes, or fewer sign-ups?`;
  if (round != null && hit != null && round > hit) return `The Round (${round}) can't be more than sign-ups (${hit}).`;
  return '';
}

/** Today's KPI from the set-up against what the numbers say, in the breakdown. */
function KpiCheck({ setup, ratios, metrics, v, s, c }: { setup: Setup | null; ratios: RatioKpi[]; metrics: Array<{ key: string; label: string }>;
  v: Record<string, number | null | undefined>; s: any; c: any }) {
  if (!setup?.kpi_metric) return null;
  const r = ratios.find((x) => x.key === setup.kpi_metric);
  let aim = '';
  let actual = '';
  let ok: boolean | null = null;
  if (r && setup.kpi_ratio) {
    aim = ratioText(r, setup.kpi_ratio);
    const a = ratioActual(r, v);
    if (a) { actual = a.text; ok = a.x != null && a.x <= setup.kpi_ratio + 0.05; }
  } else if (!r && setup.kpi_target != null) {
    const field = setup.kpi_metric === 'closes' ? 'closed' : setup.kpi_metric;
    const label = metrics.find((m) => m.key === setup.kpi_metric)?.label || setup.kpi_metric;
    aim = `${setup.kpi_target} ${label}`;
    const got = v[field];
    if (got != null) { actual = `${got} ${label}`; ok = got >= setup.kpi_target; }
  }
  if (!aim) return null;
  return (
    <View style={[s.gapCard, { gap: 2 }]} testID="bd-kpi-check">
      <Text style={s.gapKind}>TODAY'S KPI</Text>
      <Text style={s.gapLine}>Aim: {aim}</Text>
      {!!actual && (
        <Text style={[s.gapTitle, { color: ok ? c.green ?? c.primary : c.text }]}>
          Today: {actual} {ok ? '✓' : '✗'}
        </Text>
      )}
    </View>
  );
}

export default function SectorScreen() {
  const c = useColors();
  const s = useMemo(() => styles(c), [c]);
  const insets = useSafeAreaInsets();
  const kb = useKeyboardInset();
  const params = useLocalSearchParams<{ mode?: string; start?: string; date?: string; who?: string; open?: string }>();
  const [mode, setMode] = useState<Mode>(params.mode === 'breakdown' ? 'breakdown' : 'setup');
  const today = todayISO();
  // Opened from a sector on the Sector tab: that day.
  const [date, setDate] = useState(params.date && /^\d{4}-\d{2}-\d{2}$/.test(params.date) ? params.date : today);
  // Opened on one person from the sector page (tap their name).
  const [open, setOpen] = useState<string | null>(params.open || null);
  // An Admin can open anyone's set-up or breakdown on its own (the Owner, 12 Nov 2026).
  const [who, setWho] = useState<string | null>(params.who || null);
  const q = useQuery({ queryKey: ['sector-day', date, who], queryFn: () => apiService.getSectorDay(date, who).then((r) => r.data) });
  const single = !!q.data?.single;
  const people: Person[] = q.data?.people || [];
  const opts = q.data?.options;
  const satNoBreakdown = mode === 'breakdown' && isSaturday(date);
  const text: string = satNoBreakdown || single ? '' : q.data?.whatsapp?.[mode] || '';
  const hasText = text.split('\n').length > 1;
  // A BA only sees themselves: open their card straight away.
  useEffect(() => { if (people.length === 1 && (open === null || single)) setOpen(people[0].user_id); }, [people.length, people[0]?.user_id]); // eslint-disable-line react-hooks/exhaustive-deps

  const notify = async () => {
    try {
      const r = await apiService.notifySectorSetups(date);
      toast.success(r.data?.sent ? `Sent to ${r.data.sent}` : 'Nobody has a set-up yet');
    } catch (e) { showAlert('Could not send', errText(e, 'Try again.')); }
  };

  return (
    <ScrollView style={s.page} contentContainerStyle={[s.scroll, { paddingBottom: insets.bottom + 40 + kb }]} keyboardShouldPersistTaps="handled">
      <View style={s.tabs}>
        {(['setup', 'breakdown'] as Mode[]).map((m) => (
          <Pressable key={m} onPress={() => setMode(m)} style={[s.tab, mode === m && s.tabOn]} accessibilityRole="tab" accessibilityState={{ selected: mode === m }} aria-selected={mode === m}>
            <Text style={[s.tabText, mode === m && { color: c.onPrimary }]}>{m === 'setup' ? 'Set-up' : 'Breakdown'}</Text>
          </Pressable>
        ))}
      </View>
      <View style={s.dateRow}>
        <Pressable onPress={() => setDate(addDays(date, -1))} style={s.iconBtn} accessibilityLabel="Day before" hitSlop={6}>
          <Ionicons name="chevron-back" size={16} color={c.text} />
        </Pressable>
        <Text style={s.dateText}>{date === today ? 'Today · ' : date === addDays(today, 1) ? 'Tomorrow · ' : ''}{label(date)}</Text>
        <Pressable onPress={() => setDate(addDays(date, 1))} style={s.iconBtn} accessibilityLabel="Day after" hitSlop={6}>
          <Ionicons name="chevron-forward" size={16} color={c.text} />
        </Pressable>
      </View>
      {!!q.data?.office_people && (
        <AnyonePicker people={q.data.office_people} who={who} onPick={(id) => { setWho(id); setOpen(null); }} s={s} c={c} />
      )}

      <Text style={s.muted}>
        {mode === 'setup'
          ? 'Goal, KPI, focus and a positive for each person. Yesterday’s "Change" shows as a suggestion for the focus.'
          : 'Type in doors / spoken / pitched / closed (sign-ups fill in from Bells), then what they’re proud of and what they’ll change. These numbers feed the KPIs and Bells.'}
      </Text>

      {!single && !!q.data?.sector?.planned_by && mode === 'setup' && (
        <View style={s.card}>
          <Text style={s.h}>🧭 Planned this morning</Text>
          <Text style={s.muted}>{q.data.sector.planned_by.split(' ')[0]} planned your sector{q.data.sector.postcode ? ` in ${q.data.sector.postcode}` : ''}. You can set the sector goal; ask the sector planner to change the postcode or who's in it.</Text>
        </View>
      )}

      {!single && mode === 'setup' && !q.data?.can_manage && !!q.data?.sector?.postcode && (
        <View style={s.card}>
          <Text style={s.h}>📍 Your sector · {q.data.sector.postcode}</Text>
          <AreaBrief postcode={q.data.sector.postcode} />
        </View>
      )}

      {!single && (!!q.data?.can_manage || params.start === '1') && !q.data?.sector?.planned_by && (
        <SectorPicker key={date + String(q.data?.sector?.member_ids?.length || 0)} date={date}
          current={q.data?.sector?.member_ids || null}
          startOpen={params.start === '1' || (!q.isLoading && !q.data?.sector && mode === 'setup')}
          onSaved={() => q.refetch()} />
      )}

      {!!q.data?.can_manage && !!q.data?.sector && mode === 'setup' && (
        <SectorGoal key={date + String(q.data.sector.goal ?? '') + (q.data.sector.postcode || '')} date={date}
          current={q.data.sector.goal ?? null} currentPostcode={q.data.sector.postcode || ''} planned={!!q.data.sector.planned_by}
          suggested={people.reduce((a, p) => a + (p.setup?.goal || 0), 0)} onSaved={() => q.refetch()} s={s} c={c} />
      )}

      {satNoBreakdown && (
        <View style={s.card}>
          <Text style={s.h}>No breakdown on a Saturday</Text>
          <HelpTip id="sector-saturday-s-numbers-still-come-in" style={s.muted}>Saturday's numbers still come in from Bells. Use the arrows for Friday's or Monday's breakdown.</HelpTip>
        </View>
      )}

      {!!q.data?.can_manage && !!q.data?.sector && mode === 'breakdown' && !satNoBreakdown && (
        <View style={s.card}>
          <Text style={s.h}>🗺️ Today's map</Text>
          <HelpTip id="sector-press-mark-done-and-draw" style={s.muted}>Press Mark done and draw over the streets worked today in black, on top of the coloured areas. Remove anything that wasn't done, then Save the map: the black lines are kept and the coloured plan comes off.</HelpTip>
          <SectorMap date={date} endOfDay />
        </View>
      )}

      {satNoBreakdown ? null : q.isLoading ? <LoadingSkeleton kind="rows" color={c.primary} /> : people.map((p) => (
        mode === 'setup'
          ? <SetupCard key={p.user_id + date} p={p} date={date} opts={opts} codOptions={q.data?.cod_options || []} sectorPeople={q.data?.sector_people || []} open={open === p.user_id}
              onToggle={() => setOpen(open === p.user_id ? null : p.user_id)} onSaved={() => q.refetch()} s={s} c={c} />
          : <BreakdownCard key={p.user_id + date} p={p} date={date} opts={opts} canMarkCod={!!q.data?.can_mark_cod} open={open === p.user_id}
              onToggle={() => setOpen(open === p.user_id ? null : p.user_id)} onSaved={() => q.refetch()} s={s} c={c} />
      ))}

      {!single && mode === 'breakdown' && !satNoBreakdown && !!q.data?.sector && <BreakdownPrimetime date={date} />}

      {!single && mode === 'breakdown' && !satNoBreakdown && !!q.data?.sector && (
        <PostBreakdown date={date} postedAt={q.data.sector.breakdown_posted_at || null}
          missing={people.filter((p) => !p.breakdown).map((p) => p.user_name.split(' ')[0])}
          onPosted={() => q.refetch()} s={s} c={c} />
      )}

      {hasText && (
        <View style={s.card}>
          <Text style={s.h}>WhatsApp</Text>
          <Text style={s.preview}>{text}</Text>
          <View style={s.row}>
            <Pressable onPress={() => openInWhatsApp(text).catch(() => showAlert('WhatsApp', text))} style={s.btn} accessibilityRole="button">
              <Ionicons name="logo-whatsapp" size={16} color={c.onPrimary} />
              <Text style={s.btnText}>Share to WhatsApp</Text>
            </Pressable>
            <Pressable onPress={() => copyText(text).then(() => toast.success('Copied'))} style={s.ghost} accessibilityRole="button">
              <Ionicons name="copy-outline" size={15} color={c.primary} />
              <Text style={s.ghostText}>Copy</Text>
            </Pressable>
            {mode === 'setup' && q.data?.can_manage && (
              <Pressable onPress={notify} style={s.ghost} accessibilityRole="button">
                <Ionicons name="notifications-outline" size={15} color={c.primary} />
                <Text style={s.ghostText}>Send each person theirs</Text>
              </Pressable>
            )}
          </View>
        </View>
      )}
    </ScrollView>
  );
}

/** Admin only: open anyone in the office on their own, to fill in a breakdown
 *  they forgot or fix one, whatever sector they were in (the Owner, 12 Nov 2026). */
function AnyonePicker({ people, who, onPick, s, c }: {
  people: Array<{ user_id: string; user_name: string }>; who: string | null; onPick: (id: string | null) => void; s: any; c: any }) {
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState('');
  const picked = people.find((p) => p.user_id === who);
  const shown = people.filter((p) => p.user_name.toLowerCase().includes(search.trim().toLowerCase()));
  return (
    <View style={[s.card, { gap: 6 }]}>
      <Pressable onPress={() => setOpen(!open)} style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }} accessibilityRole="button" testID="sector-anyone">
        <Ionicons name="person-circle-outline" size={18} color={c.primary} />
        <Text style={[s.ghostText, { flex: 1, color: c.text }]} numberOfLines={1}>
          {picked ? `Admin · ${picked.user_name}` : 'Admin · open anyone’s set-up or breakdown'}
        </Text>
        <Ionicons name={open ? 'chevron-up' : 'chevron-down'} size={16} color={c.textMuted} />
      </Pressable>
      {!!picked && !open && (
        <Pressable onPress={() => onPick(null)} style={{ paddingVertical: 4 }} accessibilityRole="button">
          <Text style={[s.muted, { color: c.primary }]}>Back to my sector</Text>
        </Pressable>
      )}
      {open && (
        <View style={{ gap: 4 }}>
          <TextInput value={search} onChangeText={setSearch} placeholder="Search names" placeholderTextColor={c.textMuted} style={s.input} />
          {!!picked && (
            <Pressable onPress={() => { onPick(null); setOpen(false); }} style={{ paddingVertical: 6 }} accessibilityRole="button">
              <Text style={[s.muted, { color: c.primary }]}>Back to my sector</Text>
            </Pressable>
          )}
          {shown.map((p) => (
            <Pressable key={p.user_id} onPress={() => { onPick(p.user_id); setOpen(false); setSearch(''); }}
              style={{ paddingVertical: 6, flexDirection: 'row', gap: 8, alignItems: 'center' }} accessibilityRole="button">
              <Ionicons name={p.user_id === who ? 'radio-button-on' : 'radio-button-off'} size={16} color={p.user_id === who ? c.primary : c.textMuted} />
              <Text style={[s.ghostText, { flex: 1, color: c.text }]}>{p.user_name}</Text>
            </Pressable>
          ))}
        </View>
      )}
    </View>
  );
}

// The end of the breakdown: post it. That marks it done and puts it on every
// Coach's Home under Today's sectors, the same as the set-up.
function PostBreakdown({ date, postedAt, missing, onPosted, s, c }: { date: string; postedAt: string | null; missing: string[]; onPosted: () => void; s: any; c: any }) {
  const qc = useQueryClient();
  const [busy, setBusy] = useState(false);
  const post = async () => {
    setBusy(true);
    try {
      await apiService.postBreakdown(date);
      toast.success('Breakdown posted');
      qc.invalidateQueries({ queryKey: ['sector-board'] });
      onPosted();
    } catch (e) { showAlert('Could not post', errText(e, 'Try again.')); }
    finally { setBusy(false); }
  };
  const go = () => missing.length
    ? showAlert('Post the breakdown?', `No breakdown yet for ${missing.join(', ')}. Post it anyway?`, [
        { text: 'Cancel', style: 'cancel' }, { text: 'Post', onPress: post }])
    : post();
  const when = postedAt ? new Date(postedAt).toLocaleTimeString(APP_LOCALE, { hour: '2-digit', minute: '2-digit', timeZone: APP_TZ }) : null;
  return (
    <View style={s.card}>
      {when ? <Text style={s.muted}>✅ Posted at {when}. Changed something? Post it again.</Text>
        : <Text style={s.muted}>Done? Post it: it goes on every Coach's Home with today's set-ups.</Text>}
      <Pressable onPress={go} disabled={busy} style={[s.btn, { alignSelf: 'stretch', justifyContent: 'center' }]} accessibilityRole="button" testID="breakdown-post">
        {busy ? <ActivityIndicator color={c.onPrimary} /> : <Ionicons name="checkmark-done" size={17} color={c.onPrimary} />}
        <Text style={s.btnText}>{when ? 'Post again' : 'Post breakdown'}</Text>
      </Pressable>
    </View>
  );
}

function SectorGoal({ date, current, currentPostcode, planned, suggested, onSaved, s, c }: { date: string; current: number | null; currentPostcode: string; planned?: boolean; suggested: number; onSaved: () => void; s: any; c: any }) {
  const [goal, setGoal] = useState(current != null ? String(current) : '');
  const [postcode, setPostcode] = useState(currentPostcode);
  const [busy, setBusy] = useState(false);
  const save = async () => {
    setBusy(true);
    try {
      await apiService.saveSectorGoal(date, num(goal), postcode);
      toast.success('Sector saved'); onSaved();
    } catch (e) { showAlert('Could not save', errText(e, 'Try again.')); }
    finally { setBusy(false); }
  };
  return (
    <View style={s.card}>
      <Text style={s.h}>📍 Your sector today</Text>
      <Text style={s.label}>Postcode</Text>
      {planned
        ? <Text style={s.h}>{currentPostcode || 'No postcode yet'}</Text>
        : <PostcodePair value={postcode} onChange={setPostcode} placeholder="LS6 1AB" inputStyle={[s.input, { width: 160 }]} />}
      {!planned && splitPostcodes(postcode).map((pc) => <AreaCheck key={pc} postcode={pc} s={s} c={c} />)}
      {!!currentPostcode && <AreaBrief postcode={currentPostcode} />}
      {currentPostcode
        ? <SectorMap key={currentPostcode} date={date} />
        : <Text style={s.muted}>Save the postcode to open the sector map.</Text>}
      <Text style={s.label}>Sector goal</Text>
      <HelpTip id="sector-sign-ups-for-the-whole-sector" style={s.muted}>Sign-ups for the whole sector. You get updates against it through the field.</HelpTip>
      <View style={s.row}>
        <TextInput value={goal} onChangeText={setGoal} keyboardType="number-pad" placeholder={suggested ? String(suggested) : '12'}
          placeholderTextColor={c.textMuted} style={[s.input, s.small]} accessibilityLabel="Sector goal" />
        {suggested > 0 && !goal && (
          <Pressable onPress={() => setGoal(String(suggested))} style={s.ghost} accessibilityRole="button">
            <Text style={s.ghostText}>Use {suggested} (everyone's goals)</Text>
          </Pressable>
        )}
        <Pressable onPress={save} disabled={busy} style={s.btn} accessibilityRole="button" testID="sector-goal-save">
          {busy ? <ActivityIndicator size="small" color={c.onPrimary} /> : <Ionicons name="checkmark" size={16} color={c.onPrimary} />}
          <Text style={s.btnText}>Save</Text>
        </Pressable>
      </View>
    </View>
  );
}

// What the office's door logs say about the postcode being typed: when it
// was last worked and how it went, or that it's new ground.
function AreaCheck({ postcode, s, c }: { postcode: string; s: any; c: any }) {
  const router = useRouter();
  const [pc, setPc] = useState(postcode.trim());
  useEffect(() => { const t = setTimeout(() => setPc(postcode.trim()), 500); return () => clearTimeout(t); }, [postcode]);
  const q = useQuery({
    queryKey: ['area-lookup', pc], enabled: pc.replace(/\s+/g, '').length >= 2, retry: false,
    queryFn: () => apiService.lookupArea(pc).then((r) => r.data),
  });
  const tq = useQuery({
    queryKey: ['territory-check', pc], enabled: pc.replace(/\s+/g, '').length >= 5, retry: false,
    queryFn: () => apiService.territoryCheck(pc).then((r) => r.data),
  });
  const t0 = tq.data;
  const terr = !t0?.loaded ? null : t0.found ? (
    <Text style={[s.muted, t0.kind === 'not_active' && { color: c.red }]}>
      📍 {t0.code} · {t0.label}{t0.households ? ` · ${Number(t0.households).toLocaleString(APP_LOCALE)} households` : ''}{t0.weeks_since != null ? ` · Acwyre: last worked ${t0.weeks_since} weeks ago` : ''}
    </Text>
  ) : <Text style={[s.muted, { color: c.red }]}>📍 {t0.code} isn't on the territory map.</Text>;
  const d = q.data;
  if (!d?.district) return terr;
  const t = d.district_total;
  if (!t) return <>{terr}<Text style={s.muted}>🌱 New ground: nobody from the office has knocked {d.district} in the last 6 months.</Text></>;
  const since = (n: number | null) => (n == null ? '' : n === 0 ? 'today' : n === 1 ? 'yesterday' : `${n} days ago`);
  return (
    <>
    {terr}
    <Pressable onPress={() => router.push(`/area?d=${encodeURIComponent(d.district)}` as never)} style={s.hint} accessibilityRole="button">
      <Ionicons name="map-outline" size={15} color={c.primary} />
      <View style={{ flex: 1, gap: 2 }}>
        <Text style={s.ghostText}>
          {d.district} last worked {since(t.days_since)} · {t.per_100 ?? '–'} sign-ups per 100 doors · PA {t.pa ?? '–'}
        </Text>
        {!!d.sector && (
          <Text style={s.muted}>{d.sector.key}: {since(d.sector.days_since)} · {d.sector.doors} doors · {d.sector.sales} sign-ups</Text>
        )}
        <Text style={s.muted}>See the streets and past visits</Text>
      </View>
    </Pressable>
    </>
  );
}

function Chips({ items, value, onPick, s, c, highlight }: { items: string[]; value: string; onPick: (v: string) => void; s: any; c: any; highlight?: string }) {
  return (
    <View style={s.chips}>
      {items.map((o) => {
        const on = value === o;
        const hi = highlight && o === highlight;
        return (
          <Pressable key={o} onPress={() => onPick(on ? '' : o)} style={[s.chip, hi && s.chipHi, on && s.chipOn]} accessibilityRole="button" accessibilityState={{ selected: on }} aria-selected={on}>
            <Text style={[s.chipText, on && { color: c.onPrimary }]}>{hi ? `↺ ${o}` : o}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

/** "16 Oct" for a YYYY-MM-DD date. */
const shortDate = (iso?: string | null) => {
  if (!iso) return '';
  const [y, m, d] = iso.slice(0, 10).split('-').map(Number);
  return new Date(y, m - 1, d).toLocaleDateString(APP_LOCALE, { day: 'numeric', month: 'short' });
};

/** Today's COD item: one item from their own stage or below (Stage 1-2 only). */
function CodPicker({ stages, options, value, onPick, s, c, placeholder = 'Pick one thing to learn today', testID = 'setup-cod-pick' }: {
  stages: number[]; options: CodItem[]; value: string; onPick: (id: string) => void; s: any; c: any; placeholder?: string; testID?: string }) {
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState('');
  const mine = options.filter((o) => stages.includes(o.stage));
  const picked = mine.find((o) => o.id === value);
  const shown = mine.filter((o) => o.topic.toLowerCase().includes(search.trim().toLowerCase()));
  return (
    <View style={{ gap: 6 }}>
      <Pressable onPress={() => setOpen(!open)} style={[s.input, { flexDirection: 'row', alignItems: 'center', gap: 8 }]} accessibilityRole="button" testID={testID}>
        <Ionicons name="school-outline" size={16} color={c.primary} />
        <Text style={[s.ghostText, { flex: 1, color: picked ? c.text : c.textMuted }]} numberOfLines={2}>
          {picked ? `${picked.stage === 5 ? 'SL' : `Stage ${picked.stage}`} · ${picked.topic}` : placeholder}
        </Text>
        <Ionicons name={open ? 'chevron-up' : 'chevron-down'} size={16} color={c.textMuted} />
      </Pressable>
      {open && (
        <View style={{ gap: 4 }}>
          <TextInput value={search} onChangeText={setSearch} placeholder="Search the COD" placeholderTextColor={c.textMuted} style={s.input} />
          {!!value && (
            <Pressable onPress={() => { onPick(''); setOpen(false); }} style={{ paddingVertical: 6 }} accessibilityRole="button">
              <Text style={[s.muted, { color: c.red }]}>Clear</Text>
            </Pressable>
          )}
          {shown.map((o) => (
            <Pressable key={o.id} onPress={() => { onPick(o.id); setOpen(false); }} style={{ paddingVertical: 6, flexDirection: 'row', gap: 8, alignItems: 'center' }} accessibilityRole="button">
              <Ionicons name={o.id === value ? 'radio-button-on' : 'radio-button-off'} size={16} color={o.id === value ? c.primary : c.textMuted} />
              <Text style={[s.ghostText, { flex: 1, color: c.text }]}>{`${o.stage} · ${o.topic}`}</Text>
            </Pressable>
          ))}
        </View>
      )}
    </View>
  );
}

const ALL_COD_STAGES = [1, 2, 3, 4, 5];

function SetupCard({ p, date, opts, codOptions, sectorPeople, open, onToggle, onSaved, s, c }: any) {
  const cur: Setup = p.setup || { goal: null, kpi_metric: null, kpi_target: null, focus: '' };
  const stages: number[] = p.cod?.stages || [];
  const canPickCod = stages.length > 0;
  const exampleMode = !!p.example_mode;
  // A shadow day (set in Plan sectors): learning and focus only, no goal or KPI.
  const shadow = !!p.shadow;
  // This week's COD focus fills a new set-up (never one already saved).
  const wf: WeekFocus = p.week_focus || null;
  const wfLearn = wf && canPickCod && stages.includes(wf.stage) ? wf.module_id : '';
  // On the COD 2 calendar, today's COD 2 item is the day's learning (the Owner, 23 Nov 2026).
  const cod2Learn = canPickCod && stages.includes(2) ? (p.cod2?.today?.[0]?.module_id || '') : '';
  const [cod, setCod] = useState<string>(cur.cod_module_id || (!p.setup ? (cod2Learn || wfLearn) : ''));
  const [teacher, setTeacher] = useState<string>(cur.teacher_id || '');
  const [exMod, setExMod] = useState<string>(cur.example_module_id || (!p.setup && exampleMode && wf ? wf.module_id : ''));
  const [exText, setExText] = useState<string>(cur.example_text || '');
  const teachers: Array<{ user_id: string; user_name: string }> = (sectorPeople || []).filter((x: any) => x.user_id !== p.user_id);
  const [goal, setGoal] = useState(cur.goal != null ? String(cur.goal) : '');
  // A new set-up starts from yesterday's breakdown (the Owner, 30 Oct 2026):
  // "What will change" is the focus and "How I'll know" the KPI.
  const yb0 = p.yesterday || {};
  const fromBd = !p.setup && !shadow && yb0.from_breakdown && yb0.kpi;
  const [metric, setMetric] = useState<string>(cur.kpi_metric || (fromBd ? yb0.kpi.kpi_metric : ''));
  const [target, setTarget] = useState(cur.kpi_target != null ? String(cur.kpi_target) : fromBd && yb0.kpi.kpi_target != null ? String(yb0.kpi.kpi_target) : '');
  const [ratio, setRatio] = useState(cur.kpi_ratio != null ? ratioFmt(cur.kpi_ratio) : fromBd && yb0.kpi.kpi_ratio != null ? ratioFmt(yb0.kpi.kpi_ratio) : '');
  const ratios: RatioKpi[] = opts?.ratio_kpis || [];
  const ratioKpi = ratios.find((r) => r.key === metric);
  const [focus, setFocus] = useState(cur.focus || (!p.setup ? yb0.change || '' : ''));
  const [positive, setPositive] = useState(cur.positive || '');
  // Shadow day (the Owner, 22 Nov 2026): what they're watching and tracking on their Coach's hop.
  const [watching, setWatching] = useState(cur.watching || '');
  const [busy, setBusy] = useState(false);
  const y = p.yesterday || {};
  const metrics: Array<{ key: string; label: string; loa: number | null }> = opts?.kpi_metrics || [];
  const curRatio = ratios.find((r) => r.key === cur.kpi_metric);
  const summary = p.setup ? [shadow ? 'Shadow day' : '', cur.goal != null && !shadow ? `Goal ${cur.goal}` : '',
    curRatio && cur.kpi_ratio ? ratioText(curRatio, cur.kpi_ratio)
      : cur.kpi_metric ? `${cur.kpi_target ?? ''} ${metrics.find((m) => m.key === cur.kpi_metric)?.label || ''}`.trim() : '', cur.focus,
    p.cod?.pick ? `COD: ${p.cod.pick.topic}` : '', p.teacher_name ? `Taught by ${p.teacher_name.split(' ')[0]}` : '',
    p.example ? `Example of ${p.example}` : ''].filter(Boolean).join(' · ') : 'Not set';

  // Yesterday's goal and suggested KPI. Yesterday's "Change" is only offered
  // as a suggestion for the focus, never filled in for them.
  const useYesterday = () => {
    if (y.goal != null) setGoal(String(y.goal));
    if (y.kpi) {
      setMetric(y.kpi.kpi_metric);
      if (y.kpi.kpi_ratio != null) setRatio(ratioFmt(y.kpi.kpi_ratio));
      else if (y.kpi.kpi_target != null) setTarget(String(y.kpi.kpi_target));
    }
  };
  const save = async () => {
    setBusy(true);
    try {
      await apiService.saveSectorDay(p.user_id, date, { setup: { goal: shadow ? null : num(goal), kpi_metric: shadow ? null : (metric || null),
        kpi_target: shadow || ratioKpi ? null : num(target), kpi_ratio: !shadow && ratioKpi ? ratioNum(ratio) : null, focus, positive,
        cod_module_id: canPickCod ? (cod || null) : (cur.cod_module_id || null),
        teacher_id: canPickCod ? (teacher || null) : null,
        example_module_id: exampleMode ? (exMod || null) : null,
        example_text: exampleMode && !exMod ? exText.trim() : '',
        watching: shadow ? watching.trim() : '' } });
      toast.success('Saved'); onSaved(); onToggle();
    } catch (e) { showAlert('Could not save', errText(e, 'Try again.')); }
    finally { setBusy(false); }
  };

  return (
    <View style={s.card}>
      <Pressable onPress={onToggle} style={s.cardHead} accessibilityRole="button">
        <View style={{ flex: 1 }}>
          <Text style={s.name}>{p.user_name}{shadow ? ' · shadow day' : ''}</Text>
          <Text style={s.muted} numberOfLines={1}>{p.setup ? summary : shadow && p.hop ? p.hop : summary}</Text>
        </View>
        <Ionicons name={open ? 'chevron-up' : 'chevron-down'} size={18} color={c.textMuted} />
      </Pressable>
      {open && (
        <View style={{ gap: 10 }}>
          <CodFocusBanner p={p} s={s} c={c} />
          <Cod2Line p={p} s={s} c={c} />
          {/* The AI's focus, KPI, goal and a tip for today (the Owner, 5 Nov 2026): fills the form, then Save. */}
          <AiFocusSuggest userId={p.user_id} date={date} shadow={shadow} onUse={(x) => {
            if (x.focus) setFocus(x.focus);
            if (!shadow) {
              if (x.goal != null) setGoal(String(x.goal));
              if (x.kpi_metric) { setMetric(x.kpi_metric); if (x.kpi_target != null) setTarget(String(x.kpi_target)); }
            }
            if (x.positive && !positive) setPositive(x.positive);
          }} />
          {shadow && (
            <>
              <Text style={s.muted}>{p.hop || 'Shadow day'}. No sales goal or KPI today: set what they're learning and their focus.</Text>
              <Text style={s.label}>What I'm watching and tracking today</Text>
              <HelpTip id="sector-one-thing-to-watch-their" style={s.muted}>One thing to watch their Coach do all day, and keep a tally of. It comes back at the breakdown.</HelpTip>
              <TextInput value={watching} onChangeText={setWatching} placeholder={'e.g. how my Coach handles "I\'ll think about it"'}
                placeholderTextColor={c.textMuted} style={s.input} maxLength={160} testID="setup-watching" />
            </>
          )}
          {!shadow && (y.goal != null || y.kpi) && (
            <Pressable onPress={useYesterday} style={s.hint} accessibilityRole="button">
              <Ionicons name="arrow-undo-outline" size={15} color={c.primary} />
              <Text style={[s.ghostText, { flex: 1 }]}>
                {[y.goal != null && `Yesterday's goal ${y.goal}`, y.kpi && (ratios.find((r) => r.key === y.kpi.kpi_metric) && y.kpi.kpi_ratio
                  ? `KPI ${ratioText(ratios.find((r) => r.key === y.kpi.kpi_metric)!, y.kpi.kpi_ratio)}`
                  : `suggested KPI ${y.kpi.kpi_target} ${metrics.find((m) => m.key === y.kpi.kpi_metric)?.label}`)].filter(Boolean).join(' · ')} — tap to use
              </Text>
            </Pressable>
          )}
          {!shadow && <>
          <Text style={s.label}>Goal (sign-ups)</Text>
          <TextInput value={goal} onChangeText={setGoal} keyboardType="number-pad" placeholder="4" placeholderTextColor={c.textMuted} style={[s.input, s.small]} />
          <Text style={s.label}>KPI</Text>
          <View style={s.chips}>
            {metrics.map((m) => (
              <Pressable key={m.key} onPress={() => { setMetric(m.key); if (!target && m.loa) setTarget(String(m.loa)); }}
                style={[s.chip, metric === m.key && s.chipOn]} accessibilityRole="button">
                <Text style={[s.chipText, metric === m.key && { color: c.onPrimary }]}>{m.label}</Text>
              </Pressable>
            ))}
          </View>
          {!!metric && !ratioKpi && <TextInput value={target} onChangeText={setTarget} keyboardType="number-pad" placeholder="Target" placeholderTextColor={c.textMuted} style={[s.input, s.small]} />}
          {ratios.length > 0 && (
            <View style={s.chips}>
              {ratios.map((r) => (
                <Pressable key={r.key} onPress={() => { setMetric(r.key); if (!ratio) setRatio(ratioFmt(r.loa)); }}
                  style={[s.chip, metric === r.key && s.chipOn]} accessibilityRole="button" accessibilityState={{ selected: metric === r.key }} aria-selected={metric === r.key} testID={`setup-ratio-${r.key}`}>
                  <Text style={[s.chipText, metric === r.key && { color: c.onPrimary }]}>{r.label}</Text>
                </Pressable>
              ))}
            </View>
          )}
          {!!ratioKpi && (
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
              <Text style={s.gapLine}>1 {ratioKpi.top_word} in every</Text>
              <TextInput value={ratio} onChangeText={setRatio} keyboardType="decimal-pad" style={[s.input, s.numInput, { width: 70 }]}
                accessibilityLabel={`Aim: 1 ${ratioKpi.top_word} in every how many ${ratioKpi.bottom_word}`} testID="setup-ratio" />
              <Text style={s.gapLine}>{ratioKpi.bottom_word}{ratioNum(ratio) ? ` (${Math.round(100 / ratioNum(ratio)!)}%)` : ''}</Text>
            </View>
          )}
          </>}
          <Text style={s.label}>Focus</Text>
          {!!y.change && y.change !== focus && (
            <Pressable onPress={() => setFocus(y.change)} style={s.hint} accessibilityRole="button">
              <Ionicons name="bulb-outline" size={15} color={c.primary} />
              <Text style={[s.ghostText, { flex: 1 }]}>Suggestion: yesterday they said they'd change "{y.change}". Tap to make it today's focus, or pick something else.</Text>
            </Pressable>
          )}
          <Chips items={opts?.change || []} value={focus} onPick={setFocus} s={s} c={c} highlight={y.change} />
          <TextInput value={focus} onChangeText={setFocus} placeholder="Or type it" placeholderTextColor={c.textMuted} style={s.input} />
          <Text style={s.label}>Positive</Text>
          <HelpTip id="sector-something-they-re-doing-well-it" style={s.muted}>Something they're doing well. It goes in their notifications through the field.</HelpTip>
          {!!y.proud && y.proud !== positive && (
            <Pressable onPress={() => setPositive(y.proud)} style={s.hint} accessibilityRole="button">
              <Ionicons name="arrow-undo-outline" size={15} color={c.primary} />
              <Text style={[s.ghostText, { flex: 1 }]}>Yesterday they were proud of "{y.proud}" — tap to use</Text>
            </Pressable>
          )}
          <TextInput value={positive} onChangeText={setPositive} placeholder="e.g. great tone of voice on the doors" placeholderTextColor={c.textMuted} style={s.input} maxLength={120} />
          {canPickCod && (
            <>
              <Text style={s.label}>Learning from the COD</Text>
              <HelpTip id="sector-one-thing-to-learn-today" style={s.muted}>One thing to learn today, from their stage or below. At the breakdown the sector leader or a Coach can mark that they saw it done.</HelpTip>
              {!!wf && !!wfLearn && cod !== wfLearn && (
                <Pressable onPress={() => setCod(wfLearn)} style={s.hint} accessibilityRole="button">
                  <Ionicons name="flag-outline" size={15} color={c.primary} />
                  <Text style={[s.ghostText, { flex: 1 }]}>This week's focus: {wf.topic}. Tap to use</Text>
                </Pressable>
              )}
              <CodPicker stages={p.cod.stages} options={codOptions || []} value={cod} onPick={setCod} s={s} c={c} />
              <Text style={s.label}>Who's teaching you</Text>
              {teachers.length === 0 ? <Text style={s.muted}>Nobody else in the sector yet.</Text> : (
                <View style={s.chips}>
                  {teachers.map((t) => (
                    <Pressable key={t.user_id} onPress={() => setTeacher(teacher === t.user_id ? '' : t.user_id)}
                      style={[s.chip, teacher === t.user_id && s.chipOn]} accessibilityRole="button" testID={`setup-teacher-${t.user_id}`}>
                      <Text style={[s.chipText, teacher === t.user_id && { color: c.onPrimary }]}>{t.user_name.split(' ')[0]}</Text>
                    </Pressable>
                  ))}
                </View>
              )}
            </>
          )}
          {exampleMode && (
            <>
              <Text style={s.label}>What I'm being an example of</Text>
              <Text style={s.muted}>Pick it from the COD. If it isn't there, type it.</Text>
              {!!wf && exMod !== wf.module_id && (
                <Pressable onPress={() => { setExMod(wf.module_id); setExText(''); }} style={s.hint} accessibilityRole="button">
                  <Ionicons name="flag-outline" size={15} color={c.primary} />
                  <Text style={[s.ghostText, { flex: 1 }]}>This week's focus: {wf.topic}. Tap to use</Text>
                </Pressable>
              )}
              <CodPicker stages={ALL_COD_STAGES} options={codOptions || []} value={exMod} onPick={(id) => { setExMod(id); if (id) setExText(''); }}
                s={s} c={c} placeholder="Pick from the COD" testID="setup-example-pick" />
              <TextInput value={exText} onChangeText={(t) => { setExText(t); if (t.trim()) setExMod(''); }}
                placeholder="Not in the COD? Type it" placeholderTextColor={c.textMuted} style={s.input} maxLength={120} />
            </>
          )}
          <Pressable onPress={save} disabled={busy} style={[s.btn, s.stickySave]} accessibilityRole="button">
            {busy ? <ActivityIndicator size="small" color={c.onPrimary} /> : <Ionicons name="checkmark" size={16} color={c.onPrimary} />}
            <Text style={s.btnText}>Save set-up</Text>
          </Pressable>
        </View>
      )}
    </View>
  );
}

/** Stage 2-3 (the Owner, 27 Oct 2026): this week's COD focus at the top of
 * their set-up and breakdown, or a prompt to pick one. */
function CodFocusBanner({ p, s, c }: any) {
  const router = useRouter();
  if (!p.cod_prompt) return null;
  const wf: WeekFocus = p.week_focus || null;
  return (
    <Pressable onPress={() => router.push((wf ? `/module/${wf.module_id}` : p.example_mode ? '/(tabs)/progress' : '/ba-week') as never)}
      style={[s.hint, { borderWidth: 1, borderColor: wf ? c.primary : c.yellow, borderRadius: 10, padding: 10 }]} accessibilityRole="button" testID="cod-focus-banner">
      <Ionicons name={wf ? 'flag' : 'flag-outline'} size={16} color={wf ? c.primary : c.yellow} />
      <View style={{ flex: 1 }}>
        <Text style={[s.label, { marginTop: 0 }]}>{wf ? 'This week’s COD focus' : 'No COD focus this week'}</Text>
        <Text style={s.ghostText}>{wf ? wf.topic : (p.example_mode ? 'Pick one on your COD' : 'Pick one in your weekly plan') + ', so the set-up and breakdown work on it.'}</Text>
      </View>
      <Ionicons name="chevron-forward" size={16} color={c.textMuted} />
    </Pressable>
  );
}

const cod2Name = (it: { topic: string; part?: number | null }) => (it.part ? `${it.topic} (part ${it.part})` : it.topic);

/** Set-up: today's COD 2 from their calendar, and anything still behind. */
function Cod2Line({ p, s, c }: any) {
  const d: Cod2Day | null | undefined = p.cod2;
  if (!d) return null;
  return (
    <View style={[s.hint, { alignItems: 'flex-start' }]} testID="setup-cod2">
      <Ionicons name="calendar-outline" size={16} color={c.primary} />
      <View style={{ flex: 1, gap: 2 }}>
        <Text style={[s.ghostText, { color: c.text }]}>
          {d.today.length ? `COD 2 day ${d.day} of ${d.total}: ${d.today.map(cod2Name).join(' + ')}` : 'No new COD 2 topic today'}
        </Text>
        {d.behind.length > 0 && <Text style={s.muted}>Still to get to Know: {d.behind.map(cod2Name).join(', ')}</Text>}
      </View>
    </View>
  );
}

/** Breakdown: tick Know on today's COD 2 (and anything behind). Know only:
 * Do and Deliver stay with their Coach on the COD screen (the Owner, 23 Nov 2026). */
function Cod2Know({ p, onSaved, s, c }: any) {
  const d: Cod2Day | null | undefined = p.cod2;
  const [busy, setBusy] = useState<string>('');
  if (!d) return null;
  const items = [...d.today, ...d.behind.filter((b) => !d.today.some((t) => t.module_id === b.module_id))];
  if (!items.length) return null;
  const tick = async (moduleId: string, know: boolean) => {
    setBusy(moduleId);
    try { await apiService.codCalendarKnow(p.user_id, moduleId, know); onSaved(); }
    catch (e) { showAlert('Could not save', errText(e, 'Try again.')); }
    finally { setBusy(''); }
  };
  return (
    <View style={{ gap: 6 }} testID="bd-cod2">
      <Text style={s.label}>Today's COD 2: do you know it?</Text>
      <HelpTip id="sector-tick-know-when-you-could" style={s.muted}>Tick Know when you could explain it to someone. Your Coach signs off Do and Deliver on your COD.</HelpTip>
      {items.map((it) => {
        const known = (it.ladder || 0) >= 1;
        const late = d.behind.some((b) => b.module_id === it.module_id);
        return (
          <View key={`${it.module_id}-${it.part || 0}`} style={[s.hint, { alignItems: 'center' }]}>
            <Ionicons name={known ? 'checkmark-circle' : 'book-outline'} size={16} color={known ? c.green : late ? c.yellow : c.primary} />
            <Text style={[s.ghostText, { flex: 1, color: c.text }]}>{cod2Name(it)}{late ? ' · from an earlier day' : ''}</Text>
            <Pressable onPress={() => tick(it.module_id, !known)} disabled={!!busy || (known && (it.ladder || 0) > 1)}
              style={[s.chip, !known && s.chipOn]} accessibilityRole="button" testID={`bd-cod2-know-${it.module_id}`}>
              {busy === it.module_id ? <ActivityIndicator size="small" color={known ? c.primary : c.onPrimary} />
                : <Text style={[s.chipText, !known && { color: c.onPrimary }]}>{known ? ((it.ladder || 0) > 1 ? 'Signed off' : 'Undo') : 'I know it'}</Text>}
            </Pressable>
          </View>
        );
      })}
    </View>
  );
}

/** At the breakdown: was today's COD item seen in the field? Asked as a
 *  straight question with Yes / Not today (the Owner, 19 Dec 2026), so it
 *  gets answered rather than skipped. Not today is only remembered on this
 *  phone; Yes records it and counts on their COD. */
function CodObserved({ p, date, canMark, onSaved, s, c }: any) {
  const [busy, setBusy] = useState(false);
  const skipKey = `loris.codSkip.${p.user_id}.${date}`;
  const [skipped, setSkipped] = useState(() => { try { return typeof localStorage !== 'undefined' && localStorage.getItem(skipKey) === '1'; } catch { return false; } });
  const pick: CodItem | null = p.cod?.pick || null;
  if (!pick) return null;
  const seen = p.cod?.observed;
  const first = String(p.user_name || '').split(' ')[0] || 'them';
  const mark = async (done: boolean) => {
    setBusy(true);
    try { await apiService.markCodObserved(p.user_id, date, done); onSaved(); }
    catch (e) { showAlert('Could not save', errText(e, 'Try again.')); }
    finally { setBusy(false); }
  };
  const notToday = (v: boolean) => {
    setSkipped(v);
    try { if (v) localStorage.setItem(skipKey, '1'); else localStorage.removeItem(skipKey); } catch { /* private mode */ }
  };
  const answered = !!seen || skipped;
  return (
    <View style={[s.hint, { alignItems: 'flex-start', borderWidth: answered ? 0 : 1, borderColor: c.primary }]} testID="bd-cod-question">
      <Ionicons name={seen ? 'checkmark-circle' : 'school-outline'} size={18} color={seen ? c.green : c.primary} />
      <View style={{ flex: 1, gap: 6 }}>
        <Text style={[s.ghostText, { color: c.text }]}>
          {seen ? `${first} was seen doing their COD: ${pick.topic}` : skipped ? `COD not seen today: ${pick.topic}` : `Did you see ${first} do their COD today? ${pick.topic}`}
        </Text>
        {seen ? <Text style={s.muted}>Marked by {seen.by_name} · {shortDate(seen.date)}</Text>
          : !canMark ? <Text style={s.muted}>The sector leader or a Coach answers this.</Text> : null}
        {!seen && canMark && !skipped && (
          <HelpTip id="bd-cod-question-why" style={s.muted}>Yes counts on their COD screen ("seen doing it"), so they know the work showed on the doors. Only say yes if you actually saw it.</HelpTip>
        )}
        {canMark && (
          <View style={{ flexDirection: 'row', gap: 8 }}>
            {seen || skipped ? (
              <Pressable onPress={() => (seen ? mark(false) : notToday(false))} disabled={busy} style={s.chip} accessibilityRole="button" testID="bd-cod-undo">
                {busy ? <ActivityIndicator size="small" color={c.primary} /> : <Text style={s.chipText}>Change</Text>}
              </Pressable>
            ) : (
              <>
                <Pressable onPress={() => mark(true)} disabled={busy} style={[s.chip, s.chipOn]} accessibilityRole="button" testID="bd-cod-observed">
                  {busy ? <ActivityIndicator size="small" color={c.onPrimary} /> : <Text style={[s.chipText, { color: c.onPrimary }]}>Yes, saw it</Text>}
                </Pressable>
                <Pressable onPress={() => notToday(true)} disabled={busy} style={s.chip} accessibilityRole="button" testID="bd-cod-not-today">
                  <Text style={s.chipText}>Not today</Text>
                </Pressable>
              </>
            )}
          </View>
        )}
      </View>
    </View>
  );
}

// Biggest gap (the Owner, 30 Oct 2026): each step's rate against the Law of
// Averages (120 doors · 70 spoken · 25 pitched · 15 closed · 4 sign-ups), plus
// "Low volume" when they simply didn't talk to enough people. A score under 1
// is behind; the lowest is suggested.
const LOA_DAY = { doors: 120, spoken: 70, pitched: 25, closed: 15, signups: 4 };
const GAP_KNOW: Record<string, string> = { volume: 'doors', doors_spoken: 'spoken', spoken_pitched: 'pitched', pitched_closed: 'closes', closed_signup: 'closes',
  num_doors: 'doors', num_spoken: 'spoken', num_pitched: 'pitched', num_closed: 'closes' };
// Number gaps (the Owner, 11 Dec 2026): not a ratio, just too few of a step.
// They pick their own aim, which fills tomorrow's KPI.
const NUM_GAPS: Array<{ key: string; label: string; field: 'doors' | 'spoken' | 'pitched' | 'closed' | 'signups'; aim: number; unit: string }> = [
  { key: 'num_doors', label: 'Doors', field: 'doors', aim: 120, unit: 'doors' },
  { key: 'num_spoken', label: 'Spoken to', field: 'spoken', aim: 70, unit: 'spoken to' },
  { key: 'num_pitched', label: 'Pitched', field: 'pitched', aim: 25, unit: 'pitched' },
  { key: 'num_closed', label: 'Closed', field: 'closed', aim: 15, unit: 'closed' },
  { key: 'num_signups', label: 'Sign-ups', field: 'signups', aim: 4, unit: 'sign-ups' },
];
const isNumGap = (k: string) => k.startsWith('num_');
type Gap = { key: string; label: string; detail: string; score: number | null; kind?: 'ratio' | 'number' };
function gapsFor(v: Record<string, string>, signups: number | null): Gap[] {
  const n = (k: string) => (v[k] === '' || v[k] == null ? null : Number(v[k]));
  const d = n('doors'), sp = n('spoken'), pi = n('pitched'), cl = n('closed');
  const pct = (a: number) => `${Math.round(a * 100)}%`;
  const step = (key: string, label: string, top: number | null, bot: number | null, aim: number, unit: string): Gap => {
    if (top == null || bot == null || !bot) return { key, label, detail: label, score: null };
    const r = top / bot;
    const short = Math.max(0, Math.round(aim * bot - top));
    return { key, label, score: r / aim, detail: `${label} ${pct(r)} (aim ${pct(aim)})${short ? ` · ${short} ${unit} short` : ''}` };
  };
  const vol: Gap = d == null
    ? { key: 'volume', label: 'Low volume', detail: 'Low volume', score: null }
    : { key: 'volume', label: 'Low volume', score: Math.min(d / LOA_DAY.doors, sp != null ? sp / LOA_DAY.spoken : 1),
        detail: `Doors ${d} (aim ${LOA_DAY.doors})${sp != null ? ` · spoken ${sp} (aim ${LOA_DAY.spoken})` : ''}` };
  const numbers: Gap[] = NUM_GAPS.map((g) => {
    const v = g.field === 'signups' ? signups : n(g.field);
    return { key: g.key, label: g.label, kind: 'number',
      score: v == null || g.field === 'signups' || g.field === 'closed' ? null : v / g.aim,  // outcomes are never suggested
      detail: v == null ? g.label : `${v} ${g.unit} today (aim ${g.aim})` };
  });
  return [
    ...numbers,
    step('doors_spoken', 'Doors → spoken', sp, d, LOA_DAY.spoken / LOA_DAY.doors, 'spoken'),
    step('spoken_pitched', 'Spoken → pitched', pi, sp, LOA_DAY.pitched / LOA_DAY.spoken, 'pitches'),
    step('pitched_closed', 'Pitched → closed', cl, pi, LOA_DAY.closed / LOA_DAY.pitched, 'closes'),
    step('closed_signup', 'Closed → sign-up', signups, cl, LOA_DAY.signups / LOA_DAY.closed, 'sign-ups'),
  ].map((g) => (g.kind ? g : { ...g, kind: 'ratio' as const }));
}

function BreakdownCard({ p, date, opts, canMarkCod, open, onToggle, onSaved, s, c }: any) {
  const cur: Partial<Breakdown> = p.breakdown || {};
  const pre = p.prefill || {};
  type K = 'doors' | 'spoken' | 'pitched' | 'closed' | 'hit' | 'silver' | 'gold' | 'round';
  // Sign-ups: Bells wins when it has them (the Owner, 12 Nov 2026), so a day
  // fixed on Bells shows here too.
  const fromBells = pre.silver != null || pre.gold != null;
  const SIGNUP_KEYS: K[] = ['hit', 'silver', 'gold', 'round'];
  const init = (k: K) => (fromBells && SIGNUP_KEYS.includes(k) && pre[k] != null ? String(pre[k])
    : cur[k] != null ? String(cur[k]) : pre[k] != null ? String(pre[k]) : '');
  const fresh = () => ({ doors: init('doors'), spoken: init('spoken'), pitched: init('pitched'), closed: init('closed'), hit: init('hit'),
    silver: init('silver'), gold: init('gold'), round: init('round') });
  const [vals, setVals] = useState(fresh);
  const [goal, setGoal] = useState(cur.goal != null ? String(cur.goal) : p.setup?.goal != null ? String(p.setup.goal) : '');
  const [note, setNote] = useState(cur.note || '');
  const [proud, setProud] = useState(cur.proud || '');
  const [change, setChange] = useState(cur.change || '');
  const [proud2, setProud2] = useState(cur.proud2 || '');
  const [proud3, setProud3] = useState(cur.proud3 || '');
  const [extraProud, setExtraProud] = useState((cur.proud3 ? 2 : cur.proud2 ? 1 : 0));
  // Full look trial: the gap is picked for them (tap Change), the extra questions fold away.
  const [gapOpen, setGapOpen] = useState(!NEW_LOOK);
  const [moreQ, setMoreQ] = useState(!NEW_LOOK || !!(cur.why || cur.primetime));
  const [gap, setGap] = useState<string>(cur.gap || '');
  const [gapTarget, setGapTarget] = useState(cur.gap_target != null ? String(cur.gap_target) : '');
  const [why, setWhy] = useState(cur.why || '');
  const [pt, setPt] = useState(cur.primetime || '');
  // Shadow day: what they noticed and their tally (the Owner, 22 Nov 2026).
  const [noticed, setNoticed] = useState(cur.noticed || '');
  const [tally, setTally] = useState(cur.watch_tally != null ? String(cur.watch_tally) : '');
  const [know, setKnow] = useState<string>(cur.know_metric || '');
  const [knowTarget, setKnowTarget] = useState(cur.know_target != null ? String(cur.know_target) : '');
  const metrics: Array<{ key: string; label: string; loa: number | null }> = opts?.kpi_metrics || [];
  const ratios: RatioKpi[] = opts?.ratio_kpis || [];
  const [gapRatio, setGapRatio] = useState(cur.know_ratio != null ? ratioFmt(cur.know_ratio) : '');
  const [codNote, setCodNote] = useState(cur.cod_note || '');
  const [busy, setBusy] = useState(false);
  useEffect(() => { if (!p.breakdown) setVals(fresh()); }, [p.prefill]); // eslint-disable-line react-hooks/exhaustive-deps
  // Sign-ups are Silver + Gold once either is typed.
  const split = vals.silver !== '' || vals.gold !== '';
  const signups = split ? (num(vals.silver) || 0) + (num(vals.gold) || 0) : num(vals.hit);

  const gaps = gapsFor(vals, signups).filter((g) => g.key !== 'volume' || cur.gap === 'volume');
  // The AI picks the linchpin (ratio or number) once the four numbers are in;
  // until it answers, or if it can't, the furthest off against good.
  const ready = (['doors', 'spoken', 'pitched', 'closed'] as const).every((k) => vals[k] !== '');
  const [aiKey, setAiKey] = useState('');
  useEffect(() => {
    if (!open || !ready || cur.gap) return;
    const t = setTimeout(() => setAiKey([vals.doors, vals.spoken, vals.pitched, vals.closed, signups ?? ''].join('/')), 1200);
    return () => clearTimeout(t);
  }, [open, ready, vals.doors, vals.spoken, vals.pitched, vals.closed, signups]); // eslint-disable-line react-hooks/exhaustive-deps
  const aiQ = useQuery({
    queryKey: ['bd-gap', p.user_id, date, aiKey],
    enabled: !!aiKey,
    retry: false,
    staleTime: Infinity,
    queryFn: async () => (await api.post('/ai/breakdown-gap', { user_id: p.user_id, date, doors: vals.doors, spoken: vals.spoken,
      pitched: vals.pitched, closed: vals.closed, signups: signups ?? '' })).data as { gap: string; kind: 'ratio' | 'number'; why: string; aim: number | null },
  });
  const ai = aiQ.data && gaps.some((g) => g.key === aiQ.data!.gap) ? aiQ.data : null;
  const suggested = gaps.filter((g) => g.score != null).sort((a, b) => (a.score as number) - (b.score as number))[0];
  const gapNow = gap || ai?.gap || (suggested && (suggested.score as number) < 1 ? suggested.key : '');
  const gapInfo = gaps.find((g) => g.key === gapNow);
  const numGap = NUM_GAPS.find((g) => g.key === gapNow);
  // A number gap's aim: theirs, else the AI's, else the Law of Averages.
  const aimNow = gapTarget !== '' ? gapTarget : ai?.gap === gapNow && ai.aim != null ? String(ai.aim) : numGap ? String(numGap.aim) : '';
  // With nothing chosen yet, "How I'll know" starts from the suggested gap
  // (a number gap's own aim when it's a number).
  const [knowTouched, setKnowTouched] = useState(!!cur.know_metric);
  useEffect(() => {
    if (knowTouched || !gapNow) return;
    const m = GAP_KNOW[gapNow];
    if (!m) return;
    setKnow(m);
    const loa = metrics.find((x) => x.key === m)?.loa;
    setKnowTarget(isNumGap(gapNow) && aimNow ? aimNow : loa ? String(loa) : '');
  }, [gapNow, aimNow]); // eslint-disable-line react-hooks/exhaustive-deps
  // "How I'll know" follows the gap until they choose one themselves.
  const pickGap = (k: string) => { setGap(k); setGapTarget(''); setGapRatio(''); };
  // A ratio gap's aim, "1 in X": theirs, else the Law of Averages (the Owner, 17 Dec 2026).
  const ratioGap = ratios.find((r) => r.key === gapNow);
  const ratioAim = gapRatio !== '' ? gapRatio : ratioGap ? ratioFmt(ratioGap.loa) : '';
  const nowVals: Record<string, number | null> = { doors: num(vals.doors), spoken: num(vals.spoken), pitched: num(vals.pitched), closed: num(vals.closed), hit: signups };
  const ratioNow = ratioGap ? ratioActual(ratioGap, nowVals) : null;
  const knowIsNum = metrics.some((m) => m.key === know);
  const numsHint = numbersHint({ ...nowVals, round: num(vals.round) } as any);

  const nums = p.breakdown ? [cur.doors, cur.spoken, cur.pitched, cur.closed].map((v) => (v == null ? '-' : v)).join('/') : '';
  const tiers = p.breakdown && (cur.silver != null || cur.gold != null) ? ` (🥈${cur.silver ?? 0} 🥇${cur.gold ?? 0} ⭕️${cur.round ?? 0})` : '';
  const summary = p.breakdown ? `${nums} · goal ${cur.goal ?? '-'} hit ${cur.hit ?? '-'}${tiers}` : (pre.doors != null ? `Field IQ: ${[pre.doors, pre.spoken, pre.pitched, pre.closed].join('/')} · ${pre.hit ?? 0} sign-ups` : 'Not done');

  const save = async () => {
    setBusy(true);
    try {
      await apiService.saveSectorDay(p.user_id, date, { breakdown: {
        doors: num(vals.doors), spoken: num(vals.spoken), pitched: num(vals.pitched), closed: num(vals.closed),
        hit: signups, silver: num(vals.silver), gold: num(vals.gold), round: num(vals.round), goal: num(goal), note, proud, change, cod_note: codNote,
        proud2: extraProud >= 1 ? proud2 : '', proud3: extraProud >= 2 ? proud3 : '',
        gap: gapNow, gap_target: numGap ? num(aimNow) : null, why, primetime: pt, know_metric: ratioGap ? ratioGap.key : knowIsNum ? know : null,
        know_target: !ratioGap && knowIsNum ? num(knowTarget) : null, know_ratio: ratioGap ? ratioNum(ratioAim) : null,
        noticed: p.shadow ? noticed : '', watch_tally: p.shadow ? num(tally) : null } });
      if (NEW_LOOK) {
        // End on a win (the Owner, 23 Dec 2026): the day finishes on a moment.
        const n = signups ?? 0; const g = num(goal);
        const hitGoal = g != null && g > 0 && n >= g;
        showWin(p.shadow ? 'Shadow day done' : 'Day done', p.shadow ? 'Thanks for watching and learning.' : `${n} sign-up${n === 1 ? '' : 's'}${hitGoal ? ', goal hit' : n >= 4 ? ', aim hit' : ''}. Tomorrow is a new day.`, { burst: !p.shadow && (n >= 4 || hitGoal) });
      } else toast.success('Saved');
      onSaved(); onToggle();
    } catch (e) { showAlert('Could not save', errText(e, 'Try again.')); }
    finally { setBusy(false); }
  };

  return (
    <View style={s.card}>
      <Pressable onPress={onToggle} style={s.cardHead} accessibilityRole="button">
        <View style={{ flex: 1 }}>
          <Text style={s.name}>{p.user_name}</Text>
          <Text style={s.muted} numberOfLines={1}>{summary}</Text>
        </View>
        <Ionicons name={open ? 'chevron-up' : 'chevron-down'} size={18} color={c.textMuted} />
      </Pressable>
      {open && (
        <View style={{ gap: 10 }}>
          <CodFocusBanner p={p} s={s} c={c} />
          <CodObserved p={p} date={date} canMark={canMarkCod} onSaved={onSaved} s={s} c={c} />
          <KpiCheck setup={p.setup} ratios={ratios} metrics={metrics} v={nowVals} s={s} c={c} />
          {!!p.cod_prompt && !!p.week_focus && (
            <>
              <Text style={s.label}>How did your COD focus go today?</Text>
              <TextInput value={codNote} onChangeText={setCodNote} placeholder={`What you did on ${p.week_focus.topic} today`}
                placeholderTextColor={c.textMuted} style={s.input} maxLength={160} testID="bd-cod-note" />
            </>
          )}
          <Cod2Know p={p} onSaved={onSaved} s={s} c={c} />
          <HelpTip id="sector-ask-each-question-and-type" style={s.muted}>Ask each question and type their answer, so they do the talking. Vague answer? Ask "Like what?" until it's specific.</HelpTip>
          {!!p.shadow && (
            <>
              <Text style={s.label}>Shadow day: what did you notice? And what else?</Text>
              {!!p.setup?.watching && <Text style={s.muted}>They were watching: {p.setup.watching}</Text>}
              <TextInput value={noticed} onChangeText={setNoticed} placeholder="What they noticed today" placeholderTextColor={c.textMuted}
                style={s.input} maxLength={160} testID="bd-noticed" />
              <View style={s.numBox}>
                <Text style={s.tiny}>Tally</Text>
                <TextInput value={tally} onChangeText={setTally} keyboardType="number-pad" style={[s.input, s.numInput]} testID="bd-tally" />
              </View>
            </>
          )}
          <View style={s.numRow}>
            {(['doors', 'spoken', 'pitched', 'closed'] as const).map((k) => (
              <View key={k} style={s.numBox}>
                <Text style={s.tiny}>{k[0].toUpperCase() + k.slice(1)}</Text>
                <TextInput value={vals[k]} onChangeText={(v) => setVals({ ...vals, [k]: v })} keyboardType="number-pad" style={[s.input, s.numInput]} />
              </View>
            ))}
          </View>
          <TextInput value={note} onChangeText={setNote} placeholder="Note, e.g. phone died" placeholderTextColor={c.textMuted} style={s.input} />
          <View style={s.numRow}>
            <View style={s.numBox}>
              <Text style={s.tiny}>Goal</Text>
              <TextInput value={goal} onChangeText={setGoal} keyboardType="number-pad" style={[s.input, s.numInput]} />
            </View>
            {([['silver', '🥈 Silver'], ['gold', '🥇 Gold'], ['round', '⭕️ Round']] as const).map(([k, label]) => (
              <View key={k} style={s.numBox}>
                <Text style={s.tiny}>{label}</Text>
                <TextInput value={vals[k]} onChangeText={(v) => setVals({ ...vals, [k]: v })} keyboardType="number-pad" style={[s.input, s.numInput]}
                  accessibilityLabel={label} testID={`bd-${k}`} />
              </View>
            ))}
          </View>
          {!!numsHint && (
            <View style={s.hintBox} accessibilityRole="alert" testID="bd-numbers-hint">
              <Ionicons name="information-circle-outline" size={17} color={c.yellow} />
              <Text style={s.hintText}>{numsHint}</Text>
            </View>
          )}
          <Text style={s.muted}>
            {split ? `Hit ${signups ?? 0} (Silver + Gold). ` : ''}Copy your numbers from Field IQ: Silver £5–£9.99, Gold £10+, and how many took The Round.
          </Text>
          <Text style={s.label}>Proud of: what went well? What exactly did you do?</Text>
          <Chips items={opts?.proud || []} value={proud} onPick={setProud} s={s} c={c} />
          <TextInput value={proud} onChangeText={setProud} placeholder="e.g. used the street's sign-ups on the rehash and got two" placeholderTextColor={c.textMuted} style={s.input} testID="bd-proud" />
          {extraProud >= 1 && <TextInput value={proud2} onChangeText={setProud2} placeholder="Another positive" placeholderTextColor={c.textMuted} style={s.input} testID="bd-proud2" />}
          {extraProud >= 2 && <TextInput value={proud3} onChangeText={setProud3} placeholder="And another" placeholderTextColor={c.textMuted} style={s.input} testID="bd-proud3" />}
          {extraProud < 2 && (
            <Pressable onPress={() => setExtraProud(extraProud + 1)} style={[s.ghost, { alignSelf: 'flex-start' }]} accessibilityRole="button" testID="bd-proud-add">
              <Ionicons name="add" size={14} color={c.primary} />
              <Text style={s.ghostText}>Add a positive</Text>
            </Pressable>
          )}

          <Text style={s.label}>Biggest gap: looking at your numbers, where's the gap? And what else?</Text>
          {!!gapInfo && (
            <View style={s.gapCard} testID="bd-gap-pick">
              <Text style={s.gapKind}>{numGap ? 'A NUMBER PROBLEM' : 'A RATIO PROBLEM'}{!gap ? (ai?.gap === gapNow ? ' · picked by the AI' : ' · suggested from the numbers') : ''}</Text>
              <Text style={s.gapTitle}>{numGap ? `Not enough ${numGap.unit}` : gapInfo.label}</Text>
              <Text style={s.muted}>{gapInfo.detail}</Text>
              {!gap && ai?.gap === gapNow && !!ai.why && <Text style={[s.muted, { color: c.text }]}>{ai.why}</Text>}
            </View>
          )}
          {aiQ.isFetching && !gap && <Text style={s.muted}>The AI is finding the biggest gap…</Text>}
          {NEW_LOOK && (
            <Pressable onPress={() => setGapOpen(!gapOpen)} style={{ alignSelf: 'flex-start' }} accessibilityRole="button" testID="bd-gap-change">
              <Text style={[s.ghostText, { fontSize: 15 }]}>{gapOpen ? 'Done' : 'Change the gap'}</Text>
            </Pressable>
          )}
          <Collapse open={gapOpen}>
          <View style={{ gap: 8 }}>
          <Text style={s.tiny}>RATIOS</Text>
          <View style={s.chips}>
            {gaps.filter((g) => g.kind !== 'number').map((g) => (
              <Pressable key={g.key} onPress={() => pickGap(g.key)} style={[s.chip, gapNow === g.key && s.chipOn]} accessibilityRole="button" testID={`bd-gap-${g.key}`}>
                <Text style={[s.chipText, gapNow === g.key && { color: c.onPrimary }]}>{g.label}</Text>
              </Pressable>
            ))}
          </View>
          <Text style={s.tiny}>NUMBERS</Text>
          <View style={s.chips}>
            {gaps.filter((g) => g.kind === 'number').map((g) => (
              <Pressable key={g.key} onPress={() => pickGap(g.key)} style={[s.chip, gapNow === g.key && s.chipOn]} accessibilityRole="button" testID={`bd-gap-${g.key}`}>
                <Text style={[s.chipText, gapNow === g.key && { color: c.onPrimary }]}>{g.label}</Text>
              </Pressable>
            ))}
          </View>
          </View>
          </Collapse>
          {!!numGap && (
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
              <Text style={s.gapLine}>Aim for</Text>
              <TextInput value={aimNow} onChangeText={setGapTarget} keyboardType="number-pad" style={[s.input, s.numInput, { width: 80 }]}
                accessibilityLabel={`Aim for ${numGap.unit}`} testID="bd-gap-target" />
              <Text style={s.gapLine}>{numGap.unit} tomorrow</Text>
            </View>
          )}
          {!!ratioGap && (
            <View style={{ gap: 4 }} testID="bd-gap-ratio">
              <Text style={s.gapLine}>{ratioNow ? `Today: ${ratioNow.text}` : ''}</Text>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                <Text style={s.gapLine}>Aim for 1 {ratioGap.top_word} in every</Text>
                <TextInput value={ratioAim} onChangeText={setGapRatio} keyboardType="decimal-pad" style={[s.input, s.numInput, { width: 70 }]}
                  accessibilityLabel={`Aim: 1 ${ratioGap.top_word} in every how many ${ratioGap.bottom_word}`} testID="bd-gap-ratio-aim" />
                <Text style={s.gapLine}>{ratioGap.bottom_word} tomorrow{ratioNum(ratioAim) ? ` (${Math.round(100 / ratioNum(ratioAim)!)}%)` : ''}</Text>
              </View>
            </View>
          )}
          <Text style={s.label}>What will you do differently in the first hour tomorrow?</Text>
          <Chips items={opts?.change || []} value={change} onPick={setChange} s={s} c={c} />
          <TextInput value={change} onChangeText={setChange} placeholder="An action, e.g. close on every pitch" placeholderTextColor={c.textMuted} style={s.input} />
          {NEW_LOOK && (
            <Pressable onPress={() => setMoreQ(!moreQ)} style={{ alignSelf: 'flex-start' }} accessibilityRole="button" testID="bd-more-q">
              <Text style={[s.ghostText, { fontSize: 15 }]}>{moreQ ? 'Fewer questions' : 'More: what got in the way, Primetime'}</Text>
            </Pressable>
          )}
          <Collapse open={moreQ}>
          <View style={{ gap: 8 }}>
          <Text style={s.label}>What got in the way?</Text>
          <TextInput value={why} onChangeText={setWhy} placeholder="e.g. kept stopping after the short story" placeholderTextColor={c.textMuted} style={s.input} testID="bd-why" />
          <Text style={s.label}>Primetime: what's the one skill that would close that gap?</Text>
          <TextInput value={pt} onChangeText={setPt} placeholder="What you'll work on in Primetime" placeholderTextColor={c.textMuted} style={s.input} testID="bd-primetime" />
          </View>
          </Collapse>
          {!!ratioGap && (
            <>
              <Text style={s.label}>What will I see on your numbers tomorrow? (tomorrow's KPI)</Text>
              <Text style={s.muted}>{ratioNum(ratioAim) ? ratioText(ratioGap, ratioNum(ratioAim)!) : 'Your ratio aim above'}. It goes into tomorrow's set-up.</Text>
            </>
          )}
          {!ratioGap && <>
          <Text style={s.label}>What will I see on your numbers tomorrow? (tomorrow's KPI)</Text>
          <View style={s.chips}>
            {metrics.map((m) => (
              <Pressable key={m.key} onPress={() => { setKnowTouched(true); setKnow(know === m.key ? '' : m.key); if (know !== m.key) setKnowTarget(m.loa ? String(m.loa) : ''); }}
                style={[s.chip, know === m.key && s.chipOn]} accessibilityRole="button" testID={`bd-know-${m.key}`}>
                <Text style={[s.chipText, know === m.key && { color: c.onPrimary }]}>{m.label}</Text>
              </Pressable>
            ))}
          </View>
          {knowIsNum && <TextInput value={knowTarget} onChangeText={(v) => { setKnowTouched(true); setKnowTarget(v); }} keyboardType="number-pad" placeholder="Target" placeholderTextColor={c.textMuted} style={[s.input, s.small]} testID="bd-know-target" />}
          </>}
          <Pressable onPress={save} disabled={busy} style={[s.btn, s.stickySave]} accessibilityRole="button">
            {busy ? <ActivityIndicator size="small" color={c.onPrimary} /> : <Ionicons name="checkmark" size={16} color={c.onPrimary} />}
            <Text style={s.btnText}>Save breakdown</Text>
          </Pressable>
        </View>
      )}
    </View>
  );
}

const styles = (c: any) => StyleSheet.create({
  page: { flex: 1, backgroundColor: c.page },
  scroll: { padding: 16, gap: 10, width: '100%', maxWidth: 680, alignSelf: 'center' },
  tabs: { flexDirection: 'row', gap: 8 },
  tab: { flex: 1, alignItems: 'center', paddingVertical: 10, borderRadius: 12, borderWidth: 1, borderColor: c.border, backgroundColor: c.surface },
  tabOn: { backgroundColor: c.primary, borderColor: c.primary },
  tabText: { fontFamily: fonts.bodyBold, fontSize: 14, color: c.text },
  dateRow: { flexDirection: 'row', alignItems: 'center', gap: 10, justifyContent: 'center' },
  dateText: { fontFamily: fonts.bodySemibold, fontSize: 15, color: c.text },
  iconBtn: { width: 34, height: 34, borderRadius: 18, borderWidth: 1, borderColor: c.border, alignItems: 'center', justifyContent: 'center' },
  muted: { fontFamily: fonts.body, fontSize: 13, lineHeight: 18, color: c.textMuted },
  card: { backgroundColor: c.background, borderRadius: 14, borderWidth: 1, borderColor: c.border, padding: 14, gap: 10 },
  cardHead: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  name: { fontFamily: fonts.bodyBold, fontSize: 15, color: c.text },
  h: { fontFamily: fonts.bodyBold, fontSize: 15, color: c.text },
  label: { fontFamily: NEW_LOOK ? fonts.displayBlack : fonts.bodySemibold, fontSize: NEW_LOOK ? 17 : 14, color: c.text },
  tiny: { fontFamily: fonts.body, fontSize: 12, color: c.textMuted },
  input: { borderWidth: 1, borderColor: c.border, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 10, fontFamily: fonts.body, fontSize: 15, color: c.text, backgroundColor: c.surface },
  small: { width: 110 },
  gapLine: { fontFamily: fonts.body, fontSize: 14, color: c.text },
  gapCard: { borderWidth: 1, borderColor: c.border, borderLeftWidth: 4, borderLeftColor: c.primary, borderRadius: 10, padding: 10, gap: 4 },
  gapKind: { fontFamily: fonts.bodySemibold, fontSize: 11, letterSpacing: 0.8, color: c.primary },
  gapTitle: { fontFamily: fonts.bodySemibold, fontSize: 16, color: c.text },
  numRow: { flexDirection: 'row', gap: 8, flexWrap: 'wrap' },
  numBox: NEW_LOOK ? { gap: 4, flexBasis: '46%', flexGrow: 1 } : { gap: 4, width: 72 },
  // One main button, same spot (the Owner, 19 Dec 2026): Save stays in reach at the bottom while you scroll the form.
  stickySave: Platform.OS === 'web' ? ({ position: 'sticky', bottom: 12, zIndex: 5, shadowColor: '#000', shadowOpacity: 0.12, shadowRadius: 12, shadowOffset: { width: 0, height: 4 } } as any) : {},
  hintBox: { flexDirection: 'row', gap: 8, alignItems: 'flex-start', backgroundColor: c.yellowBg, borderRadius: 10, padding: 10 },
  hintText: { flex: 1, fontFamily: fonts.body, fontSize: 14, lineHeight: 20, color: c.text },
  numInput: NEW_LOOK ? { textAlign: 'left', paddingHorizontal: 14, fontFamily: fonts.displayBlack, fontSize: 26, borderRadius: 18 } : { textAlign: 'center', paddingHorizontal: 6 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  chip: { paddingHorizontal: 10, paddingVertical: 6, borderRadius: 999, borderWidth: 1, borderColor: c.border, backgroundColor: c.surface },
  chipOn: { backgroundColor: c.primary, borderColor: c.primary },
  chipHi: { borderColor: c.primary },
  chipText: { fontFamily: fonts.bodySemibold, fontSize: 13, color: c.text },
  hint: { flexDirection: 'row', alignItems: 'center', gap: 6, padding: 10, borderRadius: 10, borderWidth: 1, borderColor: c.primary, backgroundColor: c.surface },
  row: { flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' },
  btn: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 14, paddingVertical: 10, borderRadius: 12, backgroundColor: c.primary, alignSelf: 'flex-start' },
  btnText: { fontFamily: fonts.bodyBold, fontSize: 14, color: c.onPrimary },
  ghost: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 12, paddingVertical: 10, borderRadius: 12, borderWidth: 1, borderColor: c.border },
  ghostText: { fontFamily: fonts.bodySemibold, fontSize: 13, color: c.primary },
  preview: { fontFamily: fonts.body, fontSize: 14, lineHeight: 20, color: c.text },
});
