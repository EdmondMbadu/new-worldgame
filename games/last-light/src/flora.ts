import * as T from 'three';
import type { PlantKind } from './scenery-layout';
import { atmosphereUniforms } from './atmosphere';

/**
 * Trees and undergrowth. Trunks and branches are real geometry with bark; the
 * crowns are leaf cards cut from one photographic-quality atlas. Every plant
 * has three forms: the full tree near the road, a lighter one further out, and
 * a flat, relit picture of itself (an impostor) beyond that. The impostors are
 * drawn from the same tree when a drive loads, so nothing changes on the way in.
 */
export type FloraKind = PlantKind | 'bush' | 'fern' | 'reed';
export const FLORA: FloraKind[] = ['acacia', 'baobab', 'palm', 'banana', 'euphorbia', 'broadleaf', 'oilpalm', 'canopy', 'mango', 'bush', 'fern', 'reed'];
type Tile = [x: number, y: number, w: number, h: number];
const TILE = {
  mango: [0, 0, 0.25, 0.5], broad: [0.25, 0, 0.25, 0.5], acacia: [0.5, 0, 0.25, 0.5], ash: [0.75, 0, 0.25, 0.5],
  palm: [0, 0.5, 0.5, 0.25], banana: [0, 0.75, 0.5, 0.25], fern: [0.5, 0.5, 0.25, 0.5], reed: [0.75, 0.5, 0.25, 0.5],
} satisfies Record<string, Tile>;

