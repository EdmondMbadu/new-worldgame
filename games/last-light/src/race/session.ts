import type { Settings } from '../save';
import { initPhysics } from '../engine';
import { loadSurfaces } from '../surfaces';
import { loadStaff } from '../staff';
import { loadFlora } from '../flora';
import { loadFleet } from '../fleet';
import { clamp, random } from '../missions';
import { RaceEngine, type RaceInput, type Racer } from './race-engine';
import { actorOf, RaceScene, type Actor } from './race-scene';
import { DRIVERS, Rival, type Skill } from './rivals';
import { RaceControls } from './controls';
import { RaceSounds } from './sfx';
import { ghostAt, GhostRecorder, type Best, type Ghost } from './garage';
import type { Track } from './tracks';
import type { Room, State } from './net/room';
import { decode, encode, FLAG, Remote } from './net/remote';
import { Soundtrack } from '../audio';

export type Mode = 'rivals' | 'trial' | 'online';
export type Row = { id: string; name: string; color: string; place: number; you: boolean; time: number | null; gap: number; away: boolean; d01: number };
export type Hud = { stage: 'loading' | 'grid' | 'racing' | 'finished'; clock: number; speed: number; boost: number; boosting: boolean; drift: number; draft: boolean; air: boolean; place: number; of: number; rows: Row[]; d01: number; message: string; delta: number | null; time: number | null; paused: boolean; done: boolean; offline: boolean; reset: boolean };
export const loadRaceAssets = () => Promise.all([initPhysics(), loadSurfaces(), loadStaff(), loadFlora(), loadFleet()]);
const SEND_EVERY = 0.1, FIELD = 6;
type Options = { canvas: HTMLCanvasElement; settings: Settings; mode: Mode; track: Track; skill: Skill; name: string; color: string; id: string; best?: Best; room?: Room; state?: State; onHud: (h: Hud) => void; onFinish: (time: number, ghost: Ghost) => void; onPause: () => void; onError: (e: unknown) => void };

