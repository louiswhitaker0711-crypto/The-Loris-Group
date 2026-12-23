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
import React, { useEffect, useMemo, useState } from 'react';
import { View, Text, StyleSheet, Platform, Pressable, Image } from 'react-native';
import { VertexMark } from '../ui/VertexMark';
import { APP_SHORT_NAME, ORG_NAME } from '../../theme/brand';
import { IS_BLOSSOM } from '../../theme/look';
import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import Animated, { useAnimatedStyle } from 'react-native-reanimated';
import { useDeviceInsets } from '../../nav/AppShell';
import { skyNow, SKY_TOP } from '../../theme/newLook';
import { ListGroup, ListRow } from '../ui/IOSList';
import { glassColour } from '../../utils/nativeFeel';
import Svg, { Path, Circle, Defs, LinearGradient as SvgGradient, RadialGradient, Stop } from 'react-native-svg';
import { LinearGradient } from 'expo-linear-gradient';
import { useQuery } from '@tanstack/react-query';
import { useColors, fonts } from '../../theme/ThemeContext';
import { useSurface } from '../../theme/teamTheme';
import { apiService } from '../../api/client';
import { APP_TZ } from '../../utils/appTime';

type Hero = {
  field_days?: number;
  per_day?: { sign_ups: number; doors: number; spoken?: number; pitched: number; closed: number };
  aims?: { sign_ups: number; doors: number; spoken?: number; pitched: number; closed: number };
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

/** The sun climbs to where the week is, once, when Home opens. */
function useClimb(target: number): number {
  const [v, setV] = useState(0);
  useEffect(() => {
    if (typeof requestAnimationFrame === 'undefined') { setV(target); return; }
    let raf = 0; const t0 = Date.now(); const from = 0; const dur = 1100;
    const step = () => {
      const t = Math.min(1, (Date.now() - t0) / dur);
      const e = 1 - Math.pow(1 - t, 3);
      setV(from + (target - from) * e);
      if (t < 1) raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [target]);
  return v;
}

function voice(left: number, done: number, goal: number): string {
  if (!goal) return 'Tomorrow is a new day.';
  if (left <= 0) return done > goal ? 'Past your goal. The sun is well up.' : 'Goal hit. The sun is up.';
  if (done === 0) return `${goal} to find this week. First one starts it.`;
  return `${left} more and you hit your week.`;
}

function mix(a: string, b: string, t: number): string {
  const h = (x: string) => { const m = /^#?([0-9a-f]{6})$/i.exec(x || ''); const n = m ? parseInt(m[1], 16) : 0; return [n >> 16, (n >> 8) & 255, n & 255]; };
  const [p, q] = [h(a), h(b)];
  return '#' + p.map((v, i) => Math.round(v + (q[i] - v) * t).toString(16).padStart(2, '0')).join('');
}

const W = 360;
const H = 220;
const R = 170;
const CX = W / 2;
const CY = H;

export function useHomeHero() {
  return useQuery({ queryKey: ['home-hero'], queryFn: () => apiService.homeHero().then((r) => r.data as Hero), staleTime: 60_000 });
}

// Faint stars, fixed places (x, y as fractions of the sky, size).
const STARS: [number, number, number][] = [
  [0.06, 0.12, 1.4], [0.14, 0.32, 1], [0.22, 0.08, 1.8], [0.3, 0.22, 1.1], [0.38, 0.05, 1.3], [0.45, 0.3, 0.9],
  [0.55, 0.1, 1.5], [0.62, 0.26, 1], [0.7, 0.06, 1.2], [0.78, 0.18, 1.7], [0.86, 0.08, 1], [0.93, 0.28, 1.3],
  [0.1, 0.45, 0.8], [0.34, 0.42, 0.9], [0.66, 0.44, 0.8], [0.9, 0.46, 1], [0.5, 0.2, 0.7], [0.18, 0.2, 0.7],
];

/** The skyline at the foot of the sky (the Owner, 23 Dec 2026: "too clip
 *  art"): three layers of hills, each with its own light, a glow on the
 *  horizon, and a row of terraced houses with chimneys, a chapel and trees on
 *  the middle hill. Lights come on in the windows once it's dark. Colours
 *  come from the sky, so it all shifts with the time of day. */
function Skyline({ bottom, night }: { bottom: string; night: number }) {
  const far = mix(bottom, '#ffffff', 0.10);
  const mid = mix(bottom, '#0c2340', 0.30);
  const near = mix(bottom, '#0c2340', 0.50);
  const glow = night > 0.3 ? '#ffb27a' : '#ffffff';
  // Two little terraces either side of the middle (a phone shows x 205–595),
  // a chapel and trees: [x, width, roof height, chimney?]. Ground line y 74.
  const G = 74;
  const terrace: [number, number, number, boolean][] = [
    [212, 15, 11, true], [227, 15, 11, false], [242, 15, 11, true], [257, 15, 11, true],
    [520, 14, 10, true], [534, 14, 10, true], [548, 14, 10, false], [570, 17, 13, true],
  ];
  const lit: [number, number][] = [[217, G - 7], [246, G - 6], [262, G - 7], [525, G - 6], [553, G - 6], [575, G - 8]];
  return (
    <View pointerEvents="none" style={{ position: 'absolute', left: 0, right: 0, bottom: 0, height: 110 }}>
      <Svg width="100%" height="110" viewBox="0 0 800 110" preserveAspectRatio="xMidYMax slice">
        <Defs>
          <RadialGradient id="horizon" cx="50%" cy="100%" r="60%">
            <Stop offset="0" stopColor={glow} stopOpacity={night > 0.3 ? 0.26 : 0.2} />
            <Stop offset="1" stopColor={glow} stopOpacity="0" />
          </RadialGradient>
          <SvgGradient id="hFar" x1="0" y1="0" x2="0" y2="1">
            <Stop offset="0" stopColor={far} stopOpacity="0.5" />
            <Stop offset="1" stopColor={far} stopOpacity="0.12" />
          </SvgGradient>
          <SvgGradient id="hMid" x1="0" y1="0" x2="0" y2="1">
            <Stop offset="0" stopColor={mix(mid, '#ffffff', 0.12)} />
            <Stop offset="1" stopColor={mid} />
          </SvgGradient>
          <SvgGradient id="hNear" x1="0" y1="0" x2="0" y2="1">
            <Stop offset="0" stopColor={mix(near, '#ffffff', 0.10)} />
            <Stop offset="1" stopColor={near} />
          </SvgGradient>
        </Defs>
        <Path d="M0 0 H800 V110 H0 Z" fill="url(#horizon)" />
        <Path d="M0 58 C 90 36, 200 52, 300 42 S 500 24, 610 44 S 740 36, 800 44 L800 110 L0 110 Z" fill="url(#hFar)" />
        <Path d="M0 80 C 130 62, 240 76, 340 70 S 540 60, 660 72 S 760 68, 800 70 L800 110 L0 110 Z" fill="url(#hMid)" />
        {terrace.map(([x, w, h, ch], i) => (
          <React.Fragment key={i}>
            <Path d={`M${x} ${G} V${G - h} L${x + w / 2} ${G - h - 6} L${x + w} ${G - h} V${G} Z`} fill={mid} />
            {ch && <Path d={`M${x + w * 0.68} ${G - h - 3} h3 v-6 h-3 Z`} fill={mid} />}
          </React.Fragment>
        ))}
        <Path d={`M588 ${G} V${G - 18} L596 ${G - 26} L604 ${G - 18} V${G} Z M594 ${G - 26} V${G - 36} h4 V${G - 26} Z M596 ${G - 44} L599 ${G - 36} H593 Z`} fill={mid} />
        <Circle cx="282" cy={G - 6} r="8" fill={mid} />
        <Circle cx="292" cy={G - 4} r="6" fill={mid} />
        <Circle cx="508" cy={G - 5} r="7" fill={mid} />
        {night > 0.2 && lit.map(([x, y]) => (
          <Path key={x} d={`M${x} ${y} h3 v3 h-3 Z`} fill="#ffd98a" opacity={Math.min(1, night + 0.15)} />
        ))}
        <Path d="M0 96 C 120 84, 280 94, 420 88 S 660 82, 800 90 L800 110 L0 110 Z" fill="url(#hNear)" />
      </Svg>
    </View>
  );
}

function Glass({ children, s }: { children: React.ReactNode; s: any }) {
  return <View style={s.glass}>{children}</View>;
}

export default function SunriseHero({ todo, wide = false, top }: { todo?: React.ReactNode; wide?: boolean; top?: React.ReactNode }) {
  const c = useColors();
  const surface = useSurface();
  const s = useMemo(() => styles(c), [c]);
  const q = useHomeHero();
  const d = q.data;
  const hour = Number(new Date().toLocaleString('en-GB', { timeZone: APP_TZ, hour: 'numeric', hourCycle: 'h23' })) || 12;
  const sk = sky(hour);
  const { part } = sk;
  // The sky starts in the bar's own navy so the two read as one band. A team
  // leader's look paints the sky in their team's colours instead (their dark,
  // their mid, then their accent towards the horizon); the Loris look keeps
  // the sky of the time of day.
  const team = surface.team;
  const base = surface.light ? surface.bar : surface.deep;
  const live = skyNow();
  const s2: [string, string] = [live.top, live.bottom];
  const colours: [string, string] = team
    ? [base, mix(surface.light ? surface.bar : surface.mid, surface.accent, 0.45)]
    : s2;
  const arcEnd = team ? '#ffffff' : '#ff8fb8';
  const starAlpha = live.stars;
  const done = d?.week.sign_ups || 0;
  const goal = d?.week.goal || 0;
  const target = goal ? Math.min(1, done / goal) : 0;
  const frac = useClimb(target);
  const hit = goal > 0 && done >= goal;
  // The arc runs from the left (0) over the top to the right (goal hit).
  const a = Math.PI * (1 - frac);
  const sx = CX + R * Math.cos(a);
  const sy = CY - R * Math.sin(a);
  const greet = hour < 12 ? 'Morning' : live.phase === 'night' || (live.phase === 'twilight' && live.stars >= 0.5) || hour >= 18 ? 'Evening' : 'Afternoon';
  const arcW = wide ? 470 : undefined;
  const arcH = wide ? Math.round(H * (470 / W)) : H;

  const arc = (
    <View style={[s.arcBox, wide && { marginTop: 0, marginHorizontal: 0, width: arcW, height: arcH }]} pointerEvents="none">
      <Svg width={arcW || '100%'} height={arcH} viewBox={`0 0 ${W} ${H}`}>
        <Defs>
          <SvgGradient id="sun" x1="0" y1="0" x2="1" y2="0">
            <Stop offset="0" stopColor={surface.accent} />
            <Stop offset="1" stopColor={arcEnd} />
          </SvgGradient>
          <RadialGradient id="core" cx="40%" cy="35%" r="65%">
            <Stop offset="0" stopColor="#ffffff" />
            <Stop offset="1" stopColor={hit ? '#ffd877' : '#ffe9c4'} />
          </RadialGradient>
          <RadialGradient id="glow" cx="50%" cy="50%" r="50%">
            <Stop offset="0" stopColor="#fff3d6" stopOpacity="0.55" />
            <Stop offset="1" stopColor="#fff3d6" stopOpacity="0" />
          </RadialGradient>
        </Defs>
        <Circle cx={sx} cy={sy} r={hit ? 92 : 64} fill="url(#glow)" />
        <Path d={`M ${CX - R} ${CY} A ${R} ${R} 0 0 1 ${CX + R} ${CY}`} stroke="rgba(255,255,255,0.16)" strokeWidth={3}
          fill="none" strokeLinecap="round" />
        {frac > 0 && (
          <>
            <Path d={`M ${CX - R} ${CY} A ${R} ${R} 0 0 1 ${sx} ${sy}`} stroke="url(#sun)" strokeWidth={16} fill="none" strokeLinecap="round" opacity={0.18} />
            <Path d={`M ${CX - R} ${CY} A ${R} ${R} 0 0 1 ${sx} ${sy}`} stroke="url(#sun)" strokeWidth={5} fill="none" strokeLinecap="round" />
          </>
        )}
        <Circle cx={sx} cy={sy} r={34} fill="#ffffff" opacity={0.08} />
        <Circle cx={sx} cy={sy} r={24} fill="#ffffff" opacity={0.16} />
        <Circle cx={sx} cy={sy} r={hit ? 18 : 15} fill="url(#core)" />
      </Svg>
      <View style={[s.count, wide && { bottom: 34 }]}>
        <Text style={[s.big, wide && { fontSize: 96, lineHeight: 100 }]}>{done}<Text style={s.of}>{goal ? ` / ${goal}` : ''}</Text></Text>
        <Text style={s.cap}>Sign-ups this week</Text>
      </View>
    </View>
  );

  const lw = d?.office;
  const lwGoal = lw?.goal || 200;
  return (
    <View style={[s.wrap, { paddingTop: 4, paddingBottom: wide ? 0 : 40 }, wide && { minHeight: 380, paddingHorizontal: 48 }]} testID="sunrise-hero">
      <LinearGradient colors={[colours[0], mix(colours[0], colours[1], 0.55), colours[1]]} locations={[0, 0.55, 1]} style={StyleSheet.absoluteFill} />
      {/* A fine grain over the sky so it reads as light, not a flat fill (web). */}
      <View pointerEvents="none" style={StyleSheet.absoluteFill} {...({ dataSet: { grain: '1' } } as any)} />
      <Svg pointerEvents="none" style={StyleSheet.absoluteFill} width="100%" height="100%" viewBox="0 0 100 100" preserveAspectRatio="none">
        {STARS.map(([x, y, r], i) => (
          <Circle key={i} cx={x * 100} cy={y * 100} r={r * 0.18} fill="#ffffff" opacity={starAlpha * (0.5 + (i % 3) * 0.25)} />
        ))}
      </Svg>
      {/* The mark, big and faded in the sky's corner: the TLG sunrise, or a
          team's cut-out logo in white. */}
      <View pointerEvents="none" style={[hs.mark, wide && { right: 40, top: 10 }]}>
        {!team ? null
          : team.logo && team.clear ? <Image source={{ uri: team.logo }} style={{ width: wide ? 240 : 170, height: wide ? 240 : 170, tintColor: '#ffffff', opacity: 0.12 }} resizeMode="contain" />
          : null}
      </View>
      <Skyline bottom={colours[1]} night={starAlpha} />
      {wide ? (
        <View style={s.wideRow}>
          <View style={{ flex: 1, minWidth: 0, paddingTop: 28, gap: 6 }}>
            <HeroBrand />
            <Text style={[s.hello, { fontSize: 36 }]} numberOfLines={1}>{greet}{d?.first_name ? `, ${d.first_name}` : ''}</Text>
            <Text style={[s.line, { fontSize: 16 }]}>{d ? voice(goal - done, done, goal) : ' '}</Text>
            {todo ? <View style={{ marginTop: 6 }}>{todo}</View> : null}
            {d && (
              <View style={s.tiles}>
                <Glass s={s}>
                  <Text style={s.tileCap}>200 LW</Text>
                  <Text style={s.tileBig}>{lw?.sales || 0}<Text style={s.tileOf}> / {lwGoal}</Text></Text>
                  <View style={s.tileTrack}>
                    {(lw?.teams || []).filter((t) => t.sales > 0).map((t) => (
                      <View key={t.id || 'office'} style={{ width: `${Math.min(100, (t.sales / lwGoal) * 100)}%` as any, backgroundColor: t.colour === '#0c2340' ? '#ffffff' : t.colour }} />
                    ))}
                  </View>
                </Glass>
                <Glass s={s}>
                  <Text style={s.tileCap}>Your average day</Text>
                  <Text style={s.tileBig}>{d.per_day?.doors ?? 0}<Text style={s.tileOf}> doors</Text></Text>
                  <Text style={s.tileSub}>{d.per_day?.pitched ?? 0} pitched · {d.per_day?.closed ?? 0} closed · {d.per_day?.sign_ups ?? 0} sign-ups</Text>
                </Glass>
                {d.win ? (
                  <Glass s={s}>
                    <Text style={s.tileCap}>Best day</Text>
                    <Text style={s.tileBig} numberOfLines={1}>{d.win.name}</Text>
                    <Text style={s.tileSub} numberOfLines={1}>{d.win.text}</Text>
                  </Glass>
                ) : null}
              </View>
            )}
          </View>
          {arc}
        </View>
      ) : (
        <>
          {top}
          <View style={s.head}>
            <Text style={s.hello} numberOfLines={1}>{greet}{d?.first_name ? `, ${d.first_name}` : ''}</Text>
            <Text style={s.line}>{d ? voice(goal - done, done, goal) : ' '}</Text>
            {team ? <Text style={hs.powered}>Powered by {ORG_NAME}</Text> : null}
            {todo ? <View style={{ marginTop: 10 }}>{todo}</View> : null}
          </View>
          {arc}
        </>
      )}
    </View>
  );
}

/** The office's mark on the sky: a team leader's own logo and team name, or
 *  the TLG logo and the office's name (the Owner, 23 Dec 2026). */
export function HeroBrand({ compact = false }: { compact?: boolean }) {
  const surface = useSurface();
  const team = surface.team;
  return (
    <View style={hs.brand} testID="hero-brand">
      {team?.logo ? (
        <View style={hs.brandTile}><Image source={{ uri: team.logo }} style={{ width: '100%', height: '100%' }} resizeMode="contain" /></View>
      ) : !team ? (
        IS_BLOSSOM ? <VertexMark size={30} gradient tile /> : <VertexMark size={30} gradient />
      ) : null}
      {!compact && <Text style={hs.brandName} numberOfLines={1}>{team?.name || ORG_NAME}</Text>}
    </View>
  );
}

function openMenu() {
  try { window.dispatchEvent(new Event('hub:menu')); } catch { /* native */ }
}

function Bell({ unread }: { unread: number }) {
  return (
    <Pressable onPress={() => router.push('/notifications' as never)} style={hs.btn} accessibilityRole="button"
      accessibilityLabel={unread > 0 ? `Inbox, ${unread} unread` : 'Inbox'} testID="hero-bell">
      <Ionicons name="notifications-outline" size={22} color="#ffffff" />
      {unread > 0 && <View style={hs.badge}><Text style={hs.badgeText}>{unread > 99 ? '99+' : unread}</Text></View>}
    </Pressable>
  );
}

/** The new Home on a phone has no bar: the menu and bell sit in the sky. */
export function HeroTopRow({ unread }: { unread: number }) {
  const insets = useDeviceInsets();
  return (
    <View style={[hs.row, { paddingTop: insets.top + 6 }]}>
      <Pressable onPress={openMenu} style={hs.btn} accessibilityRole="button" accessibilityLabel="Open menu" testID="hero-menu">
        <Ionicons name="menu" size={24} color="#ffffff" />
      </Pressable>
      <HeroBrand />
      <Bell unread={unread} />
    </View>
  );
}

/** Once the sky has scrolled away, a frosted bar fades in with the menu,
 *  "Home" and the bell, like an iPhone app's big title collapsing. */
export function CompactBar({ scrollY, unread }: { scrollY: { value: number }; unread: number }) {
  const insets = useDeviceInsets();
  const surface = useSurface();
  const week = useHomeHero().data?.week;
  const style = useAnimatedStyle(() => {
    const t = Math.min(1, Math.max(0, (scrollY.value - 180) / 60));
    return { opacity: t, transform: [{ translateY: (1 - t) * -8 }] };
  });
  return (
    <Animated.View pointerEvents="box-none" style={[hs.compact, { paddingTop: insets.top, backgroundColor: glassColour(surface.team ? surface.deep : SKY_TOP, 0.9) }, style]}
      {...({ dataSet: { glass: 'bar' } } as any)}>
      <View style={hs.compactRow}>
        <Pressable onPress={openMenu} style={hs.btn} accessibilityRole="button" accessibilityLabel="Open menu">
          <Ionicons name="menu" size={22} color="#ffffff" />
        </Pressable>
        <Text style={hs.compactTitle}>{week ? `${week.sign_ups}${week.goal ? ` / ${week.goal}` : ''} this week` : 'Home'}</Text>
        <Bell unread={unread} />
      </View>
    </Animated.View>
  );
}

/** Pitch · Planner · Bells · Quality (or COD): round buttons under the sky. */
export function QuickRow({ items }: { items: { label: string; icon: any; route: string; testKey?: string }[] }) {
  const c = useColors();
  return (
    <View style={hs.quick}>
      {items.map((a) => (
        <Pressable key={a.label} onPress={() => router.push(a.route as never)} style={hs.quickItem} accessibilityRole="button" testID={`home-action-${a.testKey || a.label}`}>
          <View style={[hs.quickIcon, { backgroundColor: c.background }]}><Ionicons name={a.icon} size={22} color={c.primary} /></View>
          <Text style={[hs.quickLabel, { color: c.text }]} numberOfLines={1}>{a.label}</Text>
        </Pressable>
      ))}
    </View>
  );
}

const hs = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginHorizontal: -10, zIndex: 2 },
  btn: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  badge: { position: 'absolute', top: 4, right: 2, minWidth: 18, height: 18, borderRadius: 9, paddingHorizontal: 4, backgroundColor: '#ef4f6a',
    alignItems: 'center', justifyContent: 'center' },
  badgeText: { color: '#fff', fontSize: 11, fontFamily: fonts.bodySemibold },
  mark: { position: 'absolute', right: -30, top: 40 },
  lw: { alignSelf: 'flex-start', marginTop: 10, paddingHorizontal: 12, paddingVertical: 7, borderRadius: 999, gap: 5,
    backgroundColor: 'rgba(255,255,255,0.14)', borderWidth: 1, borderColor: 'rgba(255,255,255,0.22)' },
  lwText: { fontFamily: fonts.bodySemibold, fontSize: 13, color: 'rgba(255,255,255,0.9)' },
  lwNum: { fontFamily: fonts.display, fontSize: 15, color: '#ffffff' },
  lwDots: { flexDirection: 'row', height: 3, borderRadius: 2, overflow: 'hidden', gap: 2 },
  lwDot: { height: 3, borderRadius: 2 },
  brand: { flexDirection: 'row', alignItems: 'center', gap: 8, flexShrink: 1 },
  brandTile: { width: 30, height: 30, borderRadius: 9, backgroundColor: '#ffffff', padding: 4 },
  brandName: { flexShrink: 1, fontFamily: fonts.displayBlack, fontSize: 16, color: '#ffffff' },
  powered: { fontFamily: fonts.bodySemibold, fontSize: 11, letterSpacing: 0.3, color: 'rgba(255,255,255,0.75)', marginTop: 6 },
  compact: { position: 'absolute', top: 0, left: 0, right: 0, zIndex: 40 },
  compactRow: { height: 48, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 6 },
  compactTitle: { fontFamily: fonts.display, fontSize: 17, color: '#ffffff' },
  quick: { flexDirection: 'row', justifyContent: 'space-between', gap: 8 },
  quickItem: { flex: 1, alignItems: 'center', gap: 6 },
  quickIcon: { width: 54, height: 54, borderRadius: 27, alignItems: 'center', justifyContent: 'center',
    shadowColor: '#0c2340', shadowOpacity: 0.08, shadowRadius: 10, shadowOffset: { width: 0, height: 4 }, elevation: 2 },
  quickLabel: { fontFamily: fonts.bodyMedium, fontSize: 13 },
});

/** The week's best day so far (full look): one row in a list. */
export function WinRow() {
  const w = useHomeHero().data?.win;
  if (!w) return null;
  return (
    <ListGroup title="Best day this week" testID="hero-win">
      <ListRow icon="trophy" title={w.name} sub={w.text.replace(/^\s*·\s*/, '')} />
    </ListGroup>
  );
}

/** The top of the white sheet: this week's numbers and 200 LW by team. */
export function HeroSheetTop() {
  const c = useColors();
  const s = useMemo(() => styles(c), [c]);
  const d = useHomeHero().data;
  if (!d) return null;
  // Right under the sunrise: your average day this week against the Law of
  // Averages (the Owner, 23 Dec 2026: averages, clearly "a day").
  const pd = d.per_day || { sign_ups: 0, doors: 0, spoken: 0, pitched: 0, closed: 0 };
  const aim = d.aims || { sign_ups: 4, doors: 120, spoken: 70, pitched: 25, closed: 15 };
  const days = d.field_days || 0;
  const stats = [
    { n: pd.doors, aim: aim.doors, label: 'Doors' },
    { n: (pd as any).spoken ?? 0, aim: (aim as any).spoken ?? 70, label: 'Spoken' },
    { n: pd.pitched, aim: aim.pitched, label: 'Pitched' },
    { n: pd.closed, aim: aim.closed, label: 'Closed' },
    { n: pd.sign_ups, aim: aim.sign_ups, label: 'Sign-ups' },
  ];
  return (
    <View style={s.avgPanel} testID="hero-averages">
      <View style={s.avgHead}>
        <Text style={s.head2}>Your average day</Text>
        <Text style={s.avgNote}>{days ? `${days} day${days === 1 ? '' : 's'} in` : 'No breakdowns yet'}</Text>
      </View>
      <View style={s.stats}>
        {stats.map((x) => {
          // Just the numbers in one row (the Owner, 23 Dec 2026: no discs, no
          // bars): each step centred, its aim underneath, green with a tick
          // once it's hit.
          const hit = days > 0 && x.n >= x.aim;
          return (
            <View key={x.label} style={s.stat}>
              <Text style={[s.statN, hit && { color: c.green }]} numberOfLines={1}>{days ? x.n : '–'}</Text>
              <Text style={s.statL} numberOfLines={1}>{x.label}</Text>
              <Text style={[s.statAim, hit && { color: c.green }]} numberOfLines={1}>{hit ? `✓ ${x.aim}` : `of ${x.aim}`}</Text>
            </View>
          );
        })}
      </View>
    </View>
  );
}

/** 200 LW on the sky, under the greeting: the office's week against 200. */
export function LwChip() {
  const d = useHomeHero().data;
  if (!d) return null;
  const teams = d.office.teams.filter((t) => t.sales > 0);
  return (
    <View style={hs.lw} {...({ dataSet: { glass: '1' } } as any)} testID="hero-200lw">
      <Text style={hs.lwText}>🐒 200 LW  <Text style={hs.lwNum}>{d.office.sales}</Text> / {d.office.goal || 200}</Text>
      <View style={hs.lwDots}>
        {teams.map((t) => <View key={t.id || 'office'} style={[hs.lwDot, { backgroundColor: t.colour === '#0c2340' ? '#ffffff' : t.colour, flex: t.sales }]} />)}
      </View>
    </View>
  );
}

const styles = (c: any) => StyleSheet.create({
  wrap: { minHeight: 330, overflow: 'hidden', paddingHorizontal: 22 },
  head: { zIndex: 1 },
  hello: { fontFamily: fonts.displayBlack, fontSize: 32, color: '#ffffff' },
  line: { fontFamily: fonts.body, fontSize: 16, color: 'rgba(255,255,255,0.9)', marginTop: 2 },
  arcBox: { marginTop: 8, marginHorizontal: -22, height: H, alignItems: 'center' },
  count: { position: 'absolute', bottom: 20, left: 0, right: 0, alignItems: 'center' },
  big: { fontFamily: fonts.displayBlack, fontSize: 76, color: '#ffffff', lineHeight: Platform.OS === 'web' ? 80 : undefined },
  of: { fontFamily: fonts.bodySemibold, fontSize: 24, color: 'rgba(255,255,255,0.85)' },
  cap: { fontFamily: fonts.bodySemibold, fontSize: 16, color: 'rgba(255,255,255,0.9)' },
  wideRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 32, width: '100%', maxWidth: 1100, alignSelf: 'center' },
  tiles: { flexDirection: 'row', flexWrap: 'wrap', gap: 12, marginTop: 18 },
  glass: { minWidth: 150, flexGrow: 1, flexBasis: 150, maxWidth: 240, paddingVertical: 4, gap: 2 },
  tileCap: { fontFamily: fonts.bodySemibold, fontSize: 15, color: 'rgba(255,255,255,0.85)' },
  tileBig: { fontFamily: fonts.display, fontSize: 30, color: '#ffffff' },
  tileOf: { fontFamily: fonts.body, fontSize: 14, color: 'rgba(255,255,255,0.8)' },
  tileSub: { fontFamily: fonts.body, fontSize: 13, color: 'rgba(255,255,255,0.85)' },
  tileTrack: { flexDirection: 'row', height: 6, borderRadius: 999, overflow: 'hidden', backgroundColor: 'rgba(255,255,255,0.18)', marginTop: 6 },
  head2: { fontFamily: fonts.displayBlack, fontSize: 20, color: c.text },
  avgHead: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between' },
  avgPanel: { backgroundColor: c.background, borderRadius: 24, paddingVertical: 16, paddingHorizontal: 14,
    shadowColor: '#0c2340', shadowOpacity: 0.08, shadowRadius: 18, shadowOffset: { width: 0, height: 6 }, elevation: 3 },
  avgNote: { fontFamily: fonts.body, fontSize: 14, color: c.textMuted },
  statAim: { fontFamily: fonts.body, fontSize: 12, color: c.textMuted, marginTop: 1 },
  stats: { flexDirection: 'row', marginTop: 14 },
  stat: { flex: 1, alignItems: 'center', minWidth: 0 },
  statN: { fontFamily: fonts.displayBlack, fontSize: 28, color: c.text },
  statL: { fontFamily: fonts.bodySemibold, fontSize: 13, color: c.text, marginTop: 2 },
  lwBlock: { flexDirection: 'row', alignItems: 'flex-end', gap: 12, paddingTop: 16, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: c.border },
  lwTeams: { fontFamily: fonts.body, fontSize: 13, color: c.textMuted, marginTop: 4 },
  lwBig: { fontFamily: fonts.display, fontSize: 28, color: c.text },
  lwOf: { fontFamily: fonts.body, fontSize: 15, color: c.textMuted },
  pills: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 8 },
  pill: { paddingHorizontal: 12, height: 30, borderRadius: 999, justifyContent: 'center' },
  pillText: { fontFamily: fonts.bodySemibold, fontSize: 13 },
  lwRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  lwNum: { fontFamily: fonts.bodySemibold, fontSize: 14, color: c.text },
  track: { flexDirection: 'row', height: 8, borderRadius: 999, overflow: 'hidden', backgroundColor: c.border, marginTop: 8 },
  legend: { flexDirection: 'row', flexWrap: 'wrap', columnGap: 14, rowGap: 4, marginTop: 6 },
  legendText: { fontFamily: fonts.body, fontSize: 12, color: c.textMuted },
});

/** 200 LW in the sheet (full look): a list like the rest of Home, one row
 *  per first-gen team in its colour, the office's total on the heading. */
export function LwSection() {
  const d = useHomeHero().data;
  if (!d) return null;
  const teams = d.office.teams.filter((t) => t.sales > 0).sort((a, b) => b.sales - a.sales);
  return (
    <ListGroup title="200 LW" right={`${d.office.sales} / ${d.office.goal || 200} this week`} testID="hero-200lw">
      {teams.map((t) => (
        <ListRow key={t.id || 'office'} dot={t.colour === '#0c2340' ? '#1d4f86' : t.colour} title={t.name} value={t.sales} strong />
      ))}
    </ListGroup>
  );
}
