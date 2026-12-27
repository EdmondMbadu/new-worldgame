export interface Pt { x: number; y: number }
export interface Box { x: number; y: number; w: number; h: number }

export const clamp = (v: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, v));
export const dist = (a: Pt, b: Pt): number => Math.hypot(a.x - b.x, a.y - b.y);
export const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;
export const mid = (b: Box): Pt => ({ x: b.x + b.w / 2, y: b.y + b.h / 2 });
export function rot(p: Pt, c: Pt, r: number): Pt {
  if (!r) return p;
  const s = Math.sin(r), k = Math.cos(r), dx = p.x - c.x, dy = p.y - c.y;
  return { x: c.x + dx * k - dy * s, y: c.y + dx * s + dy * k };
}
export const grow = (b: Box, m: number): Box => ({ x: b.x - m, y: b.y - m, w: b.w + m * 2, h: b.h + m * 2 });
export const has = (b: Box, p: Pt): boolean => p.x >= b.x && p.y >= b.y && p.x <= b.x + b.w && p.y <= b.y + b.h;
export const meets = (a: Box, b: Box): boolean => a.x <= b.x + b.w && b.x <= a.x + a.w && a.y <= b.y + b.h && b.y <= a.y + a.h;
export const within = (inner: Box, outer: Box): boolean => inner.x >= outer.x && inner.y >= outer.y && inner.x + inner.w <= outer.x + outer.w && inner.y + inner.h <= outer.y + outer.h;
export function ofPts(pts: readonly Pt[]): Box {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const p of pts) { if (p.x < x0) x0 = p.x; if (p.y < y0) y0 = p.y; if (p.x > x1) x1 = p.x; if (p.y > y1) y1 = p.y; }
  return pts.length ? { x: x0, y: y0, w: x1 - x0, h: y1 - y0 } : { x: 0, y: 0, w: 0, h: 0 };
}
export function union(boxes: readonly Box[]): Box | null {
  if (!boxes.length) return null;
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const b of boxes) { x0 = Math.min(x0, b.x); y0 = Math.min(y0, b.y); x1 = Math.max(x1, b.x + b.w); y1 = Math.max(y1, b.y + b.h); }
  return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
}
export const corners = (b: Box, r = 0): Pt[] => {
  const c = mid(b);
  return [{ x: b.x, y: b.y }, { x: b.x + b.w, y: b.y }, { x: b.x + b.w, y: b.y + b.h }, { x: b.x, y: b.y + b.h }].map((p) => rot(p, c, r));
};
export const fromDrag = (a: Pt, b: Pt): Box => ({ x: Math.min(a.x, b.x), y: Math.min(a.y, b.y), w: Math.abs(a.x - b.x), h: Math.abs(a.y - b.y) });
export function toSegment(p: Pt, a: Pt, b: Pt): number {
  const dx = b.x - a.x, dy = b.y - a.y, l = dx * dx + dy * dy, t = l ? clamp(((p.x - a.x) * dx + (p.y - a.y) * dy) / l, 0, 1) : 0;
  return Math.hypot(p.x - a.x - dx * t, p.y - a.y - dy * t);
}
export function toPath(p: Pt, pts: readonly Pt[], closed = false): number {
  if (pts.length === 1) return dist(p, pts[0]);
  let best = Infinity;
  for (let i = 1; i < pts.length; i++) best = Math.min(best, toSegment(p, pts[i - 1], pts[i]));
  return closed ? Math.min(best, toSegment(p, pts[pts.length - 1], pts[0])) : best;
}
export function inside(p: Pt, poly: readonly Pt[]): boolean {
  let hit = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = poly[i], b = poly[j];
    if (a.y > p.y !== b.y > p.y && p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x) hit = !hit;
  }
  return hit;
}
const cross = (a: Pt, b: Pt, c: Pt): number => (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x);
export const cuts = (a: Pt, b: Pt, c: Pt, d: Pt): boolean => cross(a, b, c) > 0 !== cross(a, b, d) > 0 && cross(c, d, a) > 0 !== cross(c, d, b) > 0;
/** Does a path pass through (or start in) a box? */
export function pathMeets(pts: readonly Pt[], b: Box): boolean {
  if (pts.some((p) => has(b, p))) return true;
  const c = corners(b);
  for (let i = 1; i < pts.length; i++) for (let j = 0; j < 4; j++) if (cuts(pts[i - 1], pts[i], c[j], c[(j + 1) % 4])) return true;
  return false;
}
/** Where a ray from the inside of a polygon leaves it. */
export function leaves(from: Pt, to: Pt, poly: readonly Pt[]): Pt | null {
  let best: Pt | null = null, far = -1;
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i], b = poly[(i + 1) % poly.length], rx = to.x - from.x, ry = to.y - from.y, sx = b.x - a.x, sy = b.y - a.y;
    const den = rx * sy - ry * sx;
    if (Math.abs(den) < 1e-9) continue;
    const t = ((a.x - from.x) * sy - (a.y - from.y) * sx) / den, u = ((a.x - from.x) * ry - (a.y - from.y) * rx) / den;
    if (t >= 0 && u >= -1e-6 && u <= 1 + 1e-6 && t > far) { far = t; best = { x: from.x + rx * t, y: from.y + ry * t }; }
  }
  return best;
}
/** Fewer points, same line. */
export function simplify<T extends Pt>(pts: readonly T[], tol: number): T[] {
  if (pts.length < 3) return [...pts];
  const keep = new Uint8Array(pts.length); keep[0] = keep[pts.length - 1] = 1;
  const stack: [number, number][] = [[0, pts.length - 1]];
  while (stack.length) {
    const [a, b] = stack.pop()!;
    let worst = 0, at = -1;
    for (let i = a + 1; i < b; i++) { const d = toSegment(pts[i], pts[a], pts[b]); if (d > worst) { worst = d; at = i; } }
    if (worst > tol && at > 0) { keep[at] = 1; stack.push([a, at], [at, b]); }
  }
  return pts.filter((_, i) => keep[i]);
}
const f = (v: number): string => (Math.round(v * 100) / 100).toString();
export const poly = (pts: readonly Pt[], close = false): string => pts.map((p, i) => `${i ? 'L' : 'M'}${f(p.x)} ${f(p.y)}`).join('') + (close ? 'Z' : '');
export const n2 = f;
