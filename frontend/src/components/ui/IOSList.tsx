/**
 * Plain lists (the Owner, 23 Dec 2026, new look): a small grey caption, then
 * rows straight on the page, no boxes: a thin navy line icon, a title, an
 * optional line under it or a value on the right, and a chevron; hairlines
 * between rows that start after the icon. (Tried with coloured icon tiles
 * in white groups first; the Owner preferred it plain.)
 *
 *   <ListGroup title="Needs you">
 *     <ListRow icon="star" tint="#f5a524" title="Grade Sam's day" onPress={…} />
 *   </ListGroup>
 *
 * A row can fold open (expand) to show more under it. Rows that render
 * nothing are fine; a group with nothing in it hides itself.
 */
import React, { useState } from 'react';
import { View, Text, StyleSheet, Pressable } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useColors, fonts } from '../../theme/ThemeContext';
import Collapse from './Collapse';

export const TINTS = {
  amber: '#f5a524', green: '#2aa876', blue: '#1a6fa0', purple: '#7c5cd6', teal: '#0e9fb8',
  orange: '#e46a3a', pink: '#d9578a', navy: '#0c2340', sky: '#3a7bd5', grey: '#8a9bb0',
};

export function ListGroup({ title, right, children, testID, footer }: { title?: string; right?: React.ReactNode; children: React.ReactNode; testID?: string; footer?: string }) {
  const c = useColors();
  const [h, setH] = useState(99);
  return (
    <View style={[{ marginBottom: 4 }, h < 2 && { height: 0, marginBottom: 0, overflow: 'hidden' }]} testID={testID}>
      {!!title && (
        <View style={st.capRow}>
          <Text style={[st.caption, { color: c.text, flex: 1 }]}>{title}</Text>
          {right != null && <Text style={[st.capRight, { color: c.textMuted }]}>{right}</Text>}
        </View>
      )}
      <View style={[st.group, { backgroundColor: c.background }]}>
        <View style={{ marginBottom: -StyleSheet.hairlineWidth }} onLayout={(e) => setH(e.nativeEvent.layout.height)}>{children}</View>
      </View>
      {!!footer && <Text style={[st.footer, { color: c.textMuted }]}>{footer}</Text>}
    </View>
  );
}

const outline = (n: string): any => ((Ionicons as any).glyphMap?.[`${n}-outline`] ? `${n}-outline` : n);

export function ListRow({ icon, dot, tint = TINTS.blue, title, sub, value, strong, onPress, expand, testID, danger }: {
  icon?: React.ComponentProps<typeof Ionicons>['name']; dot?: string; tint?: string; title: string; sub?: string; value?: string | number;
  strong?: boolean; onPress?: () => void; expand?: React.ReactNode; testID?: string; danger?: boolean;
}) {
  const c = useColors();
  const [open, setOpen] = useState(false);
  const press = expand ? () => setOpen(!open) : onPress;
  return (
    <View>
      <Pressable onPress={press} disabled={!press} style={({ pressed }) => [st.row, pressed && { backgroundColor: c.surface }]}
        accessibilityRole="button" testID={testID}>
        <View style={st.tile}>{dot ? <View style={[st.dot, { backgroundColor: dot }]} /> : icon ? <Ionicons name={outline(icon)} size={20} color={danger ? c.red : c.primary} /> : null}</View>
        <View style={[st.body, { borderBottomColor: c.border }]}>
          <View style={{ flex: 1, minWidth: 0 }}>
            <Text style={[st.title, { color: danger ? c.red : c.text }]} numberOfLines={1}>{title}</Text>
            {!!sub && <Text style={[st.sub, { color: c.textMuted }]} numberOfLines={2}>{sub}</Text>}
          </View>
          {value !== undefined && value !== null && value !== '' && <Text style={[st.value, { color: c.textMuted }, strong && st.valueStrong, strong && { color: c.text }]} numberOfLines={1}>{String(value)}</Text>}
          {!!press && <Ionicons name={expand ? (open ? 'chevron-up' : 'chevron-down') : 'chevron-forward'} size={16} color={c.textMuted} />}
        </View>
      </Pressable>
      {!!expand && <Collapse open={open}><View style={[st.fold, { borderBottomColor: c.border }]}>{expand}</View></Collapse>}
    </View>
  );
}

const st = StyleSheet.create({
  caption: { fontFamily: fonts.displayBlack, fontSize: 18, paddingBottom: 8, paddingLeft: 4 },
  capRow: { flexDirection: 'row', alignItems: 'baseline', gap: 8 },
  capRight: { fontFamily: fonts.bodySemibold, fontSize: 14, paddingRight: 4 },
  dot: { width: 12, height: 12, borderRadius: 6 },
  valueStrong: { fontFamily: fonts.displayBlack, fontSize: 20 },
  // One soft panel per list (the Owner, 23 Dec 2026: plain rows felt
  // disconnected): no border or shadow, rows joined by hairlines inside.
  // Lifted a touch off the page (the Owner: "everything feels flat"): white,
  // a soft long shadow and a hairline edge, no hard border.
  group: { overflow: 'visible', borderRadius: 22, paddingHorizontal: 14,
    shadowColor: '#0c2340', shadowOpacity: 0.07, shadowRadius: 18, shadowOffset: { width: 0, height: 6 }, elevation: 2,
    borderWidth: StyleSheet.hairlineWidth, borderColor: 'rgba(12,35,64,0.06)' },
  footer: { fontFamily: fonts.body, fontSize: 12, paddingTop: 6 },
  row: { flexDirection: 'row', alignItems: 'center', paddingLeft: 2, borderRadius: 10 },
  tile: { width: 28, alignItems: 'center', justifyContent: 'center', marginRight: 12 },
  body: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 52, paddingVertical: 10, paddingRight: 4,
    borderBottomWidth: StyleSheet.hairlineWidth },
  title: { fontFamily: fonts.bodyMedium, fontSize: 16 },
  sub: { fontFamily: fonts.body, fontSize: 13, marginTop: 2 },
  value: { fontFamily: fonts.body, fontSize: 15, maxWidth: 140 },
  fold: { paddingLeft: 42, paddingBottom: 12, borderBottomWidth: StyleSheet.hairlineWidth },
});
