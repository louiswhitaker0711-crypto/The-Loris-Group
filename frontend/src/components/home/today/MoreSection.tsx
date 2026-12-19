// Everything on Home that isn't about today, folded away under "More".
import React, { useMemo, useState } from 'react';
import { View, Text, StyleSheet, Pressable } from 'react-native';
import { Collapse } from '../../ui/Collapse';
import { Ionicons } from '@expo/vector-icons';
import { useColors, fonts } from '../../../theme/ThemeContext';

export default function MoreSection({ children, startOpen = false }: { children: React.ReactNode; startOpen?: boolean }) {
  const c = useColors();
  const s = useMemo(() => styles(c), [c]);
  const [open, setOpen] = useState(startOpen);
  return (
    <View>
      <Pressable onPress={() => setOpen((o) => !o)} style={s.toggle} accessibilityRole="button" accessibilityState={{ expanded: open }} testID="home-more">
        <View style={s.rule} />
        <Text style={s.text}>{open ? 'Less' : 'More today'}</Text>
        <Ionicons name="chevron-down" size={15} color={c.textMuted} style={{ transform: [{ rotate: open ? '180deg' : '0deg' }], transitionProperty: 'transform', transitionDuration: '250ms' } as any} />
        <View style={s.rule} />
      </Pressable>
      <Collapse open={open}>{children}</Collapse>
    </View>
  );
}

const styles = (c: any) => StyleSheet.create({
  toggle: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 14 },
  rule: { flex: 1, height: 1, backgroundColor: c.border },
  text: { fontFamily: fonts.bodySemibold, fontSize: 14, color: c.textMuted },
});
