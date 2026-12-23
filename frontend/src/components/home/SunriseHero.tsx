/**
 * The new Home (the Owner, 23 Dec 2026, trial: src/theme/newLook.ts).
 *
 * Top: the Loris sunrise. The sun climbs an arc towards your weekly goal as
 * the week's sign-ups come in (Bells), and the sky follows the time of day:
 * dawn before the field, bright in the field, dusk after 20:00, night after
 * 22:00. Your to-dos sit on it as a small "N to do" pill.
 * Below: one white sheet (no boxes) with your numbers this week as pills and
 * 200 LW split by first-gen team; Home adds Coaching today and the map.
 * Data: GET /home/hero.
 */
import React, { useMemo } from 'react';
import { View, Text, StyleSheet, Platform } from 'react-native';
import Svg, { Path, Circle, Defs, LinearGradient as SvgGradient, Stop } from 'react-native-svg';
import { LinearGradient } from 'expo-linear-gradient';
import { useQuery } from '@tanstack/react-query';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useColors, fonts } from '../../theme/ThemeContext';
import { useSurface } from '../../theme/teamTheme';
import { apiService } from '../../api/client';
import { APP_TZ } from '../../utils/appTime';

type Hero = {
  win?: { name: string; text: string; round: number } | null;
  first_name: string; week_ending: string;
  week: { sign_ups: number; goal: number };
  numbers: { doors: number; pitched: number; closed: number };
  office: { sales: number; goal: number; teams: { id: string; name: string; colour: string; sales: number }[] };
};

/** The sky for the time of day (top → bottom). */
function sky(hour: number): { colours: [string, string, string, string]; part: string } {
  if (hour < 5 || hour >= 22) return { colours: ['#050d1c', '#0c2340', '#16325a', '#2a3f6b'], part: 'evening' };
  if (hour < 11) return { colours: ['#0c2340', '#1d4f86', '#6f8fd0', '#f4a9c6'], part: 'morning' };
  if (hour < 17) return { colours: ['#0c2340', '#1a5fa0', '#4fa3d9', '#bfe6f5'], part: 'afternoon' };
  if (hour < 20) return { colours: ['#0c2340', '#27467e', '#c46f9b', '#ffb88a'], part: 'afternoon' };
  return { colours: ['#071428', '#15284e', '#5a3f78', '#d9789f'], part: 'evening' };
}

function voice(left: number, done: number, goal: number): string {
  if (!goal) return 'Tomorrow is a new day.';
  if (left <= 0) return done > goal ? 'Past your goal. The sun is well up.' : 'Goal hit. The sun is up.';
  if (done === 0) return `${goal} to find this week. First one starts it.`;
  if (done / goal >= 0.5) return `Over halfway up. ${left} more and the sun's out.`;
  return `${left} more to your week. Keep climbing.`;
}

const W = 360;
const H = 190;
const R = 150;
const CX = W / 2;
const CY = H;

export function useHomeHero() {
  return useQuery({ queryKey: ['home-hero'], queryFn: () => apiService.homeHero().then((r) => r.data as Hero), staleTime: 60_000 });
}

export default function SunriseHero({ todo }: { todo?: React.ReactNode }) {
  const c = useColors();
  const insets = useSafeAreaInsets();
  const surface = useSurface();
  const s = useMemo(() => styles(c), [c]);
  const q = useHomeHero();
  const d = q.data;
  const hour = Number(new Date().toLocaleString('en-GB', { timeZone: APP_TZ, hour: 'numeric', hourCycle: 'h23' })) || 12;
  const sk = sky(hour);
  const { part } = sk;
  // The sky starts in the bar's own navy so the two read as one band.
  const colours: [string, string, string, string] = [surface.deep, sk.colours[1], sk.colours[2], sk.colours[3]];
  const done = d?.week.sign_ups || 0;
  const goal = d?.week.goal || 0;
  const frac = goal ? Math.min(1, done / goal) : 0;
  // The arc runs from the left (0) over the top to the right (goal hit).
  const a = Math.PI * (1 - frac);
  const sx = CX + R * Math.cos(a);
  const sy = CY - R * Math.sin(a);
  const greet = part === 'morning' ? 'Morning' : part === 'afternoon' ? 'Afternoon' : 'Evening';

  return (
    <View style={[s.wrap, { paddingTop: 4 }]} testID="sunrise-hero">
      <LinearGradient colors={colours} locations={[0, 0.45, 0.72, 1]} style={StyleSheet.absoluteFill} />
      <View style={s.head}>
        <Text style={s.hello} numberOfLines={1}>{greet}{d?.first_name ? `, ${d.first_name}` : ''}</Text>
        <Text style={s.line}>{d ? voice(goal - done, done, goal) : ' '}</Text>
        {todo ? <View style={{ marginTop: 10 }}>{todo}</View> : null}
      </View>
      <View style={s.arcBox} pointerEvents="none">
        <Svg width="100%" height={H} viewBox={`0 0 ${W} ${H}`}>
          <Defs>
            <SvgGradient id="sun" x1="0" y1="0" x2="1" y2="0">
              <Stop offset="0" stopColor="#22d0ec" />
              <Stop offset="1" stopColor="#ff8fb8" />
            </SvgGradient>
          </Defs>
          <Path d={`M ${CX - R} ${CY} A ${R} ${R} 0 0 1 ${CX + R} ${CY}`} stroke="rgba(255,255,255,0.28)" strokeWidth={5}
            fill="none" strokeDasharray="2 10" strokeLinecap="round" />
          {frac > 0 && (
            <Path d={`M ${CX - R} ${CY} A ${R} ${R} 0 0 1 ${sx} ${sy}`} stroke="url(#sun)" strokeWidth={6} fill="none" strokeLinecap="round" />
          )}
          <Circle cx={sx} cy={sy} r={26} fill="#ffffff" opacity={0.22} />
          <Circle cx={sx} cy={sy} r={15} fill="#ffffff" />
        </Svg>
        <View style={s.count}>
          <Text style={s.big}>{done}<Text style={s.of}>{goal ? ` / ${goal}` : ''}</Text></Text>
          <Text style={s.cap}>SIGN-UPS THIS WEEK</Text>
        </View>
      </View>
    </View>
  );
}

