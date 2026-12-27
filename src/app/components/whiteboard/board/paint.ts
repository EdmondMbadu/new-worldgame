import type { El } from './model';
import { Box, corners, grow, inside, mid, n2, ofPts, pathMeets, Pt, rot, toPath, has, within, meets } from './geom';
import { line, on, paper, Theme, tint } from './color';
import { shapePath, textBox, rounded } from './shapes';
import { centre, decode, Ink, outline } from './pen';
import { fit, fontOf, Layout, layout } from './text';
import { Find, outlineOf, route, Route } from './connect';

/** Every item is turned into a few simple marks. The screen, the picture files and the SVG file all draw the same marks. */
export type Mark =
  | { t: 'path'; d: string; fill?: string; stroke?: string; w?: number; dash?: number[]; o?: number; rule?: 'evenodd'; p?: Path2D }
  | { t: 'text'; l: Layout; x: number; y: number; w: number; a: 'l' | 'c' | 'r'; e: El; fill: string; o?: number }
  | { t: 'shadow'; w: number; h: number }
  | { t: 'image'; src: string; w: number; h: number; alt?: string };

export const NOTE_PAD = 16;
export const PIN = 34;
/** The room words have inside an item, and how they sit in it. */
export interface TextRoom { box: Box; a: 'l' | 'c' | 'r'; va: 't' | 'm' | 'b'; l: Layout; color: string; bg?: string }
export const defaultSize = (e: El): number => e.fs ?? (e.k === 'note' ? 26 : e.k === 'shape' ? 18 : e.k === 'line' ? 15 : e.k === 'frame' ? 15 : 24);
export function room(e: El, th: Theme, text = e.t ?? ''): TextRoom {
  const size = defaultSize(e);
  if (e.k === 'note') {
    const pad = Math.min(NOTE_PAD, Math.min(e.w, e.h) * 0.1), box = { x: pad, y: pad, w: Math.max(6, e.w - pad * 2), h: Math.max(6, e.h - pad * 2) };
    return { box, a: e.a ?? 'c', va: e.va ?? 'm', l: fit(text, e, size, box.w, box.h, 5), color: on(paper(e.c)), bg: paper(e.c) };
  }
  if (e.k === 'shape') {
    const box = textBox(e.sh ?? 'rect', e.w, e.h), solid = e.f === 2;
    return { box, a: e.a ?? 'c', va: e.va ?? 'm', l: fit(text, e, size, box.w, box.h, 5), color: solid ? on(line(e.c, th)) : th.ink };
  }
  const l = layout(text, e, size, e.k === 'text' && e.fw ? Math.max(e.w, size) : Infinity);
  return { box: { x: 0, y: 0, w: e.w, h: e.h }, a: e.a ?? 'l', va: 't', l, color: line(e.c, th) };
}
/** Free text is as big as its words. */
export function textSize(e: El, text = e.t ?? ''): { w: number; h: number } {
  const l = layout(text || ' ', e, defaultSize(e), e.fw ? Math.max(e.w, defaultSize(e)) : Infinity);
  return { w: e.fw ? e.w : Math.ceil(l.w + 2), h: l.h };
}
const dashes = (e: El, w: number): number[] | undefined => (e.d === 1 ? [w * 3 + 4, w * 2.2 + 4] : e.d === 2 ? [0.1, w * 2 + 2.5] : undefined);

const inkCache = new WeakMap<El, Ink[]>();
export function ink(e: El): Ink[] {
  let p = inkCache.get(e);
  if (!p) {
    const sx = e.pw ? e.w / e.pw : 1, sy = e.ph ? e.h / e.ph : 1;
    p = decode(e.p ?? ''); if (sx !== 1 || sy !== 1) p = p.map((q) => ({ x: q.x * sx, y: q.y * sy, p: q.p }));
    inkCache.set(e, p);
  }
  return p;
}
export const penWidth = (e: El): number => e.s ?? 4;

