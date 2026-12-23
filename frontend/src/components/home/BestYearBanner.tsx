/** The Best Year on Home (the Owner, 23 Dec 2026): Coaches and Admins, that
 *  day only, so the leaders' meeting can open it in one tap. */
import React from 'react';
import { View, Text, Pressable } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { useColors, fonts } from '../../theme/ThemeContext';
import { useAuth } from '../../auth/AuthContext';
import { APP_TZ } from '../../utils/appTime';
import { BEST_YEAR_DAY } from '../../content/bestYear';
import { ListRow, TINTS } from '../ui/IOSList';

export function BestYearLink({ sub }: { sub: string }) {
  const c = useColors();
  return (
    <Pressable onPress={() => router.push('/best-year' as never)} accessibilityRole="button" testID="open-best-year"
      style={{ flexDirection: 'row', alignItems: 'center', gap: 12, borderRadius: 18, padding: 16, marginVertical: 12, backgroundColor: c.primary }}>
      <Ionicons name="star" size={26} color={c.onPrimary} />
      <View style={{ flex: 1 }}>
        <Text style={{ fontFamily: fonts.display, fontSize: 20, color: c.onPrimary }}>The Best Year</Text>
        <Text style={{ fontFamily: fonts.body, fontSize: 14, color: c.onPrimary }}>{sub}</Text>
      </View>
      <Ionicons name="chevron-forward" size={20} color={c.onPrimary} />
    </Pressable>
  );
}

export default function BestYearBanner({ asRow = false }: { asRow?: boolean } = {}) {
  const { user } = useAuth();
  const u = user as any;
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: APP_TZ }).format(new Date());
  if (!u || u.is_viewer || u.role === 'trainee' || today !== BEST_YEAR_DAY) return null;
  // New look: one row in Home's "Today" list instead of a big box.
  if (asRow) return <ListRow icon="star" tint={TINTS.amber} title="The Best Year" sub="Today’s leaders’ meeting. Fill yours in." onPress={() => router.push('/best-year' as never)} testID="open-best-year" />;
  return <BestYearLink sub="Today’s leaders’ meeting. Tap to fill yours in." />;
}
