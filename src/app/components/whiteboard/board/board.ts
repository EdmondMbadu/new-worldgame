import { Bind, cleanLink, El, FontName, hasText, isBox, isVisual, newId, Patch, patch, ShapeName, voteId, clean } from './model';
import { Box, clamp, corners, dist, grow, has, lerp, mid, ofPts, Pt, rot, union, within } from './geom';
import { LIGHT, Theme } from './color';
import { bounds, caught, defaultSize, relayout, room, textSize, touches } from './paint';
import { route, SIDES, spot } from './connect';
import { forgetWidths } from './text';
import { Change, Store, Undo } from './store';
import { Ink } from './pen';

export type Tool = 'select' | 'hand' | 'pen' | 'marker' | 'eraser' | 'note' | 'text' | 'shape' | 'line' | 'frame' | 'stamp' | 'comment' | 'laser' | 'vote';
export interface Me { uid: string; name: string; color: string; photo?: string }
export interface Cam { x: number; y: number; z: number }
export interface Trail extends Pt { at: number }
export interface Peer extends Me {
  id: string; tool?: Tool;
  /** Where the pointer is shown and where it is heading. */
  at: Pt | null; to: Pt | null; seen: number; laser: Trail[]; lasing?: boolean;
  sel: string[]; view: Box | null;
  /** Work in progress: the newest version we know of, and what is on screen on its way there. */
  draft: Map<string, El>; shown: Map<string, El>;
}
export interface Defaults {
  pen: { c: string; s: number }; marker: { c: string; s: number };
  note: { c: string; ff?: FontName }; text: { c: string; fs: number; ff?: FontName; b?: 1 };
  shape: { sh: ShapeName; c: string; f: 0 | 1 | 2; s: number; d: 0 | 1 | 2 }; line: { c: string; s: number; d: 0 | 1 | 2; rt: 's' | 'c' | 'e'; m1: number; m2: number };
  stamp: string;
}
export interface Hooks {
  /** Something the interface shows has changed. */
  ui(): void;
  /** A frame was drawn: things that sit on the board can follow it. */
  frame(): void;
  comment(id: string | null, at?: Pt & { on?: string }): void;
  menu(at: Pt): void;
  upload(file: Blob): Promise<string>;
  note(message: string, count?: number, action?: () => void): void;
  open(url: string): void;
  react?(r: { e: string; x: number; y: number; name: string; color: string }): void;
  /** Work in progress or the pointer moved: tell the others. */
  live(): void;
}
export const MIN_ZOOM = 0.05, MAX_ZOOM = 8;
const START: Defaults = {
  pen: { c: 'ink', s: 4 }, marker: { c: 'gold', s: 22 }, note: { c: 'gold' }, text: { c: 'ink', fs: 24 },
  shape: { sh: 'round', c: 'teal', f: 1, s: 2, d: 0 }, line: { c: 'ink', s: 2, d: 0, rt: 'c', m1: 0, m2: 1 }, stamp: '👍',
};
const STYLE_KEY = 'wb:style';

export class Board {
  readonly store = new Store();
  readonly cam: Cam = { x: -200, y: -150, z: 1 };
  /** Size of the board on screen, and the parts of it covered by toolbars. */
  size = { w: 800, h: 600 }; insets = { t: 70, r: 24, b: 24, l: 84 };
  theme: Theme = LIGHT; bg: 'dots' | 'grid' | 'lines' | 'none' = 'dots';
  tool: Tool = 'select'; canEdit = false; canComment = false; calm = false;
  defaults: Defaults = START;
  readonly sel = new Set<string>();
  hover: string | null = null;
  /** Changes in progress here (a drag, a stroke, typing): shown at once, saved when finished. */
  readonly draft = new Map<string, El>(); private readonly wip = new Map<string, El | Patch>();
  readonly peers = new Map<string, Peer>();
  readonly fade = new Set<string>();
  editing: string | null = null; openComment: string | null = null; pendingPin: (Pt & { on?: string }) | null = null; showResolved = false;
  /** What gestures want drawn on top. */
  guides: { x?: number; y?: number; from: number; to: number }[] = []; marquee: Box | null = null; aim: Bind | null = null; readonly laser: Trail[] = [];
  pointer: Pt | null = null; pointerType = 'mouse'; busy = false;
  following: string | null = null; spotlight: string | null = null;
  voting: { on: boolean; max: number } = { on: false, max: 0 };
  presenting: { frames: string[]; i: number } | null = null;
  commentCount = 0;
  /** Set by the stage: ask for a new picture. */
  redraw: (what?: 'top') => void = () => {};
  /** Set by the live channel: other people's unfinished work is laid over what is saved now. */
  rebase: (ids: ReadonlySet<string>) => void = () => {};
  startEdit: (id: string, select?: boolean) => void = () => {}; stopEdit: (save?: boolean) => void = () => {};
  private flight: { from: Cam; to: Cam; t0: number; ms: number } | null = null;
  private clip: El[] = [];

