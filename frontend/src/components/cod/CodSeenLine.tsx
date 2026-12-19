/**
 * "Seen doing your COD" (the Owner, 19 Dec 2026): on the COD screen, how
 * many times this week the sector leader or a Coach saw you do the COD item
 * you picked in your set-up (Yes at the breakdown). GET /engagement/me.
 */
import React, { useMemo } from 'react';
import { View, Text, StyleSheet } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useQuery } from '@tanstack/react-query';
import { useColors, fonts } from '../../theme/ThemeContext';
import { apiService } from '../../api/client';
import { HelpTip } from '../ui/HelpTip';

export default function CodSeenLine() {
  const c = useColors();
  const s = useMemo(() => styles(c), [c]);
  const q = useQuery({ queryKey: ['engagement-me'], queryFn: () => apiService.engagementMe().then((r) => r.data),
    retry: false, staleTime: 2 * 60_000 });
  if (!q.data) return null;
  const n = q.data.cod_seen_week || 0;
  const last = q.data.cod_seen?.[0];
  return (
    <View style={s.card} testID="cod-seen-line">
      <Ionicons name={n ? 'eye' : 'eye-outline'} size={18} color={n ? c.green : c.primary} />
      <View style={{ flex: 1, gap: 2 }}>
        <Text style={s.title}>{n ? `Seen doing your COD ${n}× this week` : 'Not seen doing your COD yet this week'}</Text>
        {last ? <Text style={s.sub}>Last by {last.by_name}</Text> : null}
        <HelpTip id="cod-seen-line" style={s.sub}>Pick one COD item in your set-up each day. At the breakdown your sector leader says if they saw you do it on the doors, and it counts here.</HelpTip>
      </View>
    </View>
  );
}

const styles = (c: any) => StyleSheet.create({
  card: { flexDirection: 'row', alignItems: 'flex-start', gap: 10, marginHorizontal: 12, marginTop: 8, padding: 12,
    borderRadius: 14, borderWidth: 1, borderColor: c.border, backgroundColor: c.surface },
  title: { fontFamily: fonts.bodySemibold, fontSize: 14, color: c.text },
  sub: { fontSize: 12, color: c.textMuted },
});
