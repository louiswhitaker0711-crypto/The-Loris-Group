/**
 * Coaching today — top of a Coach's Home, all day (the Owner's call, 22 Oct 2026;
 * the guide, 29 Oct 2026).
 *
 * For each new start (Days 1-8) in your bunny hop today (or your sector if
 * you're not in a hop): who, which day, and what to teach today (Behind first,
 * then today's new topics, and what changed since yesterday), with one
 * button into today's guide (app/coaching-guide.tsx). The guide holds what to
 * teach: only today's new topics in full, what carries on from yesterday, and
 * anything Behind or Ahead. Same for every Coach, new or experienced.
 * Hidden when you're not with a new start. (GET /coaching/today)
 */
import { ListRow, TINTS } from '../ui/IOSList';
import React, { useMemo, useState } from 'react';
import { View, Text, StyleSheet, Pressable } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useRouter } from 'expo-router';
import { useColors, fonts } from '../../theme/ThemeContext';
import { api, Cod2Person } from '../../api/client';
import { toast } from '../../utils/toast';
import { inFieldHours, fieldStarted, ukNow } from '../../utils/fieldTime';
import AiFocusSuggest from '../ai/AiFocusSuggest';
import { todayISO } from '../../utils/calendarDates';

export type CoachItem = { id: string; topic: string; category: string; confidence_expected: string; taught: boolean;
  what_good_looks_like?: string | null; expected_outcome?: string | null;
  status?: 'new' | 'keep'; changed_from?: string | null; ahead?: boolean };
export type CoachPerson = { hire_id: string; name: string; day_number: number; day_label: string; objective: string;
  assessment_id: string | null; done: boolean; can_grade: boolean;
  /** An Academy day from an earlier date that wasn't graded: grade it now. */
  day_over?: boolean; checklist: CoachItem[];
  behind?: { topic: string; grade: string; expected?: string | null; day?: number }[];
  /** From field day 2 (Day 4): their breakeven, or null when not worked out yet. */
  trainee_user_id?: string; breakeven_due?: boolean; breakeven?: number | null;
  /** The sector-break check-in (the Owner, 19 Dec 2026). */
  checkin?: { how: string; focus?: string; by_name?: string; at?: string } | null };

// The Manual's aim for a topic, coloured as the Manual colours it, with one
// line on what the Coach does (the Owner, 29 Oct 2026).
export function aimOf(conf: string | undefined | null, c: any) {
  const k = String(conf || '').trim().toLowerCase();
  if (k === 'understand' || k === 'know') return { label: 'Understand', bg: `${c.info}22`, fg: c.info, todo: 'Explain it and check they get it' };
  if (k === 'assisted' || k === 'do') return { label: 'Assisted', bg: c.yellowBg, fg: c.yellow, todo: 'Do it with them: you show, they try, you step in' };
  if (k === 'independent' || k === 'deliver') return { label: 'Independent', bg: c.greenBg, fg: c.green, todo: 'They do it on their own: watch and give one tip' };
  return conf ? { label: String(conf), bg: c.surface, fg: c.textMuted, todo: '' } : null;
}

// One sentence of detail under a topic, shown in full (the Owner, 29 Oct 2026):
// what exactly they should know, from the Manual (By the end of the day, else What good looks like).
export function detailOf(it: { expected_outcome?: string | null; what_good_looks_like?: string | null }): string {
  const raw = String(it.expected_outcome || it.what_good_looks_like || '').replace(/\s+/g, ' ').trim();
  if (!raw) return '';
  const first = raw.split(/(?<=[.!?])\s/)[0];
  return first;
}

export const firstName = (n: string) => (n || '').trim().split(/\s+/)[0] || n;

export function useCoachingToday() {
  return useQuery({
    queryKey: ['coaching-today'],
    queryFn: async () => (await api.get('/coaching/today')).data as { date: string; people: CoachPerson[];
      /** Today's COD 2: the Coach's team in the morning, their bunny hop in the field (the Owner, 23 Nov 2026). */
      cod2?: { mode: 'team' | 'hop' | null; people: Cod2Person[] } },
    refetchInterval: 5 * 60 * 1000,
    retry: false,
  });
}