const v = (x = 0, y = 0, z = 0) => new T.Vector3(x, y, z);
const UP = v(0, 1, 0);
function mulberry(seed: number) {
  return () => {
    seed |= 0; seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

class Plant {
  p: number[] = []; n: number[] = []; uv: number[] = []; c: number[] = []; f: number[] = []; i: number[] = [];
  constructor(public r: () => number) {}
  get count() { return this.p.length / 3; }
  /** flora: x = 1 for leaves, y = how freely it moves in the wind, z = occlusion, w = flutter phase. */
  vert(p: T.Vector3, n: T.Vector3, u: number, w: number, tint: T.Color, leaf: number, flex: number, ao: number, phase = 0) {
    this.p.push(p.x, p.y, p.z); this.n.push(n.x, n.y, n.z); this.uv.push(u, w); this.c.push(tint.r, tint.g, tint.b); this.f.push(leaf, flex, ao, phase);
  }
  /** A tapered, bark-covered limb along a curve. */
  limb(points: T.Vector3[], r0: number, r1: number, sides: number, segs: number, bark: T.Color, flex0 = 0, flex1 = 0.1, flare = 0, rings = 0) {
    const curve = new T.CatmullRomCurve3(points), length = curve.getLength(), start = this.count;
    const x = v(), y = v(), q = v(), n = v(), t = v();
    const repeat = Math.max(1, Math.round((r0 * 6.28) / 0.9));
    x.set(1, 0, 0);
    for (let j = 0; j <= segs; j++) {
      const u = j / segs, c = curve.getPointAt(u);
      curve.getTangentAt(u, t);
      x.addScaledVector(t, -x.dot(t)).normalize(); y.crossVectors(t, x);
      let radius = r0 + (r1 - r0) * u;
      if (flare) radius *= 1 + flare * Math.exp(-u * length * 1.5);
      if (rings) radius *= 1 + 0.05 * Math.sin(u * length * rings);
      for (let i = 0; i <= sides; i++) {
        const a = (i / sides) * Math.PI * 2;
        const buttress = flare > 0.5 ? 1 + 0.16 * Math.sin(a * 5) * Math.exp(-u * length * 1.2) : 1;
        n.copy(x).multiplyScalar(Math.cos(a)).addScaledVector(y, Math.sin(a));
        q.copy(c).addScaledVector(n, radius * buttress);
        this.vert(q, n, (i / sides) * repeat, (u * length) / 1.1, bark, 0, flex0 + (flex1 - flex0) * u, 0.6 + 0.4 * Math.min(1, u * 1.6));
      }
    }
    for (let j = 0; j < segs; j++) for (let i = 0; i < sides; i++) {
      const a = start + j * (sides + 1) + i, b = a + sides + 1;
      this.i.push(a, b, a + 1, a + 1, b, b + 1);
    }
  }
  /** One leaf cluster: a slightly cupped card. `heart` is the middle of the crown, for soft round shading. */
  card(c: T.Vector3, facing: T.Vector3, roll: number, w: number, h: number, tile: Tile, tint: T.Color, heart: T.Vector3, ao: number, flex: number, lift = 0.5) {
    const x = v(), y = v(), z = facing.clone().normalize();
    x.crossVectors(Math.abs(z.y) > 0.95 ? v(1, 0, 0) : UP, z).normalize(); y.crossVectors(z, x);
    const cr = Math.cos(roll), sr = Math.sin(roll);
    const rx = x.clone().multiplyScalar(cr).addScaledVector(y, sr), ry = y.clone().multiplyScalar(cr).addScaledVector(x, -sr);
    const base = this.count, phase = this.r();
    const flip = this.r() > 0.5;
    for (const [i, j] of [[-1, 1], [0, 1.0], [1, 1], [-1, -1], [0, -1.0], [1, -1]]) {
      const p = c.clone().addScaledVector(rx, (i * w) / 2).addScaledVector(ry, (j * h) / 2).addScaledVector(z, i === 0 ? w * 0.13 : -w * 0.05);
      const n = p.clone().sub(heart).normalize().addScaledVector(UP, lift).addScaledVector(z, 0.75).normalize();
      const u = ((flip ? -i : i) + 1) / 2;
      this.vert(p, n, tile[0] + u * tile[2], tile[1] + ((1 - j) / 2) * tile[3], tint, 1, flex, ao, phase);
    }
    this.i.push(base, base + 3, base + 1, base + 1, base + 3, base + 4, base + 1, base + 4, base + 2, base + 2, base + 4, base + 5);
  }
  /** Leaf clusters over an ellipsoid: dense outside, darker underneath and within. */
  cloud(c: T.Vector3, rx: number, ry: number, rz: number, count: number, size: number, tile: Tile, tint: T.Color, heart: T.Vector3, flat = 0, flex = 0.35) {
    const shade = new T.Color();
    for (let k = 0; k < count; k++) {
      const a = k * 2.39996 + this.r() * 0.9, y = 1 - (2 * (k + 0.5)) / count, ring = Math.sqrt(1 - y * y);
      const depth = 0.62 + 0.38 * Math.sqrt(this.r());
      const d = v(Math.cos(a) * ring, y, Math.sin(a) * ring);
      const p = v(c.x + d.x * rx * depth, c.y + d.y * ry * depth, c.z + d.z * rz * depth);
      const out = d.clone().add(v((this.r() - 0.5) * 1.3, (this.r() - 0.35) * 1.2 + flat, (this.r() - 0.5) * 1.3));
      if (flat) out.y = Math.abs(out.y) + flat;
      const s = size * (0.78 + this.r() * 0.45);
      const ao = Math.min(1, 0.2 + 0.42 * (y * 0.5 + 0.5) + 0.46 * (depth - 0.5) * 2);
      shade.copy(tint).multiplyScalar(0.68 + this.r() * 0.5);
      this.card(p, out, this.r() * 6.283, s, s, tile, shade, heart, ao, flex);
    }
  }
  /** A palm or banana leaf: a strip that rises, arches and hangs, folded along its midrib. */
  frond(root: T.Vector3, yaw: number, pitch: number, length: number, width: number, droop: number, tile: Tile, tint: T.Color, segs: number, fold: number, ao: number) {
    const dir = v(Math.cos(yaw), 0, Math.sin(yaw)), side = v(-dir.z, 0, dir.x), start = this.count, phase = this.r();
    let p = root.clone(), angle = pitch;
    for (let j = 0; j <= segs; j++) {
      const u = j / segs;
      if (j) { angle -= (droop / segs) * (0.5 + u); p = p.clone().addScaledVector(dir, (Math.cos(angle) * length) / segs).addScaledVector(UP, (Math.sin(angle) * length) / segs); }
      const up = v(-dir.x * Math.sin(angle), Math.cos(angle), -dir.z * Math.sin(angle));
      for (const s of [-1, 0, 1]) {
        const q = p.clone().addScaledVector(side, (s * width) / 2 * Math.cos(fold)).addScaledVector(up, -Math.abs(s) * width * 0.5 * Math.sin(fold));
        const n = up.clone().addScaledVector(side, s * 0.45).normalize();
        this.vert(q, n, tile[0] + u * tile[2], tile[1] + ((s + 1) / 2) * tile[3], tint, 1, 0.25 + u * 0.75, ao * (0.62 + 0.38 * u), phase);
      }
    }
    for (let j = 0; j < segs; j++) for (const k of [0, 1]) {
      const a = start + j * 3 + k;
      this.i.push(a, a + 3, a + 1, a + 1, a + 3, a + 4);
    }
  }
  geometry() {
    const g = new T.BufferGeometry();
    g.setAttribute('position', new T.Float32BufferAttribute(this.p, 3));
    g.setAttribute('normal', new T.Float32BufferAttribute(this.n, 3));
    g.setAttribute('uv', new T.Float32BufferAttribute(this.uv, 2));
    g.setAttribute('color', new T.BufferAttribute(Uint8Array.from(this.c, (x) => Math.max(0, Math.min(255, Math.round(x * 127)))), 3, true));
    g.setAttribute('flora', new T.BufferAttribute(Uint8Array.from(this.f, (x) => Math.max(0, Math.min(255, Math.round(x * 255)))), 4, true));
    g.setIndex(this.i);
    g.computeBoundingSphere(); g.computeBoundingBox();
    return g;
  }
}

const rgb = (r: number, g: number, b: number) => new T.Color().setRGB(r, g, b);
const BARK = { grey: rgb(0.62, 0.58, 0.52), brown: rgb(0.55, 0.42, 0.32), pale: rgb(0.86, 0.8, 0.7), palm: rgb(0.5, 0.44, 0.37), green: rgb(0.42, 0.6, 0.3) };
/** detail 2: beside the road · 1: middle distance. Leaf clusters grow as they thin out, so the crown keeps its volume. */
export function floraGeometry(kind: FloraKind, detail: 1 | 2) {
  const b = new Plant(mulberry(kind.length * 977 + kind.charCodeAt(0) * 31 + kind.charCodeAt(1)));
  const r = b.r, full = detail === 2;
  const n = (count: number) => Math.round(count * (full ? 1 : 0.34)), s = (size: number) => size * (full ? 1 : 1.62), sides = (k: number) => (full ? k : Math.max(4, k >> 1)), segs = (k: number) => (full ? k : Math.max(2, k >> 1));
  const polar = (a: number, d: number, y: number) => v(Math.cos(a) * d, y, Math.sin(a) * d);
  if (kind === 'broadleaf' || kind === 'mango') {
    const mango = kind === 'mango', top = mango ? 2.1 : 2.9, H = mango ? 4.7 : 5.9, R = mango ? 3.25 : 2.7;
    const fork = v(0.12, top, -0.08);
    b.limb([v(0, -0.5, 0), v(0.05, top * 0.5, 0.04), fork], mango ? 0.36 : 0.3, mango ? 0.27 : 0.21, sides(10), segs(6), BARK.brown, 0, 0.02, 0.55);
    const heart = v(0, H - 0.8, 0), leaf = mango ? rgb(0.86, 0.95, 0.8) : rgb(1.02, 1.0, 0.82), tile = mango ? TILE.mango : TILE.broad;
    const clumps = mango ? 7 : 6;
    for (let k = 0; k < clumps; k++) {
      const a = (k / clumps) * 6.283 + r() * 0.5, d = R * (0.5 + r() * 0.2), y = H - 0.55 + (r() - 0.55) * 1.3;
      const tip = polar(a, d, y);
      b.limb([fork, v(tip.x * 0.4, (fork.y + tip.y) * 0.5 - 0.1, tip.z * 0.4), tip], 0.15, 0.04, sides(6), segs(4), BARK.brown, 0.02, 0.14);
      b.cloud(tip.clone().add(v(0, 0.3, 0)), 1.5, 1.15, 1.5, n(24), s(1.36), tile, leaf, heart);
    }
    b.cloud(v(0, H + 0.75, 0), 1.75, 1.15, 1.75, n(34), s(1.4), tile, leaf.clone().multiplyScalar(1.06), heart);
    if (full && !mango) b.cloud(v(0.2, H - 0.2, 0), 2.5, 1.7, 2.5, 26, 1.5, TILE.ash, leaf, heart);
  } else if (kind === 'canopy') {
    // A Mayombe emergent: buttressed, bare for ten metres, then layered crowns.
    const top = v(0.5, 11.2, 0.2);
    b.limb([v(0, -0.6, 0), v(0.05, 4, 0.05), v(0.3, 8, 0), top], 0.5, 0.25, sides(12), segs(9), BARK.pale, 0, 0.05, 1.05);
    const heart = v(0.4, 12, 0), leaf = rgb(0.9, 0.96, 0.8);
    for (let k = 0; k < 8; k++) {
      const a = k * 2.4 + r() * 0.4, low = k < 5, d = low ? 3 + r() * 0.8 : 1.4 + r() * 0.8, y = low ? 11.6 + r() * 1 : 13.6 + r() * 0.9;
      const from = v(0.3, low ? 8.8 + k * 0.3 : 10.9, 0.1), tip = polar(a, d, y).add(v(0.4, 0, 0));
      b.limb([from, from.clone().lerp(tip, 0.5).add(v(0, -0.25, 0)), tip], 0.17, 0.05, sides(6), segs(4), BARK.pale, 0.05, 0.16);
      b.cloud(tip.clone().add(v(0, 0.3, 0)), 2.05, 1.05, 2.05, n(24), s(1.75), k % 3 ? TILE.broad : TILE.mango, leaf, heart);
    }
    b.cloud(v(0.4, 14.9, 0), 2, 1.05, 2, n(24), s(1.75), TILE.broad, leaf.clone().multiplyScalar(1.08), heart);
  } else if (kind === 'acacia') {
    const fork = v(0.25, 2.5, 0.1);
    b.limb([v(0, -0.4, 0), v(-0.08, 1.2, 0), fork], 0.25, 0.17, sides(9), segs(5), BARK.brown, 0, 0.03, 0.4);
    const heart = v(0.2, 3.4, 0), leaf = rgb(1.05, 1.02, 0.84);
    for (let k = 0; k < 6; k++) {
      const a = (k / 6) * 6.283 + r() * 0.6, d = 1.7 + r() * 1.5, y = 5.1 + r() * 0.7, tip = polar(a, d, y);
      b.limb([fork, v(tip.x * 0.35, 3.8, tip.z * 0.35), tip], 0.1, 0.03, sides(6), segs(5), BARK.brown, 0.03, 0.16);
      for (let j = 0; j < 3 && full; j++) { const e = tip.clone().add(v((r() - 0.5) * 2, 0.35, (r() - 0.5) * 2)); b.limb([tip.clone().multiplyScalar(0.86), tip.clone().lerp(e, 0.6).add(v(0, -0.1, 0)), e], 0.035, 0.012, 4, 2, BARK.brown, 0.13, 0.2); }
      b.cloud(tip.clone().add(v(0, 0.32, 0)), 1.75, 0.4, 1.75, n(19), s(1.55), TILE.acacia, leaf, heart, 1.7);
    }
    b.cloud(v(0.1, 6.05, 0), 2.1, 0.36, 2.1, n(22), s(1.6), TILE.acacia, leaf.clone().multiplyScalar(1.07), heart, 1.8);
  } else if (kind === 'baobab') {
    b.limb([v(0, -0.6, 0), v(0.05, 2.4, 0), v(0, 5, 0), v(0, 7, 0)], 1.35, 0.62, sides(16), segs(9), BARK.pale, 0, 0.01, 0.42);
    const heart = v(0, 8.3, 0);
    for (let k = 0; k < 8; k++) {
      const a = (k / 8) * 6.283 + r() * 0.4, tip = polar(a, 2.5 + r() * 1.3, 8.6 + r() * 1.5);
      b.limb([polar(a, 0.35, 6.4), polar(a, 1.25, 7.5), tip], 0.34, 0.07, sides(8), segs(5), BARK.pale, 0, 0.08);
      for (let j = 0; j < 3; j++) {
        const e = tip.clone().add(v((r() - 0.5) * 1.9, 0.3 + r() * 0.8, (r() - 0.5) * 1.9));
        if (full) b.limb([tip, tip.clone().lerp(e, 0.5).add(v(0, 0.1, 0)), e], 0.06, 0.018, 5, 2, BARK.pale, 0.08, 0.16);
        b.cloud(e, 0.85, 0.5, 0.85, n(9), s(1.05), TILE.broad, rgb(1.12, 1.04, 0.8), heart);
      }
    }
  } else if (kind === 'palm' || kind === 'oilpalm') {
    const oil = kind === 'oilpalm', top = oil ? v(0.1, 6.1, 0) : v(1.45, 9.2, 0.1);
    b.limb(oil ? [v(0, -0.4, 0), v(0.02, 3, 0), top] : [v(0, -0.4, 0), v(0.18, 3, 0), v(0.75, 6.4, 0), top], oil ? 0.29 : 0.21, oil ? 0.33 : 0.13, sides(10), segs(oil ? 9 : 14), BARK.palm, 0, 0.12, oil ? 0.15 : 0.5, oil ? 7 : 9);
    if (oil && full) for (let k = 0; k < 44; k++) { // stubs of old fronds
      const y = 1.2 + (k / 44) * 4.8, a = k * 2.4; b.limb([polar(a, 0.24, y), polar(a, 0.44, y + 0.17), polar(a, 0.5, y + 0.38)], 0.07, 0.03, 4, 2, BARK.palm, 0, 0.02);
    }
    const green = oil ? rgb(0.86, 0.94, 0.78) : rgb(1.02, 1.02, 0.82), count = oil ? (full ? 34 : 17) : full ? 24 : 13;
    for (let k = 0; k < count; k++) {
      const t = k / count, a = k * 2.39996, dry = t < 0.1;
      b.frond(top.clone().add(polar(a, 0.16, 0.1 + t * 0.3)), a, -0.35 + t * 1.75, (oil ? 3.9 : 3.3) * (0.86 + r() * 0.25), (oil ? 1.25 : 1.0) * (full ? 1 : 1.45), (1.25 + r() * 0.5) * (1.12 - t * 0.35), TILE.palm, dry ? rgb(1.5, 1.05, 0.62) : green.clone().multiplyScalar(0.88 + r() * 0.24), full ? 7 : 4, 0.5, 0.62 + t * 0.38);
    }
  } else if (kind === 'banana') {
    for (let stem = 0; stem < (full ? 3 : 2); stem++) {
      const at = stem ? polar(stem * 2.2, 0.55, 0) : v(), h = stem ? 1.4 + r() * 0.4 : 2.2;
      b.limb([at.clone().setY(-0.3), at.clone().setY(h * 0.6), at.clone().add(v(0.08, h, 0))], 0.15, 0.07, sides(8), segs(4), rgb(0.62, 0.72, 0.36), 0, 0.08, 0.25);
      const count = stem ? 6 : 9;
      for (let k = 0; k < count; k++) {
        const t = k / count, a = k * 2.39996 + stem;
        b.frond(at.clone().add(v(0.06, h - 0.12, 0)), a, 0.45 + t * 0.95, (stem ? 1.7 : 2.4) * (0.85 + r() * 0.3), stem ? 0.56 : 0.72, 1.5 + r() * 0.7 - t * 0.4, TILE.banana, rgb(1, 1, 0.9).multiplyScalar(0.92 + r() * 0.25), full ? 7 : 4, 0.38, 0.66 + t * 0.34);
      }
    }
  } else if (kind === 'euphorbia') {
    b.limb([v(0, -0.3, 0), v(0, 1.2, 0), v(0.02, 1.9, 0)], 0.27, 0.22, sides(8), segs(4), BARK.grey, 0, 0.01, 0.3);
    const arms = full ? 17 : 11;
    for (let k = 0; k < arms; k++) {
      const a = k * 2.39996, d = 0.35 + (k / arms) * 1.35, top = 5.5 - d * 0.75 + r() * 0.5;
      b.limb([polar(a, 0.1, 1.6 + (k % 4) * 0.2), polar(a, d * 0.8, 2.3 + d * 0.25), polar(a, d, 3.3), polar(a, d * 1.04, top)], 0.1, 0.075, sides(5), segs(6), BARK.green, 0, 0.05, 0, 11);
    }
  } else if (kind === 'bush') {
    b.cloud(v(0, 0.55, 0), 0.95, 0.6, 0.95, n(19), s(0.95), TILE.broad, rgb(0.98, 0.98, 0.8), v(0, 0.1, 0));
    b.cloud(v(0.7, 0.4, 0.35), 0.55, 0.42, 0.55, n(9), s(0.75), TILE.ash, rgb(1, 1, 0.86), v(0.6, 0, 0.3));
  } else {
    const reed = kind === 'reed', cards = full ? (reed ? 5 : 4) : 2;
    for (let k = 0; k < cards; k++) {
      const a = (k / cards) * Math.PI + r() * 0.3, w = reed ? 1.75 : 1.65, h = reed ? 1.9 + r() * 0.35 : 1.15, o = polar(r() * 6.28, reed ? 0.18 : 0.1, 0), x = v(Math.cos(a), 0, Math.sin(a)), z = v(-x.z, 0, x.x), start = b.count, t = reed ? TILE.reed : TILE.fern, lean = (r() - 0.5) * 0.5, phase = r();
      for (const j of [0, 0.5, 1]) for (const i of [-1, 0, 1]) {
        const p = o.clone().addScaledVector(x, (i * w) / 2).addScaledVector(z, j * j * lean * h + (i ? 0 : 0.1) * j).setY(-0.08 + j * h);
        b.vert(p, v(p.x * 0.3, 1, p.z * 0.3).normalize(), t[0] + ((i + 1) / 2) * t[2], t[1] + (1 - j) * t[3], rgb(1, 1, 0.9), 1, j * j * (reed ? 1 : 0.6), 0.42 + 0.58 * j, phase);
      }
      for (const j of [0, 1]) for (const i of [0, 1]) { const q = start + j * 3 + i; b.i.push(q, q + 1, q + 3, q + 1, q + 4, q + 3); }
    }
  }
  return b.geometry();
}

// ---------------------------------------------------------------- textures
let sheet: { foliage: T.Texture; bark: T.Texture } | null = null, pending: Promise<void> | null = null;
/** The leaf sheet and bark, fetched with the drive's other surfaces. */
export function loadFlora() {
  return (pending ??= (async () => {
    const loader = new T.TextureLoader(), url = (n: string) => `${import.meta.env.BASE_URL}textures/${n}.webp`;
    const [foliage, bark] = await Promise.all([loader.loadAsync(url('foliage')), loader.loadAsync(url('bark'))]);
    for (const t of [foliage, bark]) { t.colorSpace = T.SRGBColorSpace; t.flipY = false; t.anisotropy = 4; }
    bark.wrapS = bark.wrapT = T.RepeatWrapping;
    sheet = { foliage, bark };
  })().catch((e) => { pending = null; throw e; }));
}
export const floraReady = () => !!sheet;

// ---------------------------------------------------------------- materials
const LEAF_FRAGMENT = `
  uniform sampler2D uFoliage, uBark; varying vec2 vFloraUv; varying vec4 vFlora; varying vec3 vFloraWorld; varying vec2 vFade;
  /** Keeps cut-out leaves equally full as they shrink, with an edge one pixel wide. */
  float leafAlpha(float a, vec2 uv){
    vec2 px = uv * vec2(2048., 1024.); vec2 dx = dFdx(px), dy = dFdy(px);
    float lod = max(0., .5 * log2(max(dot(dx,dx), dot(dy,dy))));
    return a * (1. + lod * .15);
  }`;
type Shared = { time: { value: number }; wind: { value: number }; shove: { value: T.Vector4 } };
const WIND = `
  vec3 floraRoot = (modelMatrix * vec4(instanceMatrix[3].xyz, 1.)).xyz;
  float floraScale = length(instanceMatrix[1].xyz);
  float gustA = sin(uTime * .9 + floraRoot.x * .045 + floraRoot.z * .06), gustB = sin(uTime * 2.3 + floraRoot.x * .13);
  float push = (.55 + .45 * gustA + .18 * gustB) * uWind;
  float up = max(position.y, 0.);
  float bow = flora.y * push * .34 + up * up * .0012 * push;
  float flick = flora.x * flora.y * uWind * .055 * sin(uTime * (5.5 + flora.w * 3.) + flora.w * 40. + position.y * 2.);
  transformed.x += bow + flick; transformed.z += bow * .45 - flick * .7; transformed.y -= flora.y * abs(push) * .05;`;

/** Leaves and bark in one draw: lit softly round the crown, glowing when the sun is behind them. */
export function floraMaterial(shared: Shared, fade: { near: number; far: number; band: number; nearBand?: number }) {
  const mat = new T.MeshLambertMaterial({ side: T.DoubleSide, vertexColors: true });
  const N = fade.near.toFixed(1), F = fade.far.toFixed(1), B = fade.band.toFixed(1), nearBand = (fade.nearBand ?? fade.band).toFixed(1);
  mat.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, { uFoliage: { value: sheet!.foliage }, uBark: { value: sheet!.bark }, uTime: shared.time, uWind: shared.wind, uSunDir: atmosphereUniforms.uSunDir, uSunColor: atmosphereUniforms.uSunColor, uDark: atmosphereUniforms.uDark, uSkyFill: atmosphereUniforms.uSkyFill });
    shader.vertexShader = 'attribute vec4 flora; uniform float uTime, uWind; varying vec2 vFloraUv; varying vec4 vFlora; varying vec3 vFloraWorld; varying vec2 vFade;\n' + shader.vertexShader
      .replace('#include <begin_vertex>', `#include <begin_vertex>\n vFloraUv = uv; vFlora = flora; ${WIND}`)
      .replace('#include <project_vertex>', `#include <project_vertex>
        vFloraWorld = (modelMatrix * instanceMatrix * vec4(transformed, 1.)).xyz;
        float fd = distance(floraRoot.xz, cameraPosition.xz);
        vFade = vec2(${fade.near < 0 ? '1.' : `(fd - ${N}) / ${nearBand} + .5`}, ${fade.far < 0 ? '1.' : `(${F} - fd) / ${B} + .5`});`);
    shader.fragmentShader = LEAF_FRAGMENT + '\n#ifndef USE_FOG\nuniform vec3 uSunDir, uSunColor;\n#endif\nuniform float uDark; uniform vec3 uSkyFill;\n' + shader.fragmentShader
      .replace('#include <map_fragment>', `
        float fading = min(vFade.x, vFade.y); if (fading <= 0.) discard;
        if (vFlora.x > .5) { vec4 leaf = texture2D(uFoliage, vFloraUv, -.75); if (leafAlpha(leaf.a, vFloraUv) * mix(.55, 1., clamp(fading * 1.6, 0., 1.)) * step(fract(vFlora.w * 7.7), fading * 1.25) < .5) discard; diffuseColor.rgb *= leaf.rgb * (1.05 + 5.5 * dot(leaf.rgb, vec3(.333))); }
        else diffuseColor.rgb *= texture2D(uBark, vFloraUv).rgb * .82;`)
      .replace('#include <color_fragment>', 'diffuseColor.rgb *= vColor * 2. * mix(.34, 1., vFlora.z);')
      .replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\n if (vFlora.x > .5) normal = normalize(vNormal);')
      .replace('#include <emissivemap_fragment>', `
        vec3 toLeaf = normalize(vFloraWorld - cameraPosition);
        float through = pow(max(dot(toLeaf, uSunDir), 0.), 5.) * vFlora.x * vFlora.z;
        totalEmissiveRadiance += diffuseColor.rgb * mix(vec3(1.), uSunColor, .5) * vec3(.95, 1.15, .32) * through * .75 * (1. - uDark) + diffuseColor.rgb * uSkyFill;`);
  };
  mat.customProgramCacheKey = () => `flora-${fade.near}-${fade.far}-${fade.band}`;
  return mat;
}
/** Shadows use the same cut-outs, so light falls through crowns in real dapples. */
export function floraDepthMaterial(shared: Shared) {
  const mat = new T.MeshDepthMaterial({ depthPacking: T.RGBADepthPacking, side: T.DoubleSide });
  mat.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, { uFoliage: { value: sheet!.foliage }, uTime: shared.time, uWind: shared.wind });
    shader.vertexShader = 'attribute vec4 flora; uniform float uTime, uWind; varying vec2 vFloraUv; varying float vLeafy;\n' + shader.vertexShader
      .replace('#include <begin_vertex>', `#include <begin_vertex>\n vFloraUv = uv; vLeafy = flora.x; ${WIND}`);
    shader.fragmentShader = 'uniform sampler2D uFoliage; varying vec2 vFloraUv; varying float vLeafy;\n' + shader.fragmentShader
      .replace('#include <map_fragment>', 'if (vLeafy > .5 && texture2D(uFoliage, vFloraUv).a < .42) discard;');
  };
  mat.customProgramCacheKey = () => 'flora-depth';
  return mat;
}

