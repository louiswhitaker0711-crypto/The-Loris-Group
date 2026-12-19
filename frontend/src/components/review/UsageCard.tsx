/**
 * Coaching tools used (the Owner, 19 Dec 2026): on Weekly Review, who used
 * the COD and coaching tools in the week being reviewed: COD picked in
 * set-ups, seen doing it, marked others, quick questions passed, impacts
 * read and COD rungs ticked. GET /engagement/usage (Admins and Coach+).
 */
import React, { useMemo, useState } from 'react';
import { View, Text, StyleSheet, Pressable } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useQuery } from '@tanstack/react-query';
import { useColors, fonts } from '../../theme/ThemeContext';
import { apiService } from '../../api/client';
import { HelpTip } from '../ui/HelpTip';

const COLS: { key: 'cod_picked' | 'cod_seen' | 'cod_marked' | 'quizzes' | 'impacts_read' | 'rungs'; label: string; long: string }[] = [
  { key: 'cod_picked', label: 'Pick', long: 'COD picked in set-ups' },
  { key: 'cod_seen', label: 'Seen', long: 'seen doing their COD' },
  { key: 'cod_marked', label: 'Mark', long: 'COD ticks given' },
  { key: 'quizzes', label: 'Quiz', long: 'quick questions passed' },
  { key: 'impacts_read', label: 'Read', long: 'impacts read' },
  { key: 'rungs', label: 'Rung', long: 'COD rungs ticked' },
];

export default function UsageCard({ week }: { week?: string | null }) {
  const c = useColors();
  const s = useMemo(() => styles(c), [c]);
  const [all, setAll] = useState(false);
  const q = useQuery({ queryKey: ['engagement-usage', week || ''], queryFn: () => apiService.engagementUsage(week || undefined).then((r) => r.data),
    retry: false, staleTime: 5 * 60_000 });
  const d = q.data;
  if (!d) return null;
  const rows = all ? d.people : d.people.slice(0, 6);
  return (
    <View style={s.card} testID="weekly-review-usage">
      <Text style={s.title}>Coaching tools used</Text>
      <Text style={s.small}>
        {COLS.map((col) => `${d.totals[col.key] || 0} ${col.long}`).join(' · ')}
      </Text>
      <HelpTip id="weekly-review-usage" style={s.small}>Who used the COD and coaching tools last week. Pick = a COD item in their set-up; Seen = the sector leader saw them do it; Mark = they answered that for someone else; Quiz = quick questions passed; Read = Coaching impacts opened; Rung = COD rungs ticked.</HelpTip>
      {d.people.length ? (
        <View>
          <View style={[s.tr, s.th]}>
            <Text style={[s.td, s.tdName, s.thText]}>Name</Text>
            {COLS.map((col) => <Text key={col.key} style={[s.td, s.thText]}>{col.label}</Text>)}
          </View>
          {rows.map((p) => (
            <View key={p.id} style={s.tr}>
              <Text style={[s.td, s.tdName]} numberOfLines={1}>{p.name}</Text>
              {COLS.map((col) => <Text key={col.key} style={[s.td, !p[col.key] && s.zero]}>{p[col.key] || '-'}</Text>)}
            </View>
          ))}
          {d.people.length > 6 && (
            <Pressable onPress={() => setAll((v) => !v)} style={s.row} accessibilityRole="button">
              <Text style={s.link}>{all ? 'Show fewer' : `Everyone (${d.people.length})`}</Text>
              <Ionicons name={all ? 'chevron-up' : 'chevron-down'} size={14} color={c.primary} />
            </Pressable>
          )}
        </View>
      ) : <Text style={s.small}>Nobody used them last week.</Text>}
      {d.nobody.length > 0 && <Text style={s.small}>Didn't use any: {d.nobody.join(', ')}</Text>}
    </View>
  );
}

const styles = (c: any) => StyleSheet.create({
  card: { backgroundColor: c.background, borderWidth: 1, borderColor: c.border, borderRadius: 16, padding: 16, gap: 10, marginBottom: 14 },
  title: { fontFamily: fonts.bodySemibold, fontSize: 16, color: c.text },
  small: { fontSize: 12, color: c.textMuted, lineHeight: 18 },
  tr: { flexDirection: 'row', alignItems: 'center', paddingVertical: 6, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: c.border },
  th: { borderBottomWidth: 1 },
  td: { width: 40, textAlign: 'center', fontSize: 13, color: c.text },
  tdName: { flex: 1, width: undefined, textAlign: 'left' },
  thText: { fontSize: 11, color: c.textMuted, fontFamily: fonts.bodySemibold },
  zero: { color: c.textMuted },
  row: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingTop: 8 },
  link: { fontSize: 13, color: c.primary, fontFamily: fonts.bodySemibold },
});