  constructor(public me: Me, public hooks: Hooks) {
    try { const s = JSON.parse(localStorage.getItem(STYLE_KEY) || 'null'); if (s) this.defaults = { ...START, ...Object.fromEntries(Object.entries(START).map(([k, v]) => [k, typeof v === 'object' ? { ...v, ...s[k] } : s[k] ?? v])) } as Defaults; } catch { /* a fresh start is fine */ }
    this.store.listen((ids, from) => this.heard(ids, from));
  }
  private heard(ids: Set<string>, from: 'me' | 'others'): void {
    let gone = false;
    for (const id of ids) {
      const now = this.store.get(id);
      if (!now) { if (this.sel.delete(id)) gone = true; if (from === 'others') { this.wip.delete(id); this.draft.delete(id); if (this.editing === id) this.stopEdit(false); } }
      else if (this.wip.has(id)) { const p = this.wip.get(id)!; if (!('id' in p)) this.draft.set(id, patch(now, p)); }
      }
    this.rebase(ids); if (gone) this.hooks.live();
    this.redraw(); this.hooks.ui();
  }

  /* ---- items as they are shown ---- */
  readonly find = (id: string): El | undefined => {
    const d = this.draft.get(id); let theirs: El | undefined;
    for (const p of this.peers.values()) if (p.shown.size && (theirs = p.shown.get(id))) break;
    // Two people changing the same item at once: each sees both changes.
    if (d) { const mine = theirs && this.wip.get(id); return mine && !('id' in mine) ? patch(theirs!, mine) : d; }
    return theirs ?? this.store.els.get(id);
  };
  sketch(changes: Map<string, El | Patch>): void {
    for (const [id, c] of changes) { this.wip.set(id, c); const now = this.store.get(id); if ('id' in c) this.draft.set(id, c as El); else if (now) this.draft.set(id, patch(now, c)); }
    this.redraw(); this.hooks.live();
  }
  /** What is in progress now, and what the last finished change was, for the others to see. */
  get work(): ReadonlyMap<string, El | Patch> { return this.wip; }
  lastWork: ReadonlyMap<string, El | Patch> = new Map();
  /** Finish what was sketched: save it, or drop it. */
  settle(save: boolean, undo: Undo = true): void {
    if (!this.wip.size) return;
    const done = new Map(this.wip); this.lastWork = save ? done : new Map();
    this.wip.clear(); this.draft.clear();
    if (save) this.store.commit(done, undo);
    this.redraw(); this.hooks.live();
  }
  /** Turns what was sketched into finished items. The others keep seeing it until the saved version arrives. */
  land(els: El[], undo: Undo = true): void { this.wip.clear(); this.draft.clear(); this.lastWork = new Map(els.map((e) => [e.id, e])); this.add(els, false, undo); }
  drop(id: string): void { this.wip.delete(id); this.draft.delete(id); this.redraw(); }
  get(id: string): El | undefined { return this.find(id); }
  boundsOf(e: El): Box { return bounds(e, this.find); }

