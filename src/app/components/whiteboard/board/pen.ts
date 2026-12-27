import { Box, clamp, dist, lerp, n2, ofPts, Pt, simplify, toSegment } from './geom';
export interface Ink extends Pt { p: number }

/* Points are kept as small steps from one to the next, in a compact alphabet (the one source maps use). */
const A = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
const IDX: Record<string, number> = Object.fromEntries([...A].map((c, i) => [c, i]));
function put(v: number): string {
  let n = v < 0 ? (-v << 1) | 1 : v << 1, out = '';
  do { let d = n & 31; n >>>= 5; if (n) d |= 32; out += A[d]; } while (n);
  return out;
}
/** `q` is how many steps make one unit: finer when the stroke was drawn zoomed in. */
export function encode(pts: readonly Ink[], origin: Pt, q: number): string {
  let out = q + ':', px = 0, py = 0, pp = 0;
  for (const s of pts) {
    const x = Math.round((s.x - origin.x) * q), y = Math.round((s.y - origin.y) * q), p = Math.round(clamp(s.p, 0, 1) * 15);
    out += put(x - px) + put(y - py) + put(p - pp); px = x; py = y; pp = p;
  }
  return out;
}
export function decode(s: string): Ink[] {
  const cut = s.indexOf(':'), q = Number(s.slice(0, cut)) || 1, out: Ink[] = [];
  let i = cut + 1, x = 0, y = 0, p = 0;
  const next = (): number => {
    let n = 0, sh = 0, d = 0;
    do { d = IDX[s[i++]] ?? 0; n |= (d & 31) << sh; sh += 5; } while (d & 32 && i < s.length);
    return n & 1 ? -(n >>> 1) : n >>> 1;
  };
  while (i < s.length) { x += next(); y += next(); p += next(); out.push({ x: x / q, y: y / q, p: clamp(p / 15, 0, 1) }); }
  return out;
}

/** A curve through the points, cut into short pieces: half way between points, bending towards each one. */
export function smooth(pts: readonly Ink[], step: number): Ink[] {
  if (pts.length < 3) return [...pts];
  const out: Ink[] = [pts[0]], m = (a: Ink, b: Ink): Ink => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, p: (a.p + b.p) / 2 });
  let from = pts[0];
  for (let i = 1; i < pts.length - 1; i++) {
    const c = pts[i], to = i === pts.length - 2 ? pts[i + 1] : m(c, pts[i + 1]), n = clamp(Math.ceil((dist(from, c) + dist(c, to)) / step), 1, 24);
    for (let k = 1; k <= n; k++) {
      const t = k / n, a = (1 - t) * (1 - t), b = 2 * t * (1 - t), d = t * t;
      out.push({ x: a * from.x + b * c.x + d * to.x, y: a * from.y + b * c.y + d * to.y, p: a * from.p + b * c.p + d * to.p });
    }
    from = to;
  }
  return out;
}
/** The outline of a pen line whose width follows the pressure. */
export function outline(raw: readonly Ink[], size: number): string {
  if (!raw.length) return '';
  const pts = smooth(raw, Math.max(1.2, size * 0.55)), R = (p: number): number => Math.max(0.25, (size / 2) * (0.45 + p * 1.1));
  const dot = (q: Pt, r: number): string => `M${n2(q.x + r)} ${n2(q.y)}A${n2(r)} ${n2(r)} 0 1 1 ${n2(q.x - r)} ${n2(q.y)}A${n2(r)} ${n2(r)} 0 1 1 ${n2(q.x + r)} ${n2(q.y)}Z`;
  if (pts.length === 1 || ofPts(pts).w + ofPts(pts).h < 0.3) return dot(pts[0], R(pts[0].p) * 1.15);
  const left: Pt[] = [], right: Pt[] = [], n = pts.length;
  let extra = '';
  for (let i = 0; i < n; i++) {
    const a = pts[Math.max(0, i - 1)], b = pts[Math.min(n - 1, i + 1)], c = pts[i], dx = b.x - a.x, dy = b.y - a.y, l = Math.hypot(dx, dy) || 1, r = R(c.p);
    if (i && i < n - 1) {
      // A sharp corner gets a round joint of its own.
      const u = (c.x - a.x) * (b.x - c.x) + (c.y - a.y) * (b.y - c.y);
      if (u < 0.25 * dist(a, c) * dist(c, b)) extra += dot(c, r);
    }
    left.push({ x: c.x + (dy / l) * r, y: c.y - (dx / l) * r }); right.push({ x: c.x - (dy / l) * r, y: c.y + (dx / l) * r });
  }
  const r1 = R(pts[n - 1].p), r0 = R(pts[0].p), cap = (r: number, q: Pt): string => `A${n2(r)} ${n2(r)} 0 0 1 ${n2(q.x)} ${n2(q.y)}`, L = (q: Pt): string => `L${n2(q.x)} ${n2(q.y)}`;
  return `M${n2(left[0].x)} ${n2(left[0].y)}` + left.slice(1).map(L).join('') + cap(r1, right[n - 1]) + right.slice(0, -1).reverse().map(L).join('') + cap(r0, left[0]) + 'Z' + extra;
}
export function centre(raw: readonly Ink[]): string {
  if (!raw.length) return '';
  if (raw.length < 3) return raw.map((p, i) => `${i ? 'L' : 'M'}${n2(p.x)} ${n2(p.y)}`).join('') + (raw.length === 1 ? 'h.01' : '');
  let d = `M${n2(raw[0].x)} ${n2(raw[0].y)}`;
  for (let i = 1; i < raw.length - 1; i++) {
    const e = i === raw.length - 2 ? raw[i + 1] : { x: (raw[i].x + raw[i + 1].x) / 2, y: (raw[i].y + raw[i + 1].y) / 2 };
    d += `Q${n2(raw[i].x)} ${n2(raw[i].y)} ${n2(e.x)} ${n2(e.y)}`;
  }
  return d;
}

