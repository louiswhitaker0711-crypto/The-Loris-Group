/**
 * "Your first week" at the top of a new start's Home, Monday to Saturday,
 * evenings included (the Owner, 15 Dec 2026): every day with what happens,
 * why, and what they'll learn that day (their own Day 1–6 checklists, so the
 * Manual decides). Today is highlighted and opened; tap any day to open it.
 * After Saturday it turns into "What's next": Days 7 and 8, the Day 8
 * review with their Coach, then the Stage 2 days.
 */
import React, { useMemo, useState } from 'react';
import { View, Text, StyleSheet, Pressable } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useQuery } from '@tanstack/react-query';
import { useColors, fonts } from '../../theme/ThemeContext';
import { brand } from '../../theme/brand';
import { api } from '../../api/client';
import { APP_LOCALE } from '../../utils/appTime';

type Day = { day: number; date: string; learn: string[] };
type Week = { active: boolean; today?: string; days?: Day[] };

// What happens each day, and why (the Owner's first week).
export const FIRST_WEEK: { title: string; what: string; why: string }[] = [
  { title: 'BA Academy Day 1', what: 'In the office with the Owner: the business, how you’re paid and your first week.',
    why: 'So you know exactly what you’re doing, and why, before you knock a single door.' },
  { title: 'BA Academy Day 2', what: 'In the office: the sign-up, The Round and the pitch.',
    why: 'You leave knowing your pitch and how to sign a customer up.' },
  { title: 'Shadow day · meet your Coach', what: 'Your first morning meeting at 11:45, then you shadow a bunny hop with your Coach right beside you.',
    why: 'You watch it done well first. No sales goal, nothing to hit: just watch and learn.' },
  { title: 'Field day 2', what: 'On a bunny hop with your Coach. You work out your breakeven together.',
    why: 'Now you start doing it yourself, with help right beside you, and you know the number that covers your week.' },
  { title: 'Field day 3', what: 'Another day on a bunny hop with your Coach.',
    why: 'More doors, more pitches, more confidence. Every day builds on the one before.' },
  { title: 'Field day 4', what: 'Your last day of the week on a bunny hop with your Coach.',
    why: 'Your first full week done. Look back at how far you’ve come since Monday.' },
];

const dayName = (iso: string, long = false) =>
  new Date(iso + 'T00:00:00Z').toLocaleDateString(APP_LOCALE, { weekday: long ? 'long' : 'short', day: 'numeric', month: 'short', timeZone: 'UTC' });

