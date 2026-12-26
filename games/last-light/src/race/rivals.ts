import { clamp } from '../missions';
import type { RacePath } from './path';
import type { Racer } from './race-engine';

export type Skill = 'easy' | 'normal' | 'hard';
const SKILL: Record<Skill, { pace: number; spread: number; chase: number; hold: number }> = {
  easy: { pace: 0.80, spread: 0.05, chase: 0.05, hold: 0.10 },
  normal: { pace: 0.905, spread: 0.045, chase: 0.07, hold: 0.07 },
  hard: { pace: 0.985, spread: 0.03, chase: 0.05, hold: 0.03 },
};
export const DRIVERS = [
  { name: 'Mina', color: '#c8402c' }, { name: 'Jo', color: '#2f6f8f' }, { name: 'Bisimwa', color: '#d9a221' }, { name: 'Espérance', color: '#3f7a4f' },
  { name: 'Kabongo', color: '#8a8f94' }, { name: 'Tshala', color: '#7d3f73' }, { name: 'Makasi', color: '#d8d2c2' },
];
/** A driver who knows the road: holds the racing line, brakes for corners, looks for a way past. */
export class Rival implements Racer {
  id: string; name: string; color: string;
  x = 0; y = 0; z = 0; vx = 0; vz = 0; yaw = 0; speed = 0; d: number; finished: number | null = null;
  offset: number; pitch = 0; roll = 0; lean = 0; spin = 0; steer = 0; braking = false; boosting = 0; air = 0; slide = 0; previous = { x: 0, y: 0, z: 0, yaw: 0, pitch: 0, roll: 0 };
  private vy = 0; private side = 0; private lane = 0; private laneUntil = 0; private wobble: number; private rate: number; private nextBoost: number; private reaction: number; private seed: number; private stun = 0; private rank = 0;
  constructor(private path: RacePath, index: number, slot: number, private skill: Skill, seed: number) {
    const who = DRIVERS[index % DRIVERS.length]; this.id = `ai-${index}`; this.name = who.name; this.color = who.color;
    this.seed = seed * 131 + index * 977; const r = this.random();
    const g = path.grid(slot); this.d = g.d; this.offset = g.offset; this.wobble = this.random() * 9; this.rate = SKILL[skill].pace * (1 + (r - 0.5) * 2 * SKILL[skill].spread); this.nextBoost = 4 + this.random() * 9; this.reaction = 0.08 + this.random() * 0.35;
    this.settle(); this.previous = { x: this.x, y: this.y, z: this.z, yaw: this.yaw, pitch: this.pitch, roll: 0 };
  }
  private random() { this.seed = (this.seed * 48271 + 11) % 2147483647; return this.seed / 2147483647; }
  /** Bumped: slides away and has to gather it up. */
  push = (x: number, z: number) => { const c = Math.cos(this.yaw), s = Math.sin(this.yaw); this.side = clamp(this.side + (x * c - z * s) * 0.9, -9, 9); this.speed = Math.max(3, this.speed + clamp(x * s + z * c, -4, 4) * 0.8); this.stun = Math.max(this.stun, 0.35); };
  private settle() { const p = this.path.pose(this.d, this.offset); this.x = p.x; this.z = p.z; this.yaw = p.yaw; this.y = p.y; }
  step(dt: number, clock: number, player: { d: number; offset: number; racing: boolean }, others: Rival[]) {
    Object.assign(this.previous, { x: this.x, y: this.y, z: this.z, yaw: this.yaw, pitch: this.pitch, roll: this.roll });
    const path = this.path, skill = SKILL[this.skill]; this.stun = Math.max(0, this.stun - dt); this.boosting = Math.max(0, this.boosting - dt);
    let want = 0;
    if (clock > this.reaction && this.finished === null) {
      const gap = player.d - this.d, tie = player.racing ? clamp(gap / 90, -1, 1) : 0, t = clock * 0.4 + this.wobble;
      // The field stays together: those behind find a little more, those far ahead relax a little.
      want = path.read('pace', this.d + this.speed * 0.25) * this.rate * (1 + (tie > 0 ? tie * skill.chase : tie * skill.hold)) * (1 + 0.018 * Math.sin(t * 1.7));
      if (clock > this.nextBoost && path.read('pace', this.d + 45) > 34) { this.boosting = 1.4 + this.random(); this.nextBoost = clock + 9 + this.random() * 10; }
      if (this.boosting) want += 6.5;
    } else if (this.finished !== null) want = clamp((path.finish + 47 - this.rank * 7.5 - this.d) * 0.8, 0, 20);
    const accel = this.boosting ? 15 : 11.5; this.braking = want < this.speed - 1.5;
    this.speed += clamp(want - this.speed, -22 * dt, accel * dt * clamp(1.25 - this.speed / 52, 0.25, 1)) * (this.stun ? 0.35 : 1);
    // ---- choose a lane
    const width = path.read('width', this.d) - 1.5, ideal = path.read('line', this.d + 6 + this.speed * 0.35); let aim = ideal * 0.88 + Math.sin(clock * 0.31 + this.wobble) * 0.5;
    if (clock > this.laneUntil) { this.lane = 0; for (const o of [...others, { ...player, speed: 0, d: player.d, offset: player.offset } as unknown as Rival]) { if (o === this) continue; const ahead = o.d - this.d; if (ahead > 1 && ahead < 5 + this.speed * 0.55 && Math.abs(o.offset - this.offset) < 2.4) { const left = width - o.offset, right = o.offset + width; this.lane = left > right ? o.offset + 2.9 : o.offset - 2.9; this.laneUntil = clock + 1.1; break; } } }
    if (this.lane) aim = aim * 0.25 + this.lane * 0.75; if (clock < 2.4) aim = this.offset + (aim - this.offset) * clamp((clock - 0.9) / 1.5, 0, 1);
    for (const o of others) if (o !== this) { const ahead = o.d - this.d, beside = o.offset - this.offset; if (Math.abs(ahead) < 5.2 && Math.abs(beside) < 2.25) { aim -= Math.sign(beside || (this.id < o.id ? 1 : -1)) * 1.6; if (ahead > 0 && ahead < 5 && Math.abs(beside) < 1.7) this.speed = Math.min(this.speed, Math.max(2, o.speed - 0.4)); } }
    aim = clamp(aim, -width, width);
    const rate = clamp((aim - this.offset) * 1.7, -5.2, 5.2) * clamp(this.speed / 12, 0, 1); this.side += (rate - this.side) * (1 - Math.exp(-dt * (this.stun ? 1.6 : 4)));
    this.offset = clamp(this.offset + this.side * dt, -width - 2.5, width + 2.5); this.d += this.speed * dt;
    // ---- stand on the ground, or leave it
    const p = path.pose(this.d, this.offset), s = Math.sin(p.yaw), c = Math.cos(p.yaw); const ox = this.x, oz = this.z; this.x = p.x; this.z = p.z; this.vx = (this.x - ox) / dt; this.vz = (this.z - oz) / dt;
    const front = path.ground(p.x + s * 1.5, p.z + c * 1.5), rear = path.ground(p.x - s * 1.5, p.z - c * 1.5), ground = Math.max(p.y, (front + rear) / 2), rise = (ground - this.lastGround) / dt; this.lastGround = ground;
    if (this.air > 0 || ground < this.y - 0.10 - this.speed * 0.0022) { if (!this.air) this.vy = clamp(this.lastRise, -2, 9); this.air += dt; this.vy -= 19.3 * dt; this.y += this.vy * dt; if (this.y <= ground) { this.y = ground; this.air = 0; } } else { this.y = ground; this.lastRise += (rise - this.lastRise) * 0.4; }
    const left = path.ground(p.x + c * 0.9, p.z - s * 0.9), right = path.ground(p.x - c * 0.9, p.z + s * 0.9), k = 1 - Math.exp(-dt * (this.air ? 1.2 : 12));
    this.pitch += (-Math.atan2(front - rear, 3) - this.pitch) * k; this.roll += (clamp(Math.atan2(left - right, 1.8), -0.4, 0.4) - this.roll) * k;
    const bend = path.pose(this.d + 8 + this.speed * 0.3, 0).yaw - p.yaw, turn = Math.atan2(Math.sin(bend), Math.cos(bend)); this.slide += (clamp(turn * this.speed * 0.021, -0.30, 0.30) - this.slide) * (1 - Math.exp(-dt * 4));
    const drift = Math.atan2(this.side, Math.max(6, this.speed)); this.yaw = p.yaw + drift * 0.8 + this.slide; this.steer = clamp(turn * 0.8 - this.slide * 0.9 + drift, -0.45, 0.45); this.lean += (clamp(turn * this.speed * 0.006, -0.07, 0.07) - this.lean) * (1 - Math.exp(-dt * 5)); this.spin += (this.speed * dt) / 0.43;
    if (this.finished === null && this.d >= path.finish) { this.finished = clock; this.rank = others.filter((o) => o !== this && o.finished !== null).length; this.lane = this.rank % 2 ? 2.7 : -2.7; this.laneUntil = Infinity; }
  }
  private lastGround = 0; private lastRise = 0;
}