/** One heat, from the grid to the flag: physics, rivals, the network, sound and picture, in step. */
export class RaceSession {
  engine!: RaceEngine; scene!: RaceScene; controls!: RaceControls; hud: Hud = { stage: 'loading', clock: -9, speed: 0, boost: 0, boosting: false, drift: 0, draft: false, air: false, place: 1, of: 1, rows: [], d01: 0, message: '', delta: null, time: null, paused: false, done: false, offline: false, reset: false };
  private rivals: Rival[] = []; private remotes = new Map<string, Remote>(); private sounds = new RaceSounds(); private music: Soundtrack; private raf = 0; private last = 0; private stopped = false; private paused = false; private hudAt = 0; private sendAt = 0; private carry = 0; private recorder = new GhostRecorder(); private heard = new Map<string, string[]>(); private note = ''; private noteUntil = 0; private seen = 0; private reported = false; private frames = 0; private beat: ReturnType<typeof setInterval> | undefined;
  constructor(private o: Options) {
    this.music = new Soundtrack({ ...o.settings, voice: false }); this.music.setStory(null, false);
    if (o.room) o.room.onLive = (pid, data) => this.hear(pid, data);
  }
  get running() { return !!this.engine && !this.stopped; }
  async start() {
    const { o } = this; await loadRaceAssets(); if (this.stopped) return; await new Promise((r) => setTimeout(r, 30)); // let the loading picture paint
    const grid = o.room && o.state ? o.room.gridOf(o.state) : [], cfg = o.room?.view.cfg, humans = grid.length, bots = o.mode === 'rivals' ? FIELD - 1 : o.mode === 'online' && (cfg?.ai ?? true) ? Math.max(0, FIELD - humans) : 0;
    // Computer drivers line up in front; people start behind them, last winner last.
    const mySlot = o.mode === 'trial' ? 0 : o.mode === 'rivals' ? bots : bots + Math.max(0, grid.indexOf(o.id)); this.engine = new RaceEngine(o.track.mission, mySlot); if (this.stopped) return this.engine.dispose(); const e = this.engine, seed = o.state?.seed ?? Math.floor(Math.random() * 1e6), order = [...Array(DRIVERS.length).keys()], r = random(seed); order.sort((a, b) => a - b); for (let i = order.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [order[i], order[j]] = [order[j], order[i]]; }
    this.crew = Array.from({ length: bots }, (_, i) => ({ who: order[i % order.length], slot: i })); this.seed = seed;
    if (o.mode === 'online') {
      for (const pid of grid) if (pid !== o.id) { const p = o.room!.view.players[pid]; this.remotes.set(pid, new Remote(pid, p?.name || 'Driver', p?.color || '#888888', e.path, bots + grid.indexOf(pid))); }
      if (o.room!.isHost) this.driveBots(); else for (const b of this.crew) { const who = DRIVERS[b.who]; this.remotes.set(`ai-${b.slot}`, new Remote(`ai-${b.slot}`, who.name, who.color, e.path, b.slot)); }
    } else this.driveBots();
    e.clock = o.mode === 'online' ? (o.room!.store.now() - o.state!.at) / 1000 : -5.4; this.controls = new RaceControls(o.settings, o.onPause);
    this.scene = new RaceScene(o.canvas, e, o.settings, o.color, bots + humans); this.cast(1); await this.scene.prepare(); if (this.stopped) return; this.scene.render(0.016); if (o.mode !== 'online') e.clock = -5.4; else for (const [pid, list] of this.heard) list.forEach((d) => this.hear(pid, d));
    void this.music.unlock().then(() => this.sounds.attach(this.music.context)); this.last = performance.now(); this.raf = requestAnimationFrame(this.frame); addEventListener('visibilitychange', this.hidden); this.beat = setInterval(this.background, 500);
  }
  private crew: { who: number; slot: number }[] = []; private seed = 1;
  private driveBots() { const skill = this.o.mode === 'online' ? this.o.room!.view.cfg?.skill ?? 'normal' : this.o.skill; this.rivals = this.crew.map((b) => { const r = new Rival(this.engine.path, b.who, b.slot, skill, this.seed); r.id = `ai-${b.slot}`; const known = this.remotes.get(r.id); if (known) { r.d = known.d; r.offset = this.engine.path.locate(known.x, known.z).offset; r.speed = known.speed; r.finished = known.finished; this.remotes.delete(r.id); } return r; }); }
  /** Sound can only begin with a tap or a key. */
  wake() { void this.music.unlock().then(() => this.sounds.attach(this.music.context)); }
  private hidden = () => { if (document.hidden) { this.controls?.clear(); this.music.silence(); if (this.o.mode !== 'online' && this.engine?.stage !== 'finished' && !this.paused) this.o.onPause(); } this.last = performance.now(); };
  pause(on: boolean) { this.paused = on; this.controls?.clear(); if (this.controls) this.controls.enabled = !on; if (on) this.music.silence(); this.last = performance.now(); this.publish(); }
  private hear(pid: string, data: string) {
    if (!this.engine) { const l = this.heard.get(pid) ?? []; l.push(data); this.heard.set(pid, l.slice(-3)); return; }
    const [heat, ...trucks] = data.split('|'), now = this.o.room!.store.now(); if (parseInt(heat, 36) !== this.o.state?.heat) return; const start = this.o.state!.at;
    trucks.forEach((text, i) => { const s = decode(text); if (!s) return; const id = i ? `ai-${i - 1}` : pid, r = this.remotes.get(id); if (!r || (i && pid !== this.o.room!.view.host)) return; s.t += start; r.receive(s, now); if (s.flags & FLAG.finished && r.finished === null) r.finished = (s.t - start) / 1000; if (s.flags & FLAG.horn && !i) this.sounds.honk(true); });
  }
  private report() {
    const e = this.engine, o = this.o, start = o.state!.at, t = Math.max(0, o.room!.store.now() - start), v = e.body.linvel(), flags = (e.braking > 0.1 ? FLAG.brake : 0) | (e.boosting || e.surge > 0 ? FLAG.boost : 0) | (e.airborne ? FLAG.air : 0) | (this.controls.horn ? FLAG.horn : 0) | (e.finishTime !== null ? FLAG.finished : 0) | (Math.abs(e.slip) > 0.15 ? FLAG.slide : 0);
    // Positions are of the ground under the truck, so every screen can stand it on its own terrain.
    const mine = encode({ t, x: e.position.x, y: e.position.y - 0.83, z: e.position.z, yaw: e.heading, speed: Math.sign(e.speed || 1) * Math.hypot(v.x, v.z), steer: e.steering, flags, d: e.d });
    o.room!.send([o.state!.heat.toString(36), mine, ...this.rivals.map((r) => encode({ t, x: r.x, y: r.y, z: r.z, yaw: r.yaw, speed: r.speed, steer: r.steer, flags: (r.braking ? 1 : 0) | (r.boosting ? 2 : 0) | (r.air > 0.05 ? 4 : 0) | (r.finished !== null ? 16 : 0), d: r.d }))].join('|'));
  }
  /** Time this device missed (a slow load, a hidden tab): the computer drivers it runs for everyone drive on through it. */
  private catchUp(from: number, to: number) { const e = this.engine, me = { d: e.d, offset: e.offset, racing: true }; for (let t = Math.max(0, from, to - 40); t < to; t += 1 / 60) for (const r of this.rivals) r.step(1 / 60, t, me, this.rivals); }
  /** A hidden tab draws nothing, but if this device hosts the race its drivers keep going, once a second. */
  private background = () => { const e = this.engine, o = this.o; if (!document.hidden || o.mode !== 'online' || !o.room!.isHost || this.stopped || !e) return; const target = (o.room!.store.now() - o.state!.at) / 1000; if (target <= e.clock) return; this.catchUp(e.clock, target); e.clock = target; if (target > -4) this.report(); };
  private frame = (now: number) => {
    if (this.stopped) return; this.raf = requestAnimationFrame(this.frame); const raw = clamp((now - this.last) / 1000, 0, 1); this.last = Math.max(this.last, now); // a frame's stamp can be older than the moment loading ended
    if (document.hidden) return; if (this.paused && this.o.mode !== 'online') return;
    try { this.advance(raw, now); } catch (e) { this.stop(); this.o.onError(e); }
  };
  private advance(raw: number, now: number) {
    const e = this.engine, o = this.o, online = o.mode === 'online', dt = Math.min(raw, 0.1), input: RaceInput = this.controls.sample(dt);
    if (online) { const s = o.room!, target = (s.store.now() - o.state!.at) / 1000, off = target - (e.clock + this.carry); if (s.isHost && !this.rivals.length && this.crew.length) this.driveBots(); if (off > 0.25) this.catchUp(e.clock, target); e.clock += Math.abs(off) > 0.25 ? off : off * 0.05; for (const [id, r] of this.remotes) { r.update(s.store.now(), dt); const d = s.view.done[id]; if (d?.heat === o.state!.heat) r.finished = d.time; const p = s.view.players[id]; r.ghost = !!p && (p.left === true || p.on === false); } }
    // ---- fixed steps shared by the player and the computer drivers
    this.carry += dt; let n = 0; const me = { d: e.d, offset: e.offset, racing: e.stage === 'racing' };
    while (this.carry >= 1 / 60 - 1e-9 && n++ < 6) { this.carry = Math.max(0, this.carry - 1 / 60); me.d = e.d; me.offset = e.offset; e.racers = [...this.rivals, ...this.remotes.values()]; e.raceStep(1 / 60, input); for (const r of this.rivals) r.step(1 / 60, e.clock, me, this.rivals); if (e.stage === 'racing') this.recorder.add(e.clock, e.position.x, e.position.y - 0.83, e.position.z, e.heading); }
    if (n >= 6) this.carry = 0; const alpha = clamp(this.carry * 60, 0, 1); (e as unknown as { accumulator: number }).accumulator = this.carry;
    if (e.finishTime !== null && !this.reported) { this.reported = true; o.onFinish(e.finishTime, this.recorder.ghost); if (online) void o.room!.done(e.finishTime); this.controls.rumble(0.8, 400); }
    if (online && (this.sendAt += dt) >= SEND_EVERY && e.clock > -4) { this.sendAt %= SEND_EVERY; this.report(); }
    // ---- picture
    this.cast(alpha); if (o.mode === 'trial') this.scene.ghost = o.best && e.stage !== 'finished' ? ghostAt(o.best.ghost, Math.max(0, e.clock)) : null; this.scene.lookBack = this.controls.lookBack;
    this.scene.render(Math.min(raw, 0.06), raw); this.scene.world.recordFrame(raw, 0, 0); this.frames++;
    // ---- sound
    const active = !document.hidden && !this.paused; this.music.update(e, dt); this.sounds.honk(this.controls.horn); this.sounds.update(e, active && o.settings.sound, o.settings.volume * 1.1);
    for (const x of e.events) if (x.at > this.seen) { if (x.type === 'bump' || x.type === 'land') this.controls.rumble(clamp(x.value, 0.15, 1), 140); const say = { launch: 'Perfect launch', late: 'Too early — wait for the last light', spark: x.value > 2 ? 'Huge drift!' : 'Drift boost', land: x.value > 0.75 ? 'Big air!' : '', draft: 'Slipstream', reset: 'Back on the road', cell: '', boost: '', bump: '', finish: '' }[x.type]; if (say) { this.note = say; this.noteUntil = e.elapsed + 1.5; } } if (e.events.length) this.seen = Math.max(this.seen, e.events[e.events.length - 1].at);
    if (now - this.hudAt > 80) { this.hudAt = now; this.publish(); }
  }
  private cast(alpha: number) { const list: Actor[] = this.rivals.map((r) => actorOf(r, alpha)); for (const r of this.remotes.values()) if (!r.ghost || r.finished !== null) list.push(r.actor()); this.scene.actors = list; }
  private publish() {
    const e = this.engine, o = this.o; if (!e) return; const all: { r: Racer | null; d: number; t: number | null }[] = [{ r: null, d: e.d, t: e.finishTime }, ...[...this.rivals, ...this.remotes.values()].map((r) => ({ r: r as Racer, d: r.d, t: r.finished }))];
    all.sort((a, b) => (a.t !== null && b.t !== null ? a.t - b.t : a.t !== null ? -1 : b.t !== null ? 1 : b.d - a.d)); const lead = all[0], p = e.path;
    const rows = all.map(({ r, d, t }, i): Row => ({ id: r?.id ?? 'you', name: r?.name ?? o.name, color: r?.color ?? o.color, place: i + 1, you: !r, time: t, gap: t !== null && lead.t !== null ? t - lead.t : Math.max(0, lead.d - d) / Math.max(12, e.speed || 25), away: !!r?.ghost && t === null, d01: clamp((d - p.start) / p.total, 0, 1) })), mine = rows.find((r) => r.you)!;
    let delta: number | null = null; if (o.mode === 'trial' && o.best && e.stage === 'racing' && e.clock > 1) { const g = o.best.ghost, k = g.data.length / 4; let best = 1e9, at = 0; const from = Math.max(0, Math.floor(e.clock / g.step) - 120), to = Math.min(k, from + 260); for (let i = from; i < to; i += 2) { const q = (g.data[i * 4] / 100 - e.position.x) ** 2 + (g.data[i * 4 + 2] / 100 - e.position.z) ** 2; if (q < best) { best = q; at = i; } } if (best < 900) delta = e.clock - at * g.step; }
    this.hud = { stage: e.stage, clock: e.clock, speed: Math.abs(e.speed) * 3.6, boost: e.boost, boosting: e.boosting || e.surge > 0, drift: e.driftTime, draft: e.drafting > 0.35, air: e.airborne, place: mine.place, of: rows.length, rows, d01: mine.d01, message: e.elapsed < this.noteUntil ? this.note : '', delta, time: e.finishTime, paused: this.paused, done: rows.every((r) => r.time !== null || r.away || r.id.startsWith('ai-')), offline: o.mode === 'online' && !o.room!.view.connected, reset: false }; o.onHud(this.hud);
  }
  /** Lights in the yard: how far each racer has come, for the map. */
  get path() { return this.engine?.path; }
  stop() { this.stopped = true; cancelAnimationFrame(this.raf); }
  dispose() { this.stop(); removeEventListener('visibilitychange', this.hidden); clearInterval(this.beat); if (this.o.room) this.o.room.onLive = () => {}; this.controls?.dispose(); this.sounds.dispose(); this.music.dispose(); this.scene?.dispose(); this.engine?.dispose(); }
}
