import { Bind, El, hasText, isBox, newId, Patch, patch } from './model';
import { Box, clamp, dist, fromDrag, has, mid, ofPts, Pt, rot, union } from './geom';
import { Board, Tool } from './board';
import { Handle, Stage } from './stage';
import { attach, route } from './connect';
import { encode, recognise, Stroke, Ink } from './pen';
import { defaultSize, textSize, touches } from './paint';

interface In { s: Pt; p: Pt; e: PointerEvent }
interface Act { move(m: In): void; end(m: In): void; cancel(): void; cursor?: string; edges?: boolean }
const SQUARE = new Set(['ellipse', 'diamond', 'star', 'triangle', 'hexagon']);
const KEYS: Record<string, Tool> = { v: 'select', h: 'hand', p: 'pen', m: 'marker', e: 'eraser', n: 'note', s: 'note', t: 'text', r: 'shape', o: 'shape', l: 'line', a: 'line', f: 'frame', c: 'comment', k: 'laser' };
export const isField = (t: EventTarget | null): boolean => t instanceof HTMLElement && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName));

/** Turns pointers, wheel and keys into work on the board. */
export class Input {
  private act: Act | null = null; private readonly down = new Map<number, Pt>(); private last: In | null = null;
  private pinch: { d: number; c: Pt } | null = null; private space = false; private penSeen = false; private loop = 0; private hold = 0;
  private click = { at: 0, p: { x: 0, y: 0 }, id: '' }; private gesture = 1;
  /** Keep a tool after using it. */
  sticky = false;
  private off: (() => void)[] = [];

  constructor(private readonly host: HTMLElement, private readonly board: Board, private readonly stage: Stage, private readonly keys: { help(): void; find(): void; escape(): boolean }) {
    const on = (t: EventTarget, name: string, f: (e: any) => void, o?: AddEventListenerOptions): void => { t.addEventListener(name, f, o); this.off.push(() => t.removeEventListener(name, f, o)); };
    on(host, 'pointerdown', (e) => this.pointerDown(e)); on(host, 'pointermove', (e) => this.pointerMove(e)); on(host, 'pointerup', (e) => this.pointerUp(e)); on(host, 'pointercancel', (e) => this.pointerCancel(e));
    on(host, 'pointerleave', () => { if (!this.act) { board.pointer = null; board.hover = null; board.redraw('top'); board.hooks.live(); } });
    on(host, 'wheel', (e) => this.wheel(e), { passive: false });
    on(host, 'contextmenu', (e) => e.preventDefault());
    on(host, 'gesturestart', (e) => { e.preventDefault(); this.gesture = 1; }); on(host, 'gesturechange', (e) => { e.preventDefault(); if (!this.down.size) { board.zoomAt(this.at(e), (board.cam.z * e.scale) / this.gesture); this.gesture = e.scale; } });
    on(window, 'keydown', (e) => this.keyDown(e)); on(window, 'keyup', (e) => { if (e.code === 'Space') { this.space = false; this.cursor(); } });
    on(window, 'blur', () => { this.space = false; });
    on(document, 'copy', (e) => this.copy(e, false)); on(document, 'cut', (e) => this.copy(e, true)); on(document, 'paste', (e) => this.paste(e));
    on(host, 'dragover', (e) => { if (board.canEdit) { e.preventDefault(); e.dataTransfer.dropEffect = 'copy'; } });
    on(host, 'drop', (e) => { e.preventDefault(); const f = (Array.from(e.dataTransfer?.files ?? []) as File[]).filter((x) => x.type.startsWith('image/')) as File[]; if (f.length) board.images(f, board.toBoard(this.at(e))); else { const t = e.dataTransfer?.getData('text/plain'); if (t) { board.pointer = this.at(e); board.pasteText(t); } } });
  }
  destroy(): void { this.off.forEach((f) => f()); cancelAnimationFrame(this.loop); clearTimeout(this.hold); this.act?.cancel(); this.act = null; }

  private at(e: { clientX: number; clientY: number }): Pt { const r = this.host.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; }
  private inp(e: PointerEvent): In { const s = this.at(e); return { s, p: this.board.toBoard(s), e }; }
  private far(a: Pt, b: Pt, px = 4): boolean { return dist(a, b) > (this.board.pointerType === 'touch' ? px * 2.2 : px); }