  /* ---- camera ---- */
  toBoard(p: Pt): Pt { return { x: p.x / this.cam.z + this.cam.x, y: p.y / this.cam.z + this.cam.y }; }
  toScreen(p: Pt): Pt { return { x: (p.x - this.cam.x) * this.cam.z, y: (p.y - this.cam.y) * this.cam.z }; }
  get view(): Box { return { x: this.cam.x, y: this.cam.y, w: this.size.w / this.cam.z, h: this.size.h / this.cam.z }; }
  /** The part of the view that no toolbar covers. */
  get clear(): Box { const { t, r, b, l } = this.insets, z = this.cam.z; return { x: this.cam.x + l / z, y: this.cam.y + t / z, w: Math.max(50, this.size.w - l - r) / z, h: Math.max(50, this.size.h - t - b) / z }; }
  move(cam: Partial<Cam>, byHand = true): void {
    if (byHand) { this.flight = null; if (this.following || this.spotlight) { this.following = this.spotlight = null; this.hooks.ui(); } }
    const z = this.cam.z;
    Object.assign(this.cam, cam); this.cam.z = clamp(this.cam.z, MIN_ZOOM, MAX_ZOOM);
    this.redraw(); this.hooks.live(); if (z !== this.cam.z) this.hooks.ui();
  }
  zoomAt(p: Pt, z: number, byHand = true): void {
    z = clamp(z, MIN_ZOOM, MAX_ZOOM);
    const b = this.toBoard(p);
    this.move({ x: b.x - p.x / z, y: b.y - p.y / z, z }, byHand);
  }
  get centre(): Pt { const { t, r, b, l } = this.insets; return { x: (l + this.size.w - r) / 2, y: (t + this.size.h - b) / 2 }; }
  zoomBy(f: number): void {
    const c = this.centre, b = this.toBoard(c), steps = [0.05, 0.1, 0.17, 0.25, 0.33, 0.5, 0.67, 0.8, 1, 1.25, 1.5, 2, 3, 4, 6, 8], now = this.flight?.to.z ?? this.cam.z;
    const z = f > 1 ? steps.find((s) => s > now * 1.03) ?? MAX_ZOOM : [...steps].reverse().find((s) => s < now * 0.97) ?? MIN_ZOOM;
    this.fly({ x: b.x - c.x / z, y: b.y - c.y / z, z }, 160);
  }
  zoomTo(z: number): void { const c = this.centre, b = this.toBoard(c); this.fly({ x: b.x - c.x / z, y: b.y - c.y / z, z }, 220); }
  camFor(box: Box, max = 1.25, pad = 48): Cam {
    const { t, r, b, l } = this.insets, W = Math.max(60, this.size.w - l - r - pad * 2), H = Math.max(60, this.size.h - t - b - pad * 2);
    const z = clamp(Math.min(W / Math.max(1, box.w), H / Math.max(1, box.h)), MIN_ZOOM, max), c = mid(box), s = this.centre;
    return { x: c.x - s.x / z, y: c.y - s.y / z, z };
  }
  fly(to: Cam, ms = 420, byHand = true): void {
    if (byHand) this.following = this.spotlight = null;
    if (this.calm || ms <= 0) { this.move(to, false); this.hooks.ui(); return; }
    this.flight = { from: { ...this.cam }, to, t0: performance.now(), ms }; this.redraw(); this.hooks.ui();
  }
  /** Moves the camera along. True while there is more to come. */
  step(now: number): boolean {
    const f = this.flight;
    if (!f) return false;
    const t = clamp((now - f.t0) / f.ms, 0, 1), k = t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
    // Zoom evenly in scale, and keep the centre of the screen travelling in a straight line.
    const z = f.from.z * Math.pow(f.to.z / f.from.z, k), W = this.size.w, H = this.size.h, same = Math.abs(f.to.z - f.from.z) < 1e-6;
    const a = { x: f.from.x + W / 2 / f.from.z, y: f.from.y + H / 2 / f.from.z }, b = { x: f.to.x + W / 2 / f.to.z, y: f.to.y + H / 2 / f.to.z };
    const q = same ? k : (1 / z - 1 / f.from.z) / (1 / f.to.z - 1 / f.from.z);
    this.cam.z = t === 1 ? f.to.z : z; this.cam.x = lerp(a.x, b.x, t === 1 ? 1 : q) - W / 2 / this.cam.z; this.cam.y = lerp(a.y, b.y, t === 1 ? 1 : q) - H / 2 / this.cam.z;
    if (t === 1) { this.flight = null; this.hooks.ui(); }
    this.hooks.live();
    return t < 1;
  }
  get flying(): boolean { return !!this.flight; }
  get everything(): Box | null { return union(this.store.order.map((e) => this.boundsOf(e))); }
  fit(what: 'all' | 'sel' = 'all', ms = 420): void {
    const b = what === 'sel' && this.sel.size ? this.selBox() : this.everything;
    if (b) this.fly(this.camFor(b, what === 'sel' ? 2 : 1.25), ms); else this.fly({ ...this.camFor({ x: -400, y: -250, w: 800, h: 500 }, 1), z: 1 }, ms);
  }
  goTo(e: El): void { const b = e.k === 'comment' ? this.pin(e) : null; const box = b ? grow({ ...b, w: 0, h: 0 }, 260) : this.boundsOf(e); this.fly(this.camFor(box, Math.max(1, Math.min(1.5, this.cam.z))), 480); }

  /* ---- selection ---- */
  get selected(): El[] { const out: El[] = []; for (const id of this.sel) { const e = this.find(id); if (e) out.push(e); } return out; }
  selBox(): Box | null { return union(this.selected.map((e) => this.boundsOf(e))); }
  select(ids: Iterable<string>, add = false): void {
    if (!add) this.sel.clear();
    for (const id of ids) this.sel.add(id);
    this.redraw('top'); this.hooks.ui(); this.hooks.live();
  }
  withGroup(ids: Iterable<string>): Set<string> {
    const out = new Set(ids), groups = new Set<string>();
    for (const id of out) { const g = this.store.get(id)?.g; if (g) groups.add(g); }
    if (groups.size) for (const e of this.store.order) if (e.g && groups.has(e.g)) out.add(e.id);
    return out;
  }
  selectAll(): void { this.setTool('select'); this.select(this.store.order.filter((e) => !e.lock).map((e) => e.id)); }
  /** What is under a point: the front-most item, or failing that a locked one or a frame. */
  hit(p: Pt, tol = this.pointerType === 'touch' ? 14 : 6): { e: El | null; locked: El | null } {
    const t = tol / this.cam.z, order = this.store.order;
    let locked: El | null = null, frame: El | null = null;
    for (let i = order.length - 1; i >= 0; i--) {
      const e = this.find(order[i].id)!;
      const on = e.k === 'frame' ? this.onFrameName(e, p) || touches(e, p, t, this.find) : touches(e, p, t, this.find, !this.sel.has(e.id));
      if (!on) continue;
      if (e.lock) { locked ??= e; continue; }
      if (e.k === 'frame') { frame ??= e; continue; }
      return { e, locked };
    }
    return { e: frame, locked };
  }
  private onFrameName(e: El, p: Pt): boolean { const z = this.cam.z; return p.y < e.y && p.y > e.y - 28 / z && p.x > e.x - 4 / z && p.x < e.x + Math.min(e.w, Math.max(60, (e.t ?? '').length * 8.5) / z); }
  inArea(area: Box): string[] { return this.store.order.filter((e) => !e.lock && caught(e, area, this.find)).map((e) => e.id); }
  /** Selected items plus everything that sits inside selected frames. */
  carried(ids: Iterable<string> = this.sel): El[] {
    const out = new Map<string, El>(), frames: El[] = [];
    for (const id of ids) { const e = this.store.get(id); if (e && !e.lock) { out.set(id, e); if (e.k === 'frame') frames.push(e); } }
    if (frames.length) for (const e of this.store.order) if (!e.lock && !out.has(e.id) && frames.some((f) => f.id !== e.id && within(this.boundsOf(e), f))) out.set(e.id, e);
    // Stamps stay on what they were put on.
    const under = [...out.values()].filter((e) => isBox(e) && e.k !== 'stamp' && e.k !== 'frame');
    if (under.length && under.length < 400) for (const e of this.store.order) if (e.k === 'stamp' && !e.lock && !out.has(e.id)) { const c = mid(e); if (under.some((u) => u.z < e.z && has(this.boundsOf(u), c))) out.set(e.id, e); }
    return [...out.values()];
  }

