import { denied, TIME, type Patch, type Store } from './store';
import { TRACKS } from '../tracks';
import type { Skill } from '../rivals';

/**
 * A race room. Nobody signs in: each device makes itself an id (public) and a
 * key (secret) once. Every write carries that key with a counter that only
 * climbs, in a place no one can read; the rules compare it with the key the
 * device claimed when it joined. So nobody can drive someone else's truck,
 * start someone else's race, or replay an old write.
 *
 *   lightRace/rooms/{CODE}/pub    host · created · cfg · state · players · live · done   (anyone may read)
 *   lightRace/rooms/{CODE}/sec    pk (claimed keys) · in, bye (latest proofs)            (no one may read)
 *   lightRace/open/{CODE}         rooms that accept a quick match
 */
export const ROOT = 'lightRace';
export const COLORS = ['#d8cdab', '#c8402c', '#2f6f8f', '#d9a221', '#3f7a4f', '#e8e6df', '#23282c', '#7d3f73'];
export const MAX = 8, FIELD = 6;
/** Consonants only: easy to read out, and they cannot spell anything. */
const LETTERS = 'BCDFGHJKLMNPQRSTVWXZ', ALNUM = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
export const LOBBY_WAIT = 14000, LOAD_TIME = 8500, RESULTS_TIME = 11000, FRIENDS_TIME = 45000; // among friends the host moves on; this only frees a forgotten room
export type Me = { pid: string; key: string };
export type Cfg = { track: string; open: boolean; ai: boolean; skill: Skill; max: number };
export type RoomPlayer = { name: string; color: string; at: number; on?: boolean; left?: boolean; wins?: number };
export type State = { phase: 'lobby' | 'race'; heat: number; at: number; seed: number; grid?: string; track: string };
export type Done = { heat: number; time: number };
export type RoomView = { code: string; exists: boolean | undefined; host: string | null; cfg: Cfg | null; state: State | null; players: Record<string, RoomPlayer>; done: Record<string, Done>; connected: boolean };
export class RoomError extends Error { constructor(public code: 'not-found' | 'full' | 'name' | 'backend' | 'offline' | 'removed') { super(code); } }

const token = (n: number) => { const b = new Uint8Array(n); globalThis.crypto.getRandomValues(b); return Array.from(b, (x) => ALNUM[x % ALNUM.length]).join(''); };
export const makeMe = (): Me => ({ pid: token(12), key: token(32) });
export const validMe = (m: any): m is Me => /^[A-Za-z0-9]{12}$/.test(m?.pid || '') && /^[A-Za-z0-9]{32}$/.test(m?.key || '');
export const normalCode = (s: string) => String(s || '').toUpperCase().replace(/[^A-Z]/g, '').slice(0, 4);
export const validCode = (s: string) => /^[A-Z]{4}$/.test(s || '');
const makeCode = () => Array.from({ length: 4 }, () => LETTERS[Math.floor(Math.random() * LETTERS.length)]).join('');
// Names are seen by strangers in a quick match.
const BLOCKED = ['fuck', 'shit', 'bitch', 'cunt', 'nigg', 'fagg', 'dick', 'pussy', 'penis', 'vagin', 'porn', 'sexy', 'rape', 'nazi', 'hitler', 'slut', 'whore', 'asshole', 'bastard', 'retard', 'merde', 'putain', 'salope', 'connard', 'connasse', 'encul', 'nique', 'pute'];
const fold = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/0/g, 'o').replace(/[1!|]/g, 'i').replace(/3/g, 'e').replace(/[4@]/g, 'a').replace(/[5$]/g, 's').replace(/7/g, 't').replace(/[^a-z]/g, '');
export const cleanName = (s: string) => String(s || '').replace(/[\u0000-\u001f<>]/g, '').replace(/\s+/g, ' ').trim().slice(0, 16).trim();
export const nameAllowed = (s: string) => { const c = cleanName(s); return !!c && !BLOCKED.some((w) => fold(c).includes(w)); };
const unique = (name: string, taken: string[]) => { const have = new Set(taken.map((t) => t.toLowerCase())); if (!have.has(name.toLowerCase())) return name; for (let i = 2; i < 20; i++) { const n = `${name.slice(0, 13)} ${i}`; if (!have.has(n.toLowerCase())) return n; } return name; };
/** Your colour if nobody here drives it, otherwise the first free one. */
const spare = (color: string, taken: string[]) => (taken.includes(color) ? COLORS.find((c) => !taken.includes(c)) ?? color : color);
const wrap = (e: unknown) => (e instanceof RoomError ? e : new RoomError(denied(e) ? 'backend' : 'offline'));