  /* ---- pointers ---- */
  private pointerDown(e: PointerEvent): void {
    if ((e.target as HTMLElement).closest?.('.wb-editor')) return;
    const b = this.board, m = this.inp(e);
    e.preventDefault(); this.host.focus({ preventScroll: true });
    try { this.host.setPointerCapture(e.pointerId); } catch { /* a pointer that has already gone */ }
    b.pointerType = e.pointerType; if (e.pointerType === 'pen') this.penSeen = true;
    b.pointer = m.s; this.last = m;
    if (e.pointerType === 'touch') {
      this.down.set(e.pointerId, m.s);
      if (this.down.size === 2) { this.stop(); const [p, q] = [...this.down.values()]; this.pinch = { d: dist(p, q), c: { x: (p.x + q.x) / 2, y: (p.y + q.y) / 2 } }; clearTimeout(this.hold); return; }
      if (this.down.size > 2) return;
    }
    if (this.act) return;
    if (b.editing) b.stopEdit();
    if (e.button === 2) { this.begin(this.rightButton(m), m); return; }
    if (e.button === 1 || this.space || b.tool === 'hand' || (e.pointerType === 'touch' && this.penSeen && ['pen', 'marker', 'eraser'].includes(b.tool))) { this.begin(this.pan(m), m); return; }
    if (e.button !== 0) return;
    const act = this.start(m);
    if (act) this.begin(act, m);
    if (e.pointerType === 'touch' && b.tool === 'select') {
      clearTimeout(this.hold);
      this.hold = window.setTimeout(() => { if (this.last && !this.far(this.last.s, m.s)) { this.stop(); this.menuAt(m); } }, 520);
    }
  }
  private begin(a: Act, m: In): void {
    this.act = a; this.last = m; this.cursor();
    const loop = (): void => {
      if (this.act !== a) return;
      // Near the edge of the screen the board moves along.
      const l = this.last;
      if (a.edges && l && this.board.busy) {
        const { w, h } = this.board.size, z = this.board.cam.z, push = (v: number, max: number): number => (v < 26 ? (v - 26) / 2.6 : v > max - 26 ? (v - max + 26) / 2.6 : 0), dx = clamp(push(l.s.x, w), -14, 14), dy = clamp(push(l.s.y, h), -14, 14);
        if (dx || dy) { this.board.move({ x: this.board.cam.x + dx / z, y: this.board.cam.y + dy / z }); l.p = this.board.toBoard(l.s); a.move(l); }
      }
      this.loop = requestAnimationFrame(loop);
    };
    if (a.edges) this.loop = requestAnimationFrame(loop);
  }
  private stop(): void { const a = this.act; this.act = null; cancelAnimationFrame(this.loop); this.board.busy = false; this.board.guides = []; this.board.marquee = null; this.board.aim = null; a?.cancel(); this.board.redraw('top'); this.cursor(); }
  private pointerMove(e: PointerEvent): void {
    const b = this.board, m = this.inp(e);
    if (e.pointerType === 'touch' && this.down.has(e.pointerId)) {
      this.down.set(e.pointerId, m.s);
      if (this.pinch && this.down.size >= 2) {
        const [p, q] = [...this.down.values()], c = { x: (p.x + q.x) / 2, y: (p.y + q.y) / 2 }, d = dist(p, q), z = clamp((b.cam.z * d) / (this.pinch.d || 1), 0.05, 8), w = b.toBoard(this.pinch.c);
        b.move({ x: w.x - c.x / z, y: w.y - c.y / z, z }); this.pinch = { d, c }; return;
      }
    }
    if (this.pinch) return;
    b.pointer = m.s; if (!this.act) b.pointerType = e.pointerType; this.last = m; b.hooks.live();
    if (this.act) { if (dist(m.s, this.click.p) > 12) this.click.at = 0; this.act.move(m); return; }
    if (e.pointerType !== 'touch') this.hovering(m);
  }
  private pointerUp(e: PointerEvent): void {
    clearTimeout(this.hold); this.down.delete(e.pointerId);
    if (this.pinch) { if (this.down.size < 2) { this.pinch = null; if (this.down.size === 1) { const [s] = this.down.values(), m = { s, p: this.board.toBoard(s), e }; this.begin(this.pan(m), m); } } return; }
    const a = this.act; if (!a) return;
    const m = this.inp(e); this.act = null; cancelAnimationFrame(this.loop); this.board.busy = false;
    a.end(m); this.board.guides = []; this.board.marquee = null; this.board.aim = null;
    if (e.pointerType === 'touch') { this.board.pointer = null; this.board.hover = null; this.board.hooks.live(); }
    this.board.redraw('top'); this.board.hooks.ui(); this.cursor();
  }
  private pointerCancel(e: PointerEvent): void { clearTimeout(this.hold); this.down.delete(e.pointerId); this.pinch = null; if (this.act) this.stop(); }

  private hovering(m: In): void {
    const b = this.board; let id: string | null = null; b.aim = null;
    if (b.tool === 'select' || b.tool === 'vote' || b.tool === 'comment') { const h = this.handle(m.s); if (!h) id = b.hit(m.p).e?.id ?? null; }
    else if (b.tool === 'line') b.aim = this.target(m, null);
    b.hover = b.canEdit || b.tool === 'vote' ? id : null; b.redraw('top'); this.cursor(m);
  }
  cursor(m = this.last): void {
    const b = this.board, h = this.host.style; let c = 'crosshair';
    if (this.act?.cursor) c = this.act.cursor;
    else if (this.space || b.tool === 'hand') c = 'grab';
    else if (b.tool === 'select' || b.tool === 'vote') {
      const k = m && b.tool === 'select' ? this.handle(m.s) : null, over = m && (b.hitPin(m.p) || this.linkAt(m.s));
      c = k ? k.cursor : over || (b.tool === 'vote' && b.hover) ? 'pointer' : b.canEdit ? (b.hover && b.tool === 'select' ? 'move' : 'default') : 'grab';
    } else if (b.tool === 'text') c = 'text'; else if (b.tool === 'note' || b.tool === 'stamp') c = 'copy';
    else if (b.tool === 'eraser') c = `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='22' height='22'%3E%3Ccircle cx='11' cy='11' r='8' fill='%23ffffffb0' stroke='%23444' stroke-width='1.5'/%3E%3C/svg%3E") 11 11, crosshair`;
    if (h.cursor !== c) h.cursor = c;
  }
  private handle(s: Pt): Handle | null {
    const reach = this.board.pointerType === 'touch' ? 22 : 10; let best: Handle | null = null, far = Infinity;
    for (const h of this.stage.handles()) { const d = dist(h.p, s) - (h.k === 'dot' ? 5 : h.k === 'turn' ? 3 : 0); if (d < reach && d < far) { far = d; best = h; } }
    return best;
  }
  private linkAt(s: Pt): El | null {
    const b = this.board;
    for (let i = b.store.order.length - 1; i >= 0; i--) { const e = b.store.order[i]; if (!e.link) continue; if (e.k === 'text') { if (!b.canEdit && touches(e, b.toBoard(s), 0, b.find)) return e; continue; } if (b.cam.z * Math.max(e.w, e.h) < 40) continue; const p = this.stage.badgeAt(b.find(e.id)!); if (dist({ x: p.x - 14, y: p.y + 14 }, s) < 14) return e; }
    return null;
  }