  /* ---- tools and styles ---- */
  setTool(t: Tool): void {
    if (!this.canEdit && !(['select', 'hand', 'laser'] as Tool[]).includes(t) && !(t === 'comment' && this.canComment) && !(t === 'vote' && this.voting.on && this.canComment)) return;
    if (this.editing) this.stopEdit();
    if (t !== 'select' && t !== 'hand' && this.sel.size) this.sel.clear();
    this.tool = t; this.hover = null; this.aim = null;
    this.redraw('top'); this.hooks.ui(); this.hooks.live();
  }
  setDefaults<K extends keyof Defaults>(k: K, v: Partial<Defaults[K]> | Defaults[K]): void {
    this.defaults = { ...this.defaults, [k]: typeof v === 'object' ? { ...(this.defaults[k] as object), ...(v as object) } : v };
    try { localStorage.setItem(STYLE_KEY, JSON.stringify(this.defaults)); } catch { /* not kept, that is all */ }
    this.hooks.ui();
  }
  /** New things are made for the zoom they are made at. */
  get unit(): number { const z = this.cam.z; return z > 2.2 ? 1.6 / z : z < 0.45 ? 0.55 / z : 1; }
  /** Change the look of what is selected, and of the next item of the same kind. */
  style(p: Patch): void {
    if (!this.canEdit) return;
    const out = new Map<string, Patch>();
    for (const e of this.selected) {
      if (e.lock) continue;
      const q = this.fits(e, p);
      if (Object.keys(q).length) out.set(e.id, this.measured(e, q));
    }
    this.store.commit(out, this.editing ? 'join' : true);
    const keep = (k: keyof Defaults, keys: string[]): void => { const d: any = {}; for (const x of keys) if (x in p) d[x] = (p as any)[x]; if (Object.keys(d).length) this.setDefaults(k, d); };
    for (const k of new Set(this.selected.map((e) => e.k))) {
      if (k === 'note') keep('note', ['c', 'ff']); else if (k === 'text') keep('text', ['c', 'fs', 'ff', 'b']); else if (k === 'shape') keep('shape', ['sh', 'c', 'f', 's', 'd']); else if (k === 'line') keep('line', ['c', 's', 'd', 'rt', 'm1', 'm2']);
    }
  }
  private fits(e: El, p: Patch): Patch {
    const ok: Record<string, string> = { note: 'c fs ff a va b i u st o link', text: 'c fs ff a b i u st o fw w link', shape: 'c f s d sh fs ff a va b i u st o link', line: 'c s d rt m1 m2 bend fs ff b i o', pen: 'c s o', image: 'o link alt', frame: 'c t', stamp: 'o t' };
    const keys = (ok[e.k] ?? '').split(' '), q: any = {};
    for (const [k, v] of Object.entries(p)) if (keys.includes(k)) q[k] = v;
    return q;
  }
  measured(e: El, p: Patch): Patch { return e.k === 'text' ? { ...p, ...textSize(patch(e, p)) } : p; }

