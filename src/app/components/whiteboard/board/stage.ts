import type { El } from './model';
import { isVisual } from './model';
import { Box, clamp, corners, dist, grow, lerp, meets, mid, Pt, rot } from './geom';
import { Board, Cam, Peer } from './board';
import { draw, Look, Pictures, reach } from './paint';
import { route } from './connect';
import { on, personColor, Theme } from './color';

// Browsers from before 2023 draw rounded boxes with this.
if (typeof CanvasRenderingContext2D !== 'undefined' && !CanvasRenderingContext2D.prototype.roundRect) CanvasRenderingContext2D.prototype.roundRect = function (x: number, y: number, w: number, h: number, r?: any): void {
  const q = Math.min(Number(r) || 0, w / 2, h / 2); this.moveTo(x + q, y); this.arcTo(x + w, y, x + w, y + h, q); this.arcTo(x + w, y + h, x, y + h, q); this.arcTo(x, y + h, x, y, q); this.arcTo(x, y, x + w, y, q); this.closePath();
};
export interface Handle { k: 'size' | 'turn' | 'end' | 'bend' | 'dot'; i: number; p: Pt; cursor: string }
const TURN = 26;
/** Loads each picture once and says when it is there. */
export class Gallery implements Pictures {
  private all = new Map<string, HTMLImageElement>(); readonly tainted = new Set<string>();
  constructor(private readonly ready: () => void) {}
  get(src: string): HTMLImageElement | null {
    if (!src) return null;
    let p = this.all.get(src);
    if (!p) {
      p = new Image(); if (/^https:/.test(src)) p.crossOrigin = 'anonymous';
      p.decoding = 'async'; p.onload = this.ready; p.src = src; this.all.set(src, p);
      // A picture that may be shown but not copied still belongs on the board; it is left out of picture files.
      p.onerror = () => { if (!p!.crossOrigin) return; const q = new Image(); q.onload = this.ready; q.src = src; this.tainted.add(src); this.all.set(src, q); };
    }
    return p.complete && p.naturalWidth ? p : null;
  }
  async load(srcs: string[]): Promise<void> { await Promise.all(srcs.map((s) => { this.get(s); const p = this.all.get(s)!; return p.complete ? null : new Promise((r) => { p.addEventListener('load', r); p.addEventListener('error', r); setTimeout(r, 15000); }); })); }
}

/** Two canvases: the board itself, and everything that floats above it (selection, pointers, pins). */
export class Stage {
  readonly base = document.createElement('canvas'); readonly top = document.createElement('canvas');
  private readonly under = document.createElement('canvas'); private readonly snap = document.createElement('canvas');
  private readonly c = this.base.getContext('2d', { alpha: false })!; private readonly t = this.top.getContext('2d')!;
  readonly pics = new Gallery(() => { this.extra++; this.board.redraw(); });
  dpr = 1; private raf = 0; private dirty = true; private extra = 0; private last = 0;
  private drawn: { cam: Cam; key: string } | null = null; private underKey = ''; private cost = 0; private snapCam: Cam | null = null; private crisp = 0;
  frames = 0; slow = 0;

