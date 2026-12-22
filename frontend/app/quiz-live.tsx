import { cta } from '../src/theme/look';
import { LoadingSkeleton } from '../src/components/ui/LoadingSkeleton';
/**
 * Quiz time (route: /quiz-live), the Owner, 30 Nov 2026: a live quiz in the
 * Academy room, Kahoot style.
 *
 * The Owner (any Admin) picks one of the Academy quizzes and starts it; every
 * new start gets a push and a "Quiz time!" card on Home. Each question opens
 * on everyone's phone with a countdown; they tap one of four answers; faster
 * right answers score more. The Owner's screen (best on a laptop or the TV)
 * shows how many picked each answer, then the answer and the leaderboard.
 * When it finishes, each person's answers save into their workbook.
 * (routes/academy_live.py)
 */
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { View, Text, ScrollView, StyleSheet, Pressable, ActivityIndicator, useWindowDimensions } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useColors, fonts } from '../src/theme/ThemeContext';
import { brand } from '../src/theme/brand';
import { api } from '../src/api/client';
import { useTabBarClearance } from '../src/customization/CustomTabBar';
import { toast } from '../src/utils/toast';
import { useAuth } from '../src/auth/AuthContext';
import { DAY1_QUIZZES, type Quiz } from '../src/academy/day1';
import { DAY2_QUIZZES } from '../src/academy/day2';
import { MEETING_QUIZZES, MEETING_DAY } from '../src/academy/meetingQuizzes';

type Row = { user_id: string; name: string; points: number; right: number; rank: number };
type Live = {
  id: string; day: 1 | 2 | 3; quiz_id: string; n: number; status: 'lobby' | 'question' | 'reveal' | 'done';
  q: number | null; seconds: number; remaining: number | null; host: boolean; host_name: string; joined: boolean;
  players: number; answered: number; counts: number[] | null; correct: number | null;
  my_answer: { a: number; right: boolean; points: number } | null; me: Row | null; board: Row[];
};

const SHAPES = ['▲', '◆', '●', '■'];
const SWATCH = [
  { bg: brand.leaf, fg: brand.paper },
  { bg: brand.lime, fg: brand.deep },
  { bg: brand.amber, fg: brand.deep },
  { bg: brand.rose, fg: brand.deep },
];
const SECONDS = 15;

const quizOf = (day?: number, id?: string): Quiz | undefined =>
  (day === MEETING_DAY ? MEETING_QUIZZES : day === 2 ? DAY2_QUIZZES : DAY1_QUIZZES).find((q) => q.id === id);
const errText = (e: any, fallback: string) => (typeof e?.response?.data?.detail === 'string' ? e.response.data.detail : fallback);
const ord = (n: number) => `${n}${n % 100 >= 11 && n % 100 <= 13 ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] || 'th'}`;

