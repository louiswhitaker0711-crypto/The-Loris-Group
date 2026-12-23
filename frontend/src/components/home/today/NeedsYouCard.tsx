/**
 * "Needs you" (the Owner, 18 Dec 2026): Home's small to-dos in one list
 * instead of a card each. Up to three rows show; the rest open with
 * "See all". A row with nothing to do isn't there, and with nothing at all
 * the card is gone.
 *
 * Rows (in this order): days to grade, follow-ups due (opens the list to
 * tick in place), plan your week (BA), quality report to import (Admin),
 * this week's quality is in, the weekly review (Admin), COD checks asked
 * for, this week's COD focus (Stage 2–3), then quick questions waiting
 * (an impact you opened, or your COD focus, not passed yet; the Owner,
 * 19 Dec 2026). The queries are the same ones the
 * old cards used, so nothing is fetched twice.
 */
import React, { useMemo, useState } from 'react';
import { View, Text, StyleSheet, Pressable } from 'react-native';
import Modal from '../../ui/OriginModal';
import { ListGroup, ListRow, TINTS } from '../../ui/IOSList';
import { Ionicons } from '@expo/vector-icons';
import { useQuery } from '@tanstack/react-query';
import { router } from 'expo-router';
import { useColors, fonts } from '../../../theme/ThemeContext';
import { apiService } from '../../../api/client';
import { useAuth } from '../../../auth/AuthContext';
import { planDayNow } from '../../../utils/fieldTime';
import { FollowUpsDueCard } from '../../planner/FollowUps';
import { Collapse } from '../../ui/Collapse';

const QUALITY_NEW_MS = 7 * 24 * 60 * 60 * 1000;

