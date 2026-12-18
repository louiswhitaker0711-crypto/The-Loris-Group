/**
 * Admin → New start Home (route: /academy-home-admin), the Owner, 30 Nov
 * 2026. What a new start's Home says on their Academy days that only the
 * Owner can write: their note, what time to be in and what to bring for Day 2
 * and for Wednesday's shadow day, and first-week stories from the team.
 * (GET/PUT /academy/home)
 */
import React, { useEffect, useMemo, useState } from 'react';
import { HelpTip } from '../src/components/ui/HelpTip';
import { LoadingSkeleton } from '../src/components/ui/LoadingSkeleton';
import { View, Text, ScrollView, StyleSheet, Pressable, TextInput, ActivityIndicator } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useQueryClient } from '@tanstack/react-query';
import { useColors, fonts } from '../src/theme/ThemeContext';
import { api } from '../src/api/client';
import { useTabBarClearance } from '../src/customization/CustomTabBar';
import { toast } from '../src/utils/toast';
import { useAcademyHome } from '../src/components/home/AcademyHome';

type Story = { id?: string; name: string; role: string; text: string; video_url: string };

const SUGGESTED_NOTE = 'Welcome to the team. Everyone in this office sat where you’re sitting today, and most of them felt the same nerves. You don’t need to be good yet, you just need to keep turning up and keep learning. If you ever feel lost or like you’re struggling, come to me.';

export default function AcademyHomeAdmin() {
  const c = useColors();
  const s = useMemo(() => styles(c), [c]);
  const qc = useQueryClient();
  const tabClear = useTabBarClearance();
  const q = useAcademyHome();
  const [note, setNote] = useState('');
  const [day2Time, setDay2Time] = useState('');
  const [day2Bring, setDay2Bring] = useState('');
  const [wedTime, setWedTime] = useState('');
  const [wedBring, setWedBring] = useState('');
  const [stories, setStories] = useState<Story[]>([]);
  const [busy, setBusy] = useState(false);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    const d = q.data;
    if (!d || loaded) return;
    setNote(d.owner_note || SUGGESTED_NOTE);
    setDay2Time(d.day2_time); setDay2Bring(d.day2_bring);
    setWedTime(d.wed_time); setWedBring(d.wed_bring);
    setStories(d.stories || []);
    setLoaded(true);
  }, [q.data, loaded]);

  const setStory = (i: number, patch: Partial<Story>) => setStories((xs) => xs.map((x, j) => (j === i ? { ...x, ...patch } : x)));

  const save = async () => {
    if (busy) return;
    setBusy(true);
    try {
      await api.put('/academy/home', { owner_note: note, day2_time: day2Time, day2_bring: day2Bring, wed_time: wedTime, wed_bring: wedBring, stories });
      await qc.invalidateQueries({ queryKey: ['academy-home'] });
      setLoaded(false);
      toast.success('Saved');
    } catch (e: any) {
      const d = e?.response?.data?.detail;
      toast.error(typeof d === 'string' ? d : 'Couldn’t save that');
    } finally {
      setBusy(false);
    }
  };

  if (q.isLoading) return <View style={s.center}><LoadingSkeleton kind="page" color={c.primary} /></View>;
  if (q.data && !q.data.can_edit) return <View style={s.center}><Text style={s.muted}>Only an Admin can change this.</Text></View>;

  return (
    <ScrollView style={s.page} contentContainerStyle={[s.content, { paddingBottom: 40 + tabClear }]} keyboardShouldPersistTaps="handled">
      <View style={s.shell}>
        <Text style={s.lead}>What new starts see on their Home on their two BA Academy days.</Text>

        <Text style={s.h2}>Your note</Text>
        <Text style={s.muted}>Shows under their welcome, with your name.</Text>
        <TextInput value={note} onChangeText={setNote} multiline style={[s.input, s.area]} placeholder="Your welcome message" placeholderTextColor={c.textMuted} testID="ah-note" />

        <Text style={s.h2}>Tomorrow: Day 2</Text>
        <Text style={s.muted}>Shows from 17:30 on their Day 1.</Text>
        <View style={s.row}>
          <View style={{ width: 110 }}>
            <Text style={s.label}>Be in by</Text>
            <TextInput value={day2Time} onChangeText={setDay2Time} style={s.input} placeholder="10:00" placeholderTextColor={c.textMuted} testID="ah-day2-time" />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={s.label}>Bring</Text>
            <TextInput value={day2Bring} onChangeText={setDay2Bring} style={s.input} placeholder="Phone charged, notebook" placeholderTextColor={c.textMuted} />
          </View>
        </View>

        <Text style={s.h2}>Tomorrow: Wednesday (shadow day)</Text>
        <Text style={s.muted}>Shows from 17:30 on their Day 2.</Text>
        <View style={s.row}>
          <View style={{ width: 110 }}>
            <Text style={s.label}>Be in by</Text>
            <TextInput value={wedTime} onChangeText={setWedTime} style={s.input} placeholder="11:00" placeholderTextColor={c.textMuted} />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={s.label}>Bring</Text>
            <TextInput value={wedBring} onChangeText={setWedBring} style={s.input} placeholder="Comfy shoes, a coat, water" placeholderTextColor={c.textMuted} />
          </View>
        </View>

        <Text style={s.h2}>First week stories</Text>
        <HelpTip id="academy-home-admin-a-line-from-someone-on" style={s.muted}>A line from someone on the team about their first week, with a video link if you have one. Add their story only with their OK.</HelpTip>
        {stories.map((st, i) => (
          <View key={st.id || i} style={s.story}>
            <View style={s.row}>
              <View style={{ flex: 1 }}>
                <Text style={s.label}>Name</Text>
                <TextInput value={st.name} onChangeText={(v) => setStory(i, { name: v })} style={s.input} placeholderTextColor={c.textMuted} />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={s.label}>Stage / how long here</Text>
                <TextInput value={st.role} onChangeText={(v) => setStory(i, { role: v })} style={s.input} placeholderTextColor={c.textMuted} />
              </View>
            </View>
            <Text style={s.label}>Their story</Text>
            <TextInput value={st.text} onChangeText={(v) => setStory(i, { text: v })} multiline style={[s.input, s.areaSmall]} placeholderTextColor={c.textMuted} />
            <Text style={s.label}>Video link (optional)</Text>
            <TextInput value={st.video_url} onChangeText={(v) => setStory(i, { video_url: v })} autoCapitalize="none" style={s.input} placeholder="https://…" placeholderTextColor={c.textMuted} />
            <Pressable onPress={() => setStories((xs) => xs.filter((_, j) => j !== i))} style={s.remove} accessibilityRole="button">
              <Ionicons name="trash-outline" size={16} color={c.red} /><Text style={[s.muted, { color: c.red }]}>Remove</Text>
            </Pressable>
          </View>
        ))}
        {stories.length < 12 && (
          <Pressable onPress={() => setStories((xs) => [...xs, { name: '', role: '', text: '', video_url: '' }])} style={s.add} accessibilityRole="button" testID="ah-add-story">
            <Ionicons name="add" size={18} color={c.primary} /><Text style={s.addText}>Add a story</Text>
          </Pressable>
        )}

        <Pressable onPress={save} style={[s.save, busy && { opacity: 0.6 }]} accessibilityRole="button" testID="ah-save">
          <Text style={s.saveText}>{busy ? 'Saving…' : 'Save'}</Text>
        </Pressable>
      </View>
    </ScrollView>
  );
}

