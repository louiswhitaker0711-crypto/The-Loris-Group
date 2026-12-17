// Plan today's sectors, at the morning sector leaders meeting (from 09:30,
// Saturday 08:30). The Owner, or whoever the Owner has made today's sector
// planner, adds each sector (leader, postcode, who's in it, goal), then
// Confirms: everyone's told at 10:30 (Saturday 09:30), or straight away if
// it's later. After that the planner can still change postcodes, and who's in
// which sector until the field starts; the people in changed sectors are
// told. (backend routes/sector_plan.py)
import React, { useEffect, useMemo, useState } from 'react';
import { LoadingSkeleton } from '../src/components/ui/LoadingSkeleton';
import { View, Text, StyleSheet, ScrollView, Pressable, TextInput, ActivityIndicator } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useLocalSearchParams } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useColors, fonts } from '../src/theme/ThemeContext';
import { apiService } from '../src/api/client';
import { todayISO } from '../src/utils/calendarDates';
import { APP_LOCALE, APP_TZ } from '../src/utils/appTime';
import { showAlert } from '../src/utils/showAlert';
import { toast } from '../src/utils/toast';
import { useKeyboardInset } from '../src/hooks/useKeyboardInset';
import SectorRecap from '../src/components/sector/SectorRecap';
import PostcodeMiniMap from '../src/components/sector/PostcodeMiniMap';
import PostcodePair from '../src/components/sector/PostcodePair';
import AreaBrief from '../src/components/sector/AreaBrief';
import HopLines, { type HopLine } from '../src/components/sector/HopLines';
import BreakdownPrimetime from '../src/components/sector/BreakdownPrimetime';
import { splitPostcodes } from '../src/utils/postcodes';

// Not here today (Bells): No show, Scheduled off, In office.
const AWAY = { ns: 'No show', ab: 'Scheduled off', pc: 'In office' } as const;
const isAway = (p: { day_status?: string }) => ['ns', 'ab', 'pc'].includes(p.day_status || '');
type Person = { user_id: string; name: string; role: string; sector_leader_id?: string | null; in_today?: boolean; no_show?: boolean; not_scheduled?: boolean; day_status?: string; visitor?: boolean; wants_primetime?: string; academy?: boolean };
type Sector = { leader_id: string; leader_name: string; postcode: string; goal: number | null; member_ids: string[]; can_delete: boolean; hops?: HopLine[] };
type Draft = { leader_id: string; postcode: string; goal: string; member_ids: string[] };
type BoardSec = { leader_id: string; leader_name: string; postcode: string; goal: string; member_ids: string[]; hops: HopLine[] };

const first = (n: string) => (n || '').trim().split(' ')[0] || 'Someone';
const err = (e: any, f = 'Try again.') => e?.response?.data?.detail || f;

