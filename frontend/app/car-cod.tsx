// COD in the car (the Owner, 14 Dec 2026): opened from the 12:45 push ("In the
// car: teach COD") and the drive-home push. For each Stage 1 or Stage 2 BA on
// a bunny hop I lead today: what to talk through on the drive, what to ask out
// loud, a roleplay, and Taught (Know on today's COD items). On the drive home
// (?home=1) the same list leads with grading the day. (GET /car-cod/today,
// POST /car-cod/taught; backend core/car_cod.py)
import React, { useMemo, useState } from 'react';
import { LoadingSkeleton } from '../src/components/ui/LoadingSkeleton';
import { View, Text, StyleSheet, ScrollView, Pressable, ActivityIndicator } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useColors, fonts } from '../src/theme/ThemeContext';
import { apiService, CarCodPerson } from '../src/api/client';
import { toast } from '../src/utils/toast';

const firstName = (n: string) => (n || '').trim().split(' ')[0] || n;

export default function CarCodScreen() {
  const c = useColors();
  const s = useMemo(() => styles(c), [c]);
  const router = useRouter();
  const qc = useQueryClient();
  const { home } = useLocalSearchParams<{ home?: string }>();
  const driveHome = home === '1';
  const q = useQuery({ queryKey: ['car-cod'], queryFn: () => apiService.carCodToday().then((r) => r.data) });
  const [busy, setBusy] = useState<string | null>(null);

  if (q.isLoading) return <View style={[s.page, s.center]}><LoadingSkeleton kind="page" color={c.primary} /></View>;
  const people = q.data?.people || [];
  if (!people.length) {
    return (
      <View style={[s.page, s.center, { padding: 24 }]}>
        <Text style={s.muted}>Nobody on Stage 1 or 2 is on a bunny hop with you today.</Text>
      </View>
    );
  }

  const taught = async (p: CarCodPerson) => {
    setBusy(p.user_id);
    try {
      const r = await apiService.carCodTaught(p.user_id);
      toast.success(`${firstName(p.name)}: Know ticked`, r.data.know_ticked ? undefined : 'Already at Know');
      qc.invalidateQueries({ queryKey: ['car-cod'] });
    } catch (e: any) {
      toast.error('Couldn’t save that', e?.response?.data?.detail || undefined);
    } finally { setBusy(null); }
  };

  const grade = (p: CarCodPerson) => {
    if (p.stage === 2) router.push(`/stage2/${p.day}?user=${encodeURIComponent(p.user_id)}` as never);
    else if (p.assessment_id) router.push(`/assessment/${p.assessment_id}` as never);
    else toast.error('No day to grade yet');
  };

  return (
    <ScrollView style={s.page} contentContainerStyle={s.content}>
      <View style={s.shell}>
        <Text style={s.h1}>{driveHome ? 'On the drive home' : 'In the car'}</Text>
        <Text style={s.muted2}>{driveHome
          ? 'How did today’s COD go? Talk it through, then grade the day.'
          : 'The Know part of today’s COD, taught on the drive. The Do happens on the doors.'}</Text>
        {people.map((p) => (
          <View key={p.user_id} style={s.card}>
            <View style={s.head}>
              <View style={{ flex: 1 }}>
                <Text style={s.name}>{`${firstName(p.name)} · Stage ${p.stage} · Day ${p.day}`}</Text>
                <Text style={s.title}>{p.title}</Text>
              </View>
              {p.taught && <View style={s.pill}><Text style={s.pillText}>Taught</Text></View>}
            </View>

            {driveHome && (
              <Pressable onPress={() => grade(p)} style={[s.cta, p.graded && s.ctaDone]} accessibilityRole="button">
                <Text style={[s.ctaText, p.graded && { color: c.green }]}>{p.graded ? 'Graded · open it' : `Grade Day ${p.day}`}</Text>
              </Pressable>
            )}

            {p.stage === 2 && p.car ? (
              <>
                <Text style={s.label}>Talk it through</Text>
                <Text style={s.text}>{p.car.talk}</Text>
                <Text style={s.label}>Ask out loud</Text>
                {(p.quiz || []).map((qq, i) => (
                  <Text key={i} style={s.text}>{`${i + 1}. ${qq.q} `}<Text style={s.answer}>{qq.options[qq.answer]}</Text></Text>
                ))}
                <Text style={s.label}>Roleplay</Text>
                <Text style={s.text}>{p.car.roleplay}</Text>
              </>
            ) : (
              p.items.map((it) => (
                <View key={it.module_id} style={s.item}>
                  <Text style={s.strong}>{it.topic}</Text>
                  {!!it.talk && <Text style={s.text}>{it.talk}</Text>}
                  {!!it.ask && <Text style={s.small}>{`Ask: ${it.ask}`}</Text>}
                </View>
              ))
            )}

            <View style={s.row}>
              {!p.taught && (
                <Pressable onPress={() => taught(p)} disabled={busy === p.user_id} style={[s.cta, { flex: 1 }]} accessibilityRole="button">
                  <Text style={s.ctaText}>Taught</Text>
                </Pressable>
              )}
              {p.stage === 2 && (
                <Pressable onPress={() => router.push(`/stage2/${p.day}?user=${encodeURIComponent(p.user_id)}` as never)}
                  style={[s.ghost, { flex: 1 }]} accessibilityRole="link">
                  <Ionicons name="book-outline" size={15} color={c.primary} />
                  <Text style={s.ghostText}>{`Day ${p.day} page`}</Text>
                </Pressable>
              )}
            </View>
          </View>
        ))}
        <Text style={s.small}>Taught ticks Know on today&apos;s COD items. Do and Deliver come from grading the day.</Text>
      </View>
    </ScrollView>
  );
}

