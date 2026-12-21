import { cta, lk } from '../../theme/look';
/**
 * A new start's Home on their BA Academy days (Days 1-2), the Owner's
 * design, 30 Nov 2026: make them feel welcome and give them a reason to
 * come back.
 *
 * In the day:  welcome (a note from the Owner, what we look for, the core
 *              values) → their pitch → Quiz time (when it's on) → their first
 *              week → their workbook → what they could earn → first-week
 *              stories.
 * From 17:30:  "Day N done" → Tomorrow (time, what to learn, what to bring)
 *              → on Day 1 night, Wednesday: you just watch → their pitch →
 *              workbook → earnings and stories, small.
 *
 * The Owner writes the note, the times, what to bring and the stories in
 * Admin → New start Home (GET/PUT /academy/home); the earnings come from the
 * office's Rates.
 */
import React, { useMemo } from 'react';
import { View, Text, StyleSheet, Pressable, Linking } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useQuery } from '@tanstack/react-query';
import { router } from 'expo-router';
import { useColors, fonts } from '../../theme/ThemeContext';
import { brand, ORG_NAME } from '../../theme/brand';
import { api } from '../../api/client';
import { useAuth } from '../../auth/AuthContext';
import { formatMoney } from '../../utils/appTime';
import { ukNow } from '../../utils/fieldTime';
import { LOOK_FOR } from '../../academy/values';
import FirstWeekCard from './FirstWeekCard';
import AcademyWorkbookCard from './AcademyWorkbookCard';

type Story = { id: string; name: string; role: string; text: string; video_url: string };
type HomeData = {
  owner_note: string; owner_name: string; day2_time: string; day2_bring: string; wed_time: string; wed_bring: string;
  stories: Story[];
  earnings: { per_sign_up: number; gold: number; round: number; week4: number; weeks: { a_day: number; days: number; week: number }[] };
};

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const EVENING = 17 * 60 + 30;

/** The weekday names of a first week that started `back` working days ago. */
function weekLabels(today: number, academyDay: number): string[] {
  let d = today;
  for (let i = 1; i < academyDay; i++) { d = d - 1 < 1 ? 6 : d - 1; }
  const out: string[] = [];
  for (let i = 0; i < 6; i++) { out.push(WEEKDAYS[d]); d = d + 1 > 6 ? 1 : d + 1; }
  return out;
}

export function useAcademyHome() {
  return useQuery({
    queryKey: ['academy-home'],
    queryFn: async () => (await api.get('/academy/home')).data as HomeData & { can_edit: boolean },
    staleTime: 5 * 60 * 1000,
    retry: false,
  });
}

export function QuizLiveBanner() {
  const c = useColors();
  const s = useMemo(() => styles(c), [c]);
  const { data } = useQuery({
    queryKey: ['quiz-live'],
    queryFn: async () => (await api.get('/academy/live')).data as { session: any },
    refetchInterval: 8 * 1000,
    retry: false,
  });
  const live = data?.session;
  if (!live || live.status === 'done') return null;
  return (
    <Pressable onPress={() => router.push('/quiz-live' as never)} style={[s.quiz, { marginTop: 12 }]} accessibilityRole="button" testID="home-quiz-live">
      <View style={s.quizIcon}><Ionicons name="flash" size={22} color={brand.deep} /></View>
      <View style={{ flex: 1 }}>
        <Text style={s.quizTitle}>Quiz time!</Text>
        <Text style={s.quizSub}>{live.joined ? 'You’re in. Tap to go back to it.' : `${live.host_name || 'The Owner'} has started a quiz. Tap to join.`}</Text>
      </View>
      <Ionicons name="chevron-forward" size={20} color={brand.deep} />
    </Pressable>
  );
}