export default function SectorPlanScreen() {
  const c = useColors();
  const s = useMemo(() => styles(c), [c]);
  const insets = useSafeAreaInsets();
  const kb = useKeyboardInset();
  const qc = useQueryClient();
  const params = useLocalSearchParams<{ date?: string }>();
  const date = params.date && /^\d{4}-\d{2}-\d{2}$/.test(params.date) ? params.date : todayISO();
  const q = useQuery({ queryKey: ['sector-plan', date], queryFn: () => apiService.getSectorPlan(date).then((r) => r.data) });
  const [busy, setBusy] = useState<string | null>(null);
  const [pickingPlanner, setPickingPlanner] = useState(false);
  // The whole plan is edited locally as one board; a single Save all commits it.
  const [board, setBoard] = useState<BoardSec[]>([]);
  const [dirty, setDirty] = useState(false);
  const [addingLeader, setAddingLeader] = useState(false);
  // Who the Not here choices are open for (hooks stay above the early returns).
  const [askAway, setAskAway] = useState<string | null>(null);

  const d = q.data;
  const people: Person[] = d?.people || [];
  // Prefer people marked In on Bells today; if nobody's marked In yet, show
  // everyone so you're never stuck (and existing members always stay visible).
  const anyIn = people.some((p) => p.in_today && !p.visitor);
  // Nobody away (No show, Scheduled off, In office: new starts on their Academy
  // days read In office) goes in a sector.
  const canPlace = (p: Person) => !isAway(p) && (!!p.visitor || (anyIn ? !!p.in_today : true));
  const nameOf = (id: string) => people.find((p) => p.user_id === id)?.name || '';
  const sectors: Sector[] = d?.sectors || [];
  const refresh = (data?: any) => {
    if (data) qc.setQueryData(['sector-plan', date], data); else q.refetch();
    qc.invalidateQueries({ queryKey: ['sector-primetime'] });
    ['sector-days', 'sector-board', 'sector-status'].forEach((k) => qc.invalidateQueries({ queryKey: [k] }));
  };
  // Load the board from the server, unless the planner has unsaved local edits.
  useEffect(() => {
    if (!d || dirty) return;
    setBoard((d.sectors || []).map((x: Sector) => ({
      leader_id: x.leader_id, leader_name: x.leader_name, postcode: x.postcode || '',
      goal: x.goal != null ? String(x.goal) : '', member_ids: x.member_ids || [],
      hops: (x.hops || []).map((h) => ({ member_ids: h.member_ids || [], shadow_ids: h.shadow_ids || [] })) })));
  }, [d, dirty]);

  if (q.isLoading) return <View style={[s.page, s.center]}><LoadingSkeleton kind="page" color={c.primary} /></View>;
  if (!d?.can_plan) {
    return <View style={[s.page, s.center]}><Text style={s.muted}>Only the Owner or today's sector planner plans the sectors.</Text></View>;
  }
  const sent = !!d.sent_at;
  const confirmed = !!d.confirmed_at;
  const locked = !!d.people_locked;

  // Local board edits — nothing saved until Save all.
  const edit = (fn: (b: BoardSec[]) => BoardSec[]) => {
    setBoard((b) => fn(b.map((x) => ({ ...x, member_ids: [...x.member_ids] })))
      // Someone out of a sector is off its hop lines too.
      .map((x) => ({ ...x, hops: x.hops.map((h) => ({ member_ids: h.member_ids.filter((m) => x.member_ids.includes(m)),
        shadow_ids: h.shadow_ids.filter((m) => x.member_ids.includes(m)) })).filter((h) => h.member_ids.length) })));
    setDirty(true);
  };
  const setHops = (leader: string, hops: HopLine[]) => edit((b) => b.map((x) => (x.leader_id === leader ? { ...x, hops } : x)));
  const setField = (leader: string, k: 'postcode' | 'goal', v: string) =>
    edit((b) => b.map((x) => (x.leader_id === leader ? { ...x, [k]: v } : x)));
  // Tick a person into a sector: they leave every other sector on the board.
  const toggleMember = (leader: string, uid: string) => edit((b) => {
    const inThis = b.find((x) => x.leader_id === leader)?.member_ids.includes(uid);
    return b.map((x) => {
      if (x.leader_id === leader) return { ...x, member_ids: inThis ? x.member_ids.filter((m) => m !== uid) : [...x.member_ids.filter((m) => m !== uid), uid] };
      return { ...x, member_ids: x.member_ids.filter((m) => m !== uid) };  // pull from everywhere else
    });
  });
  const addSector = (leaderId: string) => {
    const p = people.find((x) => x.user_id === leaderId);
    if (!p) return;
    setAddingLeader(false);
    edit((b) => [...b, { leader_id: leaderId, leader_name: p.name, postcode: '', goal: '', member_ids: [leaderId], hops: [] }]);
  };
  const removeSector = (leader: string) => edit((b) => b.filter((x) => x.leader_id !== leader));
  const saveAll = async () => {
    setBusy('saveall');
    try {
      const r = await apiService.saveSectorPlanBulk(date, board.map((x) => ({
        leader_id: x.leader_id, postcode: x.postcode, goal: x.goal.trim() === '' ? null : Number(x.goal), member_ids: x.member_ids, hops: x.hops })));
      setDirty(false);
      refresh(r.data);
      toast.success(sent ? 'Saved — the people affected have been told' : 'Sectors saved');
    } catch (e) { showAlert('Could not save', err(e)); }
    finally { setBusy(null); }
  };
  const confirm = async () => {
    setBusy('confirm');
    try {
      const r = await apiService.confirmSectorPlan(date);
      refresh(r.data);
      toast.success(r.data?.sent_now != null ? `Sent to ${r.data.sent_now}` : `Confirmed: everyone's told at ${d.send_at}`);
    } catch (e) { showAlert('Could not confirm', err(e)); }
    finally { setBusy(null); }
  };
  const setPlanner = async (uid: string | null) => {
    setPickingPlanner(false);
    try { refresh((await apiService.setSectorPlanner(date, uid)).data); toast.success(uid ? `${first(nameOf(uid))} is planning today` : 'You’re planning today'); }
    catch (e) { showAlert('Could not change', err(e)); }
  };

  const noShow = async (uid: string, status: 'ns' | 'ab' | 'pc' = 'ns') => {
    setBusy(`ns:${uid}`);
    setAskAway(null);
    try { refresh((await apiService.markSectorNoShow(date, uid, status)).data); toast.success(`Marked ${AWAY[status].toLowerCase()}`); }
    catch (e) { showAlert('Could not mark', err(e)); }
    finally { setBusy(null); }
  };
  const shownUp = async (uid: string) => {
    setBusy(`ns:${uid}`);
    try { refresh((await apiService.undoSectorNoShow(date, uid)).data); toast.success(`${first(nameOf(uid))} is back in`); }
    catch (e) { showAlert('Could not change', err(e)); }
    finally { setBusy(null); }
  };
  const when = (iso?: string | null) => (iso ? new Date(iso).toLocaleTimeString(APP_LOCALE, { hour: '2-digit', minute: '2-digit', timeZone: APP_TZ }) : '');

  return (
    <ScrollView style={s.page} contentContainerStyle={[s.scroll, { paddingBottom: insets.bottom + kb + 60 }]} keyboardShouldPersistTaps="handled">
      {/* Break down the last field day's sectors first, then build today's. */}
      <SectorRecap collapsible defaultOpen={false} />
      <View>
        <Text style={s.title}>Today’s sectors</Text>
        <Text style={s.muted}>{d.label} · {sent ? `sent at ${when(d.sent_at)}` : confirmed ? `confirmed, going out at ${d.send_at}` : `not confirmed yet · goes out at ${d.send_at} once confirmed`}</Text>
      </View>

      {d.is_admin && (
        <View style={s.card}>
          <View style={s.rowBetween}>
            <Text style={s.h}>Sector planner today</Text>
            <Pressable onPress={() => setPickingPlanner(!pickingPlanner)} hitSlop={8}><Text style={s.link}>{pickingPlanner ? 'Close' : 'Change'}</Text></Pressable>
          </View>
          <Text style={s.muted}>{d.planner ? `${d.planner.name} (you can still plan too)` : 'You'}</Text>
          {pickingPlanner && (
            <View style={s.chips}>
              <Pressable onPress={() => setPlanner(null)} style={s.chip}><Text style={s.chipText}>Just me</Text></Pressable>
              {people.filter((p) => p.role !== 'admin').map((p) => (
                <Pressable key={p.user_id} onPress={() => setPlanner(p.user_id)} style={[s.chip, d.planner?.user_id === p.user_id && s.chipOn]}>
                  <Text style={[s.chipText, d.planner?.user_id === p.user_id && { color: c.onPrimary }]}>{p.name}</Text>
                </Pressable>
              ))}
            </View>
          )}
        </View>
      )}

      {(() => {
        // Everyone today, with a "Not here" on each (the Owner, 30 Oct 2026):
        // No show, Scheduled off or In office. Anyone not here sits at the bottom.
        const roster = people.filter((p) => p.day_status !== 'nc')
          .sort((a, b) => Number(isAway(a)) - Number(isAway(b)));
        if (!roster.length) return null;
        return (
          <View style={s.card} testID="plan-in-today">
            <Text style={s.h}>Who's here · {roster.filter((p) => !isAway(p)).length}</Text>
            <Text style={s.small}>Tap Not here for anyone off, in the office or not shown up. Tap it again to put them back.</Text>
            {roster.map((p) => {
              const sec = sectors.find((x) => x.leader_id === p.sector_leader_id);
              const away = isAway(p);
              const st = (p.day_status || '') as keyof typeof AWAY;
              return (
                <View key={p.user_id} style={{ gap: 6 }}>
                  <View style={s.rosterRow}>
                    <View style={{ flex: 1 }}>
                      <Text style={[s.rosterName, away && s.rosterNo]}>{p.name}</Text>
                      <Text style={s.small}>
                        {away ? `${AWAY[st]}${p.academy && st === 'pc' ? ' · BA Academy' : ''}` : p.sector_leader_id ? `In ${first(nameOf(p.sector_leader_id))}'s${sec?.postcode ? ` · ${sec.postcode}` : ''}` : 'Not placed yet'}
                      </Text>
                      {!!p.wants_primetime && !away && (
                        <Text style={s.small} numberOfLines={2}>⚡ Wants to learn: {p.wants_primetime}</Text>
                      )}
                    </View>
                    {away
                      ? <Pressable onPress={() => shownUp(p.user_id)} disabled={busy === `ns:${p.user_id}`} style={s.nsTag} accessibilityRole="button" accessibilityLabel={`Put ${p.name} back in`} testID={`plan-undo-ns-${p.user_id}`}>
                          <Text style={s.nsTagText}>{busy === `ns:${p.user_id}` ? '…' : `${AWAY[st]} ✕`}</Text>
                        </Pressable>
                      : <Pressable onPress={() => setAskAway(askAway === p.user_id ? null : p.user_id)} disabled={busy === `ns:${p.user_id}`} style={s.nsBtn} accessibilityRole="button" testID={`plan-ns-${p.user_id}`}>
                          <Text style={s.nsBtnText}>{busy === `ns:${p.user_id}` ? '…' : 'Not here'}</Text>
                        </Pressable>}
                  </View>
                  {askAway === p.user_id && (
                    <View style={[s.chips, { justifyContent: 'flex-end' }]}>
                      {(['ns', 'ab', 'pc'] as const).map((k) => (
                        <Pressable key={k} onPress={() => noShow(p.user_id, k)} style={s.chip} accessibilityRole="button" testID={`plan-away-${k}-${p.user_id}`}>
                          <Text style={s.chipText}>{AWAY[k]}</Text>
                        </Pressable>
                      ))}
                    </View>
                  )}
                </View>
              );
            })}
          </View>
        );
      })()}

      {/* Everyone's sectors on one board — move people freely, Save all once. */}
      {board.map((sec) => {
        const otherLeaders = new Set(board.filter((x) => x.leader_id !== sec.leader_id).map((x) => x.leader_id));
        return (
          <View key={sec.leader_id} style={s.card}>
            <View style={s.rowBetween}>
              <Text style={s.line}><Text style={s.bold}>{sec.leader_name}</Text> leading</Text>
              <Pressable onPress={() => removeSector(sec.leader_id)} hitSlop={8} disabled={locked}><Text style={[s.link, { color: c.red }]}>Remove</Text></Pressable>
            </View>
            <View style={s.twoCol}>
              <View style={{ flex: 2 }}>
                <Text style={s.label}>Postcode</Text>
                <PostcodePair key={`pc-${sec.leader_id}`} value={sec.postcode} onChange={(v) => setField(sec.leader_id, 'postcode', v)}
                  placeholder="e.g. WF4 2" inputStyle={s.input} />
                <AreaBrief postcode={sec.postcode} />
                {splitPostcodes(sec.postcode).map((pc) => <PostcodeMiniMap key={pc} postcode={pc} marked height={280} />)}
              </View>
              <View style={{ flex: 1 }}>
                <Text style={s.label}>Goal</Text>
                <TextInput value={sec.goal} onChangeText={(v) => setField(sec.leader_id, 'goal', v.replace(/\D/g, ''))} placeholder="–"
                  inputMode="numeric" maxLength={3} placeholderTextColor={c.textMuted} style={s.input} />
              </View>
            </View>
            <Text style={s.label}>Who's in it{locked ? ' (fixed now the field\u2019s started)' : ''}</Text>
            <View style={s.chips}>
              {people.filter((p) => p.user_id !== sec.leader_id && !otherLeaders.has(p.user_id) && !isAway(p)
                                    && (canPlace(p) || sec.member_ids.includes(p.user_id))).map((p) => {
                const on = sec.member_ids.includes(p.user_id);
                const elsewhere = board.find((x) => x.leader_id !== sec.leader_id && x.member_ids.includes(p.user_id));
                return (
                  <Pressable key={p.user_id} disabled={locked} onPress={() => toggleMember(sec.leader_id, p.user_id)}
                    style={[s.chip, on && s.chipOn, !!elsewhere && !on && s.chipElsewhere]}>
                    <Text style={[s.chipText, on && { color: c.onPrimary }]}>
                      {p.name}{elsewhere && !on ? ` \u00b7 ${first(elsewhere.leader_name)}\u2019s` : ''}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
            {sec.member_ids.length > 0 && (
              <>
                <Text style={s.label}>Bunny hops · solos · shadows</Text>
                <HopLines members={sec.member_ids} lines={sec.hops} nameOf={nameOf} disabled={locked}
                  onChange={(h) => setHops(sec.leader_id, h)} />
              </>
            )}
          </View>
        );
      })}

      {!locked && (addingLeader ? (
        <View style={s.card}>
          <Text style={s.label}>Who's leading the new sector?</Text>
          <View style={s.chips}>
            {people.filter((p) => canPlace(p) && !isAway(p) && !board.some((x) => x.leader_id === p.user_id)).map((p) => (
              <Pressable key={p.user_id} onPress={() => addSector(p.user_id)} style={s.chip}><Text style={s.chipText}>{p.name}</Text></Pressable>
            ))}
          </View>
          <Pressable onPress={() => setAddingLeader(false)} style={s.ghost}><Text style={s.ghostText}>Cancel</Text></Pressable>
        </View>
      ) : (
        <Pressable onPress={() => setAddingLeader(true)} style={s.add} accessibilityRole="button" testID="plan-add">
          <Ionicons name="add" size={20} color={c.primary} />
          <Text style={s.addText}>Add a sector</Text>
        </Pressable>
      ))}

      <Text style={s.small}>{anyIn ? 'Showing people marked In on Bells today.' : 'Nobody\u2019s marked In on Bells today, so everyone\u2019s shown \u2014 set In/Off on Bells to filter this.'} Ticking someone moves them here from any other sector. Nothing saves until you press Save all.</Text>

      {dirty && (
        <Pressable onPress={saveAll} disabled={busy === 'saveall'} style={[s.btn, s.big]} accessibilityRole="button" testID="plan-saveall">
          {busy === 'saveall' ? <ActivityIndicator color={c.onPrimary} /> : <Ionicons name="save-outline" size={18} color={c.onPrimary} />}
          <Text style={s.btnText}>Save all{sent ? ' · tell the people affected' : ''}</Text>
        </Pressable>
      )}

      {board.length > 0 && !sent && !dirty && (
        <Pressable onPress={confirm} disabled={busy === 'confirm'} style={[s.btn, s.big]} accessibilityRole="button" testID="plan-confirm">
          {busy === 'confirm' ? <ActivityIndicator color={c.onPrimary} /> : <Ionicons name="checkmark-done" size={18} color={c.onPrimary} />}
          <Text style={s.btnText}>{confirmed ? `Confirmed \u00b7 going out at ${d.send_at}` : `Confirm sectors (they go out at ${d.send_at})`}</Text>
        </Pressable>
      )}
      {!sent && board.length > 0 && dirty && <Text style={s.small}>Save all first, then you can confirm.</Text>}

      {/* Today's Primetime, planned alongside the sectors (the Owner 26 Oct 2026). */}
      {board.length > 0 && !dirty && <BreakdownPrimetime date={date} scope="morning" />}

      {(() => {
        const unplaced = people.filter((p) => canPlace(p) && !isAway(p) && p.role !== 'admin' && !board.some((x) => x.member_ids.includes(p.user_id)));
        return unplaced.length > 0 && board.length > 0 ? (
          <Text style={s.muted}>Not in a sector: {unplaced.map((p) => first(p.name)).join(', ')}</Text>
        ) : null;
      })()}
    </ScrollView>
  );
}

const styles = (c: any) => StyleSheet.create({
  page: { flex: 1, backgroundColor: c.page },
  center: { alignItems: 'center', justifyContent: 'center', padding: 24 },
  scroll: { padding: 16, gap: 12, width: '100%', maxWidth: 720, alignSelf: 'center' },
  title: { fontFamily: fonts.bodyBold, fontSize: 20, color: c.text },
  card: { backgroundColor: c.background, borderRadius: 16, borderWidth: 1, borderColor: c.border, padding: 14, gap: 8 },
  rowBetween: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  h: { fontFamily: fonts.bodyBold, fontSize: 15, color: c.text },
  code: { fontFamily: fonts.display, fontSize: 24, color: c.text },
  line: { fontFamily: fonts.body, fontSize: 14, color: c.text },
  bold: { fontFamily: fonts.bodyBold },
  muted: { fontFamily: fonts.body, fontSize: 13.5, lineHeight: 19, color: c.textMuted },
  small: { fontFamily: fonts.body, fontSize: 12, color: c.textMuted },
  rosterRow: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 7, borderTopWidth: 1, borderTopColor: c.border },
  rosterName: { fontFamily: fonts.bodySemibold, fontSize: 14.5, color: c.text },
  rosterNo: { color: '#000', textDecorationLine: 'line-through' },
  nsBtn: { paddingHorizontal: 10, paddingVertical: 6, borderRadius: 999, borderWidth: 1, borderColor: c.red },
  nsBtnText: { fontFamily: fonts.bodySemibold, fontSize: 12.5, color: c.red },
  nsTag: { paddingHorizontal: 10, paddingVertical: 6, borderRadius: 999, backgroundColor: '#000' },
  nsTagText: { fontFamily: fonts.bodyBold, fontSize: 12, color: '#fff' },
  link: { fontFamily: fonts.bodySemibold, fontSize: 14, color: c.primary },
  label: { fontFamily: fonts.bodySemibold, fontSize: 13, color: c.text, marginTop: 4 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  chip: { paddingHorizontal: 11, paddingVertical: 7, borderRadius: 999, borderWidth: 1, borderColor: c.border, backgroundColor: c.surface },
  chipOn: { backgroundColor: c.primary, borderColor: c.primary },
  chipElsewhere: { opacity: 0.6 },
  chipText: { fontFamily: fonts.bodySemibold, fontSize: 13, color: c.text },
  twoCol: { flexDirection: 'row', gap: 10 },
  input: { borderWidth: 1, borderColor: c.border, borderRadius: 10, paddingHorizontal: 10, paddingVertical: 9, fontFamily: fonts.body, fontSize: 16, color: c.text, backgroundColor: c.background },
  actions: { flexDirection: 'row', justifyContent: 'flex-end', gap: 10, marginTop: 4 },
  btn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 7, paddingHorizontal: 16, paddingVertical: 11, borderRadius: 12, backgroundColor: c.primary },
  big: { paddingVertical: 15 },
  btnText: { fontFamily: fonts.bodyBold, fontSize: 14.5, color: c.onPrimary },
  ghost: { paddingHorizontal: 16, paddingVertical: 11, borderRadius: 12, borderWidth: 1, borderColor: c.border },
  ghostText: { fontFamily: fonts.bodySemibold, fontSize: 14, color: c.text },
  add: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, paddingVertical: 14, borderRadius: 14, borderWidth: 1.5, borderStyle: 'dashed', borderColor: c.primary },
  addText: { fontFamily: fonts.bodyBold, fontSize: 15, color: c.primary },
});