// ---------------------------------------------------------------- impostors
const VIEWS = 6, CELL = 256, GRID = 8;
export type Impostors = { color: T.WebGLRenderTarget; normal: T.WebGLRenderTarget; size: number[]; base: number[] };
/** Photographs every plant from six sides into two sheets: colour, and the direction each leaf faces. */
export function bakeImpostors(renderer: T.WebGLRenderer, geometries: Map<FloraKind, T.BufferGeometry>, kinds: FloraKind[]): Impostors {
  const px = CELL * GRID, options = { generateMipmaps: true, minFilter: T.LinearMipmapLinearFilter, magFilter: T.LinearFilter, depthBuffer: true, type: T.UnsignedByteType } as const;
  const color = new T.WebGLRenderTarget(px, px, options), normal = new T.WebGLRenderTarget(px, px, options);
  color.texture.anisotropy = normal.texture.anisotropy = 2;
  const material = new T.ShaderMaterial({
    side: T.DoubleSide, uniforms: { uFoliage: { value: sheet!.foliage }, uBark: { value: sheet!.bark }, uNormal: { value: 0 } },
    vertexShader: `attribute vec3 color; attribute vec4 flora; varying vec2 vFloraUv; varying vec4 vFlora; varying vec3 vTint, vN;
      void main(){ vFloraUv = uv; vFlora = flora; vTint = color * 2.; vN = normalMatrix * normal; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }`,
    fragmentShader: `uniform sampler2D uFoliage, uBark; uniform float uNormal; varying vec2 vFloraUv; varying vec4 vFlora; varying vec3 vTint, vN;
      void main(){ vec3 c; if (vFlora.x > .5) { vec4 l = texture2D(uFoliage, vFloraUv); if (l.a < .4) discard; c = l.rgb * (1.05 + 5.5 * dot(l.rgb, vec3(.333))); } else c = texture2D(uBark, vFloraUv).rgb * .82;
        c *= vTint * mix(.34, 1., vFlora.z); vec3 n = normalize(vN); if (vFlora.x < .5 && !gl_FrontFacing) n = -n;
        gl_FragColor = uNormal > .5 ? vec4(n * .5 + .5, 1.) : vec4(sqrt(clamp(c, 0., 1.)), 1.); }`,
  });
  const scene = new T.Scene(), mesh = new T.Mesh(new T.BufferGeometry(), material), camera = new T.OrthographicCamera();
  mesh.frustumCulled = false; scene.add(mesh);
  const size: number[] = [], base: number[] = [], oldTarget = renderer.getRenderTarget(), oldColor = renderer.getClearColor(new T.Color()), oldAlpha = renderer.getClearAlpha(), oldAuto = renderer.autoClear, oldShadow = renderer.shadowMap.autoUpdate;
  renderer.shadowMap.autoUpdate = false; renderer.autoClear = false;
  for (const target of [color, normal]) {
    material.uniforms.uNormal.value = target === normal ? 1 : 0;
    renderer.setRenderTarget(target); renderer.setClearColor(target === normal ? '#8080ff' : '#31401f', 0); target.scissorTest = false; renderer.clear();
    target.scissorTest = true;
    kinds.forEach((kind, k) => {
      const g = geometries.get(kind)!, box = g.boundingBox!, reach = Math.max(-box.min.x, box.max.x, -box.min.z, box.max.z), S = Math.max(reach * 2, box.max.y + 0.4) * 1.03;
      size[k] = S; base[k] = -0.4;
      mesh.geometry = g;
      camera.left = -S / 2; camera.right = S / 2; camera.bottom = -0.4; camera.top = S - 0.4; camera.near = 0.1; camera.far = 200; camera.updateProjectionMatrix();
      for (let j = 0; j < VIEWS; j++) {
        const a = (j / VIEWS) * Math.PI * 2, cell = k * VIEWS + j, x = (cell % GRID) * CELL, y = Math.floor(cell / GRID) * CELL;
        camera.position.set(Math.sin(a) * 100, 0, Math.cos(a) * 100); camera.lookAt(0, 0, 0); camera.updateMatrixWorld();
        target.viewport.set(x, y, CELL, CELL); target.scissor.set(x, y, CELL, CELL);
        renderer.setRenderTarget(target); renderer.render(scene, camera);
      }
    });
    target.viewport.set(0, 0, px, px); target.scissorTest = false;
  }
  renderer.setRenderTarget(oldTarget); renderer.setClearColor(oldColor, oldAlpha); renderer.autoClear = oldAuto; renderer.shadowMap.autoUpdate = oldShadow;
  material.dispose();
  return { color, normal, size, base };
}
export function impostorMaterial(imp: Impostors, shared: Shared, near: number, band: number) {
  const mat = new T.MeshLambertMaterial();
  mat.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, { uColorSheet: { value: imp.color.texture }, uNormalSheet: { value: imp.normal.texture }, uTime: shared.time, uWind: shared.wind, uSunDir: atmosphereUniforms.uSunDir, uSunColor: atmosphereUniforms.uSunColor, uDark: atmosphereUniforms.uDark, uSkyFill: atmosphereUniforms.uSkyFill });
    shader.vertexShader = `attribute vec4 place; attribute vec4 look; uniform float uTime, uWind; varying vec2 vCell; varying vec3 vRight, vToward, vTint; varying float vFade;\n` + shader.vertexShader
      .replace('#include <beginnormal_vertex>', 'vec3 objectNormal = vec3(0., 1., 0.);')
      .replace('#include <begin_vertex>', `
        vec2 toCam = cameraPosition.xz - place.xz; float fd = length(toCam); toCam /= max(fd, .001);
        vToward = vec3(toCam.x, 0., toCam.y); vRight = vec3(toCam.y, 0., -toCam.x);
        float turn = atan(toCam.x, toCam.y) - look.x;
        float cell = look.y * ${VIEWS.toFixed(1)} + mod(floor(turn / 6.2831853 * ${VIEWS.toFixed(1)} + .5), ${VIEWS.toFixed(1)});
        vCell = (vec2(mod(cell, ${GRID.toFixed(1)}), floor(cell / ${GRID.toFixed(1)})) + position.xy * .992 + .004) / ${GRID.toFixed(1)};
        float sway = position.y * position.y * uWind * .012 * place.w * (.5 + .5 * sin(uTime * .9 + place.x * .045 + place.z * .06));
        vec3 transformed = place.xyz + vRight * ((position.x - .5) * place.w + sway) + vec3(0., position.y * place.w - .4 * look.w, 0.);
        vTint = vec3(1. + (look.z - .5) * .34, 1. + (look.z - .5) * .12, 1. - (look.z - .5) * .3) * (.84 + fract(look.z * 7.31) * .32);
        vFade = ${near < 0 ? '1.' : `(fd - ${near.toFixed(1)}) / ${band.toFixed(1)} + .5`};`);
    shader.fragmentShader = `uniform sampler2D uColorSheet, uNormalSheet; varying vec2 vCell; varying vec3 vRight, vToward, vTint; varying float vFade;
      #ifndef USE_FOG
      uniform vec3 uSunDir, uSunColor;
      #endif
      uniform float uDark; uniform vec3 uSkyFill;\n` + shader.fragmentShader
      .replace('#include <map_fragment>', `
        vec4 shot = texture2D(uColorSheet, vCell);
        vec2 px = vCell * ${(CELL * GRID).toFixed(1)}; float lod = max(0., .5 * log2(max(dot(dFdx(px), dFdx(px)), dot(dFdy(px), dFdy(px)))));
        if (shot.a * (1. + lod * .22) * smoothstep(0., .7, vFade) < .5) discard;
        diffuseColor.rgb = shot.rgb * shot.rgb / max(shot.a * shot.a, .25) * vTint;`)
      .replace('#include <normal_fragment_begin>', `float faceDirection = 1.;
        vec3 cut = texture2D(uNormalSheet, vCell).xyz * 2. - 1.;
        vec3 normal = normalize((viewMatrix * vec4(vRight * cut.x + vec3(0., cut.y + .15, 0.) + vToward * cut.z, 0.)).xyz); vec3 nonPerturbedNormal = normal;`)
      .replace('#include <emissivemap_fragment>', `float through = pow(max(dot(-vToward, uSunDir), 0.), 5.);
        totalEmissiveRadiance += diffuseColor.rgb * mix(vec3(1.), uSunColor, .5) * vec3(.95, 1.15, .32) * through * .5 * (1. - uDark) + diffuseColor.rgb * uSkyFill;`);
  };
  mat.customProgramCacheKey = () => `flora-impostor-${near}-${band}`;
  return mat;
}

