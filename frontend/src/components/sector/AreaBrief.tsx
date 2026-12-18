/**
 * Area brief under a sector's postcode (the Owner, 15 Dec 2026): who lives
 * there, milkmen already in the area, and what it means on the doors. A 2–3
 * line summary with More for the full brief, sources, and the team's own notes.
 *
 * Takes the sector's postcode as typed or saved, including two joined
 * postcodes ("HX6 2 + HX6 3"): one brief per postcode sector, each labelled,
 * and a sector listed once if both postcodes sit in it.
 * Made on the server the first time it's asked for (backend/core/area_brief.py).
 */
import React, { useEffect, useMemo, useState } from 'react';
import { HelpTip } from '../ui/HelpTip';
import { View, Text, StyleSheet, Pressable, TextInput, ActivityIndicator, Linking } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useColors, fonts } from '../../theme/ThemeContext';
import { apiService } from '../../api/client';
import { splitPostcodes } from '../../utils/postcodes';
import { toast } from '../../utils/toast';
import { showAlert } from '../../utils/showAlert';
import { briefKeys, uk } from '../../utils/areaBrief';

const errText = (e: any, f: string) => (typeof e?.response?.data?.detail === 'string' ? e.response.data.detail : f);

export default function AreaBrief({ postcode }: { postcode: string }) {
  // Wait for typing to stop before asking for (and maybe making) a brief.
  const [settled, setSettled] = useState(postcode);
  useEffect(() => { const t = setTimeout(() => setSettled(postcode), 900); return () => clearTimeout(t); }, [postcode]);
  const keys = useMemo(() => briefKeys(splitPostcodes(settled)), [settled]);
  if (!keys.length) return null;
  return (
    <View style={{ gap: 8 }}>
      {keys.map((k) => <OneBrief key={k} sectorKey={k} labelled={keys.length > 1} />)}
    </View>
  );
}