  /* ---- what a press starts ---- */
  private start(m: In): Act | null {
    const b = this.board, t = b.tool;
    if (b.canEdit) switch (t) {
      case 'pen': case 'marker': return this.stroke(m, t === 'marker');
      case 'eraser': return this.erase(m);
      case 'note': return this.tap(m, () => { const e = b.note(m.p); b.add([e]); this.done(); b.select([e.id]); b.startEdit(e.id); });
      case 'text': return this.newText(m);
      case 'shape': case 'frame': return this.box(m, t);
      case 'line': return this.connect(m);
      case 'stamp': return this.tap(m, () => { const s = 52 * b.unit; b.add([b.make('stamp', m.p.x - s / 2, m.p.y - s / 2, s, s, { t: b.defaults.stamp })], false); });
    }
    if (t === 'comment') return this.tap(m, () => { const e = b.hit(m.p).e, pin = b.hitPin(m.p); b.setTool('select'); if (pin) b.hooks.comment(pin.id); else b.hooks.comment(null, { ...m.p, on: e?.id }); });
    if (t === 'vote') return this.tap(m, () => { const e = b.hit(m.p); const v = e.e ?? e.locked; if (v && v.k !== 'line') b.vote(v.id); });
    if (t === 'laser') return this.point(m);
    return this.pick(m);
  }
  private done(): void { if (!this.sticky) this.board.setTool('select'); }
  private tap(m: In, f: () => void): Act { let moved = false; return { move: (n) => { moved ||= this.far(m.s, n.s, 10); }, end: () => { if (!moved || this.board.pointerType !== 'touch') f(); }, cancel: () => {} }; }
  private pan(m: In): Act { let s = m.s, was: { s: Pt; t: number }[] = []; const b = this.board;
    return { cursor: 'grabbing', cancel: () => {}, move: (n) => { b.move({ x: b.cam.x - (n.s.x - s.x) / b.cam.z, y: b.cam.y - (n.s.y - s.y) / b.cam.z }); s = n.s; was.push({ s, t: performance.now() }); was = was.slice(-5); },
      end: () => { // A flick keeps going for a moment.
        const a = was[0], z = was[was.length - 1]; if (b.pointerType !== 'touch' || !a || a === z || performance.now() - z.t > 60 || b.calm) return;
        let vx = (z.s.x - a.s.x) / (z.t - a.t), vy = (z.s.y - a.s.y) / (z.t - a.t), t0 = performance.now();
        const glide = (now: number): void => { const dt = Math.min(40, now - t0); t0 = now; if (this.act || this.down.size || b.flying || Math.hypot(vx, vy) < 0.03) return; b.move({ x: b.cam.x - (vx * dt) / b.cam.z, y: b.cam.y - (vy * dt) / b.cam.z }); const k = Math.pow(0.994, dt); vx *= k; vy *= k; requestAnimationFrame(glide); };
        requestAnimationFrame(glide);
      } };
  }
  private rightButton(m: In): Act { const p = this.pan(m); let moved = false; return { cursor: undefined, cancel: () => {}, move: (n) => { if (moved || this.far(m.s, n.s)) { moved = true; p.move(n); } }, end: () => { if (!moved) this.menuAt(m); } }; }
  private menuAt(m: In): void { const b = this.board, h = b.hit(m.p), e = h.e ?? h.locked; if (b.tool !== 'select') b.setTool('select'); if (e && b.canEdit) { if (!b.sel.has(e.id)) b.select(b.withGroup([e.id])); } else b.select([]); b.hooks.menu(m.s); }

  private pick(m: In): Act {
    const b = this.board, pin = b.hitPin(m.p);
    if (pin) return this.tap(m, () => b.hooks.comment(pin.id));
    const link = this.linkAt(m.s); if (link?.link) return this.tap(m, () => b.hooks.open(link.link!));
    if (!b.canEdit) return this.pan(m);
    const h = this.handle(m.s);
    if (h) { if (h.k === 'size') return this.resize(m, h.i); if (h.k === 'turn') return this.turn(m); if (h.k === 'dot') return this.sprout(m, h.i); if (h.k === 'end') return this.moveEnd(h.i as 1 | 2); return this.bend(m); }
    const hit = b.hit(m.p), box = b.sel.size > 1 ? b.selBox() : null;
    if (!hit.e && !(box && has(box, m.p))) return b.pointerType === 'touch' ? this.touchEmpty(m, hit.locked) : this.lasso(m, hit.locked);
    if (b.pointerType === 'touch' && hit.e && !b.sel.has(hit.e.id)) return this.touchEmpty(m, hit.e);
    return this.drag(m, hit.e);
  }
  /** One finger on something not selected yet: a tap selects it, a swipe moves the board. */
  private touchEmpty(m: In, e: El | null): Act { const p = this.pan(m); let moved = false; return { cancel: () => {}, move: (n) => { if (moved || this.far(m.s, n.s)) { moved = true; clearTimeout(this.hold); p.move(n); } }, end: (n) => { if (moved) p.end(n); else this.clicked(m, e, false); } }; }
  private clicked(m: In, e: El | null, wasIn: boolean): void {
    const b = this.board, now = performance.now(), twice = now - this.click.at < 380 && dist(this.click.p, m.s) < 12;
    this.click = { at: twice ? 0 : now, p: m.s, id: e?.id ?? '' };
    if (twice) {
      if (e && !e.lock) { b.select([e.id]); if (hasText(e)) b.startEdit(e.id); }
      else if (!e) { const t = b.textAt(m.p); b.add([t]); b.startEdit(t.id); }
      return;
    }
    if (m.e.shiftKey) { if (e) { const g = b.withGroup([e.id]); if (wasIn) { g.forEach((id) => b.sel.delete(id)); b.select([...b.sel]); } } return; }
    b.select(e ? b.withGroup([e.id]) : []);
  }
  private lasso(m: In, locked: El | null): Act {
    const b = this.board, had = m.e.shiftKey ? [...b.sel] : []; let moved = false;
    return { edges: true, cancel: () => {}, move: (n) => { if (!moved && !this.far(m.s, n.s)) return; moved = b.busy = true; b.marquee = fromDrag(m.p, n.p); const ids = b.withGroup(b.inArea(b.marquee)); had.forEach((i) => ids.add(i)); if (ids.size !== b.sel.size || [...ids].some((i) => !b.sel.has(i))) b.select(ids); b.redraw('top'); }, end: () => { if (!moved) this.clicked(m, locked, false); } };
  }

