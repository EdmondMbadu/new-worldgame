import { heightAt, roadX, routeX, type Mission } from '../missions';
import { deckWidth, ridgeAt, toRoute, toWorld } from '../routes';
import { finishZ, START_Z } from './tracks';

export type Pose = { x: number; y: number; z: number; yaw: number };
const STEP = 2, FIRST = -56, GRIP = 15.5, BRAKING = 13, DRIVE = 7.5;
/**
 * The road as racers see it: evenly numbered in metres driven, with the line a
 * quick driver takes and how fast it can be driven. Rivals follow it, the
 * minimap draws it and positions are ranked along it.
 */
export class RacePath {
  readonly count: number;
  x: Float32Array; z: Float32Array; nx: Float32Array; nz: Float32Array; yaw: Float32Array; width: Float32Array; at: Float32Array; line: Float32Array; pace: Float32Array;
  start: number; finish: number; total: number;
  constructor(public mission: Mission) {
    const m = mission, n = (this.count = Math.floor((m.length + 60 - FIRST) / STEP));
    const make = () => new Float32Array(n);
    this.x = make(); this.z = make(); this.nx = make(); this.nz = make(); this.yaw = make(); this.width = make(); this.at = make(); this.line = make(); this.pace = make();
    for (let i = 0; i < n; i++) {
      const s = FIRST + i * STEP, p = toWorld(m, roadX(m, s), s);
      this.x[i] = p.x; this.z[i] = p.z; this.width[i] = deckWidth(m, s);
      this.at[i] = i ? this.at[i - 1] + Math.hypot(p.x - this.x[i - 1], p.z - this.z[i - 1]) : 0;
    }
    for (let i = 0; i < n; i++) {
      const a = Math.max(0, i - 1), b = Math.min(n - 1, i + 1), dx = this.x[b] - this.x[a], dz = this.z[b] - this.z[a], l = Math.hypot(dx, dz) || 1;
      this.yaw[i] = Math.atan2(dx, dz); this.nx[i] = dz / l; this.nz[i] = -dx / l; // points to the driver's left
    }
    // Relax the line toward the straightest path the road allows: wide in, clip the inside, run out wide.
    for (let pass = 0; pass < 420; pass++) for (let i = 2; i < n - 2; i++) {
      const px = (k: number) => this.x[k] + this.nx[k] * this.line[k], pz = (k: number) => this.z[k] + this.nz[k] * this.line[k];
      const mx = (px(i - 2) + px(i + 2)) / 2 - px(i), mz = (pz(i - 2) + pz(i + 2)) / 2 - pz(i), room = Math.max(0.5, this.width[i] - 2.2);
      this.line[i] = Math.max(-room, Math.min(room, this.line[i] + (mx * this.nx[i] + mz * this.nz[i]) * 0.55));
    }
    const px = (k: number) => this.x[k] + this.nx[k] * this.line[k], pz = (k: number) => this.z[k] + this.nz[k] * this.line[k];
    for (let i = 0; i < n; i++) {
      const a = Math.max(0, i - 4), b = Math.min(n - 1, i + 4), k = Math.min(b, Math.max(a, i));
      const h1 = Math.atan2(px(k) - px(a), pz(k) - pz(a)), h2 = Math.atan2(px(b) - px(k), pz(b) - pz(k)), arc = (this.at[b] - this.at[a]) / 2 || 1;
      const bend = Math.abs(Math.atan2(Math.sin(h2 - h1), Math.cos(h2 - h1))) / arc;
      this.pace[i] = i <= 4 || i >= n - 5 ? 40 : Math.min(41, Math.sqrt((GRIP * (1 - m.rain * 0.25)) / Math.max(bend, 1e-4)));
    }
    for (let i = n - 2; i >= 0; i--) this.pace[i] = Math.min(this.pace[i], Math.sqrt(this.pace[i + 1] ** 2 + 2 * BRAKING * (this.at[i + 1] - this.at[i])));
    for (let i = 1; i < n; i++) this.pace[i] = Math.min(this.pace[i], Math.sqrt(this.pace[i - 1] ** 2 + 2 * DRIVE * (this.at[i] - this.at[i - 1])));
    let open = -1; for (let i = 0; i < n; i++) { const on = ridgeAt(m, FIRST + i * STEP) > 0.1; if (on && open < 0) open = this.at[i]; else if (!on && open >= 0) { const last = this.railSpans[this.railSpans.length - 1], a = open - 24, b = this.at[i] + 70; if (last && a < last[1]) last[1] = b; else this.railSpans.push([a, b]); open = -1; } }
    this.start = this.metres(START_Z); this.finish = this.metres(finishZ(m)); this.total = this.finish - this.start;
  }
  /** Station (route coordinate) → metres along the road, and back. */
  metres(station: number) { return this.sample(this.at, (station - FIRST) / STEP); }
  private sample(a: Float32Array, f: number) { const i = Math.max(0, Math.min(this.count - 2, Math.floor(f))), t = Math.max(0, Math.min(1, f - i)); return a[i] + (a[i + 1] - a[i]) * t; }
  /** Fractional index at a distance in metres. */
  index(d: number) { let lo = 0, hi = this.count - 2; while (lo < hi) { const mid = (lo + hi + 1) >> 1; if (this.at[mid] <= d) lo = mid; else hi = mid - 1; } return lo + Math.max(0, Math.min(1, (d - this.at[lo]) / Math.max(0.01, this.at[lo + 1] - this.at[lo]))); }
  /** Where the drop side has a steel rail: every hairpin, and a run-off beyond each end of it. */
  railed(d: number) { return this.railSpans.some(([a, b]) => d > a && d < b); }
  readonly railSpans: [number, number][] = [];
  station(d: number) { return FIRST + this.index(d) * STEP; }
  read(what: 'line' | 'pace' | 'width', d: number) { return this.sample(this[what], this.index(d)); }
  pose(d: number, offset: number): Pose {
    const f = this.index(d), i = Math.min(this.count - 2, Math.floor(f)), t = f - i;
    const x = this.x[i] + (this.x[i + 1] - this.x[i]) * t + (this.nx[i] + (this.nx[i + 1] - this.nx[i]) * t) * offset, z = this.z[i] + (this.z[i + 1] - this.z[i]) * t + (this.nz[i] + (this.nz[i + 1] - this.nz[i]) * t) * offset;
    let turn = this.yaw[i + 1] - this.yaw[i]; turn = Math.atan2(Math.sin(turn), Math.cos(turn));
    return { x, y: this.ground(x, z), z, yaw: this.yaw[i] + turn * t };
  }
  ground(x: number, z: number) { const r = toRoute(this.mission, x, z); return heightAt(this.mission, r.x, r.z); }
  /** Where a world position lies: metres along, and metres left of the centre line. */
  locate(x: number, z: number) {
    // Route coordinates pick the right leg of a hairpin; the nearest point on it gives true distances.
    const r = toRoute(this.mission, x, z); let i = Math.max(1, Math.min(this.count - 2, Math.round((r.z - FIRST) / STEP))), best = (x - this.x[i]) ** 2 + (z - this.z[i]) ** 2;
    for (const step of [1, -1]) for (let k = i + step, n = 0; n < 24 && k > 0 && k < this.count - 1; k += step, n++) { const q = (x - this.x[k]) ** 2 + (z - this.z[k]) ** 2; if (q < best) { best = q; i = k; } else if (n > 5) break; }
    const dx = x - this.x[i], dz = z - this.z[i], offset = dx * this.nx[i] + dz * this.nz[i], along = dx * this.nz[i] * -1 + dz * this.nx[i];
    return { d: this.at[i] + along, offset, station: r.z };
  }
  grid(slot: number) { const row = Math.floor(slot / 2); return { d: this.start - 5 - row * 7.5 - (slot % 2) * 3.2, offset: slot % 2 ? -2.5 : 2.5 }; }
  /** Glowing cells to collect: arcs along the racing line, and a rich run on the ridge track. */
  cells() {
    const m = this.mission, list: { x: number; y: number; z: number; d: number }[] = [], [a, b] = m.fork;
    for (let d = this.start + 130, k = 0; d < this.finish - 60; d += 118, k++) {
      const s = this.station(d); if (s > a - 30 && s < b + 10) continue;
      for (let i = 0; i < 3; i++) { const e = d + i * 8, line = this.read('line', e), side = k % 2 ? 1 : -1, p = this.pose(e, Math.max(-4.4, Math.min(4.4, line * 0.7 + side * 1.6))); list.push({ x: p.x, y: p.y + 0.9, z: p.z, d: e }); }
    }
    for (let i = 0; i < 9; i++) { const s = a + (b - a) * (0.22 + (i / 8) * 0.56), x = routeX(m, s, true), w = toWorld(m, x, s); list.push({ x: w.x, y: heightAt(m, x, s) + 0.9, z: w.z, d: this.metres(s) }); }
    return list;
  }
}