function textMark(e: El, r: TextRoom): Mark[] {
  if (!r.l.lines.length || !e.t) return [];
  const y = r.va === 't' ? r.box.y : r.va === 'b' ? r.box.y + r.box.h - r.l.h : r.box.y + (r.box.h - r.l.h) / 2;
  return [{ t: 'text', l: r.l, x: r.box.x, y: Math.max(y, r.box.y - 1), w: r.box.w, a: r.a, e, fill: r.color }];
}
function head(kind: number, p: Pt, angle: number, w: number, color: string, bg: string): { m: Mark[]; cut: number } {
  const s = 7 + w * 2.6, at = (x: number, y: number): string => { const q = rot({ x: p.x + x, y: p.y + y }, p, angle); return `${n2(q.x)} ${n2(q.y)}`; };
  if (kind === 1) return { m: [{ t: 'path', d: `M${at(-s, -s * 0.62)}L${at(-w * 0.4, 0)}L${at(-s, s * 0.62)}`, stroke: color, w }], cut: w * 0.4 };
  if (kind === 2) return { m: [{ t: 'path', d: `M${at(0, 0)}L${at(-s * 1.1, -s * 0.6)}L${at(-s * 1.1, s * 0.6)}Z`, fill: color, stroke: color, w: Math.min(w, 2) }], cut: s };
  if (kind === 3) { const r = 3 + w * 1.1; return { m: [{ t: 'path', d: `M${at(0, 0)}A${n2(r)} ${n2(r)} 0 1 1 ${at(-2 * r, 0)}A${n2(r)} ${n2(r)} 0 1 1 ${at(0, 0)}Z`, fill: bg, stroke: color, w }], cut: r * 2 }; }
  return { m: [], cut: 0 };
}
/** Takes a little off the ends of a line, so that it stops where its arrowhead begins. */
function trim(r: Route, a: number, b: number): string {
  if (!a && !b) return r.d;
  if (r.pts.length === 2) {
    const l = Math.hypot(r.b.x - r.a.x, r.b.y - r.a.y) || 1, x = (r.b.x - r.a.x) / l, y = (r.b.y - r.a.y) / l, k = Math.min(1, l / (a + b + 1));
    return `M${n2(r.a.x + x * a * k)} ${n2(r.a.y + y * a * k)}L${n2(r.b.x - x * b * k)} ${n2(r.b.y - y * b * k)}`;
  }
  const f = /^M([-\d.]+) ([-\d.]+)/, z = /([-\d.]+) ([-\d.]+)$/;
  let d = r.d;
  if (a) d = d.replace(f, `M${n2(r.a.x - Math.cos(r.ta) * a)} ${n2(r.a.y - Math.sin(r.ta) * a)}`);
  if (b) d = d.replace(z, `${n2(r.b.x - Math.cos(r.tb) * b)} ${n2(r.b.y - Math.sin(r.tb) * b)}`);
  return d;
}

/** Marks for an item, placed as if its corner were at 0,0 and it were not turned. Connectors use board positions. */
function build(e: El, th: Theme, find: Find): Mark[] {
  const c = line(e.c, th);
  switch (e.k) {
    case 'note': {
      const bg = paper(e.c);
      return [{ t: 'shadow', w: e.w, h: e.h }, { t: 'path', d: rounded(0, 0, e.w, e.h, 3), fill: bg }, ...textMark(e, room(e, th))];
    }
    case 'shape': {
      const w = e.s ?? 2;
      return [{ t: 'path', d: shapePath(e.sh ?? 'rect', e.w, e.h), fill: e.f === 2 ? c : e.f === 1 ? tint(e.c, th) : undefined, stroke: c, w, dash: e.f === 2 ? undefined : dashes(e, w) }, ...textMark(e, room(e, th))];
    }
    case 'text': return textMark(e, room(e, th));
    case 'pen': {
      const w = penWidth(e);
      return e.hl ? [{ t: 'path', d: centre(ink(e)), stroke: c, w, o: th.dark ? 0.42 : 0.36 }] : [{ t: 'path', d: outline(ink(e), w), fill: c }];
    }
    case 'line': {
      const r = route(e, find), w = e.s ?? 2, a = head(e.m1 ?? 0, r.a, r.ta, w, c, th.paper), b = head(e.m2 ?? 0, r.b, r.tb, w, c, th.paper);
      const out: Mark[] = [{ t: 'path', d: trim(r, a.cut, b.cut), stroke: c, w, dash: dashes(e, w) }, ...a.m, ...b.m];
      if (e.t) {
        const l = layout(e.t, e, defaultSize(e), 260), W = l.w + 14, H = l.h + 6;
        out.push({ t: 'path', d: rounded(r.mid.x - W / 2, r.mid.y - H / 2, W, H, 6), fill: th.paper }, { t: 'text', l, x: r.mid.x - W / 2, y: r.mid.y - l.h / 2, w: W, a: 'c', e, fill: c });
      }
      return out;
    }
    case 'image': return [{ t: 'image', src: e.src ?? '', w: e.w, h: e.h, alt: e.alt }];
    case 'frame': return [{ t: 'path', d: rounded(0, 0, e.w, e.h, 10), fill: e.c && e.c !== 'ink' && e.c !== 'white' ? tint(e.c, th) : th.panel, stroke: th.line, w: 1.5 }];
    case 'stamp': {
      const s = Math.min(e.w, e.h) * 0.8, l = layout(e.t ?? '', {}, s);
      return [{ t: 'text', l, x: 0, y: (e.h - l.h) / 2 + s * 0.04, w: e.w, a: 'c', e: { ...e, ff: undefined }, fill: th.ink }];
    }
    default: return [];
  }
}
const cache = new WeakMap<El, { th: Theme; r?: Route; m: Mark[]; v: number }>();
let fontsVersion = 0;
/** Call when fonts have arrived: words are measured and laid out again. */
export function relayout(): void { fontsVersion++; }
export function marks(e: El, th: Theme, find: Find): Mark[] {
  const hit = cache.get(e), r = e.k === 'line' ? route(e, find) : undefined;
  if (hit && hit.th === th && hit.r === r && hit.v === fontsVersion) return hit.m;
  const m = build(e, th, find);
  cache.set(e, { th, r, m, v: fontsVersion });
  return m;
}

