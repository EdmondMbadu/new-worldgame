import { clean, El, same } from './model';
import { personColor, sharedColors } from './color';
import { has, Pt } from './geom';
import type { Board, Peer, Tool } from './board';

type Api = typeof import('firebase/database'); type Db = ReturnType<Api['getDatabase']>;
export interface Reaction { e: string; x: number; y: number; name: string; color: string }
interface Draft { e: Record<string, any>; f?: 1 }
const r1 = (v: number): number => Math.round(v * 10) / 10;

/** Who is here, where they point, and what they are in the middle of doing. None of it is kept. */
export class Live {
  offset = 0; connected = false;
  private readonly conn: string; private readonly root: string; private off: (() => void)[] = []; private readonly sentAs = new Map<string, string>();
  private timer = 0; private last = 0; private clear = 0; private ended = false; private had = false; private readonly raw = new Map<string, Draft>(); private readonly ends = new Map<string, number>();

  constructor(private readonly api: Api, private readonly db: Db, key: string, private readonly board: Board, private readonly hooks: { people(): void; react(r: Reaction): void; call(p: Peer): void }) {
    this.conn = `${board.me.uid}_${Math.random().toString(36).slice(2, 8)}`; this.root = `boardLive/${key}`;
  }
  start(): void {
    const { ref, onValue, onChildAdded, onChildChanged, onChildRemoved, onDisconnect } = this.api, at = (p: string) => ref(this.db, `${this.root}/${p}`), quiet = (): void => {};
    this.off.push(onValue(ref(this.db, '.info/serverTimeOffset'), (s) => { this.offset = Number(s.val()) || 0; }));
    this.off.push(onValue(ref(this.db, '.info/connected'), (s) => {
      this.connected = s.val() === true; if (!this.connected || this.ended) return;
      this.sentAs.clear();
      for (const k of 'pcdvsr') void onDisconnect(at(`${k}/${this.conn}`)).remove().catch(quiet);
      this.hello(); this.touch();
    }));
    const on = (kind: string, f: (id: string, v: any) => void): void => {
      const got = (s: { key: string | null; val(): any }): void => { if (s.key && s.key !== this.conn && !this.ended) f(s.key, s.val()); }, q = at(kind), bad = (): void => {};
      this.off.push(onChildAdded(q, got, bad), onChildChanged(q, got, bad), onChildRemoved(q, (s) => { if (s.key && s.key !== this.conn) f(s.key, null); }, bad));
    };
    on('p', (id, v) => { if (!v) { this.board.peers.delete(id); this.raw.delete(id); if (this.board.following === id) this.board.following = null; if (this.board.spotlight === id) this.board.spotlight = null; } else { const p = this.peer(id); p.name = String(v.n ?? '?').slice(0, 60); p.photo = typeof v.i === 'string' && /^https:\/\//.test(v.i) ? v.i : undefined; } this.recolor(); this.board.redraw(); this.hooks.people(); this.touch(); });
    on('c', (id, v) => { const p = this.known(id); if (!p) return; if (!v || typeof v.x !== 'number' || typeof v.y !== 'number') { p.to = p.at = null; p.lasing = false; } else { p.to = { x: v.x, y: v.y }; p.lasing = v.l === 1; p.seen = Date.now(); if (typeof v.t === 'string') p.tool = v.t as Tool; } this.board.redraw('top'); });
    on('s', (id, v) => { const p = this.known(id); if (p) { p.sel = typeof v === 'string' ? v.split(',').slice(0, 60) : []; this.board.redraw('top'); } });
    on('v', (id, v) => { const p = this.known(id); if (!p) return; const b = typeof v === 'string' ? v.split(',').map(Number) : []; p.view = b.length === 4 && b.every(Number.isFinite) ? { x: b[0], y: b[1], w: Math.max(1, b[2]), h: Math.max(1, b[3]) } : null; if (this.board.following === id || this.board.spotlight === id) this.board.redraw(); });
    on('d', (id, v) => this.drafted(id, v));
    on('r', (id, v) => { const p = this.known(id); if (!p || !v || typeof v !== 'object' || Date.now() + this.offset - Number(v.t) > 9000) return; if (v.k === 'here') this.hooks.call(p); else if (typeof v.e === 'string' && v.e.length <= 8 && Number.isFinite(v.x) && Number.isFinite(v.y)) this.hooks.react({ e: v.e, x: v.x, y: v.y, name: p.name, color: p.color }); });
    this.board.rebase = this.rebase; document.addEventListener('visibilitychange', this.touch);
  }
  /** Says who this is: on arrival, and again when the name or picture changes. */
  hello(): void {
    if (!this.connected || this.ended) return; const m = this.board.me;
    void this.api.set(this.api.ref(this.db, `${this.root}/p/${this.conn}`), { n: m.name.slice(0, 60) || '?', ...(m.photo && m.photo.length < 900 ? { i: m.photo } : {}), t: this.api.serverTimestamp() }).catch(() => {});
  }
  stop(): void {
    if (this.ended) return; this.ended = true; clearTimeout(this.timer); clearTimeout(this.clear); this.ends.forEach((t) => clearTimeout(t)); this.board.rebase = () => {}; this.off.forEach((f) => f()); document.removeEventListener('visibilitychange', this.touch);
    for (const k of 'pcdvsr') void this.api.remove(this.api.ref(this.db, `${this.root}/${k}/${this.conn}`)).catch(() => {});
    this.board.peers.clear();
  }
  private known(id: string): Peer | undefined { return this.board.peers.get(id) ?? (id.includes('_') ? this.peer(id) : undefined); }
  private peer(id: string): Peer {
    let p = this.board.peers.get(id);
    if (!p) { const uid = id.slice(0, id.lastIndexOf('_')); p = { id, uid, name: '…', color: personColor(uid), at: null, to: null, seen: 0, laser: [], sel: [], view: null, draft: new Map(), shown: new Map() }; this.board.peers.set(id, p); }
    return p;
  }
  private recolor(): void { const b = this.board, c = sharedColors([b.me.uid, ...[...b.peers.values()].map((p) => p.uid)]); b.me.color = c.get(b.me.uid)!; for (const p of b.peers.values()) p.color = c.get(p.uid)!; }
  private drafted(id: string, v: unknown): void {
    const p = this.known(id); if (!p) return;
    let d: Draft | null = null; if (typeof v === 'string') try { d = JSON.parse(v); } catch { /* half a message is no message */ }
    p.draft.clear(); this.raw.delete(id); clearTimeout(this.ends.get(id));
    if (d?.e && typeof d.e === 'object') { this.raw.set(id, d); for (const k of Object.keys(d.e).slice(0, 400)) this.lay(p, d, k); }
    for (const k of p.shown.keys()) if (!p.draft.has(k)) p.shown.delete(k);
    // Finished work whose saved version never comes (it was refused, say) goes away by itself.
    if (d?.f) this.ends.set(id, window.setTimeout(() => { this.raw.delete(id); p.draft.clear(); p.shown.clear(); this.board.redraw(); }, 5000));
    this.board.redraw();
  }
  /** Lays what someone is changing over the saved item. */
  private lay(p: Peer, d: Draft, k: string): void {
    const raw = d.e[k], now = this.board.store.get(k), e: El | null = raw && (raw.k || now) ? clean(k, raw.k ? raw : { ...now, ...raw }) : null;
    if (e) p.draft.set(k, e); else { p.draft.delete(k); p.shown.delete(k); }
  }
  /** Saved items changed under unfinished work. Work that has now been saved needs no overlay any more. */
  private readonly rebase = (ids: ReadonlySet<string>): void => {
    for (const [id, d] of this.raw) {
      const p = this.board.peers.get(id); if (!p) { this.raw.delete(id); continue; }
      for (const k of Object.keys(d.e)) {
        if (!ids.has(k)) continue; const now = this.board.store.get(k) as any, raw = d.e[k];
        if (d.f && (!now || Object.keys(raw).every((x) => same(raw[x], now[x])))) { delete d.e[k]; p.draft.delete(k); p.shown.delete(k); } else this.lay(p, d, k);
      }
    }
  };

  /* ---- telling the others ---- */
  readonly touch = (): void => { if (!this.timer && !this.ended && this.connected) { const n = this.board.peers.size, gap = n > 14 ? 260 : n > 6 ? 140 : 75; this.timer = window.setTimeout(() => { this.timer = 0; this.last = Date.now(); this.send(); }, Math.max(0, gap - (Date.now() - this.last))); } };
  private put(kind: string, v: any): void {
    const s = JSON.stringify(v); if (this.sentAs.get(kind) === s || (v === null && !this.sentAs.has(kind))) return; this.sentAs.set(kind, s);
    const r = this.api.ref(this.db, `${this.root}/${kind}/${this.conn}`); void (v === null ? this.api.remove(r) : this.api.set(r, v)).catch(() => {});
  }
  private send(): void {
    // Alone on the board there is nobody to tell.
    if (!this.board.peers.size) return;
    const b = this.board, p = document.hidden ? null : b.pointer, at: Pt | null = p && b.pointerType !== 'touch' ? b.toBoard(p) : b.busy && b.pointer ? b.toBoard(b.pointer) : null, v = b.clear;
    this.put('c', at ? { x: r1(at.x), y: r1(at.y), t: b.tool, ...(b.tool === 'laser' && b.busy ? { l: 1 } : {}) } : null);
    this.put('s', b.sel.size ? [...b.sel].slice(0, 60).join(',') : null); this.put('v', [v.x, v.y, v.w, v.h].map((n) => Math.round(n)).join(','));
    const w = b.work;
    if (w.size && w.size <= 400) { this.had = true; clearTimeout(this.clear); this.put('d', this.bundle(w)); }
    else if (this.had) {
      this.had = false; const done = b.lastWork;
      // A finished change stays visible to the others until the saved version reaches them.
      if (done.size && done.size <= 400) { this.put('d', this.bundle(done, 1)); clearTimeout(this.clear); this.clear = window.setTimeout(() => this.put('d', null), 3000); } else this.put('d', null);
    }
  }
  private bundle(w: ReadonlyMap<string, object>, f?: 1): string {
    const e: Record<string, any> = {};
    for (const [id, c] of w) { const o: any = {}; for (const [k, v] of Object.entries(c)) if (k !== 'id') o[k] = v === undefined ? null : typeof v === 'number' && k !== 'z' && k !== 'at' ? Math.round(v * 1000) / 1000 : v; e[id] = o; }
    const s = JSON.stringify(f ? { e, f } : { e }); return s.length < 240_000 ? s : '{"e":{}}';
  }
  react(e: string, at: Pt): void { this.once({ e, x: r1(at.x), y: r1(at.y) }); }
  /** "Come and look at this": everyone's view goes to yours. */
  gather(): void { this.sentAs.delete('v'); this.send(); this.once({ k: 'here' }); }
  private once(v: object): void { void this.api.set(this.api.ref(this.db, `${this.root}/r/${this.conn}`), { ...v, t: this.api.serverTimestamp() }).catch(() => {}); }
  /** One entry for each person, even with several tabs open. */
  get people(): Peer[] { const out = new Map<string, Peer>(); for (const p of this.board.peers.values()) if (p.uid !== this.board.me.uid && (!out.has(p.uid) || p.seen > out.get(p.uid)!.seen)) out.set(p.uid, p); return [...out.values()].sort((a, b) => a.name.localeCompare(b.name)); }
  sees(p: Peer): boolean { return !!p.view && !!p.at && has(p.view, p.at); }
}