  /* ---- making things ---- */
  private base(k: El['k'], x: number, y: number, w: number, h: number): El { return { id: newId(), k, x, y, w, h, z: k === 'frame' ? this.store.bottom : this.store.top, by: this.me.uid }; }
  make(k: El['k'], x: number, y: number, w: number, h: number, more: Patch = {}): El { return patch(this.base(k, x, y, w, h), more); }
  add(els: El[], select = true, undo: Undo = true): void {
    this.store.commit(new Map(els.map((e) => [e.id, e])), undo);
    if (select) this.select(els.map((e) => e.id));
  }
  note(p: Pt, more: Patch = {}): El { const s = 200 * this.unit; return this.make('note', p.x - s / 2, p.y - s / 2, s, s, { c: this.defaults.note.c, ff: this.defaults.note.ff, n: this.me.name, fs: this.unit === 1 ? undefined : 26 * this.unit, ...more }); }
  textAt(p: Pt, t = '', more: Patch = {}): El {
    const d = this.defaults.text, e = this.make('text', p.x, p.y, 10, 10, { c: d.c, fs: d.fs * this.unit, ff: d.ff, b: d.b, t, ...more });
    const s = textSize(e);
    return { ...e, ...s, y: p.y - s.h / 2 };
  }
  pen(pts: Ink[], hl: boolean, encoded: string): El {
    const b = ofPts(pts), d = hl ? this.defaults.marker : this.defaults.pen;
    return this.make('pen', b.x, b.y, b.w, b.h, { p: encoded, pw: b.w || undefined, ph: b.h || undefined, c: d.c, s: d.s * this.unit, hl: hl ? 1 : undefined });
  }
  shape(b: Box): El { const d = this.defaults.shape; return this.make('shape', b.x, b.y, b.w, b.h, { sh: d.sh, c: d.c, f: d.f, s: d.s * this.unit, d: d.d || undefined, fs: this.unit === 1 ? undefined : 18 * this.unit }); }
  connector(a: Pt, b: Pt, e1?: Bind, e2?: Bind): El { const d = this.defaults.line; return this.make('line', a.x, a.y, b.x - a.x, b.y - a.y, { c: d.c, s: d.s * this.unit, d: d.d || undefined, rt: d.rt, m1: d.m1 || undefined, m2: d.m2 || undefined, e1, e2 }); }
  /** A next item of the same kind on one side of this one, joined to it. */
  grow(id: string, side: number, edit = true): void {
    const e = this.store.get(id);
    if (!e || !this.canEdit) return;
    const s = SIDES[side], n = rot(s.n, { x: 0, y: 0 }, e.r ?? 0), gap = Math.max(70, Math.min(e.w, e.h) * 0.45), dx = n.x * (e.w + gap), dy = n.y * (e.h + gap), across = { x: Math.abs(n.y), y: Math.abs(n.x) };
    let next = patch(e, { x: e.x + dx, y: e.y + dy, t: undefined, link: undefined, g: undefined, lock: undefined, z: this.store.top + 1, by: this.me.uid, n: e.k === 'note' ? this.me.name : undefined });
    // Step sideways until the place is free.
    const taken = this.store.order.filter((o) => isBox(o) && o.k !== 'frame').map((o) => this.boundsOf(o));
    for (let i = 0; i < 24; i++) {
      const k = Math.ceil(i / 2) * (i % 2 ? 1 : -1), q = { ...next, x: next.x + across.x * k * (e.w + 24), y: next.y + across.y * k * (e.h + 24) }, b = grow(ofPts(corners(q, q.r)), -2);
      if (!taken.some((t) => t.x < b.x + b.w && b.x < t.x + t.w && t.y < b.y + b.h && b.y < t.y + t.h)) { next = q; break; }
    }
    const made: El = { ...(next.k === 'image' ? this.note(mid(next)) : next), id: newId() };
    const line = { ...this.connector(mid(e), mid(made), { i: e.id, u: s.u, v: s.v }, { i: made.id, u: 1 - s.u, v: 1 - s.v }), z: this.store.top };
    this.add([line, made], false); this.select([made.id]);
    if (!within(this.boundsOf(made), this.clear)) { const c = mid(made), v = this.clear; this.fly({ ...this.cam, x: this.cam.x + c.x - v.x - v.w / 2, y: this.cam.y + c.y - v.y - v.h / 2 }, 300); }
    if (edit && hasText(made)) this.startEdit(made.id);
  }