/** BA Academy Days 1-2 are in the office: the day can be graded from 17:30,
 * once product coaching's done (the Owner, 2 Nov 2026; backend grading_time). */
export const isAcademyDay = (p: { day_number: number }) => Number(p.day_number) <= 2;
export function academyGradeOpen(): boolean {
  const { mins } = ukNow();
  return mins >= 17 * 60 + 30;
}
/** A field day can be graded from 19:30 Monday to Friday, when the breakdown
 * starts (the Owner, 2 Dec 2026: not only once the field ends at 20:00), and
 * after the field on a Saturday. Matches core/grading_time.py on the server. */
export const FIELD_GRADE_FROM = { weekday: '19:30', saturday: '17:00' };
export function fieldGradeOpen(): boolean {
  const { day, mins } = ukNow();
  if (day >= 1 && day <= 5 && mins >= 19 * 60 + 30) return true;
  return dayStep() === 3;
}
export function fieldGradeOpensAt(): string {
  return ukNow().day === 6 ? FIELD_GRADE_FROM.saturday : FIELD_GRADE_FROM.weekday;
}
/** Can this person's day be graded now? */
export function gradeOpen(p: { day_number: number; day_over?: boolean }): boolean {
  if (p.day_over) return true;
  return isAcademyDay(p) ? academyGradeOpen() : fieldGradeOpen();
}

/** Where the day is: 0 before the doors, 1 on the doors, 2 sector break, 3 after the field. */
export function dayStep(): number {
  if (fieldStarted() && !inFieldHours()) return 3;
  if (!fieldStarted()) return 0;
  const { day, mins } = ukNow();
  if (day >= 1 && day <= 5 && mins >= 16 * 60 + 30 && mins < 17 * 60) return 2;
  return 1;
}

export default function CoachingTodayCard({ asRow = false }: { asRow?: boolean } = {}) {
  const c = useColors();
  const s = useMemo(() => styles(c), [c]);
  const { data } = useCoachingToday();
  const people = data?.people || [];
  const cod2 = data?.cod2;
  if (!people.length && !cod2?.people?.length) return null;
  if (asRow) {
    // New look: one row per new start and one for the team's COD 2 in Home's
    // "In the field" list; each folds open to the full card, without its box.
    const flat = { ...s, card: { gap: 8, paddingTop: 4 } };
    const cp = cod2?.people || [];
    const behind = cp.reduce((n, x) => n + (x.behind?.length || 0), 0);
    const todayN = cp.reduce((n, x) => n + (x.today?.length || 0), 0);
    const cod2Sub = cp.length === 1
      ? `${firstName(cp[0].name)} · ${cp[0].today?.length ? `${cp[0].today.length} today` : 'no new topic'}${cp[0].behind?.length ? ` · ${cp[0].behind.length} behind` : ''}`
      : `${cp.length} people · ${todayN} today${behind ? ` · ${behind} behind` : ''}`;
    return (
      <>
        {people.map((p) => (
          <ListRow key={p.hire_id} icon="school" tint={TINTS.purple} title={`Coaching ${firstName(p.name)}`}
            sub={`${p.day_label}${p.behind?.length ? ` · ${p.behind.length} behind` : ''}`} value={p.done ? 'Done' : undefined}
            expand={<PersonCard p={p} s={flat} c={c} />} testID={`coach-row-${p.hire_id}`} />
        ))}
        {!!cp.length && (
          <ListRow icon="flag" tint={TINTS.orange} title={cod2?.mode === 'hop' ? 'COD 2 on your hop' : 'Team COD 2 today'} sub={cod2Sub}
            expand={<Cod2Card mode={cod2!.mode} people={cp} s={flat} c={c} />} testID="coach-row-cod2" />
        )}
      </>
    );
  }
  return (
    <>
      {people.map((p) => <PersonCard key={p.hire_id} p={p} s={s} c={c} />)}
      {!!cod2?.people?.length && <Cod2Card mode={cod2.mode} people={cod2.people} s={s} c={c} />}
    </>
  );
}

const cod2Name = (it: { topic: string; part?: number | null }) => (it.part ? `${it.topic} (part ${it.part})` : it.topic);

