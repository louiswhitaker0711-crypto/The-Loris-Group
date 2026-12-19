// Map decorations that depend on the zoom (the Owner, 26 Nov 2026):
//   • Half street lines sit a few pixels to one side of the road (the side
//     they were drawn on, left or right of the way they were drawn).
//   • A bunny hop's route: a thin line in the hop's colour with arrows the
//     way it was drawn, a start flag and a finish flag.
// Pixel offsets and arrow spacing are worked out at the current zoom and
// redrawn whenever the zoom changes. One decoration layer per map.

export type DecoItem =
  | { type: 'line'; latlngs: number[][]; color: string; weight: number; opacity: number; offsetPx?: number; arrows?: boolean; dash?: string }
  | { type: 'flag'; at: number[]; which: 'start' | 'finish' };

export const HALF_OFFSET_PX = 7;
// Route arrows (the Owner, 19 Dec 2026: the white discs were too much):
// slim white chevrons sat inside the route line itself, like a sat-nav, spaced
// out so they show the way without cluttering the map. Too-short pieces
// (round a tight corner) get none, so arrows never pile up on a bend.
const ARROW_EVERY_PX = 110;
const ARROW_SIZE = 12;
const ROUTE_WEIGHT = 7;

type Pt = { x: number; y: number };

// Douglas-Peucker in screen pixels: drops jogs too small to see at this zoom,
// which would otherwise tie the shifted line in knots.
function simplify(pts: Pt[], eps: number): Pt[] {
  if (pts.length < 3) return pts;
  const keep = new Array(pts.length).fill(false);
  keep[0] = keep[pts.length - 1] = true;
  const stack: [number, number][] = [[0, pts.length - 1]];
  while (stack.length) {
    const [i, j] = stack.pop()!;
    let best = -1, idx = -1;
    const ax = pts[i].x, ay = pts[i].y, dx = pts[j].x - ax, dy = pts[j].y - ay;
    const l2 = dx * dx + dy * dy;
    for (let k = i + 1; k < j; k++) {
      const t = l2 ? Math.max(0, Math.min(1, ((pts[k].x - ax) * dx + (pts[k].y - ay) * dy) / l2)) : 0;
      const d = Math.hypot(pts[k].x - (ax + dx * t), pts[k].y - (ay + dy * t));
      if (d > best) { best = d; idx = k; }
    }
    if (best > eps) { keep[idx] = true; stack.push([i, idx], [idx, j]); }
  }
  return pts.filter((_, k) => keep[k]);
}

function cross(a: Pt, b: Pt, c: Pt, d: Pt): Pt | null {
  const r = { x: b.x - a.x, y: b.y - a.y }, q = { x: d.x - c.x, y: d.y - c.y };
  const den = r.x * q.y - r.y * q.x;
  if (Math.abs(den) < 1e-9) return null;
  const t = ((c.x - a.x) * q.y - (c.y - a.y) * q.x) / den;
  const u = ((c.x - a.x) * r.y - (c.y - a.y) * r.x) / den;
  return t > 0 && t < 1 && u > 0 && u < 1 ? { x: a.x + r.x * t, y: a.y + r.y * t } : null;
}

// Where the shifted line crosses itself near a corner, cut the little loop out.
function untangle(pts: Pt[]): Pt[] {
  const out = pts.slice();
  for (let i = 0; i < out.length - 3; i++) {
    for (let j = Math.min(out.length - 2, i + 8); j >= i + 2; j--) {
      const x = cross(out[i], out[i + 1], out[j], out[j + 1]);
      if (x) { out.splice(i + 1, j - i, x); break; }
    }
  }
  return out;
}