  /* ---- moving ---- */
  private snapper(skip: Set<string>): (box: Box, off: boolean) => Pt {
    const b = this.board, xs: [number, Box][] = [], ys: [number, Box][] = [], view = b.view;
    for (const e of b.store.order) { if (skip.has(e.id) || !isBox(e) || xs.length > 1500) continue; const k = b.boundsOf(e); if (k.x > view.x + view.w || k.y > view.y + view.h || k.x + k.w < view.x || k.y + k.h < view.y) continue; xs.push([k.x, k], [k.x + k.w / 2, k], [k.x + k.w, k]); ys.push([k.y, k], [k.y + k.h / 2, k], [k.y + k.h, k]); }
    return (box, off) => {
      b.guides = []; if (off) return { x: 0, y: 0 };
      const near = 6 / b.cam.z, best = (mine: number[], all: [number, Box][]): { d: number; at: number; k: Box } | null => { let r: { d: number; at: number; k: Box } | null = null; for (const v of mine) for (const [at, k] of all) { const d = at - v; if (Math.abs(d) < near && (!r || Math.abs(d) < Math.abs(r.d) - 1e-6)) r = { d, at, k }; } return r; };
      const x = best([box.x, box.x + box.w / 2, box.x + box.w], xs), y = best([box.y, box.y + box.h / 2, box.y + box.h], ys), q = { ...box, x: box.x + (x?.d ?? 0), y: box.y + (y?.d ?? 0) };
      if (x) b.guides.push({ x: x.at, from: Math.min(q.y, x.k.y), to: Math.max(q.y + q.h, x.k.y + x.k.h) });
      if (y) b.guides.push({ y: y.at, from: Math.min(q.x, y.k.x), to: Math.max(q.x + q.w, y.k.x + y.k.w) });
      return { x: x?.d ?? 0, y: y?.d ?? 0 };
    };
  }
  private drag(m: In, e: El | null): Act {
    const b = this.board, wasIn = !!e && b.sel.has(e.id); let moved = false, els: El[] = [], box: Box | null = null, fresh = false, snap: ReturnType<Input['snapper']> | null = null, ids = new Set<string>();
    if (e && !wasIn) b.select(b.withGroup([e.id]), m.e.shiftKey);
    const begin = (n: In): void => {
      moved = b.busy = true; els = b.carried();
      if (n.e.altKey) { fresh = true; const made = b.copies(els, 0, 0); b.sketch(new Map(made.map((x) => [x.id, x]))); b.select(made.map((x) => x.id)); els = made; }
      ids = new Set(els.map((x) => x.id)); box = union(els.map((x) => b.boundsOf(x))); snap = this.snapper(ids); this.cursor();
    };
    return {
      edges: true, cancel: () => { if (moved) { b.settle(false); if (fresh) b.select([]); } },
      move: (n) => {
        if (!moved) { if (!this.far(m.s, n.s)) return; clearTimeout(this.hold); begin(n); }
        if (!box) return;
        let dx = n.p.x - m.p.x, dy = n.p.y - m.p.y;
        if (n.e.shiftKey) { if (Math.abs(dx) > Math.abs(dy)) dy = 0; else dx = 0; }
        const s = snap!({ ...box, x: box.x + dx, y: box.y + dy }, n.e.ctrlKey || n.e.metaKey); dx += s.x; dy += s.y;
        const out = new Map<string, El | Patch>();
        for (const x of els) {
          let p: Patch = { x: x.x + dx, y: x.y + dy };
          if (x.k === 'line') { const a = x.e1 && !ids.has(x.e1.i), z = x.e2 && !ids.has(x.e2.i); if (a && z) continue; if (a) p = { w: x.w + dx, h: x.h + dy }; else if (z) p = { x: x.x + dx, y: x.y + dy, w: x.w - dx, h: x.h - dy }; }
          out.set(x.id, fresh ? patch(x, p) : p);
        }
        b.sketch(out);
      },
      end: () => { if (moved) b.settle(true); else this.clicked(m, e, wasIn); },
    };
  }