export class Room {
  view: RoomView; onChange: (v: RoomView) => void = () => {}; onLive: (pid: string, data: string) => void = () => {};
  private stops: (() => void)[] = []; private last = 0; private joined = false; private timer: ReturnType<typeof setInterval> | null = null; private busy = false; private listed = 0; private sending = 0;
  private constructor(public store: Store, public code: string, public me: Me) { this.view = { code, exists: undefined, host: null, cfg: null, state: null, players: {}, done: {}, connected: true }; }
  get isHost() { return this.view.host === this.me.pid; }
  get base() { return `${ROOT}/rooms/${this.code}`; }
  /** This device's proof: its key and a number higher than any it has used. */
  private stamp() { this.last = Math.max(this.last + 1, Math.floor(this.store.now()) * 100); return `${this.me.key}.${String(this.last).padStart(16, '0')}`; }
  write(patch: Patch) { return this.store.update(this.base, { ...patch, [`sec/in/${this.me.pid}`]: this.stamp() }); }

  static async create(store: Store, me: Me, who: { name: string; color: string }, cfg: Partial<Cfg>) {
    if (!nameAllowed(who.name)) throw new RoomError('name');
    const full: Cfg = { track: TRACKS[0].id, open: false, ai: true, skill: 'normal', max: MAX, ...cfg };
    for (let i = 0; i < 10; i++) {
      const code = makeCode(), room = new Room(store, code, me), at = store.now();
      const patch: Patch = { [`rooms/${code}`]: { pub: { host: me.pid, created: TIME, cfg: full, state: { phase: 'lobby', heat: 1, at: full.open ? at + LOBBY_WAIT : 0, seed: Math.floor(Math.random() * 1e6), track: full.track }, players: { [me.pid]: { name: cleanName(who.name), color: who.color, at: TIME, on: true } } }, sec: { pk: { [me.pid]: me.key }, in: { [me.pid]: room.stamp() } } } };
      if (full.open) patch[`open/${code}`] = { at: TIME, n: 1 };
      try { await store.update(ROOT, patch); room.attach(); return room; } catch (e) {
        if (!denied(e)) throw wrap(e);
        let taken = false; try { taken = !!(await store.get(`${ROOT}/rooms/${code}/pub/host`)); } catch { /* refused too: the rules are not there yet */ }
        if (!taken) throw new RoomError('backend');
      }
    }
    throw new RoomError('offline');
  }
  static async join(store: Store, me: Me, who: { name: string; color: string }, input: string) {
    const code = normalCode(input); if (!validCode(code)) throw new RoomError('not-found'); if (!nameAllowed(who.name)) throw new RoomError('name');
    const room = new Room(store, code, me); let pub: any; try { pub = await store.get(`${room.base}/pub`); } catch (e) { throw wrap(e); }
    if (!pub?.host) throw new RoomError('not-found');
    const others = Object.entries((pub.players || {}) as Record<string, RoomPlayer>).filter(([id, p]) => id !== me.pid && !p.left && p.on !== false); if (others.length >= (pub.cfg?.max || MAX)) throw new RoomError('full');
    const mine = pub.players?.[me.pid], player = { name: unique(cleanName(who.name), others.map(([, p]) => p.name)), color: spare(who.color, others.map(([, p]) => p.color)), at: mine?.at || TIME, on: true };
    const enter = (claim: boolean) => room.write({ [`pub/players/${me.pid}`]: player, ...(claim ? { [`sec/pk/${me.pid}`]: me.key } : {}) });
    try { if (mine) await enter(false); else await enter(true).catch((e) => { if (!denied(e)) throw e; return enter(false); }); } catch (e) { throw wrap(e); }
    room.attach(); return room;
  }
  /** Joins the fullest open room that is still lining up, or opens one. */
  static async quick(store: Store, me: Me, who: { name: string; color: string }, cfg: Partial<Cfg>) {
    let open: Record<string, { at: number; n: number }> = {}; try { open = (await store.get(`${ROOT}/open`)) || {}; } catch (e) { throw wrap(e); }
    const fresh = Object.entries(open).filter(([, o]) => store.now() - o.at < 26000 && o.n < FIELD).sort((a, b) => b[1].n - a[1].n || b[1].at - a[1].at);
    for (const [code] of fresh.slice(0, 4)) { try { return await Room.join(store, me, who, code); } catch (e) { if (e instanceof RoomError && ['name', 'backend'].includes(e.code)) throw e; } }
    return Room.create(store, me, who, { ...cfg, open: true, ai: true, max: FIELD });
  }
  private attach() {
    this.joined = true; const { store, base } = this, v = this.view, tell = () => this.onChange(v);
    const watch = (path: string, set: (x: any) => void) => this.stops.push(store.on(`${base}/pub/${path}`, (x) => { set(x); tell(); }, () => { v.connected = false; tell(); }));
    watch('host', (x) => { v.host = x; v.exists = !!x; }); watch('cfg', (x) => { v.cfg = x; }); watch('state', (x) => { v.state = x; }); watch('done', (x) => { v.done = x || {}; }); watch('players', (x) => { v.players = x || {}; });
    this.stops.push(store.onChild(`${base}/pub/live`, (pid, data) => { if (pid !== this.me.pid && typeof data === 'string') this.onLive(pid, data); }));
    this.stops.push(store.connected((on) => { v.connected = on; tell(); if (on && this.joined) { this.armDrop(); if (v.players[this.me.pid]?.on === false) void this.write({ [`pub/players/${this.me.pid}/on`]: true }).catch(() => {}); } }));
    this.timer = setInterval(() => this.tick(), 1000);
  }
  /** If this device vanishes, the server itself marks the player away, with a proof prepared now. */
  private armDrop() { const pid = this.me.pid; this.store.onDrop(this.base, { [`pub/players/${pid}/on`]: false, [`sec/bye/${pid}`]: this.stamp() }); }
  /** Players still here, in the order they arrived. */
  get present() { return Object.entries(this.view.players).filter(([, p]) => !p.left && p.on !== false).sort((a, b) => a[1].at - b[1].at || Number(b[0] === this.view.host) - Number(a[0] === this.view.host) || (a[0] < b[0] ? -1 : 1)); }
  private tick() {
    const v = this.view, s = v.state; if (!this.joined || !s || !v.cfg) return; const now = this.store.now(), here = this.present, host = v.host ? v.players[v.host] : null;
    // The next in line takes over a room whose host has gone.
    if (!this.isHost && (!host || host.left || host.on === false) && here[0]?.[0] === this.me.pid) { void this.write({ 'pub/host': this.me.pid }).catch(() => {}); return; }
    if (!this.isHost) return;
    if (v.cfg.open) {
      // Keep the door sign fresh while there is room and time to join.
      const lining = s.phase === 'lobby' && here.length < v.cfg.max; if (lining && now - this.listed > 8000) { this.listed = now; void this.list({ at: TIME, n: here.length }); } else if (!lining && this.listed) { this.listed = 0; void this.list(null); }
      if (s.phase === 'lobby' && s.at && now >= s.at) void this.start();
    }
    if (s.phase === 'race' && this.isOver(now)) void this.finishHeat();
  }
  private list(value: unknown) { return this.store.update(ROOT, { [`open/${this.code}`]: value, [`rooms/${this.code}/sec/in/${this.me.pid}`]: this.stamp() }).catch(() => {}); }
  private async run(job: () => Promise<unknown>) { if (this.busy) return; this.busy = true; try { await job(); } catch { /* the next tick tries again */ } finally { this.busy = false; } }
  /** A heat is over when everyone here has finished, half a minute after the first, or when time is simply up. */
  isOver(now: number) {
    const s = this.view.state; if (!s || s.phase !== 'race') return false; const racing = this.gridOf(s).filter((id) => { const p = this.view.players[id]; return p && !p.left && p.on !== false; }), done = racing.filter((id) => this.view.done[id]?.heat === s.heat), first = Math.min(...done.map((id) => this.view.done[id].time));
    if (now < s.at + 3000) return false; if (!racing.length) return true; const end = done.length === racing.length ? s.at + Math.max(...done.map((id) => this.view.done[id].time)) * 1000 : done.length ? s.at + first * 1000 + 30000 : s.at + 240000;
    return now > end + (this.view.cfg?.open ? RESULTS_TIME : FRIENDS_TIME);
  }
  gridOf(s: State) { return (s.grid || '').split(',').filter(Boolean); }
  start() {
    return this.run(async () => {
      const v = this.view, s = v.state; if (!this.isHost || !s || s.phase !== 'lobby' || !v.cfg) return; const wins = (id: string) => v.players[id]?.wins || 0;
      // Whoever has won most starts furthest back.
      const grid = this.present.slice(0, v.cfg.max).map(([id]) => id).sort((a, b) => wins(a) - wins(b));
      if (v.cfg.open) this.listed = 0, void this.list(null);
      await this.write({ 'pub/state': { phase: 'race', heat: s.heat, at: Math.round(this.store.now() + LOAD_TIME), seed: Math.floor(Math.random() * 1e6), grid: grid.join(','), track: v.cfg.track }, 'pub/done': null });
    });
  }
  private finishHeat() {
    return this.run(async () => {
      const v = this.view, s = v.state; if (!this.isHost || !s || s.phase !== 'race' || !v.cfg) return; const i = TRACKS.findIndex((t) => t.id === v.cfg!.track), next = v.cfg.open ? TRACKS[(i + 1) % TRACKS.length].id : v.cfg.track;
      const best = Object.entries(v.done).filter(([, d]) => d.heat === s.heat).sort((a, b) => a[1].time - b[1].time)[0], patch: Patch = { 'pub/state': { phase: 'lobby', heat: s.heat + 1, at: v.cfg.open ? Math.round(this.store.now() + LOBBY_WAIT) : 0, seed: s.seed, track: next } };
      if (next !== v.cfg.track) patch['pub/cfg/track'] = next; if (best && v.players[best[0]]) patch[`pub/players/${best[0]}/wins`] = (v.players[best[0]].wins || 0) + 1;
      await this.write(patch);
    });
  }
  /** Back to the lobby early, once results are in. */
  again() { return this.finishHeat(); }
  configure(patch: Partial<Cfg>) { if (!this.isHost) return Promise.resolve(); return this.write(Object.fromEntries(Object.entries(patch).map(([k, x]) => [`pub/cfg/${k}`, x]))).catch(() => {}); }
  remove(pid: string) { return this.write({ [`pub/players/${pid}/left`]: true }).catch(() => {}); }
  paint(color: string) { return this.write({ [`pub/players/${this.me.pid}/color`]: color }).catch(() => {}); }
  /** Ten times a second while racing. Skips a beat rather than queueing on a slow line. */
  send(data: string) { if (this.sending > 2) return; this.sending++; void this.write({ [`pub/live/${this.me.pid}`]: data }).catch(() => {}).finally(() => { this.sending--; }); }
  done(time: number) { const s = this.view.state; if (!s) return Promise.resolve(); return this.write({ [`pub/done/${this.me.pid}`]: { heat: s.heat, time: Math.round(time * 1000) / 1000 } }).catch(() => {}); }
  async leave() { if (!this.joined) return; this.joined = false; const last = this.isHost && this.present.length <= 1; if (this.listed && last) await this.list(null); await this.write({ [`pub/players/${this.me.pid}/left`]: true, [`pub/players/${this.me.pid}/on`]: false }).catch(() => {}); this.dispose(); }
  dispose() { this.joined = false; this.stops.splice(0).forEach((s) => s()); if (this.timer) clearInterval(this.timer); this.timer = null; }
}