function offsetPts(pts: Pt[], px: number): Pt[] {
  if (!px || pts.length < 2) return pts;
  // Shift each piece to the LEFT of the way it was drawn (screen y points
  // down). Corners meet where the two shifted pieces cross, inside or out,
  // so a turn is a clean corner; only a turn right back on itself (the end
  // of a street) is cut straight across (the Owner, 11 Dec 2026).
  const p = simplify(pts, 1.5);
  if (p.length < 2) return pts;
  const norms = p.slice(1).map((b, i) => {
    const a = p[i];
    const dx = b.x - a.x, dy = b.y - a.y;
    const l = Math.hypot(dx, dy) || 1;
    return { x: dy / l, y: -dx / l };
  });
  const out: Pt[] = [{ x: p[0].x + norms[0].x * px, y: p[0].y + norms[0].y * px }];
  for (let i = 1; i < p.length - 1; i++) {
    const n1 = norms[i - 1], n2 = norms[i];
    const cos = n1.x * n2.x + n1.y * n2.y;
    if (cos > -0.7) {
      // The two shifted lines meet at p + (n1 + n2) · px / (1 + cos).
      const k = px / (1 + cos);
      out.push({ x: p[i].x + (n1.x + n2.x) * k, y: p[i].y + (n1.y + n2.y) * k });
    } else {
      out.push({ x: p[i].x + n1.x * px, y: p[i].y + n1.y * px });
      out.push({ x: p[i].x + n2.x * px, y: p[i].y + n2.y * px });
    }
  }
  const last = norms[norms.length - 1];
  out.push({ x: p[p.length - 1].x + last.x * px, y: p[p.length - 1].y + last.y * px });
  return untangle(out);
}

// A slim white chevron drawn on top of the route line, pointing the way it goes.
const chevron = (deg: number) =>
  `<svg width="${ARROW_SIZE}" height="${ARROW_SIZE}" viewBox="-6 -6 12 12" style="transform:rotate(${deg}deg);display:block;overflow:visible">`
  // A faint dark edge keeps it readable on the light hop colours (yellow, lime).
  + `<path d="M-1.6 -2.8 L1.8 0 L-1.6 2.8" fill="none" stroke="rgba(0,0,0,0.35)" stroke-width="3.6" stroke-linecap="round" stroke-linejoin="round"/>`
  + `<path d="M-1.6 -2.8 L1.8 0 L-1.6 2.8" fill="none" stroke="#fff" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></svg>`;

const FLAG_START = `<svg width="30" height="34" viewBox="0 0 30 34" style="display:block">`
  + `<line x1="6" y1="31" x2="6" y2="4" stroke="#2C2C2A" stroke-width="2"/>`
  + `<path d="M6 4 L24 9 L6 14 Z" fill="#3B6D11" stroke="#fff" stroke-width="1"/>`
  + `<circle cx="6" cy="31" r="3.5" fill="#3B6D11" stroke="#fff" stroke-width="1.5"/></svg>`;
const FLAG_FINISH = `<svg width="30" height="34" viewBox="0 0 30 34" style="display:block">`
  + `<line x1="6" y1="31" x2="6" y2="4" stroke="#2C2C2A" stroke-width="2"/>`
  + `<rect x="6" y="4" width="16" height="10" fill="#fff" stroke="#2C2C2A" stroke-width="1"/>`
  + `<rect x="6" y="4" width="4" height="5" fill="#2C2C2A"/><rect x="14" y="4" width="4" height="5" fill="#2C2C2A"/>`
  + `<rect x="10" y="9" width="4" height="5" fill="#2C2C2A"/><rect x="18" y="9" width="4" height="5" fill="#2C2C2A"/>`
  + `<circle cx="6" cy="31" r="3.5" fill="#2C2C2A" stroke="#fff" stroke-width="1.5"/></svg>`;

function draw(L: any, m: any, layer: any, items: DecoItem[]) {
  layer.clearLayers();
  for (const it of items) {
    if (it.type === 'flag') {
      L.marker(it.at, {
        interactive: false, keyboard: false, zIndexOffset: 1000,
        icon: L.divIcon({ className: '', html: it.which === 'start' ? FLAG_START : FLAG_FINISH, iconSize: [30, 34], iconAnchor: [6, 31] }),
      }).addTo(layer);
      continue;
    }
    if ((it.latlngs || []).length < 2) continue;
    const px: Pt[] = it.latlngs.map((p) => m.latLngToLayerPoint(p));
    const pts = offsetPts(px, it.offsetPx || 0);
    const lls = pts.map((p) => m.layerPointToLatLng(p));
    L.polyline(lls, { color: it.color, weight: it.arrows ? Math.max(it.weight, ROUTE_WEIGHT) : it.weight, opacity: it.arrows ? 1 : it.opacity, dashArray: it.dash, lineCap: 'round', lineJoin: 'round', interactive: false }).addTo(layer);
    if (!it.arrows) continue;
    // Arrows along the line, every so often, pointing the way it was drawn;
    // only on straight-ish pieces long enough to read.
    let next = ARROW_EVERY_PX / 2;
    let run = 0;
    for (let i = 0; i < pts.length - 1; i++) {
      const a = pts[i], b = pts[i + 1];
      const seg = Math.hypot(b.x - a.x, b.y - a.y);
      while (seg > 0 && next <= run + seg) {
        const t = (next - run) / seg;
        if (seg >= ARROW_SIZE * 2 && t * seg >= ARROW_SIZE * 0.8 && (1 - t) * seg >= ARROW_SIZE * 0.8) {
          const at = { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t };
          const deg = (Math.atan2(b.y - a.y, b.x - a.x) * 180) / Math.PI;
          L.marker(m.layerPointToLatLng(at), {
            interactive: false, keyboard: false,
            icon: L.divIcon({ className: '', html: chevron(deg), iconSize: [ARROW_SIZE, ARROW_SIZE], iconAnchor: [ARROW_SIZE / 2, ARROW_SIZE / 2] }),
          }).addTo(layer);
          next += ARROW_EVERY_PX;
        } else {
          // Too close to a corner: try a little further along instead.
          next = Math.min(run + seg, next + ARROW_SIZE);
          if (next >= run + seg) break;
        }
      }
      run += seg;
    }
  }
}