/** Today's COD 2 for the Stage 2s you look after (the Owner, 23 Nov 2026):
 * your team in the morning, your bunny hop once the field's started. */
function Cod2Card({ mode, people, s, c }: { mode: 'team' | 'hop' | null; people: Cod2Person[]; s: any; c: any }) {
  const router = useRouter();
  return (
    <View style={s.card} testID="coaching-today-cod2">
      <Text style={s.kicker}>{mode === 'hop' ? 'COD 2 on your hop' : 'Your team’s COD 2 today'}</Text>
      <Text style={s.sub}>{mode === 'hop' ? 'What to look for on the doors. They tick Know at the breakdown.' : 'Plan it into Primetime and their set-ups.'}</Text>
      {people.map((p) => (
        <View key={p.user_id} style={s.teach}>
          <View style={{ flex: 1, gap: 2 }}>
            <Text style={s.teachText}>{firstName(p.name)}{p.day ? ` · day ${p.day} of ${p.total}` : ''}</Text>
            {p.today.map((it) => (
              <Pressable key={`${it.module_id}-${it.part || 0}`} onPress={() => router.push(`/module/${it.module_id}` as never)} accessibilityRole="button">
                <Text style={[s.body, (it.ladder || 0) >= 1 && s.teachDone]}>{cod2Name(it)}</Text>
              </Pressable>
            ))}
            {!p.today.length && <Text style={s.sub}>No new topic today</Text>}
            {p.behind.length > 0 && (
              <View style={s.behind}>
                <Text style={s.behindTitle}>Behind</Text>
                <Text style={s.behindItem}>{p.behind.map(cod2Name).join(', ')}</Text>
              </View>
            )}
          </View>
        </View>
      ))}
    </View>
  );
}

// Doors to do on a topic, from its Manual line ("10 of them today", "10 doors").
const doorTarget = (it: CoachItem): number | null => {
  const m = String(it.expected_outcome || it.what_good_looks_like || '').match(/\b(\d{1,2})\s+(?:of them|real doors|doors)\b/i);
  return m ? Number(m[1]) : null;
};
const doorsKey = (id: string) => `loris.doors.${todayISO()}.${id}`;
const readDoors = (id: string) => { try { return Number(window.localStorage.getItem(doorsKey(id)) || 0) || 0; } catch { return 0; } };
const writeDoors = (id: string, n: number) => { try { window.localStorage.setItem(doorsKey(id), String(n)); } catch { /* fine */ } };

const HOW: { key: string; label: string }[] = [
  { key: 'struggling', label: 'Struggling' }, { key: 'getting_there', label: 'Getting there' }, { key: 'nailing_it', label: 'Nailing it' },
];
const howLabel = (k?: string) => HOW.find((h) => h.key === k)?.label || '';

/**
 * One new start, "teach one thing" (the Owner, 19 Dec 2026): folded it shows
 * anything Behind and the one topic you're on now; tap it to teach it (what
 * good looks like, a door counter when the Manual gives a number, Got it moves
 * on). At sector break, two taps on how they're doing. The full list is one tap away.
 */
