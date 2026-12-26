import * as T from 'three';
import { atmosphereUniforms } from './atmosphere';

/** The rendered ground, row by row along the road: positions and colours the grass grows from. */
export type Ground = { positions: Float32Array; colors: Float32Array; normals: ArrayLike<number>; offsets: number[]; cols: number; rows: number; first: number };
export type GrassOptions = { density: number; reach: number; near: number };
const CHUNK = 14;

/** One tuft: blades that taper and lean outward from a shared root. y runs 0 (soil) to 1 (tip). */
function tuft(blades: number, segments: number, width: number, seed: number) {
  const p: number[] = [], index: number[] = [];
  let s = seed;
  const r = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  for (let b = 0; b < blades; b++) {
    const a = (b / blades) * 6.283 + r() * 1.2, ox = Math.cos(a) * (0.03 + r() * 0.13), oz = Math.sin(a) * (0.03 + r() * 0.13);
    const face = a + 1.57 + (r() - 0.5) * 1.2, lean = 0.12 + r() * 0.42, tall = 0.62 + r() * 0.38, w = width * (0.75 + r() * 0.5), start = p.length / 3;
    for (let k = 0; k <= segments; k++) {
      const u = k / segments, half = (w / 2) * Math.pow(1 - u, 0.7), out = lean * u * u * tall;
      const cx = ox + Math.cos(a) * out, cz = oz + Math.sin(a) * out, y = u * tall * (1 - lean * u * 0.25);
      if (k === segments) p.push(cx, y, cz);
      else p.push(cx - Math.cos(face) * half, y, cz - Math.sin(face) * half, cx + Math.cos(face) * half, y, cz + Math.sin(face) * half);
    }
    for (let k = 0; k < segments; k++) {
      const q = start + k * 2;
      if (k === segments - 1) index.push(q, q + 1, q + 2);
      else index.push(q, q + 1, q + 2, q + 2, q + 1, q + 3);
    }
  }
  return { position: new T.Float32BufferAttribute(p, 3), index };
}