  constructor(private readonly host: HTMLElement, private readonly board: Board) {
    for (const el of [this.base, this.top]) { el.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;display:block'; el.setAttribute('aria-hidden', 'true'); host.append(el); }
    this.top.style.pointerEvents = 'none';
    board.redraw = (what) => { if (what !== 'top') this.dirty = true; if (!this.raf) this.raf = requestAnimationFrame((n) => this.frame(n)); };
    this.resize();
  }
  destroy(): void { cancelAnimationFrame(this.raf); clearTimeout(this.crisp); this.raf = 1; this.base.remove(); this.top.remove(); }
  resize(): void {
    const r = this.host.getBoundingClientRect(), d = Math.min(window.devicePixelRatio || 1, 2), w = Math.max(1, Math.round(r.width)), h = Math.max(1, Math.round(r.height));
    if (w === this.board.size.w && h === this.board.size.h && d === this.dpr && this.base.width > 1 && this.drawn) return;
    this.dpr = d; this.board.size = { w, h };
    for (const el of [this.base, this.top, this.under]) { el.width = Math.round(w * d); el.height = Math.round(h * d); }
    this.drawn = null; this.underKey = ''; this.snapCam = null; this.board.redraw();
    // A resized canvas is empty until it is drawn: do it now, so nothing flickers.
    cancelAnimationFrame(this.raf); this.raf = 0; this.frame(performance.now());
  }
  private frame(now: number): void {
    this.raf = 0; this.frames++;
    const dt = Math.min(64, now - this.last || 16), b = this.board; this.last = now;
    let more = b.step(now); if (more) this.dirty = true;
    if (this.follow(dt)) { more = true; this.dirty = true; }
    const moving = this.drift(dt, now); if (moving & 1) this.dirty = true; if (moving) more = true;
    if (this.dirty) { this.dirty = false; this.paint(); }
    if (this.over(now)) more = true;
    b.hooks.frame();
    if (more) b.redraw('top');
  }
  /** Keeps the view with the person being followed. */
  private follow(dt: number): boolean {
    const b = this.board, id = b.following ?? b.spotlight, p = id ? b.peers.get(id) : null;
    if (!p?.view || b.flying) return false;
    const to = b.camFor(p.view, 8, 0), k = b.calm ? 1 : 1 - Math.pow(0.0015, dt / 1000);
    if (Math.abs(to.x - b.cam.x) * b.cam.z < 0.4 && Math.abs(to.y - b.cam.y) * b.cam.z < 0.4 && Math.abs(to.z / b.cam.z - 1) < 0.002) return false;
    const z = b.cam.z * Math.pow(to.z / b.cam.z, k), was = b.cam.z;
    b.cam.x = lerp(b.cam.x, to.x, k); b.cam.y = lerp(b.cam.y, to.y, k); b.cam.z = z;
    if (Math.round(was * 100) !== Math.round(z * 100)) b.hooks.ui();
    return true;
  }
  /** Other people's pointers and unfinished work glide between the updates that arrive. Bit 1: the board changed. Bit 2: only pointers did. */
  private drift(dt: number, now: number): number {
    let out = 0; const k = 1 - Math.pow(0.000002, dt / 1000);
    for (const p of this.board.peers.values()) {
      if (p.to) {
        if (!p.at) p.at = { ...p.to };
        if (dist(p.at, p.to) * this.board.cam.z > 0.3) { p.at = { x: lerp(p.at.x, p.to.x, k), y: lerp(p.at.y, p.to.y, k) }; out |= 2; } else p.at = { ...p.to };
        if (p.lasing) { const l = p.laser[p.laser.length - 1]; if (!l || dist(l, p.at) * this.board.cam.z > 1) p.laser.push({ ...p.at, at: now }); }
      }
      for (const [id, want] of p.draft) {
        const s = p.shown.get(id);
        if (s === want) continue;
        const gap = s ? Math.max(Math.abs(s.x - want.x), Math.abs(s.y - want.y), Math.abs(s.w - want.w), Math.abs(s.h - want.h)) * this.board.cam.z : 0;
        if (!s || want.k === 'pen' || want.k === 'text' || gap < 0.4) p.shown.set(id, want);
        else p.shown.set(id, { ...want, x: lerp(s.x, want.x, k), y: lerp(s.y, want.y, k), w: lerp(s.w, want.w, k), h: lerp(s.h, want.h, k) });
        out |= 1;
      }
    }
    return out;
  }

  /* ---- the board itself ---- */
  private set(ctx: CanvasRenderingContext2D, cam: Cam): void { const s = cam.z * this.dpr; ctx.setTransform(s, 0, 0, s, Math.round(-cam.x * s), Math.round(-cam.y * s)); }
  private look(): Look { const b = this.board; return { th: b.theme, find: b.find, pics: this.pics, zoom: b.cam.z, skipText: b.editing ?? undefined, fade: b.fade.size ? b.fade : undefined }; }
  private ground(ctx: CanvasRenderingContext2D, area?: { x: number; y: number; w: number; h: number }): void {
    const b = this.board, d = this.dpr, W = this.base.width, H = this.base.height, r = area ?? { x: 0, y: 0, w: W, h: H };
    ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.globalAlpha = 1; ctx.fillStyle = b.theme.paper; ctx.fillRect(r.x, r.y, r.w, r.h);
    if (b.bg === 'none') return;
    let gap = 24 * b.cam.z; while (gap < 15) gap *= 4; while (gap > 60) gap /= 4;
    gap *= d;
    const ox = Math.round(-b.cam.x * b.cam.z * d) % gap, oy = Math.round(-b.cam.y * b.cam.z * d) % gap, x0 = Math.floor((r.x - ox) / gap) * gap + ox, y0 = Math.floor((r.y - oy) / gap) * gap + oy;
    ctx.fillStyle = b.theme.dots; ctx.beginPath();
    if (b.bg === 'dots') { const s = Math.max(1, Math.round((gap > 34 * d ? 2 : 1.5) * d)); for (let y = y0; y < r.y + r.h + gap; y += gap) for (let x = x0; x < r.x + r.w + gap; x += gap) ctx.rect(Math.round(x), Math.round(y), s, s); }
    else { ctx.globalAlpha = 0.6; for (let y = y0; y < r.y + r.h + gap; y += gap) ctx.rect(r.x, Math.round(y), r.w, Math.max(1, d * 0.75)); if (b.bg === 'grid') for (let x = x0; x < r.x + r.w + gap; x += gap) ctx.rect(Math.round(x), r.y, Math.max(1, d * 0.75), r.h); }
    ctx.fill(); ctx.globalAlpha = 1;
  }
  private seen(e: El, area: Box): boolean { const r = reach(e, this.board.find); return e.k === 'frame' ? meets({ ...r, y: r.y - 30 / this.board.cam.z, h: r.h + 30 / this.board.cam.z }, area) : meets(r, area); }
  private items(ctx: CanvasRenderingContext2D, els: readonly El[], from: number, to: number, area: Box, k: Look): number {
    let n = 0; const tiny = 0.7 / this.board.cam.z;
    for (let i = from; i < to; i++) {
      const e = this.board.find(els[i].id) ?? els[i];
      if (!this.seen(e, area) || (Math.max(Math.abs(e.w), Math.abs(e.h)) < tiny && e.k !== 'line')) continue;
      draw(ctx, e, k); n++;
    }
    return n;
  }
  /** Items that are changing right now, by anyone. */
  private moving(): Set<string> {
    const b = this.board, out = new Set<string>([...b.draft.keys(), ...b.fade]);
    if (b.editing) out.add(b.editing);
    for (const p of b.peers.values()) for (const id of p.shown.keys()) out.add(id);
    if (out.size) for (const e of b.store.order) if (e.k === 'line' && ((e.e1 && out.has(e.e1.i)) || (e.e2 && out.has(e.e2.i)))) out.add(e.id);
    return out;
  }
  private paint(): void {
    const b = this.board, c = this.c, order = b.store.order, k = this.look(), W = this.base.width, H = this.base.height, cam = { ...b.cam }, t0 = performance.now(), live = this.moving();
    const key = `${b.store.version}|${this.extra}|${b.theme.dark}|${b.bg}|${W}x${H}`;
    if (live.size) {
      let first = order.length;
      for (let i = 0; i < order.length; i++) if (live.has(order[i].id)) { first = i; break; }
      const uk = `${key}|${cam.x},${cam.y},${cam.z}|${first}`, u = this.under.getContext('2d', { alpha: false })!;
      if (this.underKey !== uk) { this.ground(u); this.set(u, cam); this.items(u, order, 0, first, b.view, { ...k, skipText: undefined, fade: undefined }); this.underKey = uk; }
      c.setTransform(1, 0, 0, 1, 0, 0); c.globalAlpha = 1; c.drawImage(this.under, 0, 0);
      this.set(c, cam); this.items(c, order, first, order.length, b.view, k);
      // New items that are not saved yet are in front.
      for (const e of b.draft.values()) if (!b.store.els.has(e.id) && isVisual(e)) draw(c, e, k);
      for (const p of b.peers.values()) for (const e of p.shown.values()) if (!b.store.els.has(e.id) && isVisual(e)) draw(c, e, k);
      this.drawn = null; return;
    }
    const d = this.drawn;
    if (d && d.key === key && d.cam.z === cam.z) {
      const s = cam.z * this.dpr, dx = Math.round(-cam.x * s) - Math.round(-d.cam.x * s), dy = Math.round(-cam.y * s) - Math.round(-d.cam.y * s);
      if (!dx && !dy) return;
      if (Math.abs(dx) < W * 0.7 && Math.abs(dy) < H * 0.7) {
        // Panning: move the picture and draw only the strips that came into view.
        c.setTransform(1, 0, 0, 1, 0, 0); c.globalAlpha = 1; c.globalCompositeOperation = 'copy'; c.drawImage(this.base, dx, dy); c.globalCompositeOperation = 'source-over';
        const strips = [dx > 0 ? { x: 0, y: 0, w: dx, h: H } : { x: W + dx, y: 0, w: -dx, h: H }, dy > 0 ? { x: 0, y: 0, w: W, h: dy } : { x: 0, y: H + dy, w: W, h: -dy }].filter((r) => r.w > 0 && r.h > 0);
        for (const r of strips) {
          c.save(); c.setTransform(1, 0, 0, 1, 0, 0); c.beginPath(); c.rect(r.x, r.y, r.w, r.h); c.clip();
          this.ground(c, r); this.set(c, cam);
          this.items(c, order, 0, order.length, { x: r.x / s + cam.x - 1 / s, y: r.y / s + cam.y - 1 / s, w: (r.w + 2) / s, h: (r.h + 2) / s }, k); c.restore();
        }
        this.drawn = { cam, key }; return;
      }
    }
    if (d && d.key === key && this.cost > 13 || this.snapCam) {
      // Zooming a very full board: stretch the last sharp picture, and draw it sharp again a moment later.
      if (!this.snapCam && d) { this.snap.width = W; this.snap.height = H; this.snap.getContext('2d')!.drawImage(this.base, 0, 0); this.snapCam = d.cam; }
      const from = this.snapCam!, z = cam.z / from.z, s = cam.z * this.dpr;
      this.ground(c); c.setTransform(z, 0, 0, z, (from.x - cam.x) * s, (from.y - cam.y) * s); c.drawImage(this.snap, 0, 0);
      this.drawn = { cam, key: '' };
      clearTimeout(this.crisp); this.crisp = window.setTimeout(() => { this.snapCam = null; this.drawn = null; this.cost = 0; b.redraw(); }, 110);
      return;
    }
    this.ground(c); this.set(c, cam); this.items(c, order, 0, order.length, b.view, k);
    this.drawn = { cam, key }; this.cost = Math.max(performance.now() - t0, this.cost * 0.8); this.slow = this.cost;
  }

  /* ---- what floats above it ---- */
  /** Handles of the selection, in screen positions. */
  handles(): Handle[] {
    const b = this.board, els = b.selected.filter((e) => !e.lock), out: Handle[] = [];
    if (!b.canEdit || b.tool !== 'select' || !els.length || b.editing || els.length !== b.sel.size) return out;
    const S = (p: Pt): Pt => b.toScreen(p), one = els.length === 1 ? els[0] : null;
    if (one?.k === 'line') {
      const r = route(one, b.find);
      if (one.rt !== 'e' && !(one.rt === 'c' && !one.bend && (one.e1 || one.e2) && r.pts.length < 3)) out.push({ k: 'bend', i: 0, p: S(r.mid), cursor: 'grab' });
      out.push({ k: 'end', i: 1, p: S(r.a), cursor: 'crosshair' }, { k: 'end', i: 2, p: S(r.b), cursor: 'crosshair' });
      return out;
    }
    const box = one ?? b.selBox()!, r = one?.r ?? 0, c = mid(box), w = box.w * b.cam.z, h = box.h * b.cam.z;
    if (els.every((e) => e.k === 'line' && (e.e1 || e.e2))) return out;
    const at = (u: number, v: number, ox = 0, oy = 0): Pt => { const p = S(rot({ x: box.x + box.w * u, y: box.y + box.h * v }, c, r)), o = rot({ x: ox, y: oy }, { x: 0, y: 0 }, r); return { x: p.x + o.x, y: p.y + o.y }; };
    const G = 5, cur = (i: number): string => ['nwse-resize', 'ns-resize', 'nesw-resize', 'ew-resize'][(((i + Math.round((r * 4) / Math.PI)) % 4) + 4) % 4];
    const spots: [number, number, number, number, number][] = [[0, 0, -G, -G, 0], [0.5, 0, 0, -G, 1], [1, 0, G, -G, 2], [1, 0.5, G, 0, 3], [1, 1, G, G, 4], [0.5, 1, 0, G, 5], [0, 1, -G, G, 6], [0, 0.5, -G, 0, 7]];
    const sides = !!one && one.k !== 'image' && one.k !== 'stamp' && one.k !== 'pen';
    for (const [u, v, ox, oy, i] of spots) if (i % 2 === 0 || (sides && !(one!.k === 'text' && (i === 1 || i === 5)) && (i % 4 === 1 ? w > 46 : h > (one!.k === 'text' ? 18 : 46)))) out.push({ k: 'size', i, p: at(u, v, ox, oy), cursor: cur(i) });
    if (!one || one.k !== 'frame') out.push({ k: 'turn', i: 0, p: at(0.5, 1, 0, TURN + G), cursor: 'grab' });
    if (one && ['note', 'shape', 'text', 'image'].includes(one.k) && b.pointerType !== 'touch' && w > 30 && h > 20 && !b.busy)
      ([[0.5, 0, 0, -TURN], [1, 0.5, TURN, 0], [0.5, 1, 0, TURN], [0, 0.5, -TURN, 0]] as const).forEach(([u, v, ox, oy], i) => out.push({ k: 'dot', i, p: at(u, v, i === 2 ? 0 : ox, i === 2 ? TURN * 2 + 4 : oy), cursor: 'pointer' }));
    return out;
  }
  private path(ctx: CanvasRenderingContext2D, pts: Pt[], close = true): void { ctx.beginPath(); pts.forEach((p, i) => { const q = this.board.toScreen(p); if (i) ctx.lineTo(q.x, q.y); else ctx.moveTo(q.x, q.y); }); if (close) ctx.closePath(); }
  private ring(ctx: CanvasRenderingContext2D, e: El, color: string, w: number, gap = 0): void {
    ctx.strokeStyle = color; ctx.lineWidth = w;
    if (e.k === 'line') { ctx.globalAlpha = 0.35; ctx.lineWidth = w + 5; this.path(ctx, route(e, this.board.find).pts, false); ctx.stroke(); ctx.globalAlpha = 1; return; }
    this.path(ctx, corners(grow(e, gap / this.board.cam.z), e.r)); ctx.stroke();
  }
  private over(now: number): boolean {
    const b = this.board, t = this.t, th = b.theme, W = b.size.w, H = b.size.h; let more = false;
    t.setTransform(this.dpr, 0, 0, this.dpr, 0, 0); t.clearRect(0, 0, W, H); t.lineJoin = t.lineCap = 'round'; t.globalAlpha = 1;
    if (b.presenting) {
      const e = b.find(b.presenting.frames[b.presenting.i]);
      if (e) { const p = b.toScreen(e); t.fillStyle = th.paper; t.globalAlpha = 0.93; t.beginPath(); t.rect(0, 0, W, H); t.roundRect(p.x, p.y, e.w * b.cam.z, e.h * b.cam.z, 10 * b.cam.z); t.fill('evenodd'); t.globalAlpha = 1; }
    }
    if (!b.presenting) for (const p of b.peers.values()) for (const id of p.sel) { const e = b.find(id); if (e) { t.globalAlpha = 0.85; this.ring(t, e, p.color, 1.75, 3); } }
    t.globalAlpha = 1;
    if (b.hover && !b.sel.has(b.hover) && !b.busy) { const e = b.find(b.hover); if (e) this.ring(t, e, th.accent, 1.25, 1); }
    if (b.sel.size) {
      const els = b.selected;
      if (els.length > 1) { const box = b.selBox(); for (const e of els.length < 300 ? els : []) { t.globalAlpha = 0.5; this.ring(t, e, th.accent, 1); } t.globalAlpha = 1; if (box) { t.strokeStyle = th.accent; t.lineWidth = 1.5; this.path(t, corners(grow(box, 5 / b.cam.z))); t.stroke(); } }
      else if (els[0] && b.editing !== els[0].id) this.ring(t, els[0], th.accent, 1.5, els[0].k === 'line' ? 0 : 5);
      if (!b.busy) for (const h of this.handles()) this.handle(t, h, th);
    }
    if (b.aim) {
      const e = b.find(b.aim.i);
      if (e) { this.ring(t, e, th.accent, 2, 3); for (let i = 0; i < 4; i++) { const p = b.toScreen(b.spotOf(e, i)); t.beginPath(); t.arc(p.x, p.y, 4, 0, 7); t.fillStyle = th.panel; t.fill(); t.strokeStyle = th.accent; t.lineWidth = 1.5; t.stroke(); }
        const c = mid(e), at = b.toScreen(rot({ x: e.x + e.w * b.aim.u, y: e.y + e.h * b.aim.v }, c, e.r ?? 0)); if (b.aim.u !== 0.5 || b.aim.v !== 0.5) { t.beginPath(); t.arc(at.x, at.y, 6, 0, 7); t.fillStyle = th.accent; t.fill(); } }
    }
    for (const g of b.guides) {
      t.strokeStyle = th.dark ? '#ff9b8a' : '#d8503f'; t.lineWidth = 1; t.beginPath();
      if (g.x !== undefined) { const a = b.toScreen({ x: g.x, y: g.from }), z = b.toScreen({ x: g.x, y: g.to }); t.moveTo(Math.round(a.x) + 0.5, a.y - 8); t.lineTo(Math.round(a.x) + 0.5, z.y + 8); }
      else { const a = b.toScreen({ x: g.from, y: g.y! }), z = b.toScreen({ x: g.to, y: g.y! }); t.moveTo(a.x - 8, Math.round(a.y) + 0.5); t.lineTo(z.x + 8, Math.round(a.y) + 0.5); }
      t.stroke();
    }
    if (b.marquee) { const p = b.toScreen(b.marquee), w = b.marquee.w * b.cam.z, h = b.marquee.h * b.cam.z; t.fillStyle = th.accent; t.globalAlpha = 0.09; t.fillRect(p.x, p.y, w, h); t.globalAlpha = 1; t.strokeStyle = th.accent; t.lineWidth = 1; t.strokeRect(p.x + 0.5, p.y + 0.5, w, h); }
    this.badges(t, th); this.pins(t, th);
    if (this.trail(t, b.laser, '#e5342b', now)) more = true;
    for (const p of b.peers.values()) if (this.trail(t, p.laser, p.color, now)) more = true;
    for (const p of b.peers.values()) this.cursor(t, p);
    return more;
  }
  private handle(t: CanvasRenderingContext2D, h: Handle, th: Theme): void {
    t.lineWidth = 1.5; t.strokeStyle = th.accent; t.fillStyle = th.panel; t.beginPath();
    if (h.k === 'size') { if (h.i % 2) { const v = h.cursor === 'ew-resize'; t.roundRect(h.p.x - (v ? 3 : 8), h.p.y - (v ? 8 : 3), v ? 6 : 16, v ? 16 : 6, 3); } else t.roundRect(h.p.x - 5, h.p.y - 5, 10, 10, 3); t.fill(); t.stroke(); }
    else if (h.k === 'turn') { t.arc(h.p.x, h.p.y, 9, 0, 7); t.fill(); t.stroke(); t.beginPath(); t.arc(h.p.x, h.p.y, 4, -0.4, 4.2); t.stroke(); t.beginPath(); t.moveTo(h.p.x + 4.6, h.p.y - 5); t.lineTo(h.p.x + 4, h.p.y - 1); t.lineTo(h.p.x + 0.6, h.p.y - 2.6); t.stroke(); }
    else if (h.k === 'dot') { const near = this.board.pointer ? dist(this.board.pointer, h.p) < 16 : false; t.arc(h.p.x, h.p.y, near ? 10 : 4, 0, 7); t.fillStyle = near ? th.accent : th.panel; t.fill(); t.stroke(); if (near) { t.strokeStyle = th.panel; t.lineWidth = 2; t.beginPath(); t.moveTo(h.p.x - 4.5, h.p.y); t.lineTo(h.p.x + 4.5, h.p.y); t.moveTo(h.p.x, h.p.y - 4.5); t.lineTo(h.p.x, h.p.y + 4.5); t.stroke(); } }
    else { t.arc(h.p.x, h.p.y, h.k === 'end' ? 6 : 5, 0, 7); t.fillStyle = h.k === 'bend' ? th.accent : th.panel; t.fill(); t.stroke(); }
  }
  /** Links and vote counts, on the corner of the item they belong to. */
  badgeAt(e: El): Pt { const p = rot({ x: e.x + e.w, y: e.y }, mid(e), e.r ?? 0); return this.board.toScreen(p); }
  private badges(t: CanvasRenderingContext2D, th: Theme): void {
    const b = this.board, tally = b.tally(), view = b.view;
    if (tally.size) for (const [id, v] of tally) {
      const e = b.find(id); if (!e || !meets(b.boundsOf(e), view) || b.cam.z * Math.max(e.w, e.h) < 24) continue;
      const p = this.badgeAt(e), s = String(v.n); t.font = '600 13px LabSans, system-ui, sans-serif'; const w = Math.max(26, t.measureText(s).width + 26);
      t.beginPath(); t.roundRect(p.x - w + 8, p.y - 15, w, 26, 13); t.fillStyle = v.mine ? th.accent : th.panel; t.fill(); t.strokeStyle = v.mine ? th.panel : th.accent; t.lineWidth = 1.5; t.stroke();
      t.fillStyle = v.mine ? on(th.accent) : th.accent; t.textBaseline = 'middle'; t.textAlign = 'left'; t.beginPath(); t.arc(p.x - w + 20, p.y - 2, 3.4, 0, 7); t.fill(); t.fillText(s, p.x - w + 28, p.y - 1.5);
    }
    for (const e of b.store.order) {
      if (!e.link || e.k === 'text') continue; const f = b.find(e.id)!; if (!meets(b.boundsOf(f), view) || b.cam.z * Math.max(f.w, f.h) < 40) continue;
      const p = this.badgeAt(f); t.beginPath(); t.arc(p.x - 14, p.y + 14, 10, 0, 7); t.fillStyle = th.panel; t.fill(); t.strokeStyle = th.line; t.lineWidth = 1; t.stroke();
      t.strokeStyle = th.accent; t.lineWidth = 1.6; t.beginPath(); t.moveTo(p.x - 17.5, p.y + 17.5); t.lineTo(p.x - 10.8, p.y + 10.8); t.moveTo(p.x - 15.5, p.y + 10.6); t.lineTo(p.x - 10.6, p.y + 10.6); t.lineTo(p.x - 10.6, p.y + 15.5); t.stroke();
    }
  }
  private pins(t: CanvasRenderingContext2D, th: Theme): void {
    const b = this.board, all = b.presenting ? [] : b.threads();
    const one = (p: Pt, name: string, color: string, open: boolean, done: boolean): void => {
      const q = b.toScreen(p); if (q.x < -40 || q.y < -10 || q.x > b.size.w + 10 || q.y > b.size.h + 40) return;
      const r = open ? 17 : 14, c = { x: q.x + r, y: q.y - r };
      t.save(); t.shadowColor = '#0004'; t.shadowBlur = 7; t.shadowOffsetY = 2; t.beginPath(); t.arc(c.x, c.y, r, Math.PI / 2, Math.PI, true); t.lineTo(q.x, q.y); t.closePath(); t.fillStyle = th.panel; t.fill(); t.restore();
      t.globalAlpha = done ? 0.45 : 1; t.beginPath(); t.arc(c.x, c.y, r - 3, 0, 7); t.fillStyle = color; t.fill(); t.fillStyle = '#fff'; t.font = `600 ${r - 3}px LabSans, system-ui, sans-serif`; t.textAlign = 'center'; t.textBaseline = 'middle'; t.fillText((name.trim()[0] ?? '?').toUpperCase(), c.x, c.y + 1); t.globalAlpha = 1; t.textAlign = 'left';
    };
    for (let i = all.length - 1; i >= 0; i--) { const e = all[i], p = b.pin(e); if (p) one(p, e.n ?? '?', personColor(e.by ?? ''), b.openComment === e.id, !!e.done); }
    if (b.pendingPin) one(b.pendingPin, b.me.name, b.me.color, true, false);
  }
  private trail(t: CanvasRenderingContext2D, l: { x: number; y: number; at: number }[], color: string, now: number): boolean {
    const life = 900; while (l.length && now - l[0].at > life) l.shift();
    if (!l.length) return false;
    t.strokeStyle = color;
    for (let i = 1; i < l.length; i++) { const k = 1 - (now - l[i].at) / life, a = this.board.toScreen(l[i - 1]), c = this.board.toScreen(l[i]); t.globalAlpha = clamp(k * 1.4, 0, 1); t.lineWidth = 1 + 5 * k; t.beginPath(); t.moveTo(a.x, a.y); t.lineTo(c.x, c.y); t.stroke(); }
    t.globalAlpha = 1; return true;
  }
  private cursor(t: CanvasRenderingContext2D, p: Peer): void {
    if (!p.at) return;
    const b = this.board, q = b.toScreen(p.at), W = b.size.w, H = b.size.h;
    if (q.x < -12 || q.y < -12 || q.x > W + 12 || q.y > H + 12) return;
    t.save(); t.translate(q.x, q.y); t.beginPath(); t.moveTo(0, 0); t.lineTo(5.2, 16.4); t.lineTo(8.4, 9.6); t.lineTo(15.4, 7.2); t.closePath();
    t.shadowColor = '#0005'; t.shadowBlur = 4; t.shadowOffsetY = 1; t.fillStyle = p.color; t.fill(); t.shadowColor = 'transparent'; t.strokeStyle = '#fff'; t.lineWidth = 1.4; t.stroke();
    t.font = '500 12px LabSans, system-ui, sans-serif'; t.textBaseline = 'middle'; const name = p.name.length > 22 ? p.name.slice(0, 21) + '…' : p.name, w = t.measureText(name).width + 14, flip = q.x + 14 + w > W ? -w - 6 : 13;
    t.beginPath(); t.roundRect(flip, 15, w, 21, 10.5); t.fillStyle = p.color; t.fill(); t.fillStyle = '#fff'; t.fillText(name, flip + 7, 26); t.restore();
  }
}