const styles = (c: any) => StyleSheet.create({
  page: { flex: 1, backgroundColor: c.page || c.surface },
  content: { padding: 16 },
  shell: { width: '100%', maxWidth: 640, alignSelf: 'center' },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24, backgroundColor: c.page || c.surface },
  lead: { fontFamily: fonts.body, fontSize: 15, color: c.text, marginBottom: 8 },
  h2: { fontFamily: fonts.display, fontSize: 18, color: c.text, marginTop: 22 },
  muted: { fontFamily: fonts.body, fontSize: 13, color: c.textMuted, marginTop: 2 },
  label: { fontFamily: fonts.bodySemibold, fontSize: 13, color: c.text, marginTop: 10, marginBottom: 4 },
  input: { fontFamily: fonts.body, fontSize: 15, color: c.text, backgroundColor: c.background, borderWidth: 1, borderColor: c.border, borderRadius: 12, paddingHorizontal: 12, paddingVertical: 10, minHeight: 44 },
  area: { minHeight: 130, textAlignVertical: 'top', marginTop: 10 },
  areaSmall: { minHeight: 80, textAlignVertical: 'top' },
  row: { flexDirection: 'row', gap: 10 },
  story: { backgroundColor: c.background, borderWidth: 1, borderColor: c.border, borderRadius: 16, padding: 14, marginTop: 12 },
  remove: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 10, minHeight: 36 },
  add: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 12, minHeight: 44 },
  addText: { fontFamily: fonts.bodySemibold, fontSize: 15, color: c.primary },
  save: { marginTop: 24, minHeight: 52, borderRadius: 14, backgroundColor: c.primary, alignItems: 'center', justifyContent: 'center' },
  saveText: { fontFamily: fonts.bodyBold, fontSize: 16, color: c.onPrimary },
});