  /* ---- changing things ---- */
  private each(f: (e: El) => Patch | null, els = this.selected): void {
    if (!this.canEdit) return;
    const out = new Map<string, Patch>();
    for (const e of els) { if (e.lock) continue; const p = f(e); if (p) out.set(e.id, p); }
    this.store.commit(out);
  }
  remove(ids: Iterable<string> = this.sel): void {
    if (!this.canEdit) return;
    const out = new Map<string, null>();
    for (const id of ids) { const e = this.store.get(id); if (e && !e.lock) out.set(id, null); }
    if (!out.size) return;
    this.settle(false);
    for (const e of this.store.els.values()) {
      if (e.on && out.has(e.on)) { out.set(e.id, null); if (e.k === 'comment') for (const r of this.store.els.values()) if (r.pid === e.id) out.set(r.id, null); }
    }
    this.store.commit(this.unhook(out)); this.select([]);
  }
  /** Connectors that lose the item they were attached to keep pointing at the same place. */
  private unhook(gone: Map<string, null>): Map<string, El | Patch | null> {
    const out = new Map<string, El | Patch | null>(gone);
    for (const e of this.store.order) {
      if (e.k !== 'line' || gone.has(e.id)) continue;
      const a = !!e.e1 && gone.has(e.e1.i), b = !!e.e2 && gone.has(e.e2.i);
      if (!a && !b) continue;
      const r = route(e, this.find);
      out.set(e.id, { x: r.a.x, y: r.a.y, w: r.b.x - r.a.x, h: r.b.y - r.a.y, ...(a ? { e1: undefined } : {}), ...(b ? { e2: undefined } : {}) });
    }
    return out;
  }
  nudge(dx: number, dy: number): void {
    const ids = new Set(this.carried().map((e) => e.id));
    this.store.commit(new Map([...ids].map((id) => { const e = this.store.get(id)!; return [id, { x: e.x + dx, y: e.y + dy }]; })), 'nudge');
  }
  copies(els: readonly El[], dx: number, dy: number, z = this.store.top): El[] {
    const ids = new Map<string, string>(), groups = new Map<string, string>(), sorted = els.filter(isVisual).sort((a, b) => a.z - b.z);
    for (const e of sorted) ids.set(e.id, newId());
    const bind = (b?: Bind): Bind | undefined => (b && ids.has(b.i) ? { ...b, i: ids.get(b.i)! } : b && this.store.get(b.i) ? b : undefined);
    return sorted.map((e, i) => {
      let g = e.g; if (g) { if (!groups.has(g)) groups.set(g, newId()); g = groups.get(g); }
      return patch(e, { x: e.x + dx, y: e.y + dy, z: z + i, g, by: this.me.uid, lock: undefined, e1: bind(e.e1), e2: bind(e.e2) } as Patch & { id?: string });
    }).map((e, i) => ({ ...e, id: ids.get(sorted[i].id)! }));
  }
  duplicate(): void {
    if (!this.canEdit || !this.sel.size) return;
    const from = this.carried(), box = union(from.map((e) => this.boundsOf(e)));
    if (!box) return;
    const made = this.copies(from, box.w < 500 ? box.w + 24 : 32, box.w < 500 ? 0 : 32);
    this.add(made, false); this.select(made.filter((_, i) => this.sel.has([...from].sort((a, b) => a.z - b.z)[i].id)).map((e) => e.id));
  }
  toFront(): void { let z = this.store.top; const s = this.sorted(); this.each((e) => ({ z: z + s.indexOf(e.id) })); }
  toBack(): void { const s = this.sorted(), z = this.store.bottom - s.length; this.each((e) => ({ z: z + s.indexOf(e.id) })); }
  private sorted(): string[] { return this.store.order.filter((e) => this.sel.has(e.id)).map((e) => e.id); }
  /** One step forward or back, past the nearest item that overlaps. */
  shift(up: boolean): void {
    const mine = this.sorted(), box = this.selBox();
    if (!mine.length || !box || !this.canEdit) return;
    const order = this.store.order, first = order.findIndex((e) => e.id === mine[0]), last = order.findIndex((e) => e.id === mine[mine.length - 1]);
    const near = (e: El): boolean => { const b = this.boundsOf(e); return !this.sel.has(e.id) && b.x < box.x + box.w && box.x < b.x + b.w && b.y < box.y + box.h && box.y < b.y + b.h; };
    let j = -1;
    if (up) { for (let i = last + 1; i < order.length; i++) if (near(order[i])) { j = i; break; } } else for (let i = first - 1; i >= 0; i--) if (near(order[i])) { j = i; break; }
    if (j < 0) return;
    const a = up ? order[j].z : order[j - 1]?.z ?? order[j].z - 2, b = up ? order[j + 1]?.z ?? order[j].z + 2 : order[j].z;
    this.each((e) => ({ z: a + ((b - a) * (mine.indexOf(e.id) + 1)) / (mine.length + 1) }));
  }
  group(): void { if (this.sel.size > 1) { const g = newId(); this.each(() => ({ g })); } }
  ungroup(): void { this.each((e) => (e.g ? { g: undefined } : null)); }
  lock(): void {
    if (!this.canEdit) return;
    const on = this.selected.some((e) => !e.lock);
    this.store.commit(new Map(this.selected.map((e) => [e.id, { lock: on ? 1 : undefined } as Patch])));
  }
  align(how: 'l' | 'c' | 'r' | 't' | 'm' | 'b'): void {
    const box = this.selBox(); if (!box) return;
    this.each((e) => {
      const b = this.boundsOf(e);
      if (e.k === 'line' && (e.e1 || e.e2)) return null;
      const dx = how === 'l' ? box.x - b.x : how === 'c' ? box.x + box.w / 2 - b.x - b.w / 2 : how === 'r' ? box.x + box.w - b.x - b.w : 0, dy = how === 't' ? box.y - b.y : how === 'm' ? box.y + box.h / 2 - b.y - b.h / 2 : how === 'b' ? box.y + box.h - b.y - b.h : 0;
      return { x: e.x + dx, y: e.y + dy };
    });
  }
  /** Equal gaps, in a row, in a column or as a tidy grid. */
  spread(how: 'x' | 'y' | 'grid'): void {
    const els = this.selected.filter((e) => !e.lock && !(e.k === 'line' && (e.e1 || e.e2))), box = union(els.map((e) => this.boundsOf(e)));
    if (!box || els.length < 2) return;
    const to = new Map<string, Patch>(), B = new Map(els.map((e) => [e, this.boundsOf(e)]));
    if (how === 'grid') {
      const W = Math.max(...els.map((e) => B.get(e)!.w)), H = Math.max(...els.map((e) => B.get(e)!.h)), gap = 20, cols = Math.max(1, Math.round(Math.sqrt((els.length * (H + gap)) / (W + gap) * 1.5)));
      const row = (e: El): number => Math.round((B.get(e)!.y - box.y) / (H * 0.7));
      [...els].sort((a, b) => row(a) - row(b) || B.get(a)!.x - B.get(b)!.x).forEach((e, i) => { const b = B.get(e)!; to.set(e.id, { x: e.x + box.x + (i % cols) * (W + gap) - b.x, y: e.y + box.y + Math.floor(i / cols) * (H + gap) - b.y }); });
    } else {
      const k = how, d = k === 'x' ? 'w' : 'h', s = [...els].sort((a, b) => B.get(a)![k] - B.get(b)![k]), gap = (box[d] - s.reduce((t, e) => t + B.get(e)![d], 0)) / (s.length - 1);
      let at = box[k];
      for (const e of s) { const b = B.get(e)!; to.set(e.id, { [k]: e[k] + at - b[k] }); at += b[d] + gap; }
    }
    this.store.commit(to);
  }
  undo(): void { if (this.editing) this.stopEdit(); if (!this.canEdit) return; const ids = this.store.undo(); this.touched(ids); }
  redo(): void { if (this.editing) this.stopEdit(); if (!this.canEdit) return; const ids = this.store.redo(); this.touched(ids); }
  private touched(ids: string[]): void { if (this.tool === 'select') this.select(ids.filter((id) => { const e = this.store.get(id); return e && isVisual(e); })); this.hooks.ui(); }

