import type { Bind, El } from './model';
import { Box, clamp, corners, dist, grow, leaves, mid, n2, ofPts, poly, Pt, rot, toPath } from './geom';
import { polygon } from './shapes';

/** A side of an item: which way a connector leaves it. */
export const SIDES: { u: number; v: number; n: Pt }[] = [
  { u: 0.5, v: 0, n: { x: 0, y: -1 } }, { u: 1, v: 0.5, n: { x: 1, y: 0 } }, { u: 0.5, v: 1, n: { x: 0, y: 1 } }, { u: 0, v: 0.5, n: { x: -1, y: 0 } },
];
export type Find = (id: string) => El | undefined;
export interface Route { d: string; pts: Pt[]; a: Pt; b: Pt; ta: number; tb: number; mid: Pt; box: Box; n: Pt }

export const spot = (e: El, u: number, v: number): Pt => rot({ x: e.x + e.w * u, y: e.y + e.h * v }, mid(e), e.r ?? 0);
const auto = (b: Bind): boolean => Math.abs(b.u - 0.5) < 0.001 && Math.abs(b.v - 0.5) < 0.001;
/** The outline of an item, where it really is on the board. */
export function outlineOf(e: El): Pt[] {
  const c = mid(e), r = e.r ?? 0;
  if (e.k === 'shape') return polygon(e.sh ?? 'rect', e.w, e.h).map((p) => rot({ x: p.x + e.x, y: p.y + e.y }, c, r));
  return corners(e, r);
}
const edge = (e: El): number => (e.k === 'shape' ? (e.s ?? 2) / 2 : 0) + 3;
interface End { p: Pt; n: Pt | null; box?: Box; el?: El; auto?: boolean }
function end(free: Pt, bind: Bind | undefined, find: Find): End {
  const el = bind && find(bind.i);
  if (!el || !bind) return { p: free, n: null };
  if (auto(bind)) return { p: mid(el), n: null, el, auto: true, box: ofPts(corners(el, el.r)) };
  const p = spot(el, bind.u, bind.v), near = SIDES.map((s) => Math.abs(s.n.x ? bind.u - s.u : bind.v - s.v)), i = near.indexOf(Math.min(...near));
  const n = rot(SIDES[i].n, { x: 0, y: 0 }, el.r ?? 0), g = near[i] < 0.02 ? edge(el) : 0;
  return { p: { x: p.x + n.x * g, y: p.y + n.y * g }, n, el, box: ofPts(corners(el, el.r)) };
}
/** Side of the item that faces a point best. */
function facing(e: El, to: Pt): number {
  const c = mid(e), p = rot(to, c, -(e.r ?? 0)), dx = (p.x - c.x) / Math.max(1, e.w), dy = (p.y - c.y) / Math.max(1, e.h);
  return Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 1 : 3) : dy > 0 ? 2 : 0;
}
function settleSide(a: End, to: Pt): void {
  if (!a.auto || !a.el) return;
  const s = SIDES[facing(a.el, to)], r = a.el.r ?? 0, g = edge(a.el);
  // On shapes that do not fill their box (a triangle, say) go to the real outline, not to the box.
  const c = mid(a.el), out = spot(a.el, s.u, s.v), n = rot(s.n, { x: 0, y: 0 }, r);
  const hit = a.el.k === 'shape' ? leaves(c, { x: c.x + n.x, y: c.y + n.y }, outlineOf(a.el)) ?? out : out;
  a.p = { x: hit.x + n.x * g, y: hit.y + n.y * g }; a.n = n;
}
function settleStraight(a: End, to: Pt): void {
  if (!a.auto || !a.el) return;
  const hit = leaves(a.p, to, outlineOf(a.el));
  if (!hit) return;
  const l = dist(hit, a.p) || 1, g = edge(a.el);
  a.p = { x: hit.x + ((hit.x - a.p.x) / l) * g, y: hit.y + ((hit.y - a.p.y) / l) * g };
}