export default function AcademyHome() {
  const c = useColors();
  const s = useMemo(() => styles(c), [c]);
  const { user } = useAuth();
  const first = (((user as any)?.name || '').trim().split(/\s+/)[0]) || '';
  const home = useAcademyHome();
  const wb = useQuery({
    queryKey: ['academy-workbook', 1, 'me'],
    queryFn: async () => (await api.get('/academy/workbook/1')).data,
    retry: false,
  });
  const academyDay = wb.data?.academy_day === 2 ? 2 : 1;
  const { day: today, mins } = ukNow();
  const evening = mins >= EVENING;
  const labels = weekLabels(today, academyDay);
  const h = home.data;

  // ── Pieces ──
  const welcome = (
    <View style={s.hero}>
      <Text style={s.heroKicker}>Day {academyDay} · BA Academy</Text>
      <Text style={s.heroTitle}>Welcome to {ORG_NAME}{first ? `, ${first}` : ''}</Text>
      <Text style={s.heroBody}>We’re really glad you’re here. You’re part of the team from today, and everyone here started exactly where you are now.</Text>
      <Text style={s.motto}>Tomorrow is a new day.</Text>
      {!!h?.owner_note && (
        <View style={s.note}>
          <View style={s.noteHead}>
            <View style={s.noteAvatar}><Text style={s.noteAvatarText}>{(h.owner_name || 'O').charAt(0).toUpperCase()}</Text></View>
            <View>
              <Text style={s.noteName}>A note from {h.owner_name || 'the Owner'}</Text>
              <Text style={s.noteRole}>Owner · {ORG_NAME}</Text>
            </View>
          </View>
          <Text style={s.noteText}>“{h.owner_note}”</Text>
        </View>
      )}
      <View style={s.chips}>
        {LOOK_FOR.map((v) => <Text key={v.title} style={s.chip}>{v.title}</Text>)}
      </View>
      <Pressable onPress={() => router.push('/welcome' as never)} style={s.heroBtn} accessibilityRole="button" testID="home-welcome">
        <Text style={s.heroBtnText}>Our six core values</Text>
        <Ionicons name="chevron-forward" size={18} color={brand.deep} />
      </Pressable>
    </View>
  );

  const doneHero = (
    <View style={s.hero}>
      <Text style={s.heroKicker}>Day {academyDay} done</Text>
      <Text style={s.heroTitle}>Nice work today{first ? `, ${first}` : ''}. Tomorrow is a new day.</Text>
      <View style={s.segs}>
        {labels.map((_, i) => <View key={i} style={[s.seg, i < academyDay && s.segOn]} />)}
      </View>
      <Text style={s.heroSmall}>{academyDay} of 6 days in your first week</Text>
    </View>
  );

  const pitch = (
    <Pressable onPress={() => router.push('/pitch' as never)} style={s.pitch} accessibilityRole="button" testID="home-academy-pitch">
      <View style={s.pitchHead}>
        <View style={s.pitchIcon}><Ionicons name="mic-outline" size={24} color={brand.deep} /></View>
        <View style={{ flex: 1 }}>
          <Text style={s.h2}>{evening ? 'Tonight: read your pitch' : 'Your pitch'}</Text>
          <Text style={s.muted}>Introduction · Presentation · Short story · Close</Text>
        </View>
      </View>
      <Text style={s.body}>{evening ? 'Out loud, a few times. That’s it for tonight.' : 'The words you’ll say on every door. Read it tonight, out loud.'}</Text>
      <View style={s.btn}><Text style={s.btnText}>Open my pitch</Text></View>
    </Pressable>
  );

  const steps = [
    { title: 'BA Academy Day 1', sub: 'The business, how you’re paid, your first week' },
    { title: 'BA Academy Day 2', sub: 'The sign-up, The Round, the pitch' },
    { title: 'Shadow day · meet your Coach', sub: 'Your first morning meeting at 11:45, then you watch. No sales goal.' },
    { title: 'Field day 2', sub: 'On a bunny hop with your Coach. Work out your breakeven.' },
    { title: 'Field day 3', sub: 'Another day on a bunny hop with your Coach.' },
    { title: 'Field day 4', sub: 'Your first full week done.' },
  ];
  const timeline = (
    <View style={s.card} testID="home-first-week">
      <View style={s.cardHead}>
        <Text style={s.h2}>Your first week</Text>
        <Text style={s.muted}>Day {academyDay} of 6</Text>
      </View>
      <View style={{ marginTop: 12 }}>
        {steps.map((st, i) => {
          const n = i + 1;
          const now = n === academyDay && !evening;
          const done = n < academyDay || (n === academyDay && evening);
          const last = i === steps.length - 1;
          return (
            <View key={st.title} style={s.step}>
              <View style={s.rail}>
                <View style={[s.dot, done && s.dotDone, now && s.dotNow]}>
                  {done ? <Ionicons name="checkmark" size={13} color={c.onPrimary} /> : null}
                </View>
                {!last && <View style={s.line} />}
              </View>
              <View style={[s.stepBody, now && s.stepNow]}>
                <Text style={[s.stepDay, now && { color: brand.lime }]}>{labels[i].toUpperCase()}{now ? ' · TODAY' : ''}</Text>
                <Text style={[s.stepTitle, now && { color: c.inkText }]}>{st.title}</Text>
                <Text style={[s.stepSub, now && { color: c.inkMuted }]}>{st.sub}</Text>
              </View>
            </View>
          );
        })}
      </View>
    </View>
  );

  const e = h?.earnings;
  const earn = e ? (
    <View style={s.card} testID="home-academy-earnings">
      <Text style={s.h2}>What you could earn</Text>
      <Text style={[s.muted, { marginTop: 6, lineHeight: 19 }]}>
        A Gold sign-up pays {formatMoney(e.gold)} up front, {formatMoney(e.round)} more when they take The Round and {formatMoney(e.week4)} when they’re still ordering in week 4. With 3 in 4 taking The Round and 3 in 4 still ordering in week 4, that’s <Text style={{ fontFamily: fonts.bodyBold, color: c.text }}>{formatMoney(e.per_sign_up)} a sign-up</Text>.
      </Text>
      <View style={{ gap: 8, marginTop: 12 }}>
        {e.weeks.map((w) => {
          const hi = w.a_day === 4;
          return (
            <View key={w.a_day} style={[s.earnRow, hi && s.earnHi]}>
              <Text style={[s.earnLabel, hi && { color: c.inkText }]}>{w.a_day} a day · {w.days} days{hi ? ' · our standard' : ''}</Text>
              <Text style={[s.earnAmt, hi && { color: brand.lime }]}>{formatMoney(w.week)}<Text style={[s.earnPer, hi && { color: c.inkMuted }]}> /wk</Text></Text>
            </View>
          );
        })}
      </View>
      <Text style={[s.muted, { fontSize: 12, marginTop: 10 }]}>Example figures, from the office’s Rates. Week 4 payments come about 8 weeks later.</Text>
    </View>
  ) : null;

  const stories = h?.stories?.length ? (
    <View style={s.card} testID="home-academy-stories">
      <Text style={s.h2}>First week stories</Text>
      <Text style={[s.muted, { marginTop: 4 }]}>From people on the team who sat where you’re sitting.</Text>
      <View style={{ gap: 10, marginTop: 12 }}>
        {h.stories.map((st) => (
          <View key={st.id} style={s.story}>
            <View style={s.noteHead}>
              <View style={[s.noteAvatar, { backgroundColor: brand.leaf }]}><Text style={s.noteAvatarText}>{st.name.charAt(0).toUpperCase()}</Text></View>
              <View style={{ flex: 1 }}>
                <Text style={s.noteName}>{st.name}</Text>
                {!!st.role && <Text style={s.noteRole}>{st.role}</Text>}
              </View>
            </View>
            {!!st.text && <Text style={s.noteText}>“{st.text}”</Text>}
            {!!st.video_url && (
              <Pressable onPress={() => Linking.openURL(st.video_url).catch(() => {})} style={s.watch} accessibilityRole="link">
                <Ionicons name="play" size={16} color={brand.lime} />
                <Text style={s.watchText}>Watch</Text>
              </Pressable>
            )}
          </View>
        ))}
      </View>
    </View>
  ) : null;

  const learnDay2 = ['How the sign-up works', 'The Round', 'The pitch, part by part', 'The Rehash and the Law of Averages'];
  const tomorrowIsWed = academyDay === 2;
  const tTime = tomorrowIsWed ? h?.wed_time : h?.day2_time;
  const tBring = tomorrowIsWed ? h?.wed_bring : h?.day2_bring;
  const tomorrow = (
    <View style={[s.card, s.tomorrow]} testID="home-academy-tomorrow">
      <Text style={s.kicker}>Tomorrow · {labels[academyDay] ? { Mon: 'Monday', Tue: 'Tuesday', Wed: 'Wednesday', Thu: 'Thursday', Fri: 'Friday', Sat: 'Saturday', Sun: 'Sunday' }[labels[academyDay]] : ''}</Text>
      <Text style={s.h1}>{tomorrowIsWed ? 'Shadow day · meet your Coach' : 'BA Academy Day 2'}</Text>
      {!!tTime && (
        <View style={s.timeBox}>
          <Text style={s.muted}>Be in by</Text>
          <Text style={s.time}>{tTime}</Text>
        </View>
      )}
      {tomorrowIsWed ? (
        <Text style={[s.body, { marginTop: 12 }]}>You meet your Coach and come to your first morning meeting at 11:45. In the field you shadow a bunny hop with your Coach right beside you. No sales goal, nothing to hit: you’re there to watch and learn.</Text>
      ) : (
        <>
          <Text style={s.label}>What you’ll learn</Text>
          {learnDay2.map((l, i) => (
            <View key={l} style={s.learn}><Text style={s.learnN}>{i + 1}</Text><Text style={s.body}>{l}</Text></View>
          ))}
        </>
      )}
      {!!tBring && (<><Text style={s.label}>Bring</Text><Text style={s.body}>{tBring}</Text></>)}
    </View>
  );

  const wednesday = (
    <View style={s.inkCard}>
      <Text style={[s.kicker, { color: brand.lime }]}>Wednesday</Text>
      <Text style={[s.h2, { color: c.inkText, marginTop: 4 }]}>Your first day out: you just watch</Text>
      <Text style={[s.body, { color: c.inkMuted, marginTop: 8 }]}>You meet your Coach and come to your first morning meeting at 11:45. In the field you shadow a bunny hop with your Coach right beside you. No sales goal, nothing to hit: you’re there to watch and learn.</Text>
    </View>
  );

  const small = (title: string, sub: string, testID: string, onPress?: () => void) => (
    <Pressable onPress={onPress} style={[s.card, s.smallRow]} testID={testID} accessibilityRole="button">
      <View style={{ flex: 1 }}><Text style={s.smallTitle}>{title}</Text><Text style={[s.muted, { marginTop: 2 }]}>{sub}</Text></View>
      <Ionicons name="chevron-down" size={18} color={c.textMuted} />
    </Pressable>
  );
  const [showMore, setShowMore] = React.useState(false);
  const standard = e?.weeks.find((w) => w.a_day === 4);

  if (evening && today >= 1 && today <= 6) {
    return (
      <>
        {doneHero}
        <FirstWeekCard />
        {tomorrow}
        {academyDay === 1 && wednesday}
        {pitch}
        <AcademyWorkbookCard />
        {showMore ? (<>{earn}{stories}</>) : (
          <>
            {standard ? small(`4 a day is ${formatMoney(standard.week)} a week`, 'What you could earn', 'home-academy-earn-small', () => setShowMore(true)) : null}
            {h?.stories?.length ? small('First week stories', `${h.stories.length} from the team`, 'home-academy-stories-small', () => setShowMore(true)) : null}
          </>
        )}
      </>
    );
  }
  return (
    <>
      {welcome}
      <FirstWeekCard />
      {pitch}
      <AcademyWorkbookCard />
      {earn}
      {stories}
    </>
  );
}

