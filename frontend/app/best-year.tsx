/**
 * The Best Year (route: /best-year), the Owner, 23 Dec 2026: the end-of-year
 * sheet, filled in on your own phone. Out with the old, in with the new.
 * Saves as you type, with a copy kept on the phone until the server has it.
 * Only you can see yours (GET/PUT /best-year).
 */
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { View, Text, ScrollView, StyleSheet, TextInput } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { LoadingSkeleton } from '../src/components/ui/LoadingSkeleton';
import { useColors, fonts } from '../src/theme/ThemeContext';
import { api } from '../src/api/client';
import { useAuth } from '../src/auth/AuthContext';
import { useTabBarClearance } from '../src/customization/CustomTabBar';
import { onLeave, readBackup, writeBackup, clearBackup } from '../src/utils/draftBackup';
import { BEST_YEAR_OLD, BEST_YEAR_TOTAL, BestYearQ, IN_WITH_THE_NEW, OUT_WITH_THE_OLD } from '../src/content/bestYear';

type Answers = Record<string, string[]>;

export default function BestYearScreen() {
  const c = useColors();
  const s = useMemo(() => styles(c), [c]);
  const tabClear = useTabBarClearance();
  const qc = useQueryClient();
  const { user } = useAuth();
  const uid = String((user as any)?.id || '');
  const draftKey = `best-year-${BEST_YEAR_OLD}-${uid}`;
  const q = useQuery({ queryKey: ['best-year', uid], enabled: !!uid, staleTime: 0, gcTime: 0,
    queryFn: async () => (await api.get('/best-year')).data as { answers: Answers } });
  const [answers, setAnswers] = useState<Answers | null>(null);
  const [state, setState] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle');
  const latest = useRef<Answers>({});
  const changed = useRef<Set<string>>(new Set());
  const sending = useRef<string[]>([]);
  const timer = useRef<any>(null);
  const busy = useRef(false);

  // One save at a time, so an older one can never land on top of a newer one.
  const save = async () => {
    if (timer.current) { clearTimeout(timer.current); timer.current = null; }
    if (busy.current || !changed.current.size) return;
    busy.current = true;
    const keys = [...changed.current];
    changed.current.clear();
    sending.current = keys;
    setState('saving');
    let ok = false;
    try {
      await api.put('/best-year', { answers: Object.fromEntries(keys.map((k) => [k, latest.current[k]])) });
      ok = true;
    } catch { keys.forEach((k) => changed.current.add(k)); }
    busy.current = false;
    sending.current = [];
    if (!ok) { setState('error'); timer.current = setTimeout(save, 5000); return; }
    if (changed.current.size) { save(); return; }
    clearBackup(draftKey);
    setState('saved');
    qc.invalidateQueries({ queryKey: ['best-year', uid], refetchType: 'none' });
  };
  const saveRef = useRef(save);
  saveRef.current = save;

  useEffect(() => {
    if (!q.data || answers) return;
    (async () => {
      const draft = await readBackup<Answers>(draftKey);
      const start = { ...q.data.answers, ...(draft?.pending ? draft.value : {}) };
      latest.current = start;
      setAnswers(start);
      if (draft?.pending) { Object.keys(draft.value).forEach((k) => changed.current.add(k)); saveRef.current(); }
    })();
  }, [q.data]);
  useEffect(() => {
    const off = onLeave(() => saveRef.current());
    return () => { off(); saveRef.current(); };
  }, []);

  const type = (key: string, i: number, v: string) => {
    const list = [...(latest.current[key] || [])];
    list[i] = v;
    latest.current = { ...latest.current, [key]: list };
    setAnswers(latest.current);
    changed.current.add(key);
    writeBackup(draftKey, Object.fromEntries([...changed.current, ...sending.current].map((k) => [k, latest.current[k]])));
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => saveRef.current(), 800);
  };

  if (!answers) {
    return (
      <View style={s.page}>
        {q.isError ? <Text style={[s.small, { textAlign: 'center', marginTop: 40 }]}>Couldn’t open your sheet. Go back and try again.</Text>
          : <LoadingSkeleton kind="page" color={c.primary} style={{ marginTop: 40 }} />}
      </View>
    );
  }
  const filled = Object.values(answers).flat().filter((v) => v?.trim()).length;
  const status = state === 'saving' ? 'Saving…' : state === 'saved' ? 'Saved' : state === 'error' ? 'Not saved yet, trying again' : 'Saves as you type';

  const half = (title: string, year: number, qs: BestYearQ[]) => (
    <View style={s.card}>
      <View style={s.band}>
        <Text style={s.bandT}>{title}</Text>
        <Text style={s.bandT}>{year}</Text>
      </View>
      <View style={s.body}>
        {qs.map((x) => (
          <View key={x.key} style={{ gap: 8 }}>
            <View style={s.head}>
              <Text style={s.num}>{x.n}</Text>
              <Text style={s.title}>{x.title}</Text>
              <Ionicons name={x.icon as any} size={20} color={c.primary} />
            </View>
            {Array.from({ length: x.n }, (_, i) => (
              <TextInput key={i} value={answers[x.key]?.[i] || ''} onChangeText={(v) => type(x.key, i, v)}
                placeholder={x.n > 1 ? `${i + 1}.` : ''} placeholderTextColor={c.textMuted} multiline maxLength={1000}
                textAlignVertical="top" style={[s.input, x.n === 1 && { minHeight: 88 }]}
                accessibilityLabel={x.n > 1 ? `${x.title}, ${i + 1}` : x.title} testID={`best-year-${x.key}-${i}`} />
            ))}
          </View>
        ))}
      </View>
    </View>
  );

  return (
    <View style={s.page}>
      <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 40 + tabClear }} keyboardShouldPersistTaps="handled">
        <View style={s.shell}>
          <View>
            <Text style={s.h1}>The Best Year</Text>
            <Text style={s.small}>Only you can see this. {filled} of {BEST_YEAR_TOTAL} filled in · {status}</Text>
          </View>
          {half('Out with the old', BEST_YEAR_OLD, OUT_WITH_THE_OLD)}
          {half('In with the new', BEST_YEAR_OLD + 1, IN_WITH_THE_NEW)}
        </View>
      </ScrollView>
    </View>
  );
}

const styles = (c: any) => StyleSheet.create({
  page: { flex: 1, backgroundColor: c.page || c.surface },
  shell: { width: '100%', maxWidth: 680, alignSelf: 'center', gap: 16 },
  h1: { fontFamily: fonts.display, fontSize: 30, color: c.text },
  small: { fontFamily: fonts.body, fontSize: 14, color: c.textMuted, marginTop: 2 },
  card: { backgroundColor: c.background, borderWidth: 1, borderColor: c.border, borderRadius: 20, overflow: 'hidden' },
  band: { flexDirection: 'row', justifyContent: 'space-between', backgroundColor: c.primary, paddingHorizontal: 16, paddingVertical: 14 },
  bandT: { fontFamily: fonts.display, fontSize: 20, color: c.onPrimary },
  body: { padding: 16, gap: 24 },
  head: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  num: { fontFamily: fonts.display, fontSize: 34, color: c.primary },
  title: { flex: 1, fontFamily: fonts.displayMedium, fontSize: 17, color: c.text },
  input: { borderWidth: 1, borderColor: c.border, borderRadius: 12, paddingHorizontal: 12, paddingVertical: 11, minHeight: 48,
    fontFamily: fonts.body, fontSize: 16, color: c.text, backgroundColor: c.background },
});
