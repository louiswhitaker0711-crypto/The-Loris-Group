/**
 * HelpTip — how-to text that gets out of the way (the Owner, 18 Dec 2026).
 *
 * The first time someone sees it on this device it shows in full, as before.
 * After that it's one small "ⓘ How this works" line they can tap to open.
 * Remembered per tip, per device (`loris.tipsSeen`). Use it for instructions,
 * never for warnings or numbers people need every time.
 */
import React, { useEffect, useState } from 'react';
import { Pressable, StyleProp, Text, TextStyle, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useColors, fonts } from '../../theme/ThemeContext';

const KEY = 'loris.tipsSeen';

function seenSet(): Set<string> {
  try {
    return new Set(JSON.parse(window.localStorage.getItem(KEY) || '[]'));
  } catch {
    return new Set();
  }
}

function markSeen(id: string) {
  try {
    const s = seenSet();
    if (s.has(id)) return;
    s.add(id);
    window.localStorage.setItem(KEY, JSON.stringify([...s].slice(-400)));
  } catch { /* storage blocked: it just shows in full */ }
}

export function HelpTip({ id, style, label = 'How this works', children }: {
  id: string; style?: StyleProp<TextStyle>; label?: string; children: React.ReactNode;
}) {
  const c = useColors();
  const [firstTime] = useState(() => !seenSet().has(id));
  const [open, setOpen] = useState(firstTime);
  useEffect(() => { if (firstTime) markSeen(id); }, [firstTime, id]);

  if (open) {
    return (
      <Pressable onPress={firstTime ? undefined : () => setOpen(false)} accessibilityRole={firstTime ? undefined : 'button'}
        accessibilityLabel={firstTime ? undefined : `Hide: ${label}`} testID={`tip-${id}`}>
        <Text style={style}>{children}</Text>
      </Pressable>
    );
  }
  return (
    <Pressable onPress={() => setOpen(true)} accessibilityRole="button" accessibilityLabel={label} hitSlop={8}
      style={{ alignSelf: 'flex-start' }} testID={`tip-${id}`}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, paddingVertical: 2 }}>
        <Ionicons name="information-circle-outline" size={15} color={c.textMuted} />
        <Text style={{ fontFamily: fonts.body, fontSize: 12, color: c.textMuted }}>{label}</Text>
      </View>
    </Pressable>
  );
}

export default HelpTip;