  /* ---- sizing and turning ---- */
  private resize(m: In, i: number): Act {
    const b = this.board, els = b.selected.filter((e) => !e.lock), one = els.length === 1 ? els[0] : null, box: Box = one ? { x: one.x, y: one.y, w: one.w, h: one.h } : b.selBox()!, r = one?.r ?? 0, c = mid(box);
    const hx = [0, 0.5, 1, 1, 1, 0.5, 0, 0][i], hy = [0, 0, 0, 0.5, 1, 1, 1, 0.5][i], side = i % 2 === 1, anchor = rot({ x: box.x + box.w * (1 - hx), y: box.y + box.h * (1 - hy) }, c, r);
    const grab = rot({ x: box.x + box.w * hx, y: box.y + box.h * hy }, c, r), off = { x: m.p.x - grab.x, y: m.p.y - grab.y }, snap = r ? null : this.snapper(new Set(els.map((e) => e.id)));
    const keep = !one || ['note', 'image', 'stamp', 'text', 'pen'].includes(one.k); let any = false;
    return {
      edges: true, cancel: () => b.settle(false), cursor: this.stage.handles().find((h) => h.k === 'size' && h.i === i)?.cursor,
      move: (n) => {
        any = b.busy = true;
        let p = { x: n.p.x - off.x, y: n.p.y - off.y }; const ratio = !side && (one && !['image', 'stamp', 'text'].includes(one.k) ? keep !== n.e.shiftKey : true);
        if (snap && !ratio) { const s = snap({ x: p.x, y: p.y, w: 0, h: 0 }, n.e.ctrlKey || n.e.metaKey); p = { x: p.x + (hx !== 0.5 ? s.x : 0), y: p.y + (hy !== 0.5 ? s.y : 0) }; b.guides = b.guides.filter((g) => (g.x !== undefined ? hx !== 0.5 : hy !== 0.5)); }
        const q = rot(p, anchor, -r), min = 10 * b.unit; let w = hx === 0.5 ? box.w : Math.max(min, (q.x - anchor.x) * (hx ? 1 : -1)), h = hy === 0.5 ? box.h : Math.max(min, (q.y - anchor.y) * (hy ? 1 : -1));
        if (ratio) { const k = Math.max(min / Math.max(box.w, box.h, 1), box.w > box.h * 0.2 && box.h > box.w * 0.2 ? Math.max(w / (box.w || 1), h / (box.h || 1)) : box.w > box.h ? w / box.w : h / box.h); w = box.w * k; h = box.h * k; }
        const kx = w / (box.w || 1), ky = h / (box.h || 1), out = new Map<string, Patch>();
        for (const e of els) {
          if (one) {
            let P: Patch = { w, h };
            if (e.k === 'text') { if (side) { w = Math.max(20 * b.unit, w); P = { fw: 1, w }; h = textSize({ ...e, fw: 1, w }).h; P = { ...P, h }; } else { const fs = clamp(defaultSize(e) * kx, 4, 800), s = textSize({ ...e, fs, w: e.w * kx }); w = e.fw ? w : s.w; h = s.h; P = { fs, w, h }; } }
            else if (e.k === 'note' && !side && ratio) P = { w, h, fs: clamp(defaultSize(e) * kx, 4, 800) };
            // The opposite corner stays where it is, turned or not.
            const A = { x: (1 - hx) * w, y: (1 - hy) * h }, C = { x: w / 2, y: h / 2 }, a = rot(A, C, r); out.set(e.id, { ...P, x: anchor.x - a.x, y: anchor.y - a.y });
          } else {
            const x = anchor.x + (e.x - anchor.x) * kx, y = anchor.y + (e.y - anchor.y) * ky, P: Patch = { x, y, w: e.w * kx, h: e.h * ky };
            out.set(e.id, e.k === 'text' || e.k === 'note' || e.k === 'shape' ? { ...P, fs: clamp(defaultSize(e) * kx, 4, 800) } : P);
          }
        }
        b.sketch(out);
      },
      end: () => { if (any) b.settle(true); },
    };
  }
  private turn(m: In): Act {
    const b = this.board, els = b.carried(), box = b.sel.size === 1 && els[0] ? els[0] : b.selBox()!, c = mid(box), a0 = Math.atan2(m.p.y - c.y, m.p.x - c.x), r0 = els.length === 1 ? els[0].r ?? 0 : 0;
    return { cursor: 'grabbing', cancel: () => b.settle(false), end: () => b.settle(true), move: (n) => {
      b.busy = true; let r = r0 + Math.atan2(n.p.y - c.y, n.p.x - c.x) - a0; const step = n.e.shiftKey ? Math.PI / 12 : Math.PI / 2, near = Math.round(r / step) * step; if (n.e.shiftKey || Math.abs(near - r) < 0.05) r = near; const d = r - r0;
      b.sketch(new Map(els.map((e): [string, Patch] => { if (e.k === 'line') { const p = rot(e, c, d), q = rot({ x: e.x + e.w, y: e.y + e.h }, c, d); return [e.id, { x: p.x, y: p.y, w: q.x - p.x, h: q.y - p.y }]; } const k = rot(mid(e), c, d), t = Math.atan2(Math.sin((e.r ?? 0) + d), Math.cos((e.r ?? 0) + d)); return [e.id, { x: k.x - e.w / 2, y: k.y - e.h / 2, r: Math.abs(t) < 0.001 ? undefined : t }]; })));
    } };
  }

