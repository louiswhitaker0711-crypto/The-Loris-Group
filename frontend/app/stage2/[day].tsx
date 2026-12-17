// A Stage 2 day, Day 9 to Day 19 (the Owner, 11 and 14 Dec 2026): laid out
// like the first week's field days, following the COD 2 calendar.
//   The BA:          today's teach, what good looks like, the doors drill and
//                    its number, their quiz (all right = Know on the COD), and
//                    their grades once the day's been graded.
//   Whoever leads    the car part (talk it through, ask the quiz out loud, a
//   their hop:       roleplay), Coach notes, and grading: each item Not Learnt /
//                    Know / Do / Deliver, Today's win, Focus for tomorrow.
// Content: backend core/stage2_manual.py. (GET /stage2/day, POST /stage2/quiz,
// PUT /stage2/grade)
import React, { useEffect, useMemo, useState } from 'react';
import { LoadingSkeleton } from '../../src/components/ui/LoadingSkeleton';
import { View, Text, StyleSheet, ScrollView, Pressable, ActivityIndicator, TextInput } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useLocalSearchParams, useRouter, Stack } from 'expo-router';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useColors, fonts } from '../../src/theme/ThemeContext';
import { apiService, Stage2Day, Stage2Item } from '../../src/api/client';
import { toast } from '../../src/utils/toast';
import { ukDay } from '../../src/components/cod/CodCalendarCard';

const GRADES = ['Not Learnt', 'Know', 'Do', 'Deliver'] as const;
const firstName = (n: string) => (n || '').trim().split(' ')[0] || n;
const itemName = (it: { topic: string; part?: number | null }) => (it.part ? `${it.topic} (part ${it.part})` : it.topic);