/** Show these decorations on the map (replacing what was there). */
export function setDeco(L: any, m: any, items: DecoItem[]) {
  if (!L || !m) return;
  if (!m._lorisDeco) {
    const layer = L.layerGroup().addTo(m);
    const deco = { layer, items: [] as DecoItem[] };
    const redraw = () => draw(L, m, deco.layer, deco.items);
    m.on('zoomend viewreset', redraw);
    m._lorisDeco = deco;
  }
  m._lorisDeco.items = items;
  draw(L, m, m._lorisDeco.layer, items);
}

/** The signed pixel offset for a half street line. */
export const halfOffset = (mk: any) => (mk?.half ? (mk.side === 'right' ? -HALF_OFFSET_PX : HALF_OFFSET_PX) : 0);

/** A mark that needs the decoration layer rather than a plain line. */
export const isDeco = (mk: any) => !mk?.other && (mk?.status === 'route' || !!mk?.half);

/**
 * Decorations for a sector's marks: half street lines (in `style(mk)`), and
 * each hop's route with arrows and its two flags. `routes` are the flags
 * placed by hand; otherwise a route starts where it was first drawn and
 * finishes where it was last drawn.
 */
export function decoFor(marks: any[], routes: any[], style: (mk: any) => { color: string; weight: number; opacity: number }, hex: (c: string) => string): DecoItem[] {
  const items: DecoItem[] = [];
  for (const mk of marks) {
    if (!isDeco(mk) || mk.status === 'route') continue;
    const st = style(mk);
    for (const line of mk.lines || []) {
      // Half street: a thinner line on the side that's done, and a faint
      // dotted line on the side that's left (the Owner, 27 Nov 2026).
      items.push({ type: 'line', latlngs: line, color: st.color, weight: 3.5, opacity: Math.max(0.85, st.opacity), offsetPx: halfOffset(mk) });
      items.push({ type: 'line', latlngs: line, color: st.color, weight: 2.5, opacity: 0.4, offsetPx: -halfOffset(mk), dash: '2 7' });
    }
  }
  const byColour: Record<string, any[]> = {};
  for (const mk of marks) if (mk.status === 'route' && !mk.other) (byColour[mk.colour || ''] ||= []).push(mk);
  for (const [colour, list] of Object.entries(byColour)) {
    list.sort((a, b) => String(a.created_at || '').localeCompare(String(b.created_at || '')));
    for (const mk of list) {
      for (const line of mk.lines || []) {
        items.push({ type: 'line', latlngs: line, color: hex(colour), weight: 4, opacity: 0.9, offsetPx: halfOffset(mk), arrows: true });
      }
    }
    const flags = (routes || []).find((r) => r.colour === colour) || {};
    const lines = list.flatMap((mk) => mk.lines || []);
    const first = lines[0]?.[0];
    const lastLine = lines[lines.length - 1];
    const last = lastLine?.[lastLine.length - 1];
    const start = flags.start || first;
    const finish = flags.finish || last;
    if (start) items.push({ type: 'flag', at: start, which: 'start' });
    if (finish) items.push({ type: 'flag', at: finish, which: 'finish' });
  }
  return items;
}
