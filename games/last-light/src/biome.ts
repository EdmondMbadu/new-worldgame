import * as T from 'three';
import { geometries, materials } from './art';

/** Stone and termite mounds: each is one merged, vertex-coloured geometry, drawn instanced. Plants live in flora.ts. */
const hash = (x: number, y: number, z: number) => {
  const s = Math.sin(x * 127.1 + y * 311.7 + z * 74.7) * 43758.5453;
  return s - Math.floor(s);
};
type Shape = { shade: [number, number]; jitter?: number };
class Builder {
  private pos: number[] = [];
  private nor: number[] = [];
  private col: number[] = [];
  private v = new T.Vector3();
  private n = new T.Vector3();
  /** Adds a geometry moved to `at`; `shade` darkens undersides, `jitter` roughens the surface. */
  add(source: T.BufferGeometry, at: [number, number, number], color: T.ColorRepresentation, { shade, jitter }: Shape) {
    const g = source.index ? source.toNonIndexed() : source;
    if (!g.attributes.normal) g.computeVertexNormals();
    const p = g.attributes.position,
      nrm = g.attributes.normal,
      base = new T.Color(color);
    let minY = Infinity,
      maxY = -Infinity;
    for (let i = 0; i < p.count; i++) {
      minY = Math.min(minY, p.getY(i));
      maxY = Math.max(maxY, p.getY(i));
    }
    for (let i = 0; i < p.count; i++) {
      this.v.fromBufferAttribute(p, i);
      if (jitter) this.v.multiplyScalar(1 + (hash(this.v.x, this.v.y, this.v.z) - 0.5) * jitter);
      const y01 = (this.v.y - minY) / Math.max(1e-4, maxY - minY);
      this.n.fromBufferAttribute(nrm, i);
      this.pos.push(this.v.x + at[0], this.v.y + at[1], this.v.z + at[2]);
      this.nor.push(this.n.x, this.n.y, this.n.z);
      const k = T.MathUtils.lerp(shade[0], shade[1], y01) * (0.93 + hash(i, this.v.x + at[0], 3.1) * 0.12);
      this.col.push(base.r * k, base.g * k, base.b * k);
    }
    if (g !== source) g.dispose();
  }
  build() {
    const g = new T.BufferGeometry();
    g.setAttribute('position', new T.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('normal', new T.Float32BufferAttribute(this.nor, 3));
    g.setAttribute('color', new T.Float32BufferAttribute(this.col, 3));
    g.computeBoundingSphere();
    geometries.add(g);
    return g;
  }
}

/** Red termite mound: a lumpy, tapering spire. */
export function moundGeometry() {
  const b = new Builder();
  const profile = [
    [0.95, -0.3],
    [0.9, 0.3],
    [0.62, 1.1],
    [0.42, 1.9],
    [0.22, 2.6],
    [0.05, 2.9],
  ].map(([x, y]) => new T.Vector2(x, y));
  const g = new T.LatheGeometry(profile, 9);
  b.add(g, [0, 0, 0], '#9a4e2c', { shade: [0.7, 1.1], jitter: 0.16 });
  g.dispose();
  const side = new T.LatheGeometry(profile.map((p) => p.clone().multiplyScalar(0.55)), 7);
  b.add(side, [0.55, -0.1, 0.2], '#a3572f', { shade: [0.7, 1.1], jitter: 0.2 });
  side.dispose();
  return b.build();
}

/** Rounded granite boulder (kopje stone). */
export function boulderGeometry() {
  const g = new T.IcosahedronGeometry(1, 2);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i),
      y = p.getY(i),
      z = p.getZ(i);
    const n = 1 + (hash(Math.round(x * 50), Math.round(y * 50), Math.round(z * 50)) - 0.5) * 0.12 + Math.sin(x * 3 + z * 2) * 0.06;
    p.setXYZ(i, x * n, Math.max(y, -0.55) * n, z * n);
  }
  g.computeVertexNormals();
  const b = new Builder();
  b.add(g, [0, 0, 0], '#8d8474', { shade: [0.55, 1.1] });
  g.dispose();
  return b.build();
}

/** Vertex-coloured stone and earth. */
export function stoneMaterial() {
  const mat = new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.88, metalness: 0 });
  materials.add(mat);
  return mat;
}