const styles = (c: any) => StyleSheet.create({
  page: { flex: 1, backgroundColor: c.page || c.surface },
  center: { alignItems: 'center', justifyContent: 'center' },
  content: { padding: 16, paddingBottom: 64 },
  shell: { width: '100%', maxWidth: 680, alignSelf: 'center', gap: 12 },
  h1: { fontFamily: fonts.display, fontSize: 26, color: c.text },
  muted: { fontFamily: fonts.body, fontSize: 13.5, color: c.textMuted, textAlign: 'center' },
  muted2: { fontFamily: fonts.body, fontSize: 13.5, color: c.textMuted },
  card: { borderWidth: 1, borderColor: c.border, borderRadius: 16, backgroundColor: c.background, padding: 14, gap: 6 },
  head: { flexDirection: 'row', alignItems: 'flex-start', gap: 8 },
  name: { fontFamily: fonts.bodySemibold, fontSize: 12.5, color: c.textMuted },
  title: { fontFamily: fonts.bodyBold, fontSize: 16, color: c.text },
  pill: { borderRadius: 999, paddingHorizontal: 8, paddingVertical: 3, backgroundColor: c.greenBg },
  pillText: { fontFamily: fonts.bodyBold, fontSize: 11, color: c.green },
  label: { fontFamily: fonts.bodySemibold, fontSize: 11, letterSpacing: 0.5, textTransform: 'uppercase', color: c.textMuted, marginTop: 6 },
  text: { fontFamily: fonts.body, fontSize: 14.5, lineHeight: 21, color: c.text },
  strong: { fontFamily: fonts.bodyBold, fontSize: 14.5, color: c.text },
  answer: { fontFamily: fonts.bodyBold, color: c.green },
  small: { fontFamily: fonts.body, fontSize: 12.5, color: c.textMuted },
  item: { borderTopWidth: 1, borderTopColor: c.border, paddingTop: 8, marginTop: 4, gap: 4 },
  row: { flexDirection: 'row', gap: 8, marginTop: 6 },
  cta: { minHeight: 46, borderRadius: 12, alignItems: 'center', justifyContent: 'center', backgroundColor: c.primary, paddingHorizontal: 12 },
  ctaDone: { backgroundColor: c.greenBg },
  ctaText: { fontFamily: fonts.bodyBold, fontSize: 15, color: c.onPrimary },
  ghost: { minHeight: 46, borderRadius: 12, borderWidth: 1, borderColor: c.primary, flexDirection: 'row', gap: 6,
    alignItems: 'center', justifyContent: 'center', paddingHorizontal: 12 },
  ghostText: { fontFamily: fonts.bodyBold, fontSize: 14, color: c.primary },
});