const styles = (c: any) => StyleSheet.create({
  hero: { backgroundColor: c.ink, borderRadius: 22, padding: 20, marginBottom: 12 },
  heroKicker: { fontFamily: fonts.bodySemibold, fontSize: 12, letterSpacing: 1, textTransform: 'uppercase', color: brand.lime },
  heroTitle: { fontFamily: fonts.displayBlack, fontSize: 28, lineHeight: 33, color: c.inkText, marginTop: 8 },
  heroBody: { fontFamily: fonts.body, fontSize: 15, lineHeight: 22, color: c.inkMuted, marginTop: 10 },
  heroSmall: { fontFamily: fonts.body, fontSize: 13, color: c.inkMuted, marginTop: 8 },
  motto: { fontFamily: fonts.displayMedium, fontSize: 18, color: c.inkText, marginTop: 14 },
  note: { marginTop: 16, backgroundColor: 'rgba(255,255,255,0.06)', borderRadius: 18, padding: 16 },
  noteHead: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  noteAvatar: { width: 42, height: 42, borderRadius: 14, backgroundColor: brand.leaf, alignItems: 'center', justifyContent: 'center' },
  noteAvatarText: { fontFamily: fonts.bodyBold, fontSize: 16, color: c.onPrimary },
  noteName: { fontFamily: fonts.bodySemibold, fontSize: 15, color: c.inkText },
  noteRole: { fontFamily: fonts.body, fontSize: 12, color: c.inkMuted },
  noteText: { fontFamily: fonts.body, fontSize: 14, lineHeight: 21, color: c.inkText, marginTop: 12 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 16 },
  chip: { fontFamily: fonts.bodySemibold, fontSize: 13, color: brand.lime, backgroundColor: lk('rgba(34,208,236,0.14)'), borderRadius: 10, paddingHorizontal: 12, paddingVertical: 6, overflow: 'hidden' },
  heroBtn: { marginTop: 16, backgroundColor: cta(brand.lime), borderRadius: 14, paddingHorizontal: 16, minHeight: 50, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  heroBtnText: { fontFamily: fonts.bodyBold, fontSize: 15, color: brand.deep },
  segs: { flexDirection: 'row', gap: 6, marginTop: 16 },
  seg: { flex: 1, height: 8, borderRadius: 4, backgroundColor: brand.mid },
  segOn: { backgroundColor: brand.lime },
  quiz: { flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: cta(brand.lime), borderRadius: 18, padding: 16, marginBottom: 12 },
  quizIcon: { width: 44, height: 44, borderRadius: 14, backgroundColor: 'rgba(255,255,255,0.45)', alignItems: 'center', justifyContent: 'center' },
  quizTitle: { fontFamily: fonts.displayBlack, fontSize: 20, color: brand.deep },
  quizSub: { fontFamily: fonts.body, fontSize: 13, color: brand.deep },
  card: { backgroundColor: c.background, borderWidth: 1, borderColor: c.border, borderRadius: 20, padding: 18, marginBottom: 12 },
  inkCard: { backgroundColor: c.ink, borderRadius: 20, padding: 18, marginBottom: 12 },
  cardHead: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline' },
  h1: { fontFamily: fonts.display, fontSize: 22, color: c.text, marginTop: 4 },
  h2: { fontFamily: fonts.display, fontSize: 20, color: c.text },
  kicker: { fontFamily: fonts.bodyBold, fontSize: 12, letterSpacing: 0.8, textTransform: 'uppercase', color: c.accent },
  label: { fontFamily: fonts.bodySemibold, fontSize: 15, color: c.text, marginTop: 16, marginBottom: 6 },
  body: { fontFamily: fonts.body, fontSize: 14, lineHeight: 21, color: c.text, flexShrink: 1 },
  muted: { fontFamily: fonts.body, fontSize: 13, color: c.textMuted },
  pitch: { backgroundColor: c.background, borderWidth: 2, borderColor: brand.lime, borderRadius: 20, padding: 18, marginBottom: 12 },
  pitchHead: { flexDirection: 'row', alignItems: 'center', gap: 14, marginBottom: 12 },
  pitchIcon: { width: 48, height: 48, borderRadius: 14, backgroundColor: brand.lime, alignItems: 'center', justifyContent: 'center' },
  btn: { marginTop: 14, minHeight: 50, borderRadius: 14, backgroundColor: c.primary, alignItems: 'center', justifyContent: 'center' },
  btnText: { fontFamily: fonts.bodyBold, fontSize: 15, color: c.onPrimary },
  step: { flexDirection: 'row', gap: 12 },
  rail: { width: 22, alignItems: 'center' },
  dot: { width: 22, height: 22, borderRadius: 8, borderWidth: 2, borderColor: c.border, backgroundColor: c.background, alignItems: 'center', justifyContent: 'center' },
  dotDone: { backgroundColor: c.primary, borderColor: c.primary },
  dotNow: { backgroundColor: brand.lime, borderColor: brand.limeDark, borderWidth: 3 },
  line: { flex: 1, width: 2, backgroundColor: c.border },
  stepBody: { flex: 1, paddingBottom: 14 },
  stepNow: { backgroundColor: c.ink, borderRadius: 14, padding: 12, marginBottom: 10 },
  stepDay: { fontFamily: fonts.bodyBold, fontSize: 12, color: c.textMuted },
  stepTitle: { fontFamily: fonts.bodySemibold, fontSize: 15, color: c.text, marginTop: 2 },
  stepSub: { fontFamily: fonts.body, fontSize: 13, color: c.textMuted, marginTop: 1 },
  earnRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', backgroundColor: c.surface, borderRadius: 12, paddingHorizontal: 14, paddingVertical: 12 },
  earnHi: { backgroundColor: c.ink },
  earnLabel: { fontFamily: fonts.body, fontSize: 14, color: c.text },
  earnAmt: { fontFamily: fonts.displayBlack, fontSize: 20, color: c.text },
  earnPer: { fontFamily: fonts.bodyMedium, fontSize: 13, color: c.textMuted },
  story: { backgroundColor: c.ink, borderRadius: 16, padding: 14 },
  watch: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 12, minHeight: 32 },
  watchText: { fontFamily: fonts.bodySemibold, fontSize: 13, color: brand.lime },
  tomorrow: { borderWidth: 2, borderColor: brand.lime },
  timeBox: { backgroundColor: c.surface, borderRadius: 14, padding: 12, marginTop: 14, alignSelf: 'flex-start', minWidth: 140 },
  time: { fontFamily: fonts.displayBlack, fontSize: 22, color: c.text, marginTop: 2 },
  learn: { flexDirection: 'row', gap: 10, marginTop: 6 },
  learnN: { fontFamily: fonts.bodyBold, fontSize: 14, color: brand.limeDark, width: 12 },
  smallRow: { flexDirection: 'row', alignItems: 'center', paddingVertical: 14 },
  smallTitle: { fontFamily: fonts.bodySemibold, fontSize: 16, color: c.text },
});
