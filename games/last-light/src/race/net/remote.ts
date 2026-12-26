import { clamp } from '../../missions';
import type { Racer } from '../race-engine';
import type { Actor } from '../race-scene';
import type { RacePath } from '../path';

export type Sample = { t: number; x: number; y: number; z: number; yaw: number; speed: number; steer: number; flags: number; d: number };
const turn = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
export const FLAG = { brake: 1, boost: 2, air: 4, horn: 8, finished: 16, slide: 32 };
/** One truck in about forty characters: centimetres and milliradians are plenty. */
export const encode = (s: Sample) => [Math.round(s.t), Math.round(s.x * 100), Math.round(s.y * 100), Math.round(s.z * 100), Math.round(s.yaw * 1000), Math.round(s.speed * 10), Math.round(s.steer * 100), s.flags, Math.round(s.d * 10)].map((n) => n.toString(36)).join(' ');
export function decode(text: string): Sample | null {
  const n = text.split(' ').map((x) => parseInt(x, 36)); if (n.length !== 9 || n.some((x) => !Number.isFinite(x))) return null;
  return { t: n[0], x: n[1] / 100, y: n[2] / 100, z: n[3] / 100, yaw: n[4] / 1000, speed: clamp(n[5] / 10, -20, 60), steer: clamp(n[6] / 100, -1, 1), flags: n[7], d: n[8] / 10 };
}
/**
 * A truck driven somewhere else. Its reports arrive late and unevenly, so it is
 * drawn a beat in the past, along a smooth curve through what is known, and
 * carried forward on its last heading when the line goes quiet.
 */
export class Remote implements Racer {
  x = 0; y = 0; z = 0; vx = 0; vz = 0; yaw = 0; speed = 0; d = 0; finished: number | null = null; ghost = false;
  pitch = 0; roll = 0; lean = 0; steer = 0; spin = 0; slide = 0; flags = 0; quiet = 0; private buffer: Sample[] = []; private delay = 170; private spread = 40; private started = false; private lastArrival = 0;
  constructor(public id: string, public name: string, public color: string, private path: RacePath, slot: number) { const g = path.grid(slot), p = path.pose(g.d, g.offset); this.x = p.x; this.y = p.y; this.z = p.z; this.yaw = p.yaw; this.d = g.d; }
  receive(s: Sample, now: number) {
    const last = this.buffer[this.buffer.length - 1]; if (last && s.t <= last.t) return; if (!Number.isFinite(s.x + s.z)) return;
    // Lateness of this line, and how much it varies, set how far behind to draw it.
    const late = clamp(now - s.t, 0, 1500); this.spread += (Math.abs(late - this.delay + 110) - this.spread) * 0.1; const want = clamp(late + 105 + Math.min(120, this.spread), 130, 900); this.delay += (want - this.delay) * (this.started ? (want > this.delay ? 0.2 : 0.03) : 1); this.started = true; this.lastArrival = now;
    this.buffer.push(s); if (this.buffer.length > 24) this.buffer.shift();
  }
  update(now: number, dt: number) {
    const b = this.buffer; this.quiet = this.started ? now - this.lastArrival : 0; if (!b.length) return; const t = now - this.delay; while (b.length > 2 && b[1].t <= t) b.shift();
    const a = b[0], c = b[1], old = { x: this.x, z: this.z }; let x: number, y: number, z: number, yaw: number, speed: number, s = a;
    if (!c || t <= a.t) { const lead = clamp((t - a.t) / 1000, 0, 0.45); x = a.x + Math.sin(a.yaw) * a.speed * lead; z = a.z + Math.cos(a.yaw) * a.speed * lead; y = a.y; yaw = a.yaw; speed = a.speed * (lead > 0.44 ? 0 : 1); this.d = a.d + a.speed * lead; }
    else {
      const span = (c.t - a.t) / 1000, u = clamp((t - a.t) / (c.t - a.t), 0, 1.35), k = Math.min(1, u), k2 = k * k, k3 = k2 * k, h1 = 2 * k3 - 3 * k2 + 1, h2 = k3 - 2 * k2 + k, h3 = -2 * k3 + 3 * k2, h4 = k3 - k2;
      const far = Math.hypot(c.x - a.x, c.z - a.z) > 14 + Math.max(a.speed, c.speed) * span * 2; // put back on the road: jump, do not fly
      x = far ? c.x : a.x * h1 + Math.sin(a.yaw) * a.speed * span * h2 + c.x * h3 + Math.sin(c.yaw) * c.speed * span * h4; z = far ? c.z : a.z * h1 + Math.cos(a.yaw) * a.speed * span * h2 + c.z * h3 + Math.cos(c.yaw) * c.speed * span * h4;
      if (u > 1) { x += Math.sin(c.yaw) * c.speed * span * (u - 1); z += Math.cos(c.yaw) * c.speed * span * (u - 1); }
      y = a.y + (c.y - a.y) * k; yaw = a.yaw + turn(c.yaw - a.yaw) * k; speed = a.speed + (c.speed - a.speed) * k; this.d = a.d + (c.d - a.d) * u; s = k > 0.5 ? c : a;
    }
    this.x = x; this.z = z; this.yaw = yaw; this.speed = speed; this.flags = s.flags; const ground = this.path.ground(x, z), flying = !!(s.flags & FLAG.air); this.y = flying ? Math.max(ground, y) : ground;
    if (dt > 0) { this.vx = clamp((x - old.x) / dt, -55, 55); this.vz = clamp((z - old.z) / dt, -55, 55); }
    const sn = Math.sin(yaw), cs = Math.cos(yaw), k = 1 - Math.exp(-dt * (flying ? 2 : 12)); if (!flying) { this.pitch += (-Math.atan2(this.path.ground(x + sn * 1.5, z + cs * 1.5) - this.path.ground(x - sn * 1.5, z - cs * 1.5), 3) - this.pitch) * k; this.roll += (clamp(Math.atan2(this.path.ground(x + cs * 0.9, z - sn * 0.9) - this.path.ground(x - cs * 0.9, z + sn * 0.9), 1.8), -0.4, 0.4) - this.roll) * k; }
    this.steer += (s.steer - this.steer) * (1 - Math.exp(-dt * 12)); this.slide = s.flags & FLAG.slide ? 0.35 : 0; this.lean += (clamp(-this.steer * speed * 0.004, -0.07, 0.07) * -1 - this.lean) * (1 - Math.exp(-dt * 5)); this.spin += (speed * dt) / 0.43;
  }
  actor(): Actor { return { racer: this, x: this.x, y: this.y, z: this.z, yaw: this.yaw, pitch: this.pitch, roll: this.roll, lean: this.lean, spin: this.spin, steer: this.steer, braking: !!(this.flags & FLAG.brake), boosting: !!(this.flags & FLAG.boost), slide: this.slide, air: !!(this.flags & FLAG.air) }; }
}