const axis = (n: Pt): Pt => (Math.abs(n.x) >= Math.abs(n.y) ? { x: Math.sign(n.x) || 1, y: 0 } : { x: 0, y: Math.sign(n.y) || 1 });
/** Right-angled route: the cheapest path over a few candidate lines, that keeps out of both items and turns as little as it can. */
function elbow(a: End, b: End): Pt[] {
  const G = 26, away = (p: Pt, q: Pt): Pt => axis({ x: q.x - p.x, y: q.y - p.y });
  const na = a.n ? axis(a.n) : null, nb = b.n ? axis(b.n) : null;
  const da = na ?? away(a.p, b.p), db = nb ?? away(b.p, a.p);
  const A = na ? { x: a.p.x + da.x * G, y: a.p.y + da.y * G } : a.p, B = nb ? { x: b.p.x + db.x * G, y: b.p.y + db.y * G } : b.p;
  const boxes = [a.box, b.box].filter((x): x is Box => !!x), xs = new Set([A.x, B.x, (A.x + B.x) / 2]), ys = new Set([A.y, B.y, (A.y + B.y) / 2]);
  for (const k of boxes) { xs.add(k.x - G).add(k.x + k.w + G); ys.add(k.y - G).add(k.y + k.h + G); }
  if (boxes.length === 2) {
    const [p, q] = boxes[0].x < boxes[1].x ? boxes : [boxes[1], boxes[0]], [t, u] = boxes[0].y < boxes[1].y ? boxes : [boxes[1], boxes[0]];
    if (q.x > p.x + p.w) xs.add((p.x + p.w + q.x) / 2);
    if (u.y > t.y + t.h) ys.add((t.y + t.h + u.y) / 2);
  }
  const X = [...xs].sort((p, q) => p - q), Y = [...ys].sort((p, q) => p - q), W = X.length, H = Y.length, solid = boxes.map((k) => grow(k, 2));
  const blocked = (p: Pt, q: Pt): boolean => solid.some((k) => Math.max(p.x, q.x) > k.x && Math.min(p.x, q.x) < k.x + k.w && Math.max(p.y, q.y) > k.y && Math.min(p.y, q.y) < k.y + k.h);
  // State: node and the direction it was entered in (0 across, 1 down).
  const cost = new Float64Array(W * H * 2).fill(Infinity), back = new Int32Array(W * H * 2).fill(-1), seen = new Uint8Array(W * H * 2);
  const at = (p: Pt): number => Y.indexOf(p.y) * W + X.indexOf(p.x), start = at(A), goal = at(B);
  const d0 = da.x ? 0 : 1, d1 = db.x ? 0 : 1, mx = (A.x + B.x) / 2, my = (A.y + B.y) / 2;
  if (na) cost[start * 2 + d0] = 0; else cost[start * 2] = cost[start * 2 + 1] = 0;
  for (;;) {
    let s = -1, best = Infinity;
    for (let i = 0; i < cost.length; i++) if (!seen[i] && cost[i] < best) { best = cost[i]; s = i; }
    if (s < 0) break;
    seen[s] = 1;
    const node = s >> 1, dir = s & 1, cx = node % W, cy = (node / W) | 0;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nx = cx + dx, ny = cy + dy, nd = dx ? 0 : 1;
      if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue;
      const p = { x: X[cx], y: Y[cy] }, q = { x: X[nx], y: Y[ny] };
      // Do not go straight back into the item the line has just left.
      if (node === start && na && dx * da.x + dy * da.y < 0) continue;
      const to = ny * W + nx, len = Math.abs(p.x - q.x) + Math.abs(p.y - q.y);
      const off = nd ? Math.abs(p.x - mx) : Math.abs(p.y - my);
      const c = best + len + (nd !== dir ? 60 : 0) + (blocked(p, q) ? 4000 + len * 20 : 0) + (to === goal && nb && nd !== d1 ? 60 : 0) + (len ? Math.min(4, off * 0.002) : 0);
      if (c < cost[to * 2 + nd]) { cost[to * 2 + nd] = c; back[to * 2 + nd] = s; }
    }
  }
  const out: Pt[] = [];
  for (let s = cost[goal * 2] < cost[goal * 2 + 1] ? goal * 2 : goal * 2 + 1; s >= 0; s = back[s]) out.push({ x: X[(s >> 1) % W], y: Y[((s >> 1) / W) | 0] });
  out.reverse();
  const all = [a.p, ...out, b.p], slim: Pt[] = [];
  for (const p of all) {
    if (slim.length && dist(slim[slim.length - 1], p) < 0.01) continue;
    if (slim.length > 1) {
      const u = slim[slim.length - 2], v = slim[slim.length - 1];
      if ((Math.abs(u.x - v.x) < 0.01 && Math.abs(v.x - p.x) < 0.01) || (Math.abs(u.y - v.y) < 0.01 && Math.abs(v.y - p.y) < 0.01)) slim.pop();
    }
    slim.push(p);
  }
  return slim.length > 1 ? slim : [a.p, b.p];
}
function softCorners(p: Pt[], r: number): string {
  let d = `M${n2(p[0].x)} ${n2(p[0].y)}`;
  for (let i = 1; i < p.length - 1; i++) {
    const a = p[i - 1], c = p[i], b = p[i + 1], la = dist(a, c), lb = dist(c, b), q = Math.min(r, la / 2, lb / 2);
    d += `L${n2(c.x + ((a.x - c.x) / la) * q)} ${n2(c.y + ((a.y - c.y) / la) * q)}Q${n2(c.x)} ${n2(c.y)} ${n2(c.x + ((b.x - c.x) / lb) * q)} ${n2(c.y + ((b.y - c.y) / lb) * q)}`;
  }
  const z = p[p.length - 1];
  return d + `L${n2(z.x)} ${n2(z.y)}`;
}
const bez = (p: Pt, q: Pt, r: Pt, s: Pt, t: number): Pt => {
  const m = 1 - t, a = m * m * m, b = 3 * m * m * t, c = 3 * m * t * t, d = t * t * t;
  return { x: a * p.x + b * q.x + c * r.x + d * s.x, y: a * p.y + b * q.y + c * r.y + d * s.y };
};
export function along(pts: readonly Pt[], t: number): Pt {
  let total = 0; for (let i = 1; i < pts.length; i++) total += dist(pts[i - 1], pts[i]);
  let left = total * t;
  for (let i = 1; i < pts.length; i++) { const l = dist(pts[i - 1], pts[i]); if (left <= l && l) return { x: pts[i - 1].x + ((pts[i].x - pts[i - 1].x) * left) / l, y: pts[i - 1].y + ((pts[i].y - pts[i - 1].y) * left) / l }; left -= l; }
  return pts[pts.length - 1];
}