function OneBrief({ sectorKey, labelled }: { sectorKey: string; labelled: boolean }) {
  const c = useColors();
  const s = useMemo(() => styles(c), [c]);
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const q = useQuery({
    queryKey: ['area-brief', sectorKey],
    queryFn: () => apiService.getAreaBrief(sectorKey).then((r) => r.data),
    retry: false,
    staleTime: 60_000,
    refetchInterval: (query) => ((query.state.data as any)?.status === 'making' ? 6000 : false),
  });
  const d: any = q.data;
  const title = labelled ? `Area brief · ${sectorKey}` : 'Area brief';

  if (q.isLoading) return null;
  if (!d || (['no_sector', 'not_found', 'none'].includes(d.status) && !d.notes?.length)) {
    return d?.status === 'not_found'
      ? <Text style={s.muted}>🔎 {sectorKey} isn't a postcode sector the lookup knows, so there's no area brief.</Text>
      : null;
  }

  const addNote = async () => {
    const t = note.trim();
    if (!t) return;
    setBusy(true);
    try {
      await apiService.addAreaBriefNote(sectorKey, t);
      setNote(''); toast.success('Added to the area brief');
      qc.invalidateQueries({ queryKey: ['area-brief', sectorKey] });
    } catch (e) { showAlert('Could not add it', errText(e, 'Try again.')); }
    finally { setBusy(false); }
  };
  const removeNote = async (id: string) => {
    try {
      await apiService.deleteAreaBriefNote(sectorKey, id);
      qc.invalidateQueries({ queryKey: ['area-brief', sectorKey] });
    } catch (e) { showAlert('Could not remove it', errText(e, 'Try again.')); }
  };
  const refresh = async () => {
    try {
      await apiService.refreshAreaBrief(sectorKey);
      toast.success('Making a fresh brief: about a minute');
      qc.invalidateQueries({ queryKey: ['area-brief', sectorKey] });
    } catch (e) { showAlert('Could not refresh it', errText(e, 'Try again.')); }
  };

  const making = d.status === 'making';
  const ready = !!d.summary;
  return (
    <View style={s.box} testID={`area-brief-${sectorKey}`}>
      <View style={s.head}>
        <Ionicons name="compass-outline" size={16} color={c.primary} />
        <Text style={s.title}>{title}</Text>
        {making && <ActivityIndicator size="small" color={c.primary} />}
      </View>
      {making && !ready && <Text style={s.muted}>Researching {sectorKey}: who lives there and which milkmen are about. About a minute…</Text>}
      {d.status === 'failed' && !ready && <HelpTip id="AreaBrief-the-area-brief-couldn-t-be" style={s.muted}>The area brief couldn't be made just now. It'll try again within the hour.</HelpTip>}
      {d.status === 'cap' && !ready && <Text style={s.muted}>Today's new area briefs are used up. This one will be made tomorrow.</Text>}
      {ready && <Text style={s.summary}>{d.summary}</Text>}

      {open && ready && (
        <View style={{ gap: 10 }}>
          <Section s={s} title="Who lives there" items={d.who} />
          <Section s={s} title="Milkmen in the area" items={d.milkmen} />
          <Section s={s} title="On the doors" items={d.doors} />
          {!!d.sources?.length && (
            <View style={{ gap: 4 }}>
              <Text style={s.k}>Sources</Text>
              {d.sources.slice(0, 6).map((src: any) => (
                <Pressable key={src.url} onPress={() => Linking.openURL(src.url)} accessibilityRole="link">
                  <Text style={s.link} numberOfLines={1}>{src.title || src.url}</Text>
                </Pressable>
              ))}
            </View>
          )}
          {!!d.made_at && <Text style={s.tiny}>Made {uk(d.made_at)} · kept for 6 months</Text>}
        </View>
      )}

      {open && (
        <View style={{ gap: 6 }}>
          <Text style={s.k}>From the team on the doors</Text>
          {(d.notes || []).length === 0 && <Text style={s.muted}>Nothing yet. What did you find here? It goes into the next brief.</Text>}
          {(d.notes || []).map((n: any) => (
            <View key={n.id} style={s.noteRow}>
              <Text style={[s.item, { flex: 1 }]}>“{n.text}” <Text style={s.tiny}>· {n.by_name} {uk(n.at)}</Text></Text>
              {(n.mine || d.can_refresh) && (
                <Pressable onPress={() => removeNote(n.id)} hitSlop={8} accessibilityLabel="Remove note">
                  <Ionicons name="close" size={15} color={c.textMuted} />
                </Pressable>
              )}
            </View>
          ))}
          <View style={s.noteRow}>
            <TextInput value={note} onChangeText={setNote} placeholder="e.g. Lots of McQueens bottles on Pye Nest"
              placeholderTextColor={c.textMuted} style={[s.input, { flex: 1 }]} maxLength={400}
              onSubmitEditing={addNote} accessibilityLabel="Add a note to the area brief" />
            <Pressable onPress={addNote} disabled={busy || !note.trim()} style={[s.btn, (!note.trim() || busy) && { opacity: 0.5 }]} accessibilityRole="button">
              {busy ? <ActivityIndicator size="small" color={c.onPrimary} /> : <Text style={s.btnText}>Add</Text>}
            </Pressable>
          </View>
        </View>
      )}

      <View style={s.foot}>
        <Pressable onPress={() => setOpen((o) => !o)} accessibilityRole="button" hitSlop={6}>
          <Text style={s.linkStrong}>{open ? 'Less' : ready ? 'More' : 'Team notes'}{!open && d.notes?.length ? ` · ${d.notes.length} from the team` : ''}</Text>
        </Pressable>
        {open && d.can_refresh && !making && (
          <Pressable onPress={refresh} accessibilityRole="button" hitSlop={6}>
            <Text style={s.link}>Refresh brief</Text>
          </Pressable>
        )}
      </View>
    </View>
  );
}

function Section({ s, title, items }: { s: any; title: string; items?: string[] }) {
  if (!items?.length) return null;
  return (
    <View style={{ gap: 4 }}>
      <Text style={s.k}>{title}</Text>
      {items.map((t, i) => <Text key={i} style={s.item}>• {t}</Text>)}
    </View>
  );
}

const styles = (c: any) => StyleSheet.create({
  box: { borderWidth: 1, borderColor: c.border, borderLeftWidth: 4, borderLeftColor: c.primary, borderRadius: 10, padding: 10, gap: 6, backgroundColor: c.surface },
  head: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  title: { fontFamily: fonts.bodyBold, fontSize: 14, color: c.text, flex: 1 },
  summary: { fontFamily: fonts.body, fontSize: 14, lineHeight: 19, color: c.text },
  k: { fontFamily: fonts.bodySemibold, fontSize: 11, letterSpacing: 0.6, color: c.primary, textTransform: 'uppercase' },
  item: { fontFamily: fonts.body, fontSize: 13, lineHeight: 18, color: c.text },
  muted: { fontFamily: fonts.body, fontSize: 13, lineHeight: 17, color: c.textMuted },
  tiny: { fontFamily: fonts.body, fontSize: 12, color: c.textMuted },
  link: { fontFamily: fonts.body, fontSize: 13, color: c.primary, textDecorationLine: 'underline' },
  linkStrong: { fontFamily: fonts.bodySemibold, fontSize: 13, color: c.primary },
  foot: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  noteRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  input: { borderWidth: 1, borderColor: c.border, borderRadius: 10, paddingHorizontal: 10, paddingVertical: 8, fontFamily: fonts.body, fontSize: 14, color: c.text, backgroundColor: c.background },
  btn: { paddingHorizontal: 14, paddingVertical: 10, borderRadius: 10, backgroundColor: c.primary },
  btnText: { fontFamily: fonts.bodyBold, fontSize: 14, color: c.onPrimary },
});