export default function Stage2DayScreen() {
  const c = useColors();
  const s = useMemo(() => styles(c), [c]);
  const router = useRouter();
  const qc = useQueryClient();
  const params = useLocalSearchParams<{ day?: string; user?: string }>();
  const day = Number(params.day) || undefined;
  const user = params.user || undefined;
  const key = ['stage2-day', day || 'today', user || 'me'];
  const q = useQuery({ queryKey: key, queryFn: () => apiService.stage2Day(day, user).then((r) => r.data), retry: false });
  const d: Stage2Day | undefined = q.data;

  const [answers, setAnswers] = useState<Array<number | null>>([null, null, null]);
  const [quizErr, setQuizErr] = useState('');
  const [result, setResult] = useState<{ passed: boolean; results: Array<{ right: boolean; answer: number; why: string }> } | null>(null);
  const [grades, setGrades] = useState<Record<string, string>>({});
  const [win, setWin] = useState('');
  const [focus, setFocus] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    setAnswers([null, null, null]); setResult(null); setQuizErr('');
    setGrades(d?.record?.grades || {}); setWin(d?.record?.win || ''); setFocus(d?.record?.focus || '');
  }, [d?.day, d?.user_id, d?.record?.graded_at]);

  if (q.isLoading) return <View style={[s.page, s.center]}><LoadingSkeleton kind="page" color={c.primary} /></View>;
  if (q.isError || !d) return <View style={[s.page, s.center, { padding: 24 }]}><Text style={s.muted}>Couldn&apos;t open this day.</Text></View>;
  if (!d.day) {
    return (
      <View style={[s.page, s.center, { padding: 24 }]}>
        <Text style={s.muted}>{d.is_me === false ? `${firstName(d.name)} isn't on Stage 2 yet.` : 'Stage 2 starts the field day after your evaluation.'}</Text>
      </View>
    );
  }
  const ct = d.content;
  const who = firstName(d.name);
  const graded = !!d.record?.graded_at;
  const toGrade: Stage2Item[] = [...(d.items || []), ...(d.behind || [])];

  const go = (n: number) => router.setParams({ day: String(n), ...(user ? { user } : {}) } as never);

  const submitQuiz = async () => {
    if (!ct) return;
    if (answers.slice(0, ct.quiz.length).some((a) => a === null)) { setQuizErr('Answer all three first'); return; }
    setBusy(true);
    try {
      const r = await apiService.stage2Quiz(d.day!, answers);
      setResult(r.data);
      if (r.data.passed) {
        toast.success('All right', 'Know ticked on your COD');
        qc.invalidateQueries({ queryKey: ['stage2-day'] });
        qc.invalidateQueries({ queryKey: ['cod-calendar'] });
      }
    } catch (e: any) {
      toast.error('Couldn’t mark that', e?.response?.data?.detail || undefined);
    } finally { setBusy(false); }
  };

  const saveGrade = async () => {
    if (!Object.keys(grades).length) { toast.error('Pick a grade first'); return; }
    setBusy(true);
    try {
      await apiService.stage2Grade(d.user_id!, d.day!, grades, win, focus);
      toast.success(`Day ${d.day} graded`);
      qc.invalidateQueries({ queryKey: ['stage2-day'] });
      qc.invalidateQueries({ queryKey: ['car-cod'] });
    } catch (e: any) {
      toast.error('Couldn’t save the grade', e?.response?.data?.detail || undefined);
    } finally { setBusy(false); }
  };

  return (
    <ScrollView style={s.page} contentContainerStyle={s.content} keyboardShouldPersistTaps="handled">
      <Stack.Screen options={{ title: `Stage 2 · Day ${d.day}` }} />
      <View style={s.shell}>
        <View>
          <Text style={s.kickerPlain}>{`Stage 2 · ${ukDay(d.date)}${d.is_me ? '' : ` · ${d.name}`}`}</Text>
          <Text style={s.h1}>{`Day ${d.day}`}</Text>
          {!!ct && <Text style={s.title}>{ct.title}</Text>}
        </View>

        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }}>
          {(d.days || []).map((x) => (
            <Pressable key={x.day} onPress={() => go(x.day)} accessibilityRole="button"
              style={[s.dayChip, x.day === d.day && s.dayChipOn, x.behind && !x.taught && { borderColor: c.red }]}>
              <Text style={[s.dayChipText, x.day === d.day && { color: c.onPrimary }]}>{x.day}</Text>
              {(x.taught || x.graded) && <Ionicons name="checkmark" size={11} color={x.day === d.day ? c.onPrimary : c.green} />}
            </Pressable>
          ))}
        </ScrollView>

        {!ct ? (
          <Text style={s.muted}>No page for this day yet.</Text>
        ) : (
          <>
            <Text style={s.kicker}>Today&apos;s teach</Text>
            {ct.teach.map((p, i) => <Text key={`t${i}`} style={s.text}>{p}</Text>)}
            {!!ct.points?.length && (
              <View style={s.box}>
                {ct.points.map((p, i) => (
                  <View key={`p${i}`} style={[s.line, i > 0 && s.lineTop]}><Text style={s.text}>{p}</Text></View>
                ))}
              </View>
            )}
            {(ct.after || []).map((p, i) => <Text key={`a${i}`} style={s.text}>{p}</Text>)}

            <Text style={s.kicker}>What good looks like</Text>
            {ct.wgll.map((w, i) => (
              <View key={`w${i}`} style={s.bulletRow}><Text style={s.bullet}>•</Text><Text style={[s.text, { flex: 1 }]}>{w}</Text></View>
            ))}

            <Text style={s.kicker}>Doors drill</Text>
            <View style={s.box}>
              <View style={s.line}><Text style={s.text}>{ct.drill}</Text></View>
              <View style={[s.line, s.lineTop]}><Text style={s.label}>Number to track</Text><Text style={s.strong}>{ct.number}</Text></View>
            </View>

            {d.is_me ? (
              <>
                <Text style={s.kicker}>Quick quiz</Text>
                {d.record?.quiz_passed && !result && <Text style={[s.small, { color: c.green }]}>Done: Know is ticked on your COD.</Text>}
                {ct.quiz.map((qq, i) => (
                  <View key={`q${i}`} style={s.box}>
                    <View style={s.line}>
                      <Text style={s.strong}>{`${i + 1}. ${qq.q}`}</Text>
                      {qq.options.map((o, j) => {
                        const on = answers[i] === j;
                        const res = result?.results[i];
                        const right = res && res.answer === j;
                        return (
                          <Pressable key={j} accessibilityRole="radio" accessibilityState={{ checked: on }}
                            onPress={() => { const a = [...answers]; a[i] = j; setAnswers(a); setQuizErr(''); }}
                            style={[s.option, on && s.optionOn, res && right && { borderColor: c.green }]}>
                            <Ionicons name={on ? 'radio-button-on' : 'radio-button-off'} size={16} color={on ? c.primary : c.textMuted} />
                            <Text style={[s.text, { flex: 1 }]}>{o}</Text>
                          </Pressable>
                        );
                      })}
                      {!!result && (
                        <Text style={[s.small, { color: result.results[i].right ? c.green : c.red }]}>
                          {`${result.results[i].right ? 'Right.' : 'Not quite.'} ${result.results[i].why}`}
                        </Text>
                      )}
                    </View>
                  </View>
                ))}
                {!!quizErr && <Text style={[s.small, { color: c.red }]}>{quizErr}</Text>}
                <Pressable onPress={submitQuiz} disabled={busy} style={s.cta} accessibilityRole="button">
                  <Text style={s.ctaText}>{result && !result.passed ? 'Try again' : 'Check my answers'}</Text>
                </Pressable>
                <Text style={s.small}>All three right ticks Know on your COD. Do and Deliver come from whoever leads your hop.</Text>
              </>
            ) : (
              <>
                <Text style={s.kicker}>{`In the car with ${who}`}</Text>
                <View style={s.box}>
                  <View style={s.line}><Text style={s.label}>Talk it through</Text><Text style={s.text}>{ct.car.talk}</Text></View>
                  <View style={[s.line, s.lineTop]}><Text style={s.label}>Roleplay</Text><Text style={s.text}>{ct.car.roleplay}</Text></View>
                  <View style={[s.line, s.lineTop]}>
                    <Text style={s.label}>Ask out loud</Text>
                    {ct.quiz.map((qq, i) => (
                      <Text key={`aq${i}`} style={s.text}>{`${i + 1}. ${qq.q} `}<Text style={s.answer}>{ct.quiz_answers?.[i] ? qq.options[ct.quiz_answers[i].answer] : ''}</Text></Text>
                    ))}
                  </View>
                </View>
                <Text style={s.kicker}>Coach notes</Text>
                {ct.coach.map((w, i) => (
                  <View key={`c${i}`} style={s.bulletRow}><Text style={s.bullet}>•</Text><Text style={[s.text, { flex: 1 }]}>{w}</Text></View>
                ))}
              </>
            )}
          </>
        )}

        {d.can_grade ? (
          <>
            <Text style={s.kicker}>{graded ? `Graded by ${d.record?.graded_by_name || 'their hop leader'} · change it` : `Grade ${who}'s day`}</Text>
            {toGrade.map((it) => (
              <View key={it.module_id} style={s.box}>
                <View style={s.line}>
                  <Text style={s.strong}>{itemName(it)}</Text>
                  {!!it.from_day && <Text style={[s.small, { color: c.red }]}>{`Behind from Day ${it.from_day}${it.grade ? ` (${it.grade})` : ''}`}</Text>}
                  <View style={s.chips}>
                    {GRADES.map((g) => {
                      const on = grades[it.module_id] === g;
                      return (
                        <Pressable key={g} onPress={() => setGrades({ ...grades, [it.module_id]: g })} accessibilityRole="radio"
                          accessibilityState={{ checked: on }} style={[s.chip, on && s.chipOn]}>
                          <Text style={[s.chipText, on && { color: c.onPrimary }]}>{g}</Text>
                        </Pressable>
                      );
                    })}
                  </View>
                </View>
              </View>
            ))}
            <Text style={s.label}>Today&apos;s win</Text>
            <TextInput value={win} onChangeText={setWin} placeholder="Switched close twice and got both" placeholderTextColor={c.textMuted} style={s.input} multiline />
            <Text style={s.label}>Focus for tomorrow</Text>
            <TextInput value={focus} onChangeText={setFocus} placeholder="Check the worry's gone before re-closing" placeholderTextColor={c.textMuted} style={s.input} multiline />
            <Pressable onPress={saveGrade} disabled={busy} style={s.cta} accessibilityRole="button">
              <Text style={s.ctaText}>{graded ? 'Save changes' : 'Save grade'}</Text>
            </Pressable>
            <Text style={s.small}>Below Do comes back the next day as Behind. One good day is never Deliver: it needs Deliver on 3 separate days.</Text>
          </>
        ) : graded ? (
          <>
            <Text style={s.kicker}>{`Graded by ${d.record?.graded_by_name || 'your hop leader'}`}</Text>
            <View style={s.box}>
              {toGrade.filter((it) => d.record?.grades?.[it.module_id]).map((it, i) => (
                <View key={it.module_id} style={[s.line, s.gradeRow, i > 0 && s.lineTop]}>
                  <Text style={[s.text, { flex: 1 }]}>{itemName(it)}</Text>
                  <Text style={s.strong}>{d.record?.grades?.[it.module_id]}</Text>
                </View>
              ))}
              {!!d.record?.win && <View style={[s.line, s.lineTop]}><Text style={s.label}>Today&apos;s win</Text><Text style={s.text}>{d.record.win}</Text></View>}
              {!!d.record?.focus && <View style={[s.line, s.lineTop]}><Text style={s.label}>Focus for tomorrow</Text><Text style={s.text}>{d.record.focus}</Text></View>}
            </View>
          </>
        ) : null}
      </View>
    </ScrollView>
  );
}