  /* ---- connectors ---- */
  /** The item a connector would attach to here. */
  private target(m: In, not: string | null): Bind | null {
    const b = this.board, near = 14 / b.cam.z;
    if (m.e.ctrlKey || m.e.metaKey) return null;
    for (let i = b.store.order.length - 1; i >= 0; i--) { const e = b.find(b.store.order[i].id)!; if (e.id === not || !isBox(e) || e.k === 'frame' || e.k === 'stamp') continue; if (touches(e, m.p, near, b.find) || has(e, rot(m.p, mid(e), -(e.r ?? 0)))) return attach(e, m.p, near); }
    return null;
  }
  private connect(m: In): Act {
    const b = this.board, from = this.target(m, null) ?? undefined, id = newId(); let moved = false;
    const make = (n: In): El => { const to = this.target(n, from?.i ?? null); b.aim = to; let p = n.p; if (n.e.shiftKey && !to) { const a = Math.round(Math.atan2(p.y - m.p.y, p.x - m.p.x) / (Math.PI / 12)) * (Math.PI / 12), l = dist(p, m.p); p = { x: m.p.x + Math.cos(a) * l, y: m.p.y + Math.sin(a) * l }; } return { ...b.connector(m.p, p, from, to ?? undefined), id }; };
    return { edges: true, cancel: () => b.settle(false), move: (n) => { if (!moved && !this.far(m.s, n.s)) return; moved = b.busy = true; b.sketch(new Map([[id, make(n)]])); },
      end: (n) => { if (!moved && from) return; b.land([moved ? make(n) : { ...b.connector(m.p, { x: m.p.x + 160 * b.unit, y: m.p.y }), id }]); this.done(); if (!this.sticky) b.select([id]); } };
  }
  /** From the dot beside an item: click for a next one like it, drag to connect to something. */
  private sprout(m: In, side: number): Act {
    const b = this.board, e = b.selected[0], at = [{ u: 0.5, v: 0 }, { u: 1, v: 0.5 }, { u: 0.5, v: 1 }, { u: 0, v: 0.5 }][side], from: Bind = { i: e.id, ...at }, id = newId(); let moved = false;
    const make = (n: In): El => { const to = this.target(n, e.id); b.aim = to; return { ...b.connector(b.spotOf(e, side), n.p, from, to ?? undefined), id }; };
    return { edges: true, cancel: () => b.settle(false), move: (n) => { if (!moved && !this.far(m.s, n.s, 6)) return; moved = b.busy = true; b.sketch(new Map([[id, make(n)]])); }, end: (n) => { if (!moved) b.grow(e.id, side); else { b.land([make(n)]); b.select([id]); } } };
  }
  private moveEnd(which: 1 | 2): Act {
    const b = this.board, e = b.selected[0]; let any = false;
    return { edges: true, cancel: () => b.settle(false), end: () => { if (any) b.settle(true); }, move: (n) => {
      any = b.busy = true; const r = route(b.store.get(e.id) ?? e, (i) => b.store.get(i)), to = this.target(n, null); b.aim = to; const a = which === 1 ? n.p : e.e1 ? r.a : { x: e.x, y: e.y }, z = which === 2 ? n.p : e.e2 ? r.b : { x: e.x + e.w, y: e.y + e.h };
      b.sketch(new Map([[e.id, { x: a.x, y: a.y, w: z.x - a.x, h: z.y - a.y, [which === 1 ? 'e1' : 'e2']: to ?? undefined }]]));
    } };
  }
  private bend(m: In): Act {
    const b = this.board, e = b.selected[0]; let any = false;
    return { cursor: 'grabbing', cancel: () => b.settle(false), move: (n) => { if (!any && !this.far(m.s, n.s)) return; any = b.busy = true; const r = route(e, b.find), c = { x: (r.a.x + r.b.x) / 2, y: (r.a.y + r.b.y) / 2 }, d = (n.p.x - c.x) * r.n.x + (n.p.y - c.y) * r.n.y; b.sketch(new Map([[e.id, Math.abs(d) * b.cam.z < 8 ? { rt: 's', bend: undefined } : { rt: 'c', bend: d }]])); }, end: () => { if (any) b.settle(true); else this.clicked(m, e, true); } };
  }

  /* ---- drawing ---- */
  private stroke(m: In, hl: boolean): Act {
    const b = this.board, z = b.cam.z, real = m.e.pointerType === 'pen', s = new Stroke(z, real), id = newId(), q = Math.max(1, Math.round(4 * Math.max(1, z))); let clean: El | null = null, still = 0, at = m.s;
    const build = (pts: readonly Ink[]): El => ({ ...b.pen([...pts], hl, encode(pts, ofPts(pts), q)), id });
    const show = (): void => b.sketch(new Map([[id, build(s.pts)]]));
    const wait = (): void => { clearTimeout(still); still = window.setTimeout(() => { const g = recognise(s.end()); if (!g || !b.canEdit) return;
      if (g.k === 'line') clean = hl ? build([{ ...g.a, p: 0.45 }, { ...g.b, p: 0.45 }]) : { ...b.connector(g.a, g.b), id, c: b.defaults.pen.c, s: Math.max(1, b.defaults.pen.s * 0.7 * b.unit), rt: 's', m1: undefined, m2: undefined, d: undefined };
      else if (!hl) { const w = (g.box.w + g.box.h) / 2, sq = Math.abs(g.box.w - g.box.h) < w * 0.16, k = sq ? { x: g.box.x + (g.box.w - w) / 2, y: g.box.y + (g.box.h - w) / 2, w, h: w } : g.box; clean = { ...b.shape(k), id, sh: g.k === 'rect' ? 'rect' : g.k, c: b.defaults.pen.c, f: undefined, s: Math.max(1, b.defaults.pen.s * 0.7 * b.unit), d: undefined }; }
      if (clean) { b.sketch(new Map([[id, clean]])); navigator.vibrate?.(8); } }, 620); };
    s.add(m.p, m.e.pressure || 0.5, m.e.timeStamp); b.busy = true; show();
    return { cancel: () => { clearTimeout(still); b.settle(false); }, move: (n) => {
      if (clean) return;
      if (n.e.shiftKey) { const a = s.pts[0]; s.pts.length = 1; s.pts.push({ ...n.p, p: a.p }); show(); return; }
      const more = n.e.getCoalescedEvents?.() ?? []; for (const c of more.length ? more : [n.e]) s.add(b.toBoard(this.at(c)), c.pressure || 0.5, c.timeStamp);
      show(); if (dist(at, n.s) > 5) { at = n.s; wait(); }
    }, end: () => { clearTimeout(still); const e = clean ?? build(s.end()); b.land([e]); } };
  }
  private erase(m: In): Act {
    const b = this.board; let was = m.p;
    const rub = (p: Pt): void => { const n = Math.max(1, Math.ceil(dist(was, p) / (6 / b.cam.z))), tol = 8 / b.cam.z; for (let i = 0; i <= n; i++) { const q = { x: was.x + ((p.x - was.x) * i) / n, y: was.y + ((p.y - was.y) * i) / n }; for (const e of b.store.order) if (!e.lock && e.k !== 'frame' && !b.fade.has(e.id) && touches(e, q, tol, b.find, true)) b.fade.add(e.id); } was = p; b.redraw(); };
    b.busy = true; rub(m.p);
    return { cancel: () => { b.fade.clear(); b.redraw(); }, move: (n) => rub(n.p), end: () => { const ids = [...b.fade]; b.fade.clear(); b.remove(ids); b.redraw(); } };
  }
  private point(m: In): Act { const b = this.board, add = (p: Pt): void => { b.laser.push({ ...p, at: performance.now() }); b.redraw('top'); b.hooks.live(); }; b.busy = true; add(m.p); return { move: (n) => add(n.p), end: () => { b.busy = false; b.hooks.live(); }, cancel: () => {} }; }
  private newText(m: In): Act {
    const b = this.board; let area: Box | null = null;
    return { cancel: () => {}, move: (n) => { if (area || this.far(m.s, n.s, 12)) { b.busy = true; area = b.marquee = fromDrag(m.p, n.p); b.redraw('top'); } }, end: () => {
      const hit = b.hit(m.p).e; if (!area && hit && hasText(hit) && hit.k !== 'frame' && hit.k !== 'line') { this.done(); b.select([hit.id]); b.startEdit(hit.id); return; }
      const e = area && area.w * b.cam.z > 30 ? b.textAt({ x: area.x, y: area.y + defaultSize(b.textAt(m.p)) * 0.66 }, '', { fw: 1, w: area.w }) : b.textAt(m.p); b.add([e]); this.done(); b.select([e.id]); b.startEdit(e.id);
    } };
  }
  private box(m: In, k: 'shape' | 'frame'): Act {
    const b = this.board, id = newId(), snap = this.snapper(new Set()); let moved = false;
    const make = (a: Box): El => ({ ...(k === 'shape' ? b.shape(a) : b.make('frame', a.x, a.y, a.w, a.h, { t: `${this.frameName} ${b.store.order.filter((e) => e.k === 'frame').length + 1}` })), id });
    const area = (n: In): Box => { const off = n.e.ctrlKey || n.e.metaKey, s = snap({ ...n.p, w: 0, h: 0 }, off), p = { x: n.p.x + s.x, y: n.p.y + s.y }; if (n.e.shiftKey) { const l = Math.max(Math.abs(p.x - m.p.x), Math.abs(p.y - m.p.y)); return fromDrag(m.p, { x: m.p.x + Math.sign(p.x - m.p.x || 1) * l, y: m.p.y + Math.sign(p.y - m.p.y || 1) * l }); } return fromDrag(m.p, p); };
    return { edges: true, cancel: () => b.settle(false), move: (n) => { if (!moved && !this.far(m.s, n.s)) return; moved = b.busy = true; b.sketch(new Map([[id, make(area(n))]])); }, end: (n) => {
      const u = b.unit, sq = k === 'shape' && SQUARE.has(b.defaults.shape.sh), w = (k === 'frame' ? 960 : sq ? 150 : 190) * u, h = (k === 'frame' ? 540 : sq ? 150 : 110) * u, a = area(n);
      b.land([make(moved && a.w > 4 && a.h > 4 ? a : { x: m.p.x - w / 2, y: m.p.y - h / 2, w, h })]); this.done(); if (!this.sticky) b.select([id]);
    } };
  }
  frameName = 'Frame';