/* ---- where an item is ---- */
const boxes = new WeakMap<El, Box>();
/** The upright box around an item, turned or not. */
export function bounds(e: El, find: Find): Box {
  if (e.k === 'line') return route(e, find).box;
  let b = boxes.get(e);
  if (!b) { b = e.r ? ofPts(corners(e, e.r)) : { x: e.x, y: e.y, w: e.w, h: e.h }; boxes.set(e, b); }
  return b;
}
/** The same, with room for line widths, arrowheads, shadows and labels: what must be redrawn. */
export function reach(e: El, find: Find): Box {
  const b = bounds(e, find), m = e.k === 'pen' ? penWidth(e) : e.k === 'line' ? 14 + (e.s ?? 2) * 4 + (e.t ? 140 : 0) : e.k === 'note' ? 22 : e.k === 'frame' ? 4 : (e.s ?? 2) + 2;
  return grow(b, m);
}
/** Is this point on the item? `tol` is how close counts, in board units. */
export function touches(e: El, p: Pt, tol: number, find: Find, strict = false): boolean {
  if (e.k === 'line') {
    const r = route(e, find);
    if (!has(grow(r.box, tol + 20), p)) return false;
    if (e.t) { const l = layout(e.t, e, defaultSize(e), 260); if (has({ x: r.mid.x - l.w / 2 - 7, y: r.mid.y - l.h / 2 - 3, w: l.w + 14, h: l.h + 6 }, p)) return true; }
    return toPath(p, r.pts) <= tol + (e.s ?? 2) / 2;
  }
  if (!has(grow(bounds(e, find), tol + penWidth(e)), p)) return false;
  const q = rot(p, mid(e), -(e.r ?? 0));
  if (e.k === 'pen') return toPath({ x: q.x - e.x, y: q.y - e.y }, ink(e)) <= tol + penWidth(e) / 2;
  if (e.k === 'frame') return toPath(q, corners(e), true) <= tol + 3;
  if (e.k === 'shape') {
    const o = outlineOf(e), on = toPath(p, o, true) <= tol + (e.s ?? 2) / 2;
    // An empty shape can be clicked on its line or its words; inside, whatever is behind it can still be reached.
    return on || (inside(p, o) && !(strict && !e.f && !e.t));
  }
  return has(grow(e, e.k === 'text' ? tol : 0), q);
}
/** Is the item in the area being selected? Frames only when they are completely inside. */
export function caught(e: El, area: Box, find: Find): boolean {
  const b = bounds(e, find);
  if (within(b, area)) return true;
  if (e.k === 'frame' || !meets(b, area)) return false;
  if (e.k === 'line') return pathMeets(route(e, find).pts, area);
  if (e.k === 'pen') { const c = mid(e); return pathMeets(ink(e).map((q) => rot({ x: q.x + e.x, y: q.y + e.y }, c, e.r ?? 0)), area); }
  const o = outlineOf(e);
  return pathMeets([...o, o[0]], area) || (inside(mid(area), o) && !(e.k === 'shape' && !e.f));
}