/** Collects a stroke while it is being drawn: steadies the hand, and makes a width from speed when there is no real pressure. */
export class Stroke {
  readonly pts: Ink[] = [];
  private last: Ink | null = null; private raw: Pt | null = null; private speed = 0; private time = 0;
  constructor(private readonly zoom: number, private readonly pressure: boolean) {}
  add(p: Pt, force: number, time: number): void {
    const z = this.zoom;
    if (!this.last) { this.last = { ...p, p: this.pressure ? force : 0.45 }; this.pts.push(this.last); this.raw = p; this.time = time; return; }
    if (dist(p, this.raw!) * z < 0.8) return;
    const dt = Math.max(1, time - this.time);
    this.speed = lerp(this.speed, (dist(p, this.raw!) * z) / dt, 0.25);
    const press = this.pressure ? clamp(force, 0.05, 1) : clamp(0.62 - this.speed * 0.11, 0.28, 0.62), l = this.last;
    this.last = { x: lerp(l.x, p.x, 0.62), y: lerp(l.y, p.y, 0.62), p: lerp(l.p, press, 0.22) };
    this.raw = p; this.time = time;
    this.pts.push(this.last);
  }
  end(): Ink[] {
    if (this.raw && this.last && dist(this.raw, this.last) > 0.01) this.pts.push({ ...this.raw, p: this.last.p });
    return simplify(this.pts, 0.18 / this.zoom);
  }
}

export type Guess = { k: 'line'; a: Pt; b: Pt } | { k: 'ellipse' | 'rect' | 'triangle' | 'diamond'; box: Box };
/** Draw, hold still, and a rough line, circle, box, triangle or diamond becomes a clean one. */
export function recognise(pts: readonly Pt[]): Guess | null {
  if (pts.length < 4) return null;
  const b = ofPts(pts), size = Math.hypot(b.w, b.h), a = pts[0], z = pts[pts.length - 1];
  if (size < 12) return null;
  let length = 0; for (let i = 1; i < pts.length; i++) length += dist(pts[i - 1], pts[i]);
  const gap = dist(a, z);
  if (gap > length * 0.9 && Math.max(...pts.map((p) => toSegment(p, a, z))) < gap * 0.08) return { k: 'line', a, b: z };
  if (gap > size * 0.28 || b.w < 14 || b.h < 14) return null;
  const cx = b.x + b.w / 2, cy = b.y + b.h / 2;
  const off = (fn: (p: Pt) => number): number => pts.reduce((s, p) => s + Math.abs(fn(p)), 0) / pts.length;
  const ellipse = off((p) => Math.hypot((p.x - cx) / (b.w / 2), (p.y - cy) / (b.h / 2)) - 1);
  const edge = (poly: Pt[]): number => pts.reduce((s, p) => s + Math.min(...poly.map((q, i) => toSegment(p, q, poly[(i + 1) % poly.length]))), 0) / pts.length / (size / 2.83);
  const R = b.x + b.w, B = b.y + b.h;
  const all: [Guess, number][] = [
    [{ k: 'ellipse', box: b }, ellipse],
    [{ k: 'rect', box: b }, edge([{ x: b.x, y: b.y }, { x: R, y: b.y }, { x: R, y: B }, { x: b.x, y: B }]) * 1.12],
    [{ k: 'diamond', box: b }, edge([{ x: cx, y: b.y }, { x: R, y: cy }, { x: cx, y: B }, { x: b.x, y: cy }]) * 1.12],
    [{ k: 'triangle', box: b }, edge([{ x: cx, y: b.y }, { x: R, y: B }, { x: b.x, y: B }]) * 1.12],
  ];
  all.sort((p, q) => p[1] - q[1]);
  return all[0][1] < 0.17 ? all[0][0] : null;
}