  /* ---- clipboard ---- */
  clipboard(): { text: string; json: string } | null {
    if (!this.sel.size) return null;
    this.clip = this.carried([...this.sel]); if (!this.clip.length) this.clip = this.selected;
    const words = [...this.clip].filter((e) => e.t && e.k !== 'stamp').sort((a, b) => a.y - b.y || a.x - b.x).map((e) => e.t!);
    return { text: words.join('\n'), json: JSON.stringify({ board: 1, els: this.clip }) };
  }
  get hasClip(): boolean { return this.clip.length > 0; }
  pasteItems(json?: string): boolean {
    let els = this.clip;
    if (json) { try { const d = JSON.parse(json); els = (Array.isArray(d.els) ? d.els : []).slice(0, 5000).map((e: any) => clean(e?.id, e)).filter(Boolean); } catch { return false; } }
    const box = union(els.filter(isVisual).map((e) => (e.k === 'line' ? { x: Math.min(e.x, e.x + e.w), y: Math.min(e.y, e.y + e.h), w: Math.abs(e.w), h: Math.abs(e.h) } : e)));
    if (!box || !this.canEdit) return false;
    const at = this.dropPoint(), made = this.copies(els, at.x - box.x - box.w / 2, at.y - box.y - box.h / 2);
    this.setTool('select'); this.add(made);
    return true;
  }
  dropPoint(): Pt { const v = this.clear, p = this.pointer && this.pointerType !== 'touch' ? this.toBoard(this.pointer) : null; return p && has(v, p) ? p : mid(v); }
  pasteText(text: string): void {
    const t = text.replace(/\r/g, '').replace(/\n{3,}/g, '\n\n').trim().slice(0, 20000);
    if (!t || !this.canEdit) return;
    this.setTool('select');
    const url = /^\S+$/.test(t) && /^https?:\/\//i.test(t) ? cleanLink(t) : undefined, at = this.dropPoint(), long = t.length > 60 && !url;
    const e = this.textAt(at, url ? t.replace(/^https?:\/\/(www\.)?/, '').slice(0, 60) : t, { link: url, ...(long ? { fw: 1, w: 420 * this.unit } : {}) });
    const fixed = long ? { ...e, w: 420 * this.unit, h: textSize({ ...e, w: 420 * this.unit }).h } : e;
    this.add([{ ...fixed, x: at.x - fixed.w / 2, y: at.y - fixed.h / 2 }]);
    const lines = t.split(/\n|\t/).map((s) => s.trim()).filter(Boolean);
    if (lines.length > 1 && lines.length <= 120) this.hooks.note('pasted', lines.length, () => { this.store.undo(); this.notesFrom(lines, at); });
  }
  notesFrom(lines: string[], at: Pt): void {
    const cols = Math.ceil(Math.sqrt(lines.length * 1.4)), s = 200 * this.unit, g = 20 * this.unit, W = cols * (s + g) - g, H = Math.ceil(lines.length / cols) * (s + g) - g, z = this.store.top;
    this.add(lines.map((t, i) => ({ ...this.note({ x: at.x - W / 2 + (i % cols) * (s + g) + s / 2, y: at.y - H / 2 + Math.floor(i / cols) * (s + g) + s / 2 }, { t }), z: z + i })));
  }
  async images(files: Blob[], at = this.dropPoint()): Promise<void> {
    if (!this.canEdit) return;
    const made: El[] = [];
    for (const f of files.slice(0, 20)) {
      let pic: ImageBitmap;
      try { pic = await createImageBitmap(f); } catch { this.hooks.note('badImage'); continue; }
      const k = Math.min(1, 480 / Math.max(pic.width, pic.height)) * this.unit, w = pic.width * k, h = pic.height * k;
      const last = made[made.length - 1], x = last ? last.x + last.w + 20 : at.x - w / 2, e = this.make('image', x, last ? last.y : at.y - h / 2, w, h, { alt: (f as File).name?.replace(/\.[a-z]+$/i, '').slice(0, 120) });
      pic.close(); made.push(e);
      this.sketch(new Map([[e.id, e]]));
      try { const src = await this.hooks.upload(f); this.drop(e.id); this.add([{ ...e, src, z: this.store.top }], true); } catch { this.drop(e.id); this.hooks.note('uploadFailed'); }
    }
  }