export default function FirstWeekCard() {
  const c = useColors();
  const s = useMemo(() => styles(c), [c]);
  const q = useQuery<Week>({
    queryKey: ['my-first-week'],
    queryFn: async () => (await api.get('/new-starts/my-first-week')).data,
    staleTime: 10 * 60_000,
  });
  const [open, setOpen] = useState<number | null>(null);
  const w = q.data;
  if (!w?.active || !w.days || !w.today) return null;
  const week = w.days.slice(0, 6);
  const today = w.today;
  const todayIdx = week.findIndex((d) => d.date === today);
  const afterWeek = today > week[week.length - 1].date;

  if (afterWeek) {
    const [d7, d8] = [w.days[6], w.days[7]];
    return (
      <View style={s.card} testID="home-whats-next">
        <Text style={s.kicker}>First week done ✓</Text>
        <Text style={s.h1}>What’s next</Text>
        {[{ d: d7, t: 'Day 7', sub: 'On a bunny hop with your Coach.' },
          { d: d8, t: 'Day 8', sub: 'On a bunny hop, then your Day 8 review with your Coach.' }].map(({ d, t, sub }) => d && (
          <View key={t} style={s.nextRow}>
            <Text style={s.nextDay}>{dayName(d.date).toUpperCase()}</Text>
            <Text style={s.nextTitle}>{t}</Text>
            <Text style={s.nextSub}>{sub}</Text>
            {d.learn.length > 0 && <Text style={s.nextSub}>You’ll learn: {d.learn.slice(0, 4).join(' · ')}</Text>}
          </View>
        ))}
        <View style={s.nextRow}>
          <Text style={s.nextDay}>THEN</Text>
          <Text style={s.nextTitle}>Your Stage 2 days</Text>
          <Text style={s.nextSub}>Day 9 to Day 19: a new COD 2 topic each day, taught on your bunny hop.</Text>
        </View>
      </View>
    );
  }

  const shown = open ?? (todayIdx >= 0 ? todayIdx : null);
  return (
    <View style={s.card} testID="home-first-week-top">
      <Text style={s.kicker}>{todayIdx >= 0 ? `Day ${todayIdx + 1} of 6` : 'Starting soon'}</Text>
      <Text style={s.h1}>Your first week</Text>
      <View style={s.segs}>
        {week.map((d, i) => (
          <View key={d.day} style={[s.seg, d.date < today && s.segDone, i === todayIdx && s.segNow]} />
        ))}
      </View>
      {week.map((d, i) => {
        const info = FIRST_WEEK[i];
        const isToday = i === todayIdx;
        const done = d.date < today;
        const expanded = shown === i;
        return (
          <Pressable key={d.day} onPress={() => setOpen(expanded ? -1 : i)} style={[s.day, isToday && s.dayNow]}
            accessibilityRole="button" testID={`first-week-day-${d.day}`}>
            <View style={s.dayHead}>
              <View style={[s.dot, done && s.dotDone, isToday && s.dotNow]}>
                {done ? <Ionicons name="checkmark" size={13} color={c.onPrimary} /> : <Text style={[s.dotNum, isToday && { color: c.ink }]}>{i + 1}</Text>}
              </View>
              <View style={{ flex: 1, minWidth: 0 }}>
                <Text style={[s.dayDate, isToday && { color: brand.lime }]}>{dayName(d.date, true).toUpperCase()}{isToday ? ' · TODAY' : ''}</Text>
                <Text style={[s.dayTitle, isToday && { color: c.inkText }]}>{info.title}</Text>
              </View>
              <Ionicons name={expanded ? 'chevron-up' : 'chevron-down'} size={18} color={isToday ? c.inkMuted : c.textMuted} />
            </View>
            {expanded && (
              <View style={s.dayBody}>
                <Text style={[s.what, isToday && { color: c.inkText }]}>{info.what}</Text>
                <Text style={[s.why, isToday && { color: c.inkMuted }]}>Why: {info.why}</Text>
                {d.learn.length > 0 && (
                  <>
                    <Text style={[s.learnHead, isToday && { color: brand.lime }]}>WHAT YOU’LL LEARN</Text>
                    {d.learn.slice(0, 6).map((t) => (
                      <Text key={t} style={[s.learn, isToday && { color: c.inkText }]}>•  {t}</Text>
                    ))}
                    {d.learn.length > 6 && <Text style={[s.why, isToday && { color: c.inkMuted }]}>and {d.learn.length - 6} more</Text>}
                  </>
                )}
              </View>
            )}
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = (c: any) => StyleSheet.create({
  card: { backgroundColor: c.background, borderWidth: 1, borderColor: c.border, borderRadius: 20, padding: 18, marginBottom: 12 },
  kicker: { fontFamily: fonts.bodyBold, fontSize: 12, letterSpacing: 1, color: c.primary, textTransform: 'uppercase' },
  h1: { fontFamily: fonts.display, fontSize: 24, color: c.text, marginTop: 2 },
  segs: { flexDirection: 'row', gap: 5, marginTop: 10, marginBottom: 12 },
  seg: { flex: 1, height: 6, borderRadius: 3, backgroundColor: c.border },
  segDone: { backgroundColor: c.primary },
  segNow: { backgroundColor: brand.lime },
  day: { borderRadius: 14, paddingVertical: 10, paddingHorizontal: 10, marginBottom: 4 },
  dayNow: { backgroundColor: c.ink },
  dayHead: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  dot: { width: 26, height: 26, borderRadius: 9, borderWidth: 2, borderColor: c.border, alignItems: 'center', justifyContent: 'center' },
  dotDone: { backgroundColor: c.primary, borderColor: c.primary },
  dotNow: { backgroundColor: brand.lime, borderColor: brand.limeDark },
  dotNum: { fontFamily: fonts.bodyBold, fontSize: 12, color: c.textMuted },
  dayDate: { fontFamily: fonts.bodyBold, fontSize: 11.5, letterSpacing: 0.5, color: c.textMuted },
  dayTitle: { fontFamily: fonts.bodySemibold, fontSize: 15.5, color: c.text, marginTop: 1 },
  dayBody: { marginTop: 10, marginLeft: 38, gap: 6 },
  what: { fontFamily: fonts.body, fontSize: 14, color: c.text, lineHeight: 20 },
  why: { fontFamily: fonts.body, fontSize: 13, color: c.textMuted, lineHeight: 19 },
  learnHead: { fontFamily: fonts.bodyBold, fontSize: 11, letterSpacing: 0.8, color: c.primary, marginTop: 4 },
  learn: { fontFamily: fonts.body, fontSize: 13.5, color: c.text, lineHeight: 19 },
  nextRow: { borderTopWidth: 1, borderTopColor: c.border, paddingTop: 10, marginTop: 10 },
  nextDay: { fontFamily: fonts.bodyBold, fontSize: 11.5, letterSpacing: 0.5, color: c.textMuted },
  nextTitle: { fontFamily: fonts.bodySemibold, fontSize: 15.5, color: c.text, marginTop: 1 },
  nextSub: { fontFamily: fonts.body, fontSize: 13.5, color: c.textMuted, marginTop: 2, lineHeight: 19 },
});