/** The week's best day so far, as a warm strip (new look). */
export function WinRow() {
  const c = useColors();
  const w = useHomeHero().data?.win;
  if (!w) return null;
  return (
    <View style={{ borderRadius: 14, overflow: 'hidden' }} testID="hero-win">
      <LinearGradient colors={['#fff4dc', '#fdeef4']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }} style={{ paddingHorizontal: 16, paddingVertical: 14 }}>
        <Text style={{ fontFamily: fonts.body, fontSize: 15, color: c.text }}>🔥 <Text style={{ fontFamily: fonts.bodySemibold }}>{w.name}</Text>: {w.text}</Text>
        <Text style={{ fontFamily: fonts.body, fontSize: 12, color: c.textMuted, marginTop: 2 }}>Best day this week so far</Text>
      </LinearGradient>
    </View>
  );
}

/** The top of the white sheet: this week's numbers and 200 LW by team. */
export function HeroSheetTop() {
  const c = useColors();
  const s = useMemo(() => styles(c), [c]);
  const d = useHomeHero().data;
  if (!d) return null;
  const pills = [
    { label: `${d.numbers.doors} doors`, bg: '#fdeef4', fg: '#b83a6e' },
    { label: `${d.numbers.pitched} pitched`, bg: '#e6f8fb', fg: '#0b7b90' },
    { label: `${d.numbers.closed} closed`, bg: '#eef2f7', fg: '#41556f' },
  ];
  const goal = d.office.goal || 200;
  return (
    <View style={{ gap: 16 }}>
      <View>
        <Text style={s.head2}>THIS WEEK</Text>
        <View style={s.pills}>
          {pills.map((p) => (
            <View key={p.label} style={[s.pill, { backgroundColor: p.bg }]}><Text style={[s.pillText, { color: p.fg }]}>{p.label}</Text></View>
          ))}
        </View>
      </View>
      <View testID="hero-200lw">
        <View style={s.lwRow}>
          <Text style={s.head2}>🐒 200 LW</Text>
          <Text style={s.lwNum}>{d.office.sales} / {goal}</Text>
        </View>
        <View style={s.track}>
          {d.office.teams.filter((t) => t.sales > 0).map((t) => (
            <View key={t.id || 'office'} style={{ width: `${Math.min(100, (t.sales / goal) * 100)}%` as any, backgroundColor: t.colour }} />
          ))}
        </View>
        <View style={s.legend}>
          {d.office.teams.map((t) => (
            <Text key={t.id || 'office'} style={s.legendText}><Text style={{ color: t.colour }}>● </Text>{t.name} {t.sales}</Text>
          ))}
        </View>
      </View>
    </View>
  );
}

const styles = (c: any) => StyleSheet.create({
  wrap: { minHeight: 330, overflow: 'hidden', paddingHorizontal: 22 },
  head: { zIndex: 1 },
  hello: { fontFamily: fonts.display, fontSize: 26, color: '#ffffff' },
  line: { fontFamily: fonts.body, fontSize: 14, color: 'rgba(255,255,255,0.82)', marginTop: 2 },
  arcBox: { marginTop: 8, marginHorizontal: -22, height: H, alignItems: 'center' },
  count: { position: 'absolute', bottom: 28, left: 0, right: 0, alignItems: 'center' },
  big: { fontFamily: fonts.display, fontSize: 52, color: '#ffffff', lineHeight: Platform.OS === 'web' ? 56 : undefined },
  of: { fontFamily: fonts.body, fontSize: 18, color: 'rgba(255,255,255,0.85)' },
  cap: { fontFamily: fonts.bodySemibold, fontSize: 11, letterSpacing: 1, color: 'rgba(255,255,255,0.85)' },
  head2: { fontFamily: fonts.bodySemibold, fontSize: 12, letterSpacing: 0.8, color: c.textMuted },
  pills: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 8 },
  pill: { paddingHorizontal: 12, height: 30, borderRadius: 999, justifyContent: 'center' },
  pillText: { fontFamily: fonts.bodySemibold, fontSize: 13 },
  lwRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  lwNum: { fontFamily: fonts.bodySemibold, fontSize: 14, color: c.text },
  track: { flexDirection: 'row', height: 8, borderRadius: 999, overflow: 'hidden', backgroundColor: c.border, marginTop: 8 },
  legend: { flexDirection: 'row', flexWrap: 'wrap', columnGap: 14, rowGap: 4, marginTop: 6 },
  legendText: { fontFamily: fonts.body, fontSize: 12, color: c.textMuted },
});