/* ---- drawing on a canvas ---- */
export interface Pictures { get(src: string): HTMLImageElement | ImageBitmap | null; }
export interface Look { th: Theme; find: Find; pics: Pictures; zoom: number; skipText?: string; fade?: ReadonlySet<string>; ghost?: number; /** Size of frame names in board units, for files. On screen they keep their size. */ names?: number }
const SHADOWS = typeof navigator === 'undefined' || !/Firefox/.test(navigator.userAgent);
let soft: HTMLCanvasElement | null = null;
/** One blurred corner picture, stretched under every note: much faster than a real shadow for each. */
function shadow(ctx: CanvasRenderingContext2D, w: number, h: number, dark: boolean): void {
  if (!soft) {
    soft = document.createElement('canvas'); soft.width = soft.height = 96;
    const g = soft.getContext('2d')!;
    g.shadowColor = '#18221f'; g.shadowBlur = 20; g.shadowOffsetX = 200; g.fillRect(-200 + 24, 24, 48, 48);
  }
  const m = 24, i = 32, y = 6;
  ctx.globalAlpha *= dark ? 0.5 : 0.24;
  const X = [-m + 2, i - m + 2, w - (i - m) - 2, w + m - 2], Y = [-m + y, i - m + y, h - (i - m) + y - 4, h + m + y - 4], S = [0, i, 96 - i, 96];
  if (X[2] > X[1] && Y[2] > Y[1]) for (let a = 0; a < 3; a++) for (let b = 0; b < 3; b++) if (a !== 1 || b !== 1) ctx.drawImage(soft, S[a], S[b], S[a + 1] - S[a], S[b + 1] - S[b], X[a], Y[b], X[a + 1] - X[a], Y[b + 1] - Y[b]);
}
export function draw(ctx: CanvasRenderingContext2D, e: El, k: Look): void {
  const px = k.zoom;
  ctx.save();
  if (e.k !== 'line') {
    if (e.r) { const c = mid(e); ctx.translate(c.x, c.y); ctx.rotate(e.r); ctx.translate(-e.w / 2, -e.h / 2); } else ctx.translate(e.x, e.y);
  }
  const alpha = (e.o ?? 1) * (k.fade?.has(e.id) ? 0.22 : 1) * (k.ghost ?? 1);
  for (const m of marks(e, k.th, k.find)) {
    ctx.globalAlpha = alpha * ('o' in m ? m.o ?? 1 : 1);
    if (m.t === 'path') {
      const p = (m.p ??= new Path2D(m.d));
      if (m.fill) { ctx.fillStyle = m.fill; ctx.fill(p); }
      if (m.stroke) {
        ctx.strokeStyle = m.stroke; ctx.lineWidth = m.w ?? 1; ctx.lineCap = ctx.lineJoin = 'round';
        if (m.dash) ctx.setLineDash(m.dash);
        ctx.stroke(p);
        if (m.dash) ctx.setLineDash([]);
      }
    } else if (m.t === 'text') {
      if (k.skipText === e.id) continue;
      const s = m.l.size * px;
      ctx.fillStyle = m.fill;
      if (s < 3.2 && e.k !== 'stamp') {
        // Too small to read: a grey bar for each line looks the same and is quick.
        ctx.globalAlpha *= 0.35;
        m.l.lines.forEach((l, i) => { if (l.w) ctx.fillRect(left(m, l.w), m.y + (i + 0.3) * m.l.lh, l.w, m.l.lh * 0.4); });
        continue;
      }
      ctx.font = fontOf(m.e, m.l.size); ctx.textBaseline = 'alphabetic'; ctx.textAlign = 'left';
      m.l.lines.forEach((l, i) => {
        if (!l.s) return;
        const x = left(m, l.w), y = baseline(m, i);
        ctx.fillText(l.s, x, y);
        if (e.u || e.link) ctx.fillRect(x, y + m.l.size * 0.12, l.w, Math.max(1 / px, m.l.size * 0.055));
        if (e.st) ctx.fillRect(x, y - m.l.size * 0.28, l.w, Math.max(1 / px, m.l.size * 0.06));
      });
    } else if (m.t === 'shadow') { if (Math.min(m.w, m.h) * px > 14 && SHADOWS) shadow(ctx, m.w, m.h, k.th.dark); }
    else {
      const pic = k.pics.get(m.src);
      if (pic) { ctx.imageSmoothingQuality = 'high'; ctx.drawImage(pic, 0, 0, m.w, m.h); }
      else { ctx.fillStyle = k.th.line; ctx.globalAlpha = alpha * 0.6; ctx.fillRect(0, 0, m.w, m.h); }
    }
  }
  if (e.k === 'frame' && px > 0.05) {
    // The name keeps its size on screen, so frames can be found from far away.
    const s = k.names ?? Math.min(14 / px, e.w * 0.06), room = e.w * px;
    if (room > 34 || k.names) {
      ctx.globalAlpha = alpha; ctx.fillStyle = k.th.muted; ctx.font = `500 ${s}px LabSans, system-ui, sans-serif`; ctx.textBaseline = 'alphabetic'; ctx.textAlign = 'left';
      let name = (e.t ?? '').replace(/\n/g, ' ');
      if (k.skipText !== e.id) { const full = name; while (name.length > 1 && ctx.measureText(name).width > e.w) name = name.slice(0, -2); ctx.fillText(name === full ? name : name + '…', 0, -s * 0.64); }
    }
  }
  ctx.restore();
}
type TextMark = Extract<Mark, { t: 'text' }>;
export const left = (m: TextMark, w: number): number => (m.a === 'l' ? m.x : m.a === 'r' ? m.x + m.w - w : m.x + (m.w - w) / 2);
export const baseline = (m: TextMark, i: number): number => m.y + i * m.l.lh + m.l.lh * 0.5 + m.l.size * 0.34;