export default function QuizLiveScreen() {
  const c = useColors();
  const { width } = useWindowDimensions();
  const wide = width >= 900;
  const s = useMemo(() => styles(c, wide), [c, wide]);
  const qc = useQueryClient();
  const tabClear = useTabBarClearance();
  const [busy, setBusy] = useState(false);
  const { user } = useAuth();
  const isAdmin = (user as any)?.role === 'admin' && !(user as any)?.is_viewer;

  const q = useQuery({
    queryKey: ['quiz-live'],
    queryFn: async () => (await api.get('/academy/live')).data as { session: Live | null },
    // Fast while a quiz is on, so phones keep up with the host's screen
    // (the Owner, 22 Dec 2026: 1.5s felt laggy); slow when there's nothing on.
    refetchInterval: (query: any) => {
      const st = query?.state?.data?.session?.status;
      return st && st !== 'done' ? 500 : 3000;
    },
    refetchIntervalInBackground: true,
  });
  const live = q.data?.session || null;
  // An Admin can play on a second device (the Owner, 21 Dec 2026): "Play on
  // this device" turns this screen into a player's, remembered on the device.
  const [asPlayer, setAsPlayer] = useState<boolean>(() => {
    try { return typeof localStorage !== 'undefined' && localStorage.getItem('loris.quizPlayer') === '1'; } catch { return false; }
  });
  const playHere = (v: boolean) => {
    setAsPlayer(v);
    try { localStorage.setItem('loris.quizPlayer', v ? '1' : '0'); } catch { /* ignore */ }
  };
  const set = (v: Live) => qc.setQueryData(['quiz-live'], { session: v });
  const call = async (fn: () => Promise<any>, fallback: string) => {
    if (busy) return;
    setBusy(true);
    try { const r = await fn(); if (r?.data?.id) set(r.data); } catch (e) { toast.error(errText(e, fallback)); } finally { setBusy(false); }
  };

  // The countdown, ticking on this phone from what the server last said.
  const [now, setNow] = useState(Date.now());
  const endAt = useRef<number | null>(null);
  useEffect(() => {
    endAt.current = live?.status === 'question' && live.remaining != null ? Date.now() + live.remaining * 1000 : null;
  }, [live?.status, live?.q, live?.remaining]);
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 250); return () => clearInterval(t); }, []);
  const left = endAt.current != null ? Math.max(0, Math.ceil((endAt.current - now) / 1000)) : null;

  // Join as soon as a new start opens it.
  useEffect(() => {
    if (live && (!live.host || asPlayer) && !live.joined && live.status !== 'done') {
      api.post(`/academy/live/${live.id}/join`).then((r) => set(r.data)).catch(() => {});
    }
  }, [live?.id, live?.joined, live?.host, live?.status, asPlayer]);

  // The host's screen shows the answer when the time's up or everyone's answered.
  const revealed = useRef<string>('');
  useEffect(() => {
    if (!live?.host || asPlayer || live.status !== 'question') return;
    const key = `${live.id}:${live.q}`;
    const allIn = live.players > 0 && live.answered >= live.players;
    if ((left === 0 || allIn) && revealed.current !== key) {
      revealed.current = key;
      api.post(`/academy/live/${live.id}/reveal`).then((r) => set(r.data)).catch(() => {});
    }
  }, [left, live?.answered, live?.players, live?.status, live?.q, live?.host]);

  if (q.isLoading) return <View style={s.center}><LoadingSkeleton kind="page" color={brand.lime} /></View>;
  const quiz = quizOf(live?.day, live?.quiz_id);
  const question = live && quiz && live.q != null ? quiz.qs[live.q] : undefined;
  const isHost = !!live?.host && !asPlayer;

  // ── Host: pick a quiz (nothing running) ──
  const picker = (
    <View>
      <Text style={s.title}>Quiz time</Text>
      <Text style={s.lead}>Pick a quiz. A morning meeting quiz opens on everyone’s phone; an Academy quiz on every new start’s. They get a notification to join.</Text>
      {[{ day: MEETING_DAY, label: 'Morning meeting', quizzes: MEETING_QUIZZES }, { day: 1, label: 'BA Academy Day 1', quizzes: DAY1_QUIZZES }, { day: 2, label: 'BA Academy Day 2', quizzes: DAY2_QUIZZES }].map((g) => (
        <View key={g.day} style={{ marginTop: 18 }}>
          <Text style={s.kicker}>{g.label}</Text>
          {g.quizzes.map((qz) => (
            <Pressable key={qz.id} style={s.pick} accessibilityRole="button" testID={`quiz-start-${g.day}-${qz.id}`}
              onPress={() => call(() => api.post('/academy/live', { day: g.day, quiz_id: qz.id, n: qz.qs.length }), 'Couldn’t start the quiz')}>
              <View style={{ flex: 1 }}>
                <Text style={s.pickTitle}>{qz.title}</Text>
                <Text style={s.mutedInk}>{qz.qs.length} questions</Text>
              </View>
              <Ionicons name="play" size={20} color={brand.lime} />
            </Pressable>
          ))}
        </View>
      ))}
    </View>
  );

  const board = (rows: Row[], max = 5) => (
    <View style={s.board}>
      <Text style={s.boardTitle}>Leaderboard</Text>
      {rows.slice(0, max).map((r, i) => (
        <View key={r.user_id} style={[s.boardRow, i === 0 && s.boardFirst]}>
          <Text style={[s.boardRank, i === 0 && { color: brand.deep }]}>{r.rank}</Text>
          <Text style={[s.boardName, i === 0 && { color: brand.deep }]} numberOfLines={1}>{r.name}</Text>
          <Text style={[s.boardPts, i === 0 && { color: brand.deep }]}>{r.points.toLocaleString('en-GB')}</Text>
        </View>
      ))}
      {!rows.length && <Text style={s.mutedInk}>Nobody’s joined yet.</Text>}
    </View>
  );

  const options = (mode: 'host' | 'player') => question ? (
    <View style={s.grid}>
      {question.o.map((o, i) => {
        const showRight = live?.status === 'reveal' || live?.status === 'done';
        const right = showRight && live?.correct === i;
        const dim = showRight && !right;
        const mine = live?.my_answer?.a === i;
        const count = live?.counts?.[i];
        const total = Math.max(1, live?.answered || 0);
        return (
          <Pressable key={i} disabled={mode === 'host' || !!live?.my_answer || live?.status !== 'question'}
            onPress={() => call(() => api.post(`/academy/live/${live!.id}/answer`, { q: live!.q, a: i }), 'Too late for that one')}
            style={[s.opt, { backgroundColor: SWATCH[i].bg }, dim && { opacity: 0.35 }, mine && s.optMine, right && s.optRight]}
            accessibilityRole="button" accessibilityLabel={o} testID={`quiz-opt-${i}`}>
            {mode === 'host' && count != null && (
              <View style={[s.optFill, { width: `${Math.round((count / total) * 100)}%` as any }]} />
            )}
            <Text style={[s.optShape, { color: SWATCH[i].fg }]}>{SHAPES[i]}</Text>
            <Text style={[s.optText, { color: SWATCH[i].fg }]}>{o}</Text>
            {mode === 'host' && count != null && <Text style={[s.optCount, { color: SWATCH[i].fg }]}>{count}</Text>}
            {right && <Ionicons name="checkmark-circle" size={22} color={SWATCH[i].fg} />}
          </Pressable>
        );
      })}
    </View>
  ) : null;

  const header = live && quiz ? (
    <View style={s.top}>
      <Text style={s.kicker}>Quiz time · {quiz.title}</Text>
      {live.q != null && <Text style={s.mutedInk}>Question {live.q + 1} of {live.n}</Text>}
    </View>
  ) : null;

  let body: React.ReactNode = null;
  if (!live || live.status === 'done') {
    const finished = live && live.status === 'done';
    body = (
      <View>
        {finished && !isAdmin && live!.q != null ? (
          <View>
            <Text style={s.title}>Quiz finished</Text>
            {live!.me ? <Text style={s.big}>You came {ord(live!.me.rank)} with {live!.me.points.toLocaleString('en-GB')} points</Text> : null}
            {live!.day !== MEETING_DAY ? <Text style={s.lead}>Your answers are saved in your workbook.</Text> : null}
            <View style={{ marginTop: 16 }}>{board(live!.board)}</View>
          </View>
        ) : null}
        {finished && isAdmin && live!.q != null ? (
          <View style={{ marginBottom: 24 }}>
            <Text style={s.title}>Final scores</Text>
            {live!.day !== MEETING_DAY ? <Text style={s.lead}>Everyone’s answers are saved in their workbooks.</Text> : null}
            <View style={{ marginTop: 16 }}>{board(live!.board, 10)}</View>
          </View>
        ) : null}
        {isAdmin ? picker : !finished || live!.q == null ? <Text style={s.lead}>There’s no quiz on right now.</Text> : null}
      </View>
    );
  } else if (isHost) {
    const last = (live.q ?? -1) + 1 >= live.n;
    body = (
      <View>
        {header}
        {live.status === 'lobby' ? (
          <View>
            <Text style={s.title}>{live.players} joined</Text>
            <Text style={s.lead}>Get everyone to open the app and tap Quiz time.</Text>
            <View style={s.names}>{live.board.map((r) => <Text key={r.user_id} style={s.nameChip}>{r.name}</Text>)}</View>
            <Pressable style={s.cta} onPress={() => call(() => api.post(`/academy/live/${live.id}/question`, { q: 0, correct: quiz!.qs[0].a, seconds: SECONDS }), 'Couldn’t open it')} testID="quiz-first">
              <Text style={s.ctaText}>First question</Text>
            </Pressable>
            <Pressable style={[s.ghost, { marginTop: 12, alignSelf: 'flex-start' }]} onPress={() => playHere(true)} testID="quiz-play-here">
              <Text style={s.ghostText}>Play on this device (keep hosting on your laptop)</Text>
            </Pressable>
            {/* Started the wrong one? End it (nothing has been asked, so nothing is saved) and pick again. */}
            <Pressable style={[s.ghost, { marginTop: 12, alignSelf: 'flex-start' }]} onPress={() => call(() => api.post(`/academy/live/${live.id}/end`), 'Couldn’t change it')} testID="quiz-change">
              <Text style={s.ghostText}>Pick a different quiz</Text>
            </Pressable>
          </View>
        ) : (
          <View style={wide ? s.cols : undefined}>
            <View style={wide ? { flex: 1.6 } : undefined}>
              <Text style={s.question}>{question?.p}</Text>
              <View style={s.metaRow}>
                {live.status === 'question' ? <Text style={s.timer}>{left ?? live.seconds}</Text> : null}
                <Text style={s.mutedInk}>{live.answered} of {live.players} answered</Text>
              </View>
              {options('host')}
              {live.status === 'reveal' && question?.w ? <Text style={s.why}>{question.w}</Text> : null}
              <View style={s.btnRow}>
                {live.status === 'question' ? (
                  <Pressable style={s.cta} onPress={() => call(() => api.post(`/academy/live/${live.id}/reveal`), 'Couldn’t show it')}>
                    <Text style={s.ctaText}>Show the answer</Text>
                  </Pressable>
                ) : last ? (
                  <Pressable style={s.cta} onPress={() => call(() => api.post(`/academy/live/${live.id}/end`), 'Couldn’t finish it')} testID="quiz-finish">
                    <Text style={s.ctaText}>Finish and show final scores</Text>
                  </Pressable>
                ) : (
                  <Pressable style={s.cta} onPress={() => call(() => api.post(`/academy/live/${live.id}/question`, { q: (live.q ?? 0) + 1, correct: quiz!.qs[(live.q ?? 0) + 1].a, seconds: SECONDS }), 'Couldn’t open it')} testID="quiz-next">
                    <Text style={s.ctaText}>Next question</Text>
                  </Pressable>
                )}
                <Pressable style={s.ghost} onPress={() => call(() => api.post(`/academy/live/${live.id}/end`), 'Couldn’t finish it')}>
                  <Text style={s.ghostText}>End quiz</Text>
                </Pressable>
              </View>
            </View>
            {live.status === 'reveal' || wide ? <View style={wide ? { flex: 1 } : { marginTop: 20 }}>{board(live.board)}</View> : null}
          </View>
        )}
      </View>
    );
  } else {
    // A player's phone (a new start, or anyone in a morning meeting quiz).
    body = (
      <View>
        {header}
        {live?.host && asPlayer ? (
          <Pressable style={[s.ghost, { marginTop: 0, marginBottom: 12, alignSelf: 'flex-start' }]} onPress={() => playHere(false)} testID="quiz-host-here">
            <Text style={s.ghostText}>Host on this device instead</Text>
          </Pressable>
        ) : null}
        {live.status === 'lobby' && (
          <View style={s.waitBox}>
            <Text style={s.title}>You’re in!</Text>
            <Text style={s.lead}>Waiting for {live.host_name || 'the Owner'} to start. {live.players} joined so far.</Text>
          </View>
        )}
        {(live.status === 'question' || live.status === 'reveal') && (
          <View>
            <View style={s.metaRow}>
              {live.status === 'question' ? <Text style={s.timer}>{left ?? live.seconds}</Text> : null}
              {live.me ? <Text style={s.mutedInk}>{live.me.points.toLocaleString('en-GB')} points · {ord(live.me.rank)}</Text> : null}
            </View>
            <Text style={s.question}>{question?.p}</Text>
            {live.status === 'question' && live.my_answer ? (
              <View style={s.waitBox}>
                <Text style={s.big}>Locked in</Text>
                <Text style={s.lead}>Eyes on the big screen for the answer.</Text>
              </View>
            ) : live.status === 'question' && left === 0 ? (
              <View style={s.waitBox}><Text style={s.big}>Time’s up</Text></View>
            ) : options('player')}
            {live.status === 'reveal' && (
              <View style={[s.result, live.my_answer?.right ? s.resultGood : s.resultBad]}>
                <Text style={s.resultTitle}>{live.my_answer ? (live.my_answer.right ? `Right! +${live.my_answer.points}` : 'Not this time') : 'No answer'}</Text>
                {question?.w ? <Text style={s.resultText}>{question.w}</Text> : null}
              </View>
            )}
          </View>
        )}
      </View>
    );
  }

  return (
    <ScrollView style={s.page} contentContainerStyle={[s.content, { paddingBottom: 40 + tabClear }]}>
      <View style={s.shell}>{body}</View>
    </ScrollView>
  );
}