// ---------------------------------------------------------------- the field
export type Planting = { kind: FloraKind; x: number; y: number; z: number; scale: number; yaw: number; tint: number };
export type FloraOptions = { near: number; mid: number; undergrowth: number; reach: number; shadows: number; keep: number };
const SMALL: FloraKind[] = ['bush', 'fern', 'reed'];
/** All vegetation of one drive. Sorts plants into their three forms as the camera moves. */
export class FloraField {
  group = new T.Group();
  shared: Shared = { time: { value: 0 }, wind: { value: 0.35 }, shove: { value: new T.Vector4() } };
  private trees = FLORA.filter((k) => !SMALL.includes(k));
  private sets = new Map<FloraKind, { full: T.InstancedMesh | null; mid: T.InstancedMesh; plants: Planting[]; index: number }>();
  private far: T.Mesh; private farGeometry: T.InstancedBufferGeometry; private place: T.InstancedBufferAttribute; private look: T.InstancedBufferAttribute;
  private impostors: Impostors; private disposables: { dispose(): void }[] = [];
  private last = new T.Vector3(1e9, 0, 0); private lastYaw = 9; private m = new T.Matrix4(); private q = new T.Quaternion(); private e = new T.Euler(); private s = new T.Vector3(); private o = new T.Vector3(); private tint = new T.Color();
  constructor(renderer: T.WebGLRenderer, plants: Planting[], private options: FloraOptions) {
    const geometries = new Map<FloraKind, T.BufferGeometry>();
    const { near, mid, undergrowth } = options, band = 9;
    const fullMat = floraMaterial(this.shared, { near: -1, far: near, band }), midMat = floraMaterial(this.shared, { near: near > 0 ? near : -1, far: mid, band: 16, nearBand: band }), lowMat = floraMaterial(this.shared, { near: -1, far: undergrowth, band: 26 }), depth = floraDepthMaterial(this.shared);
    this.disposables.push(fullMat, midMat, lowMat, depth);
    for (const kind of FLORA) {
      const list = plants.filter((p) => p.kind === kind), small = SMALL.includes(kind);
      if (!small) geometries.set(kind, floraGeometry(kind, 2));
      if (!list.length) continue;
      const make = (g: T.BufferGeometry, mat: T.Material, cap: number, cast: boolean) => {
        const mesh = new T.InstancedMesh(g, mat, cap);
        mesh.instanceColor = new T.InstancedBufferAttribute(new Float32Array(cap * 3), 3);
        mesh.count = 0; mesh.frustumCulled = false; mesh.castShadow = cast; mesh.receiveShadow = true; mesh.customDepthMaterial = depth;
        mesh.userData.routeWorld = true; this.group.add(mesh); return mesh;
      };
      const g2 = small ? null : geometries.get(kind)!, g1 = floraGeometry(kind, small ? 2 : 1);
      this.disposables.push(g1);
      const cap = Math.min(list.length, small ? 420 : 260);
      this.sets.set(kind, { full: g2 && near > 0 ? make(g2, fullMat, Math.min(list.length, 48), options.shadows > 0) : null, mid: make(g1, small ? lowMat : midMat, cap, !small && options.shadows > 0), plants: list, index: this.trees.indexOf(kind) });
    }
    this.impostors = bakeImpostors(renderer, geometries, this.trees);
    geometries.forEach((g) => this.disposables.push(g));
    const count = plants.filter((p) => !SMALL.includes(p.kind)).length;
    this.farGeometry = new T.InstancedBufferGeometry();
    this.farGeometry.setAttribute('position', new T.Float32BufferAttribute([0, 0, 0, 1, 0, 0, 1, 1, 0, 0, 1, 0], 3)); this.farGeometry.setIndex([0, 1, 2, 0, 2, 3]);
    this.place = new T.InstancedBufferAttribute(new Float32Array(count * 4), 4).setUsage(T.DynamicDrawUsage); this.look = new T.InstancedBufferAttribute(new Float32Array(count * 4), 4).setUsage(T.DynamicDrawUsage);
    this.farGeometry.setAttribute('place', this.place); this.farGeometry.setAttribute('look', this.look); this.farGeometry.instanceCount = 0;
    const farMat = impostorMaterial(this.impostors, this.shared, mid, 16);
    this.far = new T.Mesh(this.farGeometry, farMat); this.far.frustumCulled = false; this.far.receiveShadow = false; this.far.userData.routeWorld = true; this.group.add(this.far);
    this.disposables.push(this.farGeometry, farMat, this.impostors.color, this.impostors.normal);
    this.group.userData.routeWorld = true;
  }
  private write(mesh: T.InstancedMesh, p: Planting) {
    if (mesh.count >= mesh.instanceMatrix.count) return;
    this.e.set((p.tint - 0.5) * 0.08, p.yaw, (p.tint - 0.5) * 0.06); this.q.setFromEuler(this.e);
    this.m.compose(this.o.set(p.x, p.y - 0.05, p.z), this.q, this.s.setScalar(p.scale));
    mesh.setMatrixAt(mesh.count, this.m);
    const hue = p.tint, light = 0.84 + ((p.tint * 7.31) % 1) * 0.32;
    this.tint.setRGB((1 + (hue - 0.5) * 0.34) * light, (1 + (hue - 0.5) * 0.12) * light, (1 - (hue - 0.5) * 0.3) * light);
    mesh.setColorAt(mesh.count++, this.tint);
  }
  /** Only re-sorts once the view has really moved: every three metres, or a few degrees of turn. */
  update(camera: T.PerspectiveCamera, time: number, force = false) {
    this.shared.time.value = time;
    const dir = camera.getWorldDirection(this.s.clone()), yaw = Math.atan2(dir.x, dir.z), at = camera.position;
    const turned = Math.abs(Math.atan2(Math.sin(yaw - this.lastYaw), Math.cos(yaw - this.lastYaw)));
    if (!force && at.distanceToSquared(this.last) < 9 && turned < 0.07) return;
    this.last.copy(at); this.lastYaw = yaw;
    const { near, mid, undergrowth, reach, keep } = this.options;
    const fx = Math.sin(yaw), fz = Math.cos(yaw), half = Math.atan(Math.tan((camera.fov * Math.PI) / 360) * camera.aspect) + 0.16, cos = Math.cos(Math.min(1.5, half));
    let far = 0; const place = this.place.array as Float32Array, look = this.look.array as Float32Array;
    this.sets.forEach((set, kind) => {
      const small = SMALL.includes(kind), size = small ? 0 : this.impostors.size[set.index];
      if (set.full) set.full.count = 0; set.mid.count = 0;
      for (const p of set.plants) {
        const dx = p.x - at.x, dz = p.z - at.z, d = Math.hypot(dx, dz);
        if (d > (small ? undergrowth + 13 : reach)) continue;
        // Plants beside and just behind the camera still throw shadows into view.
        if (d > (small ? 6 : 26) && (dx * fx + dz * fz) / d < cos) continue;
        if (small) { if (keep >= 1 || (p.tint * 3.7) % 1 < keep) this.write(set.mid, p); continue; }
        if (set.full && d < near + 5) this.write(set.full, p);
        if (d > (set.full ? near - 5 : -1) && d < mid + 8) this.write(set.mid, p);
        if (d > mid - 8) { const k = far++ * 4; place[k] = p.x; place[k + 1] = p.y - 0.05; place[k + 2] = p.z; place[k + 3] = p.scale * size; look[k] = p.yaw; look[k + 1] = set.index; look[k + 2] = p.tint; look[k + 3] = p.scale; }
      }
      for (const mesh of [set.full, set.mid]) if (mesh) {
        mesh.visible = mesh.count > 0; mesh.instanceMatrix.clearUpdateRanges(); mesh.instanceColor!.clearUpdateRanges();
        mesh.instanceMatrix.addUpdateRange(0, mesh.count * 16); mesh.instanceColor!.addUpdateRange(0, mesh.count * 3); mesh.instanceMatrix.needsUpdate = mesh.instanceColor!.needsUpdate = true;
      }
    });
    this.farGeometry.instanceCount = far; this.far.visible = far > 0;
    for (const a of [this.place, this.look]) { a.clearUpdateRanges(); a.addUpdateRange(0, far * 4); a.needsUpdate = true; }
  }
  /** Lower tiers draw fewer of the small plants and hand trees over to their flat form sooner. */
  setShadows(on: boolean) { this.sets.forEach((s, kind) => { const cast = on && !SMALL.includes(kind); if (s.full) s.full.castShadow = cast; s.mid.castShadow = cast; }); }
  get counts() { let full = 0, mid = 0; this.sets.forEach((s) => { full += s.full?.count ?? 0; mid += s.mid.count; }); return { full, mid, far: this.farGeometry.instanceCount }; }
  dispose() { this.sets.forEach((s) => { s.full?.dispose(); s.mid.dispose(); }); this.disposables.forEach((d) => d.dispose()); }
}