function qualityDue(latest?: string | null): boolean {
  const { weekEnding } = planDayNow();
  const d = new Date(`${weekEnding}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() - 14);
  return !latest || latest < d.toISOString().slice(0, 10);
}

type Row = { key: string; icon: keyof typeof Ionicons.glyphMap; title: string; sub?: string; urgent?: boolean;
  go?: string; expand?: React.ReactNode };

export default function NeedsYouCard({ toGrade = 0, reviewWindow = false, baWeek = null, showCod = false, asPill = false, asList = false }: {
  /** New look: the rows as an iOS grouped list (src/components/ui/IOSList.tsx). */
  asList?: boolean;
  /** New look (the Owner, 23 Dec 2026): a small 'N to do' pill on the sunrise
   *  hero that opens the list as a pop-up. */
  asPill?: boolean;
  toGrade?: number; reviewWindow?: boolean; baWeek?: { submitted: boolean } | null; showCod?: boolean;
}) {
  const c = useColors();
  const s = useMemo(() => styles(c), [c]);
  const { user } = useAuth();
  const isAdmin = user?.role === 'admin';
  const isViewer = !!(user as any)?.is_viewer;
  const isBA = user?.role === 'trainee';
  const [all, setAll] = useState(false);
  const [open, setOpen] = useState<string | null>(null);
  const [pillOpen, setPillOpen] = useState(false);

  const follow = useQuery({ queryKey: ['followups', 'due'], queryFn: () => apiService.followUps({ due: true }).then((r) => r.data),
    refetchInterval: 5 * 60_000, enabled: !isViewer });
  const checks = useQuery({ queryKey: ['cod-checks'], queryFn: () => apiService.getPendingChecks().then((r) => r.data.checks),
    retry: false, enabled: !isBA && !isViewer });
  const quality = useQuery({ queryKey: ['quality', 'week', '', ''], queryFn: () => apiService.getQuality({ view: 'week' }).then((r) => r.data),
    retry: false, staleTime: 10 * 60 * 1000 });
  const latestQ = useQuery({ queryKey: ['quality-weeks-latest'],
    queryFn: () => apiService.getQuality({ view: 'week' }).then((r) => (r.data?.weeks?.[0]?.week_ending as string) || null),
    enabled: isAdmin, staleTime: 30 * 60 * 1000, retry: false });
  const cod = useQuery({ queryKey: ['cod-focus-me', ''], queryFn: () => apiService.getCodFocusMe().then((r) => r.data),
    retry: false, enabled: showCod && !isViewer });
  const eng = useQuery({ queryKey: ['engagement-me'], queryFn: () => apiService.engagementMe().then((r) => r.data),
    retry: false, enabled: !isViewer, staleTime: 2 * 60_000 });

  const rows: Row[] = [];
  if (toGrade > 0) rows.push({ key: 'grade', icon: 'school-outline', urgent: true,
    title: `${toGrade} day${toGrade === 1 ? '' : 's'} to grade`, go: '/orientation-grading' });
  const fu = follow.data?.followups || [];
  if (fu.length) rows.push({ key: 'follow', icon: 'alarm-outline', urgent: true,
    title: `${fu.length} follow-up${fu.length === 1 ? '' : 's'} due`, expand: <FollowUpsDueCard /> });
  if (baWeek && !baWeek.submitted) rows.push({ key: 'week', icon: 'calendar-outline', urgent: true, title: 'Plan your week', go: '/ba-week' });
  if (isAdmin && latestQ.isSuccess && qualityDue(latestQ.data)) rows.push({ key: 'qdue', icon: 'cloud-upload-outline',
    title: 'Quality report to import', go: '/quality' });
  const added = (quality.data as any)?.imported_at ? Date.parse(String((quality.data as any).imported_at)) : NaN;
  if (quality.data?.week_ending && Date.now() - added < QUALITY_NEW_MS) rows.push({ key: 'qnew', icon: 'shield-checkmark-outline',
    title: "This week's quality is in", go: '/quality' });
  if (isAdmin && reviewWindow) rows.push({ key: 'review', icon: 'stats-chart-outline', title: 'Weekly review is ready', go: '/weekly-review' });
  const nChecks = (checks.data || []).length;
  if (nChecks) rows.push({ key: 'checks', icon: 'checkmark-done-outline', title: `${nChecks} COD check${nChecks === 1 ? '' : 's'} asked for`, go: '/cod-checks' });
  if (showCod && cod.data) {
    const focus = cod.data.focus as { module_id: string; topic: string } | null;
    rows.push(focus
      ? { key: 'cod', icon: 'flag-outline', title: `COD this week: ${focus.topic}`, sub: (cod.data.next as any)?.text || undefined, go: `/module/${focus.module_id}` }
      : { key: 'cod', icon: 'flag-outline', urgent: true, title: 'Pick your COD focus for the week', go: isBA ? '/ba-week' : '/(tabs)/progress' });
  }
  // Quick questions waiting: the COD focus one rides on its row above.
  const quizzes = eng.data?.quizzes || [];
  const focusQuiz = quizzes.find((q) => q.kind === 'focus');
  const codRow = rows.find((r) => r.key === 'cod');
  if (focusQuiz && codRow && codRow.go === focusQuiz.href) codRow.sub = '3 quick questions waiting';
  else if (focusQuiz) rows.push({ key: 'quiz-focus', icon: 'help-circle-outline', title: `3 quick questions: ${focusQuiz.title}`, go: focusQuiz.href });
  quizzes.filter((q) => q.kind === 'impact').forEach((q) => rows.push({ key: `quiz-${q.id}`, icon: 'help-circle-outline',
    title: `3 quick questions: ${q.title}`, sub: 'From the impact you read', go: q.href }));
  if (!rows.length) return null;
  const shown = all || asPill ? rows : rows.slice(0, 3);
  if (asList) {
    const TILE: Record<string, string> = { grade: TINTS.amber, follow: TINTS.green, week: TINTS.blue, qdue: TINTS.sky, qnew: TINTS.sky,
      review: TINTS.purple, checks: TINTS.teal, cod: TINTS.orange };
    return (
      <ListGroup title="Needs you" testID="home-needs-you">
        {rows.map((r) => (
          <ListRow key={r.key} icon={String(r.icon).replace('-outline', '') as any} tint={TILE[r.key] || TINTS.pink}
            title={r.title} sub={r.sub} expand={r.expand} onPress={r.go ? () => router.push(r.go as never) : undefined}
            testID={`needs-${r.key}`} />
        ))}
      </ListGroup>
    );
  }
  if (asPill && !pillOpen) {
    return (
      <Pressable onPress={() => setPillOpen(true)} style={s.pill} accessibilityRole="button" testID="needs-pill" {...({ dataSet: { glass: '1' } } as any)}>
        <View style={[s.dot, { backgroundColor: c.accent }]} />
        <Text style={s.pillText}>{rows.length} to do</Text>
        <Ionicons name="chevron-forward" size={14} color="#ffffff" />
      </Pressable>
    );
  }

  const body = (
    <View style={s.wrap} testID="home-needs-you">
      <Text style={s.head}>Needs you</Text>
      <View style={s.card}>
        {shown.map((r, i) => (
          <View key={r.key} style={i > 0 ? s.divider : undefined}>
            <Pressable onPress={() => (r.expand ? setOpen(open === r.key ? null : r.key) : r.go && router.push(r.go as never))}
              style={s.row} accessibilityRole="button" testID={`needs-${r.key}`}>
              <View style={[s.dot, { backgroundColor: r.urgent ? c.accent : c.border }]} />
              <Ionicons name={r.icon} size={18} color={c.primary} />
              <View style={{ flex: 1, minWidth: 0 }}>
                <Text style={s.title} numberOfLines={1}>{r.title}</Text>
                {!!r.sub && <Text style={s.sub} numberOfLines={1}>{r.sub}</Text>}
              </View>
              <Ionicons name={r.expand ? (open === r.key ? 'chevron-up' : 'chevron-down') : 'chevron-forward'} size={16} color={c.textMuted} />
            </Pressable>
            {!!r.expand && <Collapse open={open === r.key}><View style={{ paddingHorizontal: 8 }}>{r.expand}</View></Collapse>}
          </View>
        ))}
      </View>
      {rows.length > 3 && (
        <Pressable onPress={() => setAll(!all)} style={s.more} accessibilityRole="button" testID="needs-see-all">
          <Text style={s.moreText}>{all ? 'Show less' : `See all ${rows.length}`}</Text>
        </Pressable>
      )}
    </View>
  );
  if (!asPill) return body;
  return (
    <>
      <Pressable onPress={() => setPillOpen(false)} style={s.pill} accessibilityRole="button" {...({ dataSet: { glass: '1' } } as any)}>
        <View style={[s.dot, { backgroundColor: c.accent }]} />
        <Text style={s.pillText}>{rows.length} to do</Text>
        <Ionicons name="chevron-forward" size={14} color="#ffffff" />
      </Pressable>
      <Modal visible transparent animationType="fade" onRequestClose={() => setPillOpen(false)}>
        <Pressable style={s.backdrop} onPress={() => setPillOpen(false)} accessibilityLabel="Close">
          <Pressable style={s.sheet} onPress={() => {}}>{body}</Pressable>
        </Pressable>
      </Modal>
    </>
  );
}

const styles = (c: any) => StyleSheet.create({
  wrap: { marginBottom: 12, gap: 6 },
  head: { fontFamily: fonts.bodySemibold, fontSize: 13, color: c.textMuted, paddingHorizontal: 2 },
  card: { backgroundColor: c.background, borderRadius: 16, borderWidth: 1, borderColor: c.border, overflow: 'hidden' },
  divider: { borderTopWidth: 1, borderTopColor: c.border },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 14, minHeight: 52, paddingVertical: 10 },
  dot: { width: 8, height: 8, borderRadius: 4 },
  title: { fontFamily: fonts.bodySemibold, fontSize: 15, color: c.text },
  sub: { fontFamily: fonts.body, fontSize: 13, color: c.textMuted },
  more: { alignSelf: 'flex-start', paddingVertical: 6, paddingHorizontal: 2 },
  pill: { flexDirection: 'row', alignItems: 'center', gap: 6, alignSelf: 'flex-start', paddingHorizontal: 12, height: 32, borderRadius: 999,
    backgroundColor: 'rgba(255,255,255,0.16)', borderWidth: 1, borderColor: 'rgba(255,255,255,0.22)' },
  pillText: { fontFamily: fonts.bodySemibold, fontSize: 13, color: '#ffffff' },
  backdrop: { flex: 1, backgroundColor: 'rgba(5,15,30,0.45)', justifyContent: 'center', padding: 16 },
  sheet: { backgroundColor: c.surface, borderRadius: 22, padding: 16, maxWidth: 520, width: '100%', alignSelf: 'center' },
  moreText: { fontFamily: fonts.bodySemibold, fontSize: 14, color: c.primary },
});