const styles = (c: any, wide: boolean) => StyleSheet.create({
  page: { flex: 1, backgroundColor: brand.deep },
  content: { padding: wide ? 32 : 16 },
  shell: { width: '100%', maxWidth: wide ? 1200 : 560, alignSelf: 'center' },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: brand.deep },
  top: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 12, marginBottom: 16, flexWrap: 'wrap' },
  kicker: { fontFamily: fonts.bodyBold, fontSize: 13, letterSpacing: 0.8, textTransform: 'uppercase', color: brand.lime },
  title: { fontFamily: fonts.displayBlack, fontSize: wide ? 40 : 30, color: c.inkText },
  big: { fontFamily: fonts.displayBlack, fontSize: 24, color: c.inkText, marginTop: 8 },
  lead: { fontFamily: fonts.body, fontSize: 15, lineHeight: 22, color: c.inkMuted, marginTop: 8 },
  mutedInk: { fontFamily: fonts.body, fontSize: 14, color: c.inkMuted },
  pick: { flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: c.ink, borderRadius: 16, padding: 16, marginTop: 10, minHeight: 64 },
  pickTitle: { fontFamily: fonts.bodySemibold, fontSize: 16, color: c.inkText },
  question: { fontFamily: fonts.displayBlack, fontSize: wide ? 38 : 25, lineHeight: wide ? 46 : 31, color: c.inkText, marginTop: 8 },
  metaRow: { flexDirection: 'row', alignItems: 'center', gap: 14, marginTop: 14 },
  timer: { fontFamily: fonts.displayBlack, fontSize: 24, color: c.inkText, width: 58, height: 58, lineHeight: 50, textAlign: 'center', borderRadius: 18, borderWidth: 4, borderColor: brand.lime, overflow: 'hidden' },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginTop: 20 },
  opt: { flexBasis: wide ? '48%' : '47%', flexGrow: 1, minHeight: wide ? 96 : 130, borderRadius: 20, padding: 16, justifyContent: 'space-between', overflow: 'hidden' },
  optFill: { position: 'absolute', left: 0, top: 0, bottom: 0, backgroundColor: 'rgba(255,255,255,0.28)' },
  optMine: { borderWidth: 4, borderColor: c.inkText },
  optRight: { borderWidth: 4, borderColor: c.inkText },
  optShape: { fontSize: 20 },
  optText: { fontFamily: fonts.displayMedium, fontSize: wide ? 20 : 17, marginTop: 8 },
  optCount: { position: 'absolute', right: 14, top: 12, fontFamily: fonts.displayBlack, fontSize: 22 },
  why: { fontFamily: fonts.body, fontSize: 16, lineHeight: 23, color: c.inkMuted, marginTop: 16 },
  btnRow: { flexDirection: 'row', gap: 10, marginTop: 20, flexWrap: 'wrap' },
  cta: { minHeight: 52, borderRadius: 14, backgroundColor: cta(brand.lime), paddingHorizontal: 22, alignItems: 'center', justifyContent: 'center', marginTop: 16 },
  ctaText: { fontFamily: fonts.bodyBold, fontSize: 16, color: brand.deep },
  ghost: { minHeight: 52, borderRadius: 14, borderWidth: 1, borderColor: brand.mid, paddingHorizontal: 18, alignItems: 'center', justifyContent: 'center', marginTop: 16 },
  ghostText: { fontFamily: fonts.bodySemibold, fontSize: 15, color: c.inkMuted },
  names: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 16 },
  nameChip: { fontFamily: fonts.bodySemibold, fontSize: 15, color: c.inkText, backgroundColor: c.ink, borderRadius: 12, paddingHorizontal: 12, paddingVertical: 8, overflow: 'hidden' },
  cols: { flexDirection: 'row', gap: 28 },
  board: { backgroundColor: c.ink, borderRadius: 22, padding: 18, gap: 8 },
  boardTitle: { fontFamily: fonts.display, fontSize: 20, color: c.inkText, marginBottom: 4 },
  boardRow: { flexDirection: 'row', alignItems: 'center', gap: 12, borderRadius: 14, paddingHorizontal: 14, paddingVertical: 12, borderWidth: 1, borderColor: brand.mid },
  boardFirst: { backgroundColor: brand.lime, borderColor: brand.lime },
  boardRank: { fontFamily: fonts.displayBlack, fontSize: 18, color: c.inkText, width: 22 },
  boardName: { flex: 1, fontFamily: fonts.bodySemibold, fontSize: 16, color: c.inkText },
  boardPts: { fontFamily: fonts.displayBlack, fontSize: 18, color: c.inkText },
  waitBox: { backgroundColor: c.ink, borderRadius: 22, padding: 24, marginTop: 20, alignItems: 'center' },
  result: { borderRadius: 18, padding: 18, marginTop: 18 },
  resultGood: { backgroundColor: c.sgreen },
  resultBad: { backgroundColor: c.ink },
  resultTitle: { fontFamily: fonts.displayBlack, fontSize: 22, color: c.inkText },
  resultText: { fontFamily: fonts.body, fontSize: 15, lineHeight: 22, color: c.inkText, marginTop: 6 },
});
