// Orient view — a read-only look-alike of the home "Your area" map that you can
// twist with two fingers to face the way you're looking in the field. It never
// draws, so turning it can't misplace anything; "Draw on the map" opens the real
// drawing map. Web only (the app runs as a web PWA). (GET /sector/map)
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { HelpTip } from '../src/components/ui/HelpTip';
import { View, Text, StyleSheet, Pressable, Platform, ActivityIndicator } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useQuery } from '@tanstack/react-query';
import { router } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useColors, fonts } from '../src/theme/ThemeContext';
import { apiService } from '../src/api/client';
import { todayISO } from '../src/utils/calendarDates';
import { loadLeaflet, OSM_TILES, OSM_TILE_OPTS, OSM_ATTRIBUTION } from '../src/utils/leaflet';
import { hopHex, hopLabel } from '../src/utils/hopColours';
import { setDeco, decoFor, isDeco } from '../src/utils/mapDeco';

const norm = (deg: number) => ((deg % 360) + 360) % 360;

export default function SectorOrientScreen() {
  const c = useColors();
  const s = useMemo(() => styles(c), [c]);
  const insets = useSafeAreaInsets();
  const today = todayISO();
  const q = useQuery({
    queryKey: ['sector-orient', today],
    queryFn: () => apiService.getSectorMap(today).then((r) => r.data),
    retry: false,
  });
  const d = q.data;
  const marks: any[] = d?.marks || [];
  const mine: string | null = d?.my_colour || null;
  const plans = marks.filter((m) => !m.other && m.status === 'plan' && (!mine || m.colour === mine));
  const show = Platform.OS === 'web' && !!d?.sector && plans.length > 0;

  const clipRef = useRef<View>(null);
  const box = useRef<View>(null);
  const map = useRef<any>(null);
  const bearing = useRef(0);
  const gesture = useRef<any>(null);
  const [rotated, setRotated] = useState(false);

  const apply = (deg: number) => {
    bearing.current = deg;
    const el = box.current as unknown as HTMLElement | null;
    if (el) {
      el.style.transformOrigin = '50% 50%';
      el.style.transform = `rotate(${deg}deg)`; // rotate only — scaling raster tiles blurs them
    }
    const a = norm(deg);
    setRotated(a > 0.5 && a < 359.5);
  };
  const reset = () => apply(0);

  // Build the read-only map once — same tiles, sector shape and hop lines as
  // the home preview. Non-interactive: no drag, no zoom, nothing to draw.
  // When today's map data refreshes, only the lines are redrawn: the view
  // (where you've moved, zoomed and turned it) stays put (the Owner, 11 Dec 2026).
  const touched = useRef(false);
  const content = useRef<any>(null);
  const leaflet = useRef<any>(null);
  const draw = () => {
    const L = leaflet.current, m = map.current, g = content.current;
    if (!L || !m || !g) return;
    g.clearLayers();
    if (d?.shape?.geometry) {
      L.geoJSON(d.shape.geometry, { interactive: false, style: { color: c.primary, weight: 1.5, fillOpacity: 0.04 } }).addTo(g);
    }
    const order = (mk: any) => (mk.other ? -1 : mk.status === 'plan' ? 0 : mk.status === 'requested' ? 1 : mk.status === 'draft' ? 2 : 3);
    const styleOf: Record<string, any> = {};
    for (const mk of marks.slice().sort((a, b) => order(a) - order(b))) {
      const style = mk.other
        ? { color: '#6b7280', weight: mk.status === 'plan' ? 7 : 3.5, opacity: mk.status === 'plan' ? 0.2 : 0.55 }
        : mk.status === 'plan'
        ? { color: hopHex(mk.colour), weight: 7, opacity: mine && mk.colour !== mine ? 0.15 : 0.55 }
        : mk.status === 'requested'
          ? { color: hopHex(mk.colour, c.primary), weight: 4, opacity: 0.8, dashArray: '8 8' }
        : mk.status === 'draft'
          ? { color: '#000', weight: 3.5, opacity: 0.95 }
          : { color: '#000', weight: 4, opacity: mk.days_ago > 28 ? 0.35 : 0.85 };
      styleOf[mk.id] = style;
      // Half street lines and the hop's route go on the decoration layer.
      if (isDeco(mk)) continue;
      for (const line of mk.lines || []) L.polyline(line, { ...style, lineCap: 'round', lineJoin: 'round', interactive: false }).addTo(g);
    }
    setDeco(L, m, decoFor(marks, d?.routes || [], (mk) => styleOf[mk.id] || { color: '#000', weight: 3.5, opacity: 0.95 }, (k) => hopHex(k)));
  };

  useEffect(() => {
    if (!show) {
      // The map box has gone (no area today): drop the old map so it's rebuilt.
      if (map.current) { map.current.remove(); map.current = null; content.current = null; }
      return;
    }
    if (map.current) return;
    let dead = false;
    loadLeaflet().then((L) => {
      const el = box.current as unknown as HTMLElement | null;
      if (dead || !el || map.current) return;
      const m = L.map(el, { zoomControl: false, attributionControl: false, dragging: false, touchZoom: false,
        scrollWheelZoom: false, doubleClickZoom: false, boxZoom: false, keyboard: false });
      const pts = plans.flatMap((p) => p.lines || []).flat();
      // The map element is oversized (see mapInner), so rotating it never needs
      // scaling to cover the corners. Fit the area into the VISIBLE centre by
      // padding out the overhang (~18.75% of the oversized element each side).
      const fit = () => {
        const r = el.getBoundingClientRect();
        const padX = r.width * 0.1875, padY = r.height * 0.1875;
        m.fitBounds(L.latLngBounds(pts), { paddingTopLeft: [padX, padY], paddingBottomRight: [padX, padY], maxZoom: 17 });
      };
      fit();
      L.tileLayer(OSM_TILES, { ...OSM_TILE_OPTS, attribution: OSM_ATTRIBUTION }).addTo(m);
      leaflet.current = L;
      content.current = L.layerGroup().addTo(m);
      map.current = m;
      draw();
      // Settle the size once the screen has laid out, but never after someone
      // has started moving or turning the map.
      const refit = () => {
        if (map.current !== m) return;
        m.invalidateSize();
        if (!touched.current) fit();
        apply(bearing.current);
      };
      [150, 600, 1500].forEach((t) => setTimeout(refit, t));
      apply(bearing.current);
    }).catch(() => { /* map just won't show */ });
    return () => { dead = true; };
  }, [show]); // eslint-disable-line react-hooks/exhaustive-deps

  // New data (it refreshes now and then): redraw the lines, keep the view.
  useEffect(() => { if (show) draw(); }, [q.dataUpdatedAt]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => () => { if (map.current) { map.current.remove(); map.current = null; } }, []);

  // One finger drags, two fingers twist/pinch/drag. Leaflet's own touch
  // handling is off here (it can't cope with the CSS rotation), so we do it all.
  useEffect(() => {
    if (Platform.OS !== 'web' || !show) return;
    const clip = clipRef.current as unknown as HTMLElement | null;
    if (!clip) return;
    // `any` on purpose: React Native's global touch types clash with the DOM
    // ones addEventListener expects, so we read the fields off directly.
    const angleOf = (t: any) => Math.atan2(t[1].clientY - t[0].clientY, t[1].clientX - t[0].clientX) * 180 / Math.PI;
    const distOf = (t: any) => Math.hypot(t[1].clientX - t[0].clientX, t[1].clientY - t[0].clientY);
    const midOf = (t: any) => ({ x: (t[0].clientX + t[1].clientX) / 2, y: (t[0].clientY + t[1].clientY) / 2 });
    // Drag the map by a screen-pixel amount. The map element is turned with CSS,
    // so turn the finger movement back into the map's own frame first.
    const panScreen = (dx: number, dy: number) => {
      if (!map.current || (!dx && !dy)) return;
      const r = (bearing.current * Math.PI) / 180;
      const mx = dx * Math.cos(r) + dy * Math.sin(r);
      const my = -dx * Math.sin(r) + dy * Math.cos(r);
      map.current.panBy([-mx, -my], { animate: false });
    };
    const startPan = (t: any) => { gesture.current = { mode: 'pan', x: t.clientX, y: t.clientY }; };
    const startTwist = (t: any) => {
      const mid = midOf(t);
      gesture.current = {
        mode: 'twist', startAngle: angleOf(t), startBearing: bearing.current,
        startDist: distOf(t), startZoom: map.current ? map.current.getZoom() : 15, mx: mid.x, my: mid.y,
      };
    };
    const onStart = (e: any) => {
      touched.current = true;
      if (e.touches.length === 1) startPan(e.touches[0]);
      else if (e.touches.length === 2) startTwist(e.touches);
    };
    const onMove = (e: any) => {
      const g = gesture.current;
      if (!g) return;
      if (e.touches.length === 1 && g.mode === 'pan') {
        // One finger → move the map around.
        e.preventDefault();
        const t = e.touches[0];
        panScreen(t.clientX - g.x, t.clientY - g.y);
        g.x = t.clientX; g.y = t.clientY;
      } else if (e.touches.length === 2 && g.mode === 'twist') {
        e.preventDefault();
        // Twist → rotate, pinch → zoom, and moving both fingers together → pan.
        apply(g.startBearing + (angleOf(e.touches) - g.startAngle));
        const dist = distOf(e.touches);
        if (map.current && g.startDist > 0) {
          map.current.setZoom(g.startZoom + Math.log2(dist / g.startDist), { animate: false });
        }
        const mid = midOf(e.touches);
        panScreen(mid.x - g.mx, mid.y - g.my);
        g.mx = mid.x; g.my = mid.y;
      }
    };
    const onEnd = (e: any) => {
      // Lifting one of two fingers carries on as a one-finger drag, no jump.
      if (e.touches.length === 1) startPan(e.touches[0]);
      else if (e.touches.length === 0) gesture.current = null;
    };
    // Mouse drag too, for checking it on a computer.
    let mouse: { x: number; y: number } | null = null;
    const onMouseDown = (e: any) => { touched.current = true; mouse = { x: e.clientX, y: e.clientY }; e.preventDefault(); };
    const onMouseMove = (e: any) => {
      if (!mouse) return;
      panScreen(e.clientX - mouse.x, e.clientY - mouse.y);
      mouse = { x: e.clientX, y: e.clientY };
    };
    const onMouseUp = () => { mouse = null; };
    clip.addEventListener('mousedown', onMouseDown);
    window.addEventListener('mousemove', onMouseMove);
    window.addEventListener('mouseup', onMouseUp);
    clip.addEventListener('touchstart', onStart, { passive: false });
    clip.addEventListener('touchmove', onMove, { passive: false });
    clip.addEventListener('touchend', onEnd);
    clip.addEventListener('touchcancel', onEnd);
    return () => {
      clip.removeEventListener('touchstart', onStart);
      clip.removeEventListener('touchmove', onMove);
      clip.removeEventListener('touchend', onEnd);
      clip.removeEventListener('touchcancel', onEnd);
      clip.removeEventListener('mousedown', onMouseDown);
      window.removeEventListener('mousemove', onMouseMove);
      window.removeEventListener('mouseup', onMouseUp);
    };
  }, [show]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <View style={[s.page, { paddingTop: insets.top }]}>
      <View style={s.header}>
        <Pressable onPress={() => router.back()} hitSlop={8} style={s.back} accessibilityRole="button" accessibilityLabel="Back">
          <Ionicons name="chevron-back" size={24} color={c.text} />
        </Pressable>
        <Text style={s.title} numberOfLines={1}>
          {mine ? `Your area · ${hopLabel(mine)}` : 'Your area'}{d?.sector?.postcode ? ` · ${d.sector.postcode}` : ''}
        </Text>
      </View>

      {q.isLoading ? (
        <View style={[s.center, { flex: 1 }]}><ActivityIndicator color={c.primary} /></View>
      ) : !show ? (
        <View style={[s.center, { flex: 1 }]}><Text style={s.muted}>No area to orient yet today.</Text></View>
      ) : (
        <>
          <View ref={clipRef} style={[s.mapBox, Platform.OS === 'web' ? ({ touchAction: 'none' } as any) : null]}>
            <View ref={box} style={s.mapInner} />
            {rotated && (
              <Pressable onPress={reset} style={s.compass} accessibilityRole="button" accessibilityLabel="Reset to north">
                <Ionicons name="navigate" size={18} color={c.onPrimary} />
                <Text style={s.compassText}>N</Text>
              </Pressable>
            )}
            <Text style={s.attrib}>© OpenStreetMap</Text>
          </View>
          <HelpTip id="sector-orient-drag-to-move-pinch-to" style={s.hint}>Drag to move, pinch to zoom, twist with two fingers to face the way you’re looking. Tap N to snap back to north.</HelpTip>
        </>
      )}

      <View style={[s.footer, { paddingBottom: insets.bottom + 12 }]}>
        <Pressable onPress={() => router.push('/sector-map' as never)} style={s.draw} accessibilityRole="button" testID="orient-draw">
          <Ionicons name="brush" size={18} color={c.onPrimary} />
          <Text style={s.drawText}>Draw on the map</Text>
        </Pressable>
      </View>
    </View>
  );
}