function PersonCard({ p, s, c }: { p: CoachPerson; s: any; c: any }) {
  const router = useRouter();
  const qc = useQueryClient();
  const fresh = p.checklist.filter((i) => i.status !== 'keep');
  const kept = p.checklist.filter((i) => i.status === 'keep');
  const list = fresh.length ? fresh : kept;
  const taught = list.filter((i) => i.taught).length;
  const now = list.find((i) => !i.taught) || null;
  const nowIdx = now ? list.indexOf(now) : -1;
  const behind = p.behind || [];
  const who = firstName(p.name);
  const [teaching, setTeaching] = useState(false);
  const [all, setAll] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [doors, setDoors] = useState(0);
  React.useEffect(() => { if (now) setDoors(readDoors(now.id)); }, [now?.id]); // eslint-disable-line react-hooks/exhaustive-deps
  const bump = (d: number) => { if (!now) return; const n = Math.max(0, doors + d); setDoors(n); writeDoors(now.id, n); };
  const target = now ? doorTarget(now) : null;
  const atBreak = dayStep() === 2 && !isAcademyDay(p);
  const [how, setHow] = useState<string>(p.checkin?.how || '');
  const [focus, setFocus] = useState<string>(p.checkin?.focus || now?.topic || '');
  const [saving, setSaving] = useState(false);

  const tick = async (it: CoachItem, v = !it.taught) => {
    if (busy) return;
    setBusy(it.id);
    const flip = (val: boolean) => qc.setQueryData(['coaching-today'], (old: any) => old && ({
      ...old, people: old.people.map((x: CoachPerson) => x.hire_id !== p.hire_id ? x : {
        ...x, checklist: x.checklist.map((y) => (y.id === it.id ? { ...y, taught: val } : y)) }) }));
    flip(v);
    try {
      await api.put('/coaching/today/taught', { item_id: it.id, taught: v });
    } catch (e: any) {
      flip(!v);
      toast.error('Couldn\u2019t save that', typeof e?.response?.data?.detail === 'string' ? e.response.data.detail : undefined);
    } finally { setBusy(null); }
  };
  const saveCheckin = async () => {
    if (!how) return;
    setSaving(true);
    try {
      const r = await api.put('/coaching/today/checkin', { hire_id: p.hire_id, how, focus });
      qc.setQueryData(['coaching-today'], (old: any) => old && ({
        ...old, people: old.people.map((x: CoachPerson) => x.hire_id !== p.hire_id ? x : { ...x, checkin: r.data }) }));
      toast.success('Saved for the drive home');
    } catch (e: any) {
      toast.error('Couldn\u2019t save that', typeof e?.response?.data?.detail === 'string' ? e.response.data.detail : undefined);
    } finally { setSaving(false); }
  };
  const nowAim = now ? aimOf(now.confidence_expected, c) : null;

  return (
    <View style={s.card} testID={`home-coaching-${p.hire_id}`}>
      <View style={s.head}>
        <View style={s.badge}><Text style={s.badgeText}>{who.charAt(0).toUpperCase()}</Text></View>
        <View style={{ flex: 1 }}>
          <Text style={s.kicker}>{p.day_over && !p.done ? 'Not graded yet · grade it now' : 'Coaching today'}</Text>
          <Text style={s.title}>{who} · {p.day_label}</Text>
        </View>
      </View>

      {behind.length > 0 && (
        <Pressable onPress={() => router.push(`/coaching-guide?hire=${encodeURIComponent(p.hire_id)}` as never)} style={s.behind} accessibilityRole="button">
          <Text style={s.behindTitle} numberOfLines={2}>{`Behind: ${behind.slice(0, 2).map((b) => b.topic).join(', ')}${behind.length > 2 ? ` +${behind.length - 2}` : ''} · go back over first`}</Text>
        </Pressable>
      )}

      {/* The one topic you're on now; tap to teach it. */}
      {now && !teaching && !p.done && (
        <Pressable onPress={() => setTeaching(true)} style={s.now} accessibilityRole="button" testID={`coaching-now-${p.hire_id}`}>
          <View style={{ flex: 1, gap: 2 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
              <Text style={s.nowTitle}>{`Now: ${now.topic}`}</Text>
              {!!nowAim && <View style={[s.aim, { backgroundColor: nowAim.bg }]}><Text style={[s.aimText, { color: nowAim.fg }]}>{nowAim.label}</Text></View>}
            </View>
            <Text style={s.sub} numberOfLines={2}>{target ? `${target} doors with you there · ${doors} done` : detailOf(now) || nowAim?.todo || ''}</Text>
          </View>
          <Ionicons name="chevron-forward" size={18} color={c.textMuted} />
        </Pressable>
      )}

      {now && teaching && (
        <View style={s.teachBox}>
          <Text style={s.kicker}>{`Topic ${nowIdx + 1} of ${list.length}`}</Text>
          <Text style={s.bigTopic}>{now.topic}</Text>
          {!!nowAim && <View style={[s.aim, { backgroundColor: nowAim.bg, alignSelf: 'flex-start' }]}><Text style={[s.aimText, { color: nowAim.fg }]}>{nowAim.label}</Text></View>}
          {!!detailOf(now) && <>
            <Text style={s.label}>What good looks like</Text>
            <Text style={s.body}>{detailOf(now)}</Text>
          </>}
          {!!nowAim?.todo && <Text style={s.sub}>{nowAim.todo}</Text>}
          {!!target && <>
            <Text style={s.label}>On the doors</Text>
            <View style={s.counter}>
              <Pressable onPress={() => bump(-1)} style={s.cBtn} accessibilityRole="button" accessibilityLabel="One fewer door"><Ionicons name="remove" size={22} color={c.primary} /></Pressable>
              <Text style={s.cNum}>{`${doors} / ${target}`}</Text>
              <Pressable onPress={() => bump(1)} style={s.cBtn} accessibilityRole="button" accessibilityLabel="One more door"><Ionicons name="add" size={22} color={c.primary} /></Pressable>
            </View>
          </>}
          {!!p.trainee_user_id && p.day_number >= 3 && (
            <AiFocusSuggest userId={p.trainee_user_id} date={todayISO()} shadow={p.day_number === 3} label={`Suggest ${who}’s focus today`} />
          )}
          <Pressable onPress={() => tick(now, true)} disabled={!!busy} style={s.cta} accessibilityRole="button" testID={`coaching-gotit-${p.hire_id}`}>
            <Text style={s.ctaText}>{nowIdx + 1 < list.length ? 'Got it · next topic' : 'Got it · all done'}</Text>
          </Pressable>
          <Pressable onPress={() => setTeaching(false)} style={s.plainBtn} accessibilityRole="button">
            <Text style={s.linkText}>Not yet, keep on it</Text>
          </Pressable>
        </View>
      )}

      {!now && list.length > 0 && !p.done && <Text style={s.sub}>{`All ${list.length} taught today. Grade the day when it opens.`}</Text>}

      {/* Sector break (16:30): two taps, kept for the drive-home grade. */}
      {atBreak && !p.done && (
        <View style={s.teachBox}>
          <Text style={s.kicker}>Sector break</Text>
          <Text style={s.title}>{`How’s ${who} doing?`}</Text>
          <View style={s.chips}>{HOW.map((h) => (
            <Pressable key={h.key} onPress={() => setHow(h.key)} style={[s.chip, how === h.key && s.chipOn]} accessibilityRole="button" aria-selected={how === h.key}>
              <Text style={[s.chipText, how === h.key && { color: c.onPrimary }]}>{h.label}</Text>
            </Pressable>))}
          </View>
          <Text style={s.label}>Last stretch, focus on</Text>
          <View style={s.chips}>{list.filter((i) => !i.taught || i.topic === focus).slice(0, 4).map((i) => (
            <Pressable key={i.id} onPress={() => setFocus(i.topic)} style={[s.chip, focus === i.topic && s.chipOn]} accessibilityRole="button" aria-selected={focus === i.topic}>
              <Text style={[s.chipText, focus === i.topic && { color: c.onPrimary }]}>{i.topic}</Text>
            </Pressable>))}
          </View>
          <Pressable onPress={saveCheckin} disabled={!how || saving} style={[s.cta, !how && { opacity: 0.5 }]} accessibilityRole="button" testID={`coaching-checkin-${p.hire_id}`}>
            <Text style={s.ctaText}>{saving ? 'Saving…' : p.checkin ? 'Update' : 'Save'}</Text>
          </Pressable>
        </View>
      )}
      {!atBreak && !!p.checkin && <Text style={s.sub}>{`At sector break: ${howLabel(p.checkin.how)}${p.checkin.focus ? ` · focus ${p.checkin.focus}` : ''}`}</Text>}

      {list.length > 0 && (
        <>
          <View style={s.bar}><View style={[s.barFill, { width: `${Math.round((taught / list.length) * 100)}%` }]} /></View>
          <Pressable onPress={() => setAll(!all)} style={s.metaRow} accessibilityRole="button" testID={`coaching-all-${p.hire_id}`}>
            <Text style={s.sub}>{`${taught} of ${list.length} ${fresh.length ? 'today' : 'from yesterday'}`}</Text>
            <Text style={s.linkText}>{all ? 'Hide' : `See all ${list.length}`}</Text>
          </Pressable>
        </>
      )}
      {all && (
        <View>
          {!!p.objective && <Text style={[s.body, { marginBottom: 4 }]}>{p.objective}</Text>}
          {list.map((it) => {
            const aim = aimOf(it.confidence_expected, c);
            return (
              <View key={it.id} style={s.teach}>
                <Pressable onPress={() => tick(it)} disabled={busy === it.id} hitSlop={12} accessibilityRole="checkbox"
                  accessibilityState={{ checked: it.taught }} accessibilityLabel={`Mark ${it.topic} as taught`} testID={`coaching-tick-${it.id}`}>
                  <Ionicons name={it.taught ? 'checkmark-circle' : it === now ? 'radio-button-on' : 'ellipse-outline'} size={24} color={it.taught ? c.green : it === now ? c.primary : c.textMuted} />
                </Pressable>
                <View style={{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                  <Text style={[s.teachText, it.taught && s.teachDone]}>{it.topic}</Text>
                  {!!aim && <View style={[s.aim, { backgroundColor: aim.bg }]}><Text style={[s.aimText, { color: aim.fg }]}>{aim.label}</Text></View>}
                  {it.ahead && <Text style={s.aheadText}>Ahead</Text>}
                </View>
              </View>
            );
          })}
          <Pressable onPress={() => router.push(`/coaching-guide?hire=${encodeURIComponent(p.hire_id)}` as never)} style={s.link} accessibilityRole="button" testID={`coaching-guide-${p.hire_id}`}>
            <Text style={s.linkText}>Open today&apos;s guide</Text>
            <Ionicons name="chevron-forward" size={14} color={c.primary} />
          </Pressable>
        </View>
      )}

      {gradeOpen(p) && p.can_grade && !!p.assessment_id && !p.done && (
        <Pressable onPress={() => router.push(`/assessment/${p.assessment_id}` as never)} style={s.cta} accessibilityRole="button" testID={`coaching-grade-${p.hire_id}`}>
          <Text style={s.ctaText}>{`Grade ${who}’s day`}</Text>
          <Ionicons name="arrow-forward" size={17} color={c.onPrimary} />
        </Pressable>
      )}

      {!!p.breakeven_due && !!p.trainee_user_id && (
        <Pressable onPress={() => router.push(`/earnings-plan?user=${encodeURIComponent(p.trainee_user_id!)}` as never)}
          style={s.link} accessibilityRole="button" testID={`coaching-breakeven-${p.hire_id}`}>
          <Ionicons name={p.breakeven ? 'checkmark-circle' : 'calculator-outline'} size={15} color={c.primary} />
          <Text style={s.linkText}>{p.breakeven ? `Breakeven ${p.breakeven} a week · change` : `Calculate ${who}’s breakeven`}</Text>
          <Ionicons name="chevron-forward" size={14} color={c.primary} />
        </Pressable>
      )}
      {p.done && !!p.assessment_id && (
        <Pressable onPress={() => router.push(`/assessment/${p.assessment_id}` as never)} style={s.link} accessibilityRole="button">
          <Text style={s.linkText}>Graded · see their day</Text>
          <Ionicons name="chevron-forward" size={14} color={c.primary} />
        </Pressable>
      )}
    </View>
  );
}

const styles = (c: any) => StyleSheet.create({
  card: { padding: 16, borderRadius: 18, borderWidth: 2, borderColor: c.primary, backgroundColor: c.background, gap: 8, marginBottom: 12 },
  head: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  badge: { width: 42, height: 42, borderRadius: 22, backgroundColor: c.primary, alignItems: 'center', justifyContent: 'center' },
  badgeText: { fontFamily: fonts.bodyBold, fontSize: 18, color: c.onPrimary },
  kicker: { fontFamily: fonts.bodySemibold, fontSize: 11, letterSpacing: 0.6, textTransform: 'uppercase', color: c.primary },
  title: { fontFamily: fonts.bodyBold, fontSize: 18, color: c.text },
  body: { fontFamily: fonts.body, fontSize: 14, lineHeight: 20, color: c.text },
  section: { fontFamily: fonts.bodySemibold, fontSize: 12, letterSpacing: 0.6, textTransform: 'uppercase', color: c.primary, marginTop: 6 },
  teach: { flexDirection: 'row', alignItems: 'flex-start', gap: 10, paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: c.border },
  aim: { borderRadius: 999, paddingHorizontal: 8, paddingVertical: 2 },
  aimText: { fontFamily: fonts.bodyBold, fontSize: 11 },
  aimDo: { fontFamily: fonts.body, fontSize: 13, color: c.textMuted, marginTop: 2 },
  teachText: { flexShrink: 1, fontFamily: fonts.bodySemibold, fontSize: 15, color: c.text },
  teachDone: { color: c.textMuted, textDecorationLine: 'line-through' },
  aheadText: { fontFamily: fonts.bodyBold, fontSize: 11, color: c.green },
  behind: { borderRadius: 12, padding: 10, backgroundColor: c.redBg, gap: 2 },
  behindTitle: { fontFamily: fonts.bodyBold, fontSize: 13, color: c.red },
  behindItem: { fontFamily: fonts.body, fontSize: 14, color: c.text },
  changed: { fontFamily: fonts.bodySemibold, fontSize: 13, color: c.yellow, marginTop: 4 },
  step: { flexDirection: 'row', gap: 12 },
  rail: { width: 26, alignItems: 'center' },
  dot: { width: 26, height: 26, borderRadius: 14, backgroundColor: c.surface, borderWidth: 1, borderColor: c.border, alignItems: 'center', justifyContent: 'center' },
  dotDone: { backgroundColor: c.green, borderColor: c.green },
  dotNow: { backgroundColor: c.primary, borderColor: c.primary },
  dotText: { fontFamily: fonts.bodyBold, fontSize: 12, color: c.textMuted },
  line: { width: 2, flex: 1, backgroundColor: c.border, marginVertical: 4 },
  when: { fontFamily: fonts.bodySemibold, fontSize: 11, letterSpacing: 0.5, textTransform: 'uppercase', color: c.textMuted },
  what: { fontFamily: fonts.bodyBold, fontSize: 15, color: c.text, marginTop: 1 },
  sub: { fontFamily: fonts.body, fontSize: 13, color: c.textMuted, marginTop: 1 },
  cta: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, minHeight: 50, borderRadius: 14, backgroundColor: c.primary, marginTop: 4 },
  ctaText: { fontFamily: fonts.bodyBold, fontSize: 16, color: c.onPrimary },
  now: { flexDirection: 'row', alignItems: 'center', gap: 10, padding: 12, borderRadius: 14, backgroundColor: c.surface },
  nowTitle: { fontFamily: fonts.bodyBold, fontSize: 15, color: c.text },
  teachBox: { gap: 6, padding: 12, borderRadius: 14, backgroundColor: c.surface },
  bigTopic: { fontFamily: fonts.bodyBold, fontSize: 20, color: c.text },
  label: { fontFamily: fonts.bodySemibold, fontSize: 11, letterSpacing: 0.6, textTransform: 'uppercase', color: c.textMuted, marginTop: 6 },
  counter: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 16, marginVertical: 4 },
  cBtn: { width: 44, height: 44, borderRadius: 12, borderWidth: 1.5, borderColor: c.primary, alignItems: 'center', justifyContent: 'center', backgroundColor: c.background },
  cNum: { fontFamily: fonts.bodyBold, fontSize: 24, color: c.text, minWidth: 80, textAlign: 'center' },
  plainBtn: { alignItems: 'center', paddingVertical: 8 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 4 },
  chip: { borderWidth: 1.5, borderColor: c.border, borderRadius: 999, paddingHorizontal: 12, paddingVertical: 8, backgroundColor: c.background },
  chipOn: { backgroundColor: c.primary, borderColor: c.primary },
  chipText: { fontFamily: fonts.bodySemibold, fontSize: 14, color: c.text },
  bar: { height: 6, borderRadius: 4, backgroundColor: c.border, overflow: 'hidden', marginTop: 4 },
  barFill: { height: '100%', borderRadius: 4, backgroundColor: c.primary },
  metaRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingVertical: 2 },
  link: { flexDirection: 'row', alignItems: 'center', gap: 4, alignSelf: 'flex-start', paddingTop: 4 },
  linkText: { fontFamily: fonts.bodySemibold, fontSize: 14, color: c.primary },
});