  /* ---- wheel and keys ---- */
  private wheel(e: WheelEvent): void {
    e.preventDefault();
    const b = this.board, k = e.deltaMode === 1 ? 18 : e.deltaMode === 2 ? b.size.h : 1, s = this.at(e);
    if (e.ctrlKey || e.metaKey) b.zoomAt(s, b.cam.z * Math.exp(-clamp(e.deltaY * k, -60, 60) * 0.0095));
    else { const dx = e.shiftKey && !e.deltaX ? e.deltaY : e.deltaX, dy = e.shiftKey && !e.deltaX ? 0 : e.deltaY; b.move({ x: b.cam.x + (dx * k) / b.cam.z, y: b.cam.y + (dy * k) / b.cam.z }); }
    if (this.act && this.last) { this.last = { ...this.last, p: b.toBoard(this.last.s) }; this.act.move(this.last); } else if (this.last && b.pointer) this.last.p = b.toBoard(this.last.s);
  }
  /** Everything a key can do. Returns true when the key was used. */
  private keyDown(e: KeyboardEvent): void {
    const b = this.board, field = isField(e.target);
    if (field || e.defaultPrevented || e.isComposing || (e.target as HTMLElement)?.closest?.('[role="dialog"]')) return;
    const own = e.target === this.host || e.target === document.body, key = e.key, low = key.toLowerCase(), cmd = e.ctrlKey || e.metaKey, use = (f: () => void): void => { e.preventDefault(); f(); }, edit = b.canEdit;
    if (b.presenting) {
      if (key === 'Escape') return use(() => b.endShow());
      if (['ArrowRight', 'ArrowDown', 'PageDown', ' ', 'Enter'].includes(key) && own) return use(() => b.show(b.presenting!.i + 1));
      if (['ArrowLeft', 'ArrowUp', 'PageUp', 'Backspace'].includes(key) && own) return use(() => b.show(b.presenting!.i - 1));
      return;
    }
    if (cmd) {
      if (low === 'z') return use(() => (e.shiftKey ? b.redo() : b.undo())); if (low === 'y') return use(() => b.redo());
      if (low === 'a') return use(() => b.selectAll()); if (low === 'd') return use(() => b.duplicate()); if (low === 'f') return use(() => this.keys.find());
      if (low === 'g') return use(() => (e.shiftKey ? b.ungroup() : b.group())); if (low === 'l' && e.shiftKey) return use(() => b.lock());
      if (key === '=' || key === '+') return use(() => b.zoomBy(2)); if (key === '-') return use(() => b.zoomBy(0.5)); if (key === '0') return use(() => b.zoomTo(1));
      const side = ['ArrowUp', 'ArrowRight', 'ArrowDown', 'ArrowLeft'].indexOf(key); if (side >= 0 && edit && b.sel.size === 1) { const s = b.selected[0]; if (isBox(s) && s.k !== 'frame' && s.k !== 'stamp') return use(() => b.grow(s.id, side)); }
      if ('biu'.includes(low) && b.sel.size) return use(() => { const f = low as 'b' | 'i' | 'u', on = b.selected.some((x) => !x[f]); b.style({ [f]: on ? 1 : undefined }); });
      return;
    }
    if (e.altKey) return;
    if (e.code === 'Space' && own) return use(() => { if (!this.space) { this.space = true; this.cursor(); } });
    if (key === 'Escape') { if (this.keys.escape()) return e.preventDefault(); if (this.act) return use(() => this.stop()); if (b.following || b.spotlight) return use(() => { b.following = b.spotlight = null; b.hooks.ui(); }); if (b.tool !== 'select') return use(() => b.setTool('select')); if (b.sel.size) return use(() => b.select([])); return; }
    if (key === 'Tab' && e.target === this.host && b.tool === 'select') return this.tabbing(e);
    if (key === 'Enter' && e.target === this.host) {
      const c = mid(b.clear);
      if (b.tool === 'note') return use(() => { const n = b.note(c); b.add([n]); b.setTool('select'); b.select([n.id]); b.startEdit(n.id); });
      if (b.tool === 'text') return use(() => { const n = b.textAt(c); b.add([n]); b.setTool('select'); b.select([n.id]); b.startEdit(n.id); });
      if (b.tool === 'shape' || b.tool === 'frame') return use(() => { const f = b.tool === 'frame', w = f ? 960 : 190, h = f ? 540 : 110, n = f ? b.make('frame', c.x - w / 2, c.y - h / 2, w, h, { t: this.frameName }) : b.shape({ x: c.x - w / 2, y: c.y - h / 2, w, h }); b.add([n]); b.setTool('select'); b.select([n.id]); });
      const s = b.selected[0]; if (b.sel.size === 1 && s && hasText(s) && edit) return use(() => b.startEdit(s.id)); if (s?.link && !edit) return use(() => b.hooks.open(s.link!)); return;
    }
    if (key.startsWith('Arrow') && own) return use(() => {
      const d = e.shiftKey ? 10 : 1, x = key === 'ArrowLeft' ? -1 : key === 'ArrowRight' ? 1 : 0, y = key === 'ArrowUp' ? -1 : key === 'ArrowDown' ? 1 : 0;
      if (b.sel.size && edit) b.nudge(x * d, y * d); else b.move({ x: b.cam.x + (x * 60) / b.cam.z, y: b.cam.y + (y * 60) / b.cam.z });
    });
    if ((key === 'Delete' || key === 'Backspace') && b.sel.size && edit) return use(() => b.remove());
    if (key === '?') return use(() => this.keys.help()); if (key === '+' || key === '=') return use(() => b.zoomBy(2)); if (key === '-') return use(() => b.zoomBy(0.5)); if (key === '1') return use(() => b.fit()); if (key === '2') return use(() => b.fit('sel')); if (key === '0') return use(() => b.zoomTo(1));
    if (key === ']' && edit) return use(() => (e.shiftKey ? b.toFront() : b.shift(true))); if (key === '[' && edit) return use(() => (e.shiftKey ? b.toBack() : b.shift(false))); if (key === '}' && edit) return use(() => b.toFront()); if (key === '{' && edit) return use(() => b.toBack());
    const t = KEYS[low];
    if (t && !e.shiftKey && !e.repeat) use(() => {
      if (low === 'r') b.setDefaults('shape', { sh: 'round' }); if (low === 'o') b.setDefaults('shape', { sh: 'ellipse' }); if (low === 'l') b.setDefaults('line', { m2: 0 }); if (low === 'a') b.setDefaults('line', { m2: 1 });
      this.sticky = false; b.setTool(t); this.cursor();
    });
  }
  /** Tab walks through the items in reading order, and leaves the board after the last one. */
  private tabbing(e: KeyboardEvent): void {
    const b = this.board, all = b.store.order.filter((x) => x.k !== 'pen' && x.k !== 'stamp').map((x) => ({ x, b: b.boundsOf(x) })).sort((p, q) => Math.round(p.b.y / 60) - Math.round(q.b.y / 60) || p.b.x - q.b.x).map((v) => v.x);
    const now = all.findIndex((x) => b.sel.has(x.id)), next = now < 0 ? (e.shiftKey ? -1 : 0) : now + (e.shiftKey ? -1 : 1);
    if (next < 0 || next >= all.length) { b.select([]); return; }
    e.preventDefault(); const n = all[next]; b.select([n.id]); const k = b.boundsOf(n), v = b.clear;
    if (k.x < v.x || k.y < v.y || k.x + k.w > v.x + v.w || k.y + k.h > v.y + v.h) b.goTo(n);
  }