const styles = (c: any) => StyleSheet.create({
  page: { flex: 1, backgroundColor: c.page || c.surface },
  center: { alignItems: 'center', justifyContent: 'center' },
  content: { padding: 16, paddingBottom: 64 },
  shell: { width: '100%', maxWidth: 680, alignSelf: 'center', gap: 10 },
  h1: { fontFamily: fonts.display, fontSize: 28, color: c.text },
  title: { fontFamily: fonts.bodyBold, fontSize: 16, color: c.text, marginTop: 2 },
  muted: { fontFamily: fonts.body, fontSize: 13.5, color: c.textMuted, textAlign: 'center' },
  kicker: { fontFamily: fonts.bodySemibold, fontSize: 11.5, letterSpacing: 0.6, textTransform: 'uppercase', color: c.primary, marginTop: 10 },
  kickerPlain: { fontFamily: fonts.bodySemibold, fontSize: 12, color: c.textMuted },
  box: { borderWidth: 1, borderColor: c.border, borderRadius: 14, backgroundColor: c.background, overflow: 'hidden' },
  line: { paddingHorizontal: 12, paddingVertical: 11, gap: 6 },
  lineTop: { borderTopWidth: 1, borderTopColor: c.border },
  gradeRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  label: { fontFamily: fonts.bodySemibold, fontSize: 11, letterSpacing: 0.5, textTransform: 'uppercase', color: c.textMuted },
  text: { fontFamily: fonts.body, fontSize: 14.5, lineHeight: 21, color: c.text },
  strong: { fontFamily: fonts.bodyBold, fontSize: 14.5, color: c.text },
  answer: { fontFamily: fonts.bodyBold, color: c.green },
  small: { fontFamily: fonts.body, fontSize: 12.5, color: c.textMuted },
  bulletRow: { flexDirection: 'row', gap: 8 },
  bullet: { fontFamily: fonts.bodyBold, fontSize: 14.5, color: c.primary },
  dayChip: { minWidth: 40, height: 34, borderRadius: 10, borderWidth: 1, borderColor: c.border, backgroundColor: c.background,
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 2, paddingHorizontal: 8 },
  dayChipOn: { backgroundColor: c.primary, borderColor: c.primary },
  dayChipText: { fontFamily: fonts.bodyBold, fontSize: 13, color: c.text },
  option: { flexDirection: 'row', alignItems: 'center', gap: 8, borderWidth: 1, borderColor: c.border, borderRadius: 10, padding: 10, minHeight: 44 },
  optionOn: { borderColor: c.primary },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  chip: { borderWidth: 1, borderColor: c.border, borderRadius: 10, paddingHorizontal: 12, minHeight: 40, justifyContent: 'center' },
  chipOn: { backgroundColor: c.primary, borderColor: c.primary },
  chipText: { fontFamily: fonts.bodySemibold, fontSize: 13, color: c.text },
  input: { borderWidth: 1, borderColor: c.border, borderRadius: 12, backgroundColor: c.background, padding: 12, minHeight: 48,
    fontFamily: fonts.body, fontSize: 14.5, color: c.text },
  cta: { minHeight: 48, borderRadius: 12, alignItems: 'center', justifyContent: 'center', backgroundColor: c.primary, marginTop: 4 },
  ctaText: { fontFamily: fonts.bodyBold, fontSize: 15, color: c.onPrimary },
});