const styles = (c: any) => StyleSheet.create({
  page: { flex: 1, backgroundColor: c.page },
  center: { alignItems: 'center', justifyContent: 'center' },
  header: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 12, paddingVertical: 10 },
  back: { padding: 4 },
  title: { fontFamily: fonts.bodyBold, fontSize: 18, color: c.text, flex: 1 },
  muted: { fontFamily: fonts.body, fontSize: 14, color: c.textMuted },
  mapBox: { flex: 1, marginHorizontal: 12, borderRadius: 16, overflow: 'hidden', backgroundColor: c.surface, position: 'relative' },
  // Oversized so the map can rotate without its corners pulling away from the
  // clip box — rotation stays crisp because nothing is scaled.
  mapInner: { position: 'absolute', left: '-30%', top: '-30%', width: '160%', height: '160%' },
  compass: { position: 'absolute', top: 12, right: 12, flexDirection: 'row', alignItems: 'center', gap: 4,
    paddingHorizontal: 12, paddingVertical: 8, borderRadius: 999, backgroundColor: c.primary,
    shadowColor: '#000', shadowOpacity: 0.2, shadowRadius: 4, shadowOffset: { width: 0, height: 2 } },
  compassText: { fontFamily: fonts.bodyBold, fontSize: 13, color: c.onPrimary },
  attrib: { position: 'absolute', bottom: 3, left: 6, fontFamily: fonts.body, fontSize: 9, color: c.textMuted, backgroundColor: c.background + 'cc', paddingHorizontal: 4, borderRadius: 3 },
  hint: { fontFamily: fonts.body, fontSize: 13, lineHeight: 18, color: c.textMuted, textAlign: 'center', paddingHorizontal: 20, paddingTop: 12 },
  footer: { paddingHorizontal: 16, paddingTop: 10 },
  draw: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, paddingVertical: 14, borderRadius: 14, backgroundColor: c.primary },
  drawText: { fontFamily: fonts.bodyBold, fontSize: 15, color: c.onPrimary },
});