  /* ---- clipboard ---- */
  private mine(e: ClipboardEvent): boolean { return !isField(e.target) && !isField(document.activeElement) && !(document.activeElement as HTMLElement)?.closest?.('[role="dialog"]'); }
  private copy(e: ClipboardEvent, cut: boolean): void {
    if (!this.mine(e) || String(getSelection() ?? '').trim()) return;
    const c = this.board.clipboard(); if (!c || !e.clipboardData) return;
    e.preventDefault(); e.clipboardData.setData('text/plain', c.text || ' ');
    e.clipboardData.setData('text/html', `<div data-gsl-board="${btoa(unescape(encodeURIComponent(c.json)))}">${c.text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/\n/g, '<br>')}</div>`);
    if (cut) this.board.remove();
  }
  private paste(e: ClipboardEvent): void {
    const d = e.clipboardData; if (!this.mine(e) || !d || !this.board.canEdit) return;
    const files = Array.from(d.items).filter((i) => i.kind === 'file' && i.type.startsWith('image/')).map((i) => i.getAsFile()).filter((f): f is File => !!f), own = /data-gsl-board="([A-Za-z0-9+/=]+)"/.exec(d.getData('text/html'));
    e.preventDefault();
    if (own) { try { if (this.board.pasteItems(decodeURIComponent(escape(atob(own[1]))))) return; } catch { /* then it is only text */ } }
    if (files.length) { void this.board.images(files); return; }
    const t = d.getData('text/plain'); if (t.trim()) this.board.pasteText(t);
  }
}