function make(e: El, find: Find): Route {
  const a = end({ x: e.x, y: e.y }, e.e1, find), b = end({ x: e.x + e.w, y: e.y + e.h }, e.e2, find), pa = a.p, pb = b.p;
  let pts: Pt[], d: string;
  if (e.rt === 'e') {
    settleSide(a, pb); settleSide(b, pa);
    pts = elbow(a, b); d = softCorners(pts, 12);
  } else if (e.rt === 'c' && !e.bend && (a.el || b.el)) {
    settleSide(a, pb); settleSide(b, pa);
    const L = dist(a.p, b.p), s = clamp(L * 0.45, 24, 260), dir = (u: End, v: End): Pt => u.n ?? { x: (v.p.x - u.p.x) / (L || 1), y: (v.p.y - u.p.y) / (L || 1) };
    const na = dir(a, b), nb = dir(b, a), q = { x: a.p.x + na.x * s, y: a.p.y + na.y * s }, r = { x: b.p.x + nb.x * s, y: b.p.y + nb.y * s };
    pts = Array.from({ length: 25 }, (_, i) => bez(a.p, q, r, b.p, i / 24));
    d = `M${n2(a.p.x)} ${n2(a.p.y)}C${n2(q.x)} ${n2(q.y)} ${n2(r.x)} ${n2(r.y)} ${n2(b.p.x)} ${n2(b.p.y)}`;
  } else {
    const L = dist(pa, pb) || 1, bend = e.rt === 'c' ? e.bend || L * 0.18 : 0;
    const n = { x: -(pb.y - pa.y) / L, y: (pb.x - pa.x) / L }, k = { x: (pa.x + pb.x) / 2 + n.x * bend * 2, y: (pa.y + pb.y) / 2 + n.y * bend * 2 };
    settleStraight(a, bend ? k : pb); settleStraight(b, bend ? k : pa);
    if (bend) {
      const q = { x: a.p.x + ((k.x - a.p.x) * 2) / 3, y: a.p.y + ((k.y - a.p.y) * 2) / 3 }, r = { x: b.p.x + ((k.x - b.p.x) * 2) / 3, y: b.p.y + ((k.y - b.p.y) * 2) / 3 };
      pts = Array.from({ length: 25 }, (_, i) => bez(a.p, q, r, b.p, i / 24));
      d = `M${n2(a.p.x)} ${n2(a.p.y)}Q${n2(k.x)} ${n2(k.y)} ${n2(b.p.x)} ${n2(b.p.y)}`;
    } else { pts = [a.p, b.p]; d = poly(pts); }
  }
  const p = pts[0], q = pts[pts.length - 1], p1 = pts.find((x) => dist(x, p) > 2) ?? q, q1 = [...pts].reverse().find((x) => dist(x, q) > 2) ?? p, L = dist(p, q) || 1;
  return { d, pts, a: p, b: q, ta: Math.atan2(p.y - p1.y, p.x - p1.x), tb: Math.atan2(q.y - q1.y, q.x - q1.x), mid: along(pts, 0.5), box: ofPts(pts), n: { x: -(q.y - p.y) / L, y: (q.x - p.x) / L } };
}
const cache = new WeakMap<El, { a?: El; b?: El; r: Route }>();
export function route(e: El, find: Find): Route {
  const a = e.e1 && find(e.e1.i), b = e.e2 && find(e.e2.i), c = cache.get(e);
  if (c && c.a === a && c.b === b) return c.r;
  const r = make(e, find);
  cache.set(e, { a, b, r });
  return r;
}
/** The best place on an item to attach to, near a point: one of its sides when close to one, the exact spot on its edge, or its centre. */
export function attach(e: El, p: Pt, near: number): Bind {
  let best = -1, far = near * 1.5;
  SIDES.forEach((s, i) => { const d = dist(spot(e, s.u, s.v), p); if (d < far) { far = d; best = i; } });
  if (best >= 0) return { i: e.id, u: SIDES[best].u, v: SIDES[best].v };
  const poly = outlineOf(e);
  if (toPath(p, poly, true) < near) {
    const q = rot(p, mid(e), -(e.r ?? 0)), u = clamp((q.x - e.x) / (e.w || 1), 0, 1), v = clamp((q.y - e.y) / (e.h || 1), 0, 1);
    const d = [v, 1 - u, 1 - v, u], i = d.indexOf(Math.min(...d));
    if (d[i] < 0.12) return { i: e.id, u: i === 1 ? 1 : i === 3 ? 0 : u, v: i === 0 ? 0 : i === 2 ? 1 : v };
  }
  return { i: e.id, u: 0.5, v: 0.5 };
}