  /* ---- comments and votes ---- */
  pin(e: El): Pt | null { if (!e.on) return { x: e.x, y: e.y }; const o = this.find(e.on); return o ? { x: o.x + e.x, y: o.y + e.y } : null; }
  threads(all = this.showResolved): El[] { const out: El[] = []; for (const e of this.store.els.values()) if (e.k === 'comment' && (all || !e.done)) out.push(e); return out.sort((a, b) => (b.at ?? 0) - (a.at ?? 0)); }
  replies(id: string): El[] { const out: El[] = []; for (const e of this.store.els.values()) if (e.k === 'reply' && e.pid === id) out.push(e); return out.sort((a, b) => (a.at ?? 0) - (b.at ?? 0)); }
  hitPin(p: Pt): El | null {
    const s = this.toScreen(p), reach = this.pointerType === 'touch' ? 26 : 18;
    for (const e of this.threads()) { const q = this.pin(e); if (q) { const c = this.toScreen(q); if (dist({ x: c.x + 14, y: c.y - 14 }, s) < reach) return e; } }
    return null;
  }
  comment(text: string, at: Pt & { on?: string }): El {
    const o = at.on ? this.find(at.on) : undefined;
    const e = this.make('comment', o ? at.x - o.x : at.x, o ? at.y - o.y : at.y, 0, 0, { t: text, n: this.me.name, at: Date.now(), on: o?.id });
    this.store.commit(new Map([[e.id, e]]), false);
    return e;
  }
  reply(id: string, text: string): void { const e = this.make('reply', 0, 0, 0, 0, { t: text, n: this.me.name, at: Date.now(), pid: id }); this.store.commit(new Map([[e.id, e]]), false); }
  resolve(id: string, done: boolean): void { this.store.commit(new Map([[id, { done: done ? 1 : undefined }]]), false); }
  removeComment(id: string): void { const out = new Map<string, null>([[id, null]]); for (const r of this.replies(id)) out.set(r.id, null); this.store.commit(out, false); }
  tally(): Map<string, { n: number; mine: boolean }> {
    const out = new Map<string, { n: number; mine: boolean }>();
    for (const e of this.store.els.values()) if (e.k === 'vote' && e.on) { const t = out.get(e.on) ?? { n: 0, mine: false }; t.n++; if (e.by === this.me.uid) t.mine = true; out.set(e.on, t); }
    return out;
  }
  get votesLeft(): number { let n = 0; for (const e of this.store.els.values()) if (e.k === 'vote' && e.by === this.me.uid) n++; return Math.max(0, this.voting.max - n); }
  vote(id: string): void {
    const v = voteId(id, this.me.uid);
    if (this.store.get(v)) this.store.commit(new Map([[v, null]]), false);
    else if (this.votesLeft > 0) { const e: El = { id: v, k: 'vote', x: 0, y: 0, w: 0, h: 0, z: 0, on: id, by: this.me.uid }; this.store.commit(new Map([[v, e]]), false); }
    else this.hooks.note('noVotes');
  }
  clearVotes(): void { const out = new Map<string, null>(); for (const e of this.store.els.values()) if (e.k === 'vote') out.set(e.id, null); this.store.commit(out, false); }

  /* ---- presenting ---- */
  /** Frames in reading order: row by row, left to right. */
  get frames(): El[] {
    const f = this.store.order.filter((e) => e.k === 'frame'), h = f.length ? f.reduce((s, e) => s + e.h, 0) / f.length : 1, y0 = Math.min(...f.map((e) => e.y));
    return [...f].sort((a, b) => Math.round((a.y - y0) / (h * 0.75)) - Math.round((b.y - y0) / (h * 0.75)) || a.x - b.x);
  }
  present(from?: string): void {
    const frames = this.frames.map((e) => e.id);
    if (!frames.length) { this.hooks.note('noFrames'); return; }
    if (this.editing) this.stopEdit();
    this.select([]); this.setTool('laser'); this.presenting = { frames, i: Math.max(0, frames.indexOf(from ?? '')) }; this.show(this.presenting.i);
  }
  show(i: number): void {
    const p = this.presenting; if (!p) return;
    p.i = clamp(i, 0, p.frames.length - 1);
    const e = this.store.get(p.frames[p.i]), bars = this.insets;
    // The toolbars are away: the frame gets the whole screen.
    this.insets = { t: 12, r: 12, b: 66, l: 12 }; if (e) this.fly(this.camFor(e, 4, 4), 520); this.insets = bars;
    this.hooks.ui();
  }
  endShow(): void { this.presenting = null; this.setTool('select'); this.fit(); }

  /** Fonts arrived: everything measured before is measured again. */
  fontsReady(): void { forgetWidths(); relayout(); this.redraw(); }
  search(words: string): El[] {
    const flat = (s: string): string => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, ''), q = flat(words.trim());
    return q ? [...this.store.els.values()].filter((e) => e.k !== 'stamp' && e.t && flat(e.t).includes(q)).slice(0, 60) : [];
  }
  roomOf(e: El, text?: string) { return room(e, this.theme, text); }
  sizeOf(e: El): number { return defaultSize(e); }
  spotOf(e: El, side: number): Pt { return spot(e, SIDES[side].u, SIDES[side].v); }
}
export type { Change };