export class GrassField {
  group = new T.Group();
  time = { value: 0 }; wind = { value: 0.35 }; shove = { value: new T.Vector4(0, -999, 0, 1) }; private reach = { value: 80 };
  private chunks: { mesh: T.Mesh; near: T.InstancedBufferGeometry; far: T.InstancedBufferGeometry; centre: T.Vector3; radius: number; count: number }[] = [];
  private material: T.Material; private keep = 1;
  constructor(ground: Ground, plant: (station: number, offset: number, y: number, random: number) => number, private options: GrassOptions, dry: number, seed: number) {
    this.reach.value = options.reach;
    let s = seed * 7919 + 13;
    const r = () => ((s = (s * 48271) % 2147483647) / 2147483647);
    const fine = tuft(6, 3, 0.05, 91), coarse = tuft(4, 1, 0.13, 47);
    this.material = this.createMaterial(dry);
    const { positions: P, colors: C, normals: N, offsets, cols } = ground;
    const columnOf = (offset: number) => { let lo = 0, hi = cols - 2; while (lo < hi) { const mid = (lo + hi + 1) >> 1; if (offsets[mid] <= offset) lo = mid; else hi = mid - 1; } return lo; };
    for (let row = 0; row + CHUNK < ground.rows; row += CHUNK) {
      const wanted = Math.round(CHUNK * 2 * 170 * options.density), place = new Float32Array(wanted * 4), look = new Uint8Array(wanted * 4);
      let n = 0; const box = new T.Box3(), at = new T.Vector3();
      for (let i = 0; i < wanted; i++) {
        // Thick at the verge, thinner up the banks.
        const side = r() > 0.5 ? 1 : -1, u = r(), offset = side * (u < 0.72 ? 3.2 + (u / 0.72) * 13 : 16 + Math.pow((u - 0.72) / 0.28, 1.3) * 26);
        const along = r() * CHUNK, j = row + Math.floor(along), fj = along - Math.floor(along), col = columnOf(offset), fi = (offset - offsets[col]) / (offsets[col + 1] - offsets[col]);
        const a = j * cols + col, w00 = (1 - fi) * (1 - fj), w10 = fi * (1 - fj), w01 = (1 - fi) * fj, w11 = fi * fj;
        const mix = (A: ArrayLike<number>, k: number) => A[a * 3 + k] * w00 + A[(a + 1) * 3 + k] * w10 + A[(a + cols) * 3 + k] * w01 + A[(a + cols + 1) * 3 + k] * w11;
        const y = mix(P, 1);
        if (mix(N, 1) < 0.72) continue;
        const cr = mix(C, 0), cg = mix(C, 1), cb = mix(C, 2);
        // Bare laterite stays bare: grass follows the green in the ground.
        const green = Math.max(0, Math.min(1, (cg / Math.max(cr, 0.001) - 0.62) * 2.6));
        const size = plant(ground.first + along + row, offset, y, r()) * (0.35 + 0.65 * green);
        if (size <= 0.12 || r() > 0.25 + green) continue;
        const x = mix(P, 0), z = mix(P, 2), k = n++ * 4;
        place[k] = x; place[k + 1] = y - 0.02; place[k + 2] = z; place[k + 3] = size * (0.72 + r() * 0.56);
        const shade = 0.82 + r() * 0.36, warm = (r() - 0.5) * 0.16;
        look[k] = Math.min(255, Math.sqrt(cr) * 255 * shade * (1 + warm)); look[k + 1] = Math.min(255, Math.sqrt(cg) * 255 * shade); look[k + 2] = Math.min(255, Math.sqrt(cb) * 255 * shade * (1 - warm)); look[k + 3] = r() * 255;
        box.expandByPoint(at.set(x, y, z));
      }
      if (!n) continue;
      const placeA = new T.InstancedBufferAttribute(place.slice(0, n * 4), 4), lookA = new T.InstancedBufferAttribute(look.slice(0, n * 4), 4, true);
      const make = (g: typeof fine) => { const q = new T.InstancedBufferGeometry(); q.setAttribute('position', g.position); q.setIndex(g.index); q.setAttribute('place', placeA); q.setAttribute('look', lookA); q.instanceCount = n; q.boundingSphere = new T.Sphere(box.getCenter(new T.Vector3()), box.getSize(at).length() / 2 + 1); return q; };
      const near = make(fine), far = make(coarse), mesh = new T.Mesh(far, this.material);
      mesh.receiveShadow = true; mesh.visible = false; mesh.userData.routeWorld = true;
      this.group.add(mesh);
      this.chunks.push({ mesh, near, far, centre: near.boundingSphere!.center, radius: near.boundingSphere!.radius, count: n });
    }
    this.group.userData.routeWorld = true;
  }
  private createMaterial(dry: number) {
    const mat = new T.MeshLambertMaterial({ side: T.DoubleSide });
    mat.onBeforeCompile = (shader) => {
      Object.assign(shader.uniforms, { uTime: this.time, uWind: this.wind, uShove: this.shove, uReach: this.reach, uSunDir: atmosphereUniforms.uSunDir, uSunColor: atmosphereUniforms.uSunColor, uDark: atmosphereUniforms.uDark, uSkyFill: atmosphereUniforms.uSkyFill });
      shader.vertexShader = 'attribute vec4 place, look; uniform float uTime, uWind, uReach; uniform vec4 uShove; varying vec3 vBlade; varying float vTip; varying vec3 vBladeWorld;\n' + shader.vertexShader
        .replace('#include <beginnormal_vertex>', 'vec3 objectNormal = normalize(vec3(position.x * .9, 1., position.z * .9));')
        .replace('#include <begin_vertex>', `
          float turn = look.a * 6.2831853, ct = cos(turn), st = sin(turn);
          vec3 b = vec3(position.x * ct + position.z * st, position.y, position.z * ct - position.x * st);
          float away = distance(place.xz, cameraPosition.xz);
          float tall = place.w * (1. - smoothstep(uReach * .62, uReach, away));
          // Gusts roll across the field as waves, not every blade for itself.
          float wave = sin(uTime * 1.25 + place.x * .16 + place.z * .11) * .6 + sin(uTime * 2.7 + place.x * .43 - place.z * .3) * .28 + .35;
          float bend = b.y * b.y * wave * uWind;
          vec3 transformed = place.xyz + vec3(b.x * (.55 + place.w * .8) + bend * .5 * tall, b.y * tall * (1. - .22 * abs(bend)), b.z * (.55 + place.w * .8) + bend * .26 * tall);
          vec2 fromTruck = place.xz - uShove.xz; float gap = length(fromTruck);
          float pushed = (1. - smoothstep(.7, 1.9, gap)) * step(abs(place.y - uShove.y), 2.2);
          transformed.xz += fromTruck / max(gap, .05) * pushed * b.y * .5; transformed.y -= pushed * b.y * tall * .72;
          vTip = b.y; vBlade = look.rgb * look.rgb; vBladeWorld = transformed;`);
      shader.fragmentShader = 'varying vec3 vBlade; varying float vTip; varying vec3 vBladeWorld;\n#ifndef USE_FOG\nuniform vec3 uSunDir, uSunColor;\n#endif\nuniform float uDark; uniform vec3 uSkyFill;\n' + shader.fragmentShader
        .replace('#include <map_fragment>', `
          vec3 straw = vec3(.52, .41, .17);
          diffuseColor.rgb = mix(vBlade * vec3(.95, 1.12, .8), straw, clamp(vTip * vTip * ${(0.12 + dry * 0.42).toFixed(3)}, 0., 1.)) * mix(.42, 1.42, smoothstep(0., .9, vTip));`)
        .replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\n normal = normalize(vNormal);')
        .replace('#include <emissivemap_fragment>', `
          float through = pow(max(dot(normalize(vBladeWorld - cameraPosition), uSunDir), 0.), 4.) * vTip;
          totalEmissiveRadiance += diffuseColor.rgb * uSunColor * through * .85 * (1. - uDark) + diffuseColor.rgb * uSkyFill;`);
    };
    mat.customProgramCacheKey = () => `grass-${dry.toFixed(2)}`;
    return mat;
  }
  /** Fewer blades when the governor asks; the ground colour underneath hides the difference. */
  setDensity(keep: number) { this.keep = keep; }
  update(camera: T.Camera, time: number) {
    this.time.value = time;
    const at = camera.position, { near } = this.options, reach = this.reach.value;
    for (const c of this.chunks) {
      const d = Math.max(0, at.distanceTo(c.centre) - c.radius);
      c.mesh.visible = d < reach;
      if (!c.mesh.visible) continue;
      const close = d < near, g = close ? c.near : c.far;
      if (c.mesh.geometry !== g) c.mesh.geometry = g;
      g.instanceCount = Math.floor(c.count * this.keep * (close ? 1 : Math.max(0.35, 1 - (d - near) / (reach * 1.15))));
    }
  }
  get tufts() { return this.chunks.reduce((n, c) => n + c.count, 0); }
  dispose() { this.chunks.forEach((c) => { c.near.dispose(); c.far.dispose(); }); this.material.dispose(); }
}
