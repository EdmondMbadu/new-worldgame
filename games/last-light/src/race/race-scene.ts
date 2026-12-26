import * as T from 'three';
import { GameWorld } from '../world';
import type { Settings } from '../save';
import { SPECS, VehicleSet, vehiclePart } from '../fleet';
import { label, material, box, batch, cylinder } from '../art';
import { atmospheric } from '../atmosphere';
import { roadWidth, worldHeight } from '../routes';
import { clamp, smooth } from '../missions';
import type { RaceEngine, Racer } from './race-engine';
import type { Rival } from './rivals';

const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
/** One truck to draw: where it stands, how it leans, what its lamps do. */
export type Actor = { racer: Racer; yaw: number; pitch: number; roll: number; lean: number; spin: number; steer: number; braking: boolean; boosting: boolean; slide: number; air: boolean; x: number; y: number; z: number };
export type GhostPose = { x: number; y: number; z: number; yaw: number } | null;

/** The race dressed onto the shared world: rivals, sun cells, gantries, rails, tyre marks and the chase camera. */
export class RaceScene {
  world: GameWorld;
  /** Set each frame by the race: everyone but the player. */
  actors: Actor[] = [];
  ghost: GhostPose = null;
  lookBack = false; showNames = true;
  private set: VehicleSet; private tags = new Map<string, T.Sprite>(); private cells: T.InstancedMesh; private halos: T.InstancedMesh; private ghostMesh: T.Group;
  private marks: Marks; private camYaw = 0; private camReady = false; private eye = new T.Vector3(); private aim = new T.Vector3(); private fov = 60; private shake = 0; private seen = 0; private time = 0; private kick = 0;
  private m = new T.Matrix4(); private q = new T.Quaternion(); private e = new T.Euler(); private v = new T.Vector3(); private one = new T.Vector3(1, 1, 1); private leanM = new T.Matrix4(); private lamps = new T.Vector3(); private color = new T.Color(); private own: { dispose(): void }[] = [];
  constructor(canvas: HTMLCanvasElement, private engine: RaceEngine, private settings: Settings, color: string, racers: number) {
    this.world = new GameWorld(canvas, engine, settings);
    const scene = this.world.scene, m = engine.mission;
    this.world.finishOpening();
    this.world.truck.body.paint.set(color);
    this.set = new VehicleSet('pickup', Math.max(1, racers), settings.quality === 'low' ? 0 : 15); scene.add(this.set.group);
    // ---- sun cells: small lanterns that spin in the air
    const cell = new T.OctahedronGeometry(0.2, 0), glow = new T.MeshStandardMaterial({ color: '#ffd27a', emissive: '#ffb02e', emissiveIntensity: 1.7, roughness: 0.3 });
    this.cells = new T.InstancedMesh(cell, glow, engine.cells.length); this.cells.frustumCulled = false;
    const canvas2 = document.createElement('canvas'); canvas2.width = canvas2.height = 64; const c = canvas2.getContext('2d')!, g = c.createRadialGradient(32, 32, 2, 32, 32, 32); for (let i = 0; i <= 10; i++) g.addColorStop(i / 10, `rgba(255,${200 - i * 5},${105 - i * 7},${(0.42 * Math.pow(1 - i / 10, 3.2)).toFixed(4)})`); c.fillStyle = g; c.fillRect(0, 0, 64, 64);
    const halo = new T.CanvasTexture(canvas2), haloMat = new T.MeshBasicMaterial({ map: halo, transparent: true, depthWrite: false, blending: T.AdditiveBlending }), plane = new T.PlaneGeometry(1.25, 1.25);
    this.halos = new T.InstancedMesh(plane, haloMat, engine.cells.length); this.halos.frustumCulled = false; this.halos.renderOrder = 3; scene.add(this.cells, this.halos);
    this.own.push(cell, glow, halo, haloMat, plane, this.set);
    scene.add(this.gantry(engine.path.start + 3.2, 'START', '#1f5f55'), this.gantry(engine.path.finish, 'FINISH', '#a5552a'), this.rails());
    this.marks = new Marks(); scene.add(this.marks.mesh); this.own.push(this.marks);
    this.ghostMesh = this.makeGhost(); scene.add(this.ghostMesh);
    scene.traverse((o) => { const mat = (o as T.Mesh).material; if (Array.isArray(mat)) mat.forEach(atmospheric); else if (mat) atmospheric(mat); });
    this.world.director = this.camera; this.world.extra = this.frame;
  }
  prepare() { this.actors.forEach((a) => this.draw(a)); return this.world.prepare(); }
  private gantry(d: number, text: string, color: string) {
    const path = this.engine.path, p = path.pose(d, 0), w = path.read('width', d) + 1.5, group = new T.Group(), steel = material('#3b4146', 0.45, 0.7), inner = new T.Group();
    group.position.set(p.x, 0, p.z); group.rotation.y = p.yaw;
    const level = Math.max(...[-w, 0, w].map((o) => { const q = path.pose(d, o); return q.y; }));
    for (const side of [-1, 1]) {
      const foot = path.pose(d, side * w).y;
      for (const [x, z] of [[-0.28, -0.28], [0.28, -0.28], [-0.28, 0.28], [0.28, 0.28]]) box(inner, steel, side * w + x, (foot - 0.4 + level + 6.3) / 2, z, 0.075, level + 6.7 - foot, 0.075, 0.01);
      for (let y = foot + 0.4; y < level + 6; y += 0.72) { box(inner, steel, side * w, y, -0.28, 0.6, 0.05, 0.05); box(inner, steel, side * w, y, 0.28, 0.6, 0.05, 0.05); box(inner, steel, side * w - 0.28, y, 0, 0.05, 0.05, 0.6); box(inner, steel, side * w + 0.28, y, 0, 0.05, 0.05, 0.6); }
      box(inner, material('#c9c2b0', 0.9), side * w, foot + 0.15, 0, 1.1, 0.5, 1.1, 0.06);
    }
    for (const y of [5.1, 6.25]) for (const z of [-0.28, 0.28]) box(inner, steel, 0, level + y, z, w * 2, 0.075, 0.075, 0.01);
    group.add(batch(inner));
    const sign = label(text, '#fff4dc', color, 1024, 128);
    for (const [z, turn] of [[-0.36, Math.PI], [0.36, 0]] as const) { const b = box(group, sign, 0, level + 5.68, z, w * 1.72, 1.02, 0.05); b.rotation.y = turn; }
    const lamp = material('#ffe9bf', 0.4); lamp.emissive.set('#ffcf80'); lamp.emissiveIntensity = 2.2;
    const row = new T.Group(); for (let i = -6; i <= 6; i++) cylinder(row, lamp, (i / 6) * w * 0.92, level + 4.92, -0.28, 0.075, 0.075, 0.09, 10); group.add(batch(row));
    // Chequered paint across the road, following its surface.
    const pos: number[] = [], col: number[] = [], idx: number[] = [], n = 18, half = w - 1.4;
    for (let r = 0; r < 3; r++) for (let i = 0; i < n; i++) { const k = pos.length / 3, on = (i + r) % 2 === 0; for (const [a, b] of [[0, 0], [1, 0], [0, 1], [1, 1]]) { const q = path.pose(d + (r + b) * 0.62, -half + ((i + a) / n) * half * 2); pos.push(q.x, q.y + 0.10, q.z); const t = on ? 0.62 : 0.035; col.push(t, t * 0.96, t * 0.88); } idx.push(k, k + 2, k + 1, k + 1, k + 2, k + 3); }
    const line = new T.BufferGeometry(); line.setAttribute('position', new T.Float32BufferAttribute(pos, 3)); line.setAttribute('color', new T.Float32BufferAttribute(col, 3)); line.setIndex(idx); line.computeVertexNormals();
    const paint = new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.9, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4, side: T.DoubleSide }); const strip = new T.Mesh(line, paint); strip.receiveShadow = true; this.own.push(line, paint);
    const all = new T.Group(); all.add(group, strip); return all;
  }
  /** Steel rail along the open side of each hairpin. */
  private rails() {
    const root = new T.Group(), path = this.engine.path, pos: number[] = [], idx: number[] = [], posts = new T.Group(), wood = material('#6d5a45', 0.9);
    let last = false;
    for (let i = 0, k = 0; i < path.count; i++) {
      if (!path.railed(path.at[i])) { last = false; continue; }
      const p = path.pose(path.at[i], -(path.width[i] - 0.15)), y = p.y; const start = pos.length / 3;
      for (const [h, o] of [[0.42, 0], [0.52, 0.07], [0.60, 0], [0.70, 0.07], [0.80, 0]]) pos.push(p.x + path.nx[i] * o, y + h, p.z + path.nz[i] * o);
      if (last) for (let j = 0; j < 4; j++) { const a = start - 5 + j; idx.push(a, a + 5, a + 1, a + 1, a + 5, a + 6); }
      if (k++ % 2 === 0) box(posts, wood, p.x - path.nx[i] * 0.09, y + 0.3, p.z - path.nz[i] * 0.09, 0.13, 1.15, 0.13, 0.015);
      last = true;
    }
    if (!pos.length) return root;
    const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals();
    const steel = new T.MeshStandardMaterial({ color: '#a7aaa6', roughness: 0.42, metalness: 0.75, side: T.DoubleSide }); const rail = new T.Mesh(g, steel); rail.castShadow = rail.receiveShadow = true; this.own.push(g, steel);
    root.add(rail, batch(posts)); return root;
  }
  private makeGhost() {
    const group = new T.Group(), mat = new T.ShaderMaterial({ transparent: true, depthWrite: false, blending: T.AdditiveBlending, vertexShader: 'varying vec3 vN, vV; void main(){ vec4 p = modelViewMatrix * vec4(position, 1.); vN = normalMatrix * normal; vV = -p.xyz; gl_Position = projectionMatrix * p; }', fragmentShader: 'varying vec3 vN, vV; void main(){ float f = pow(1. - abs(dot(normalize(vN), normalize(vV))), 1.6); gl_FragColor = vec4(vec3(1., .82, .46) * (.09 + f * .6), 1.); }' });
    const add = (name: string, x: number, y: number, z: number) => { const o = new T.Mesh(vehiclePart(name), mat); o.position.set(x, y, z); group.add(o); }, { wheel, lift } = SPECS.pickup;
    add('pickup_lod', 0, lift, 0); for (const z of [wheel.front, wheel.rear]) for (const s of [1, -1]) add('wheel_lod', s * wheel.x, wheel.y + lift, z);
    group.visible = false; this.own.push(mat); return group;
  }
  private tag(r: Racer) {
    let s = this.tags.get(r.id);
    if (!s) {
      const c = document.createElement('canvas'); c.width = 256; c.height = 64; const x = c.getContext('2d')!; x.font = '600 34px "DM Sans", system-ui, sans-serif'; const w = Math.min(236, x.measureText(r.name).width + 44);
      x.fillStyle = 'rgba(12,20,28,.72)'; x.beginPath(); x.roundRect(128 - w / 2, 8, w, 48, 24); x.fill(); x.fillStyle = r.color; x.beginPath(); x.arc(128 - w / 2 + 22, 32, 7, 0, 7); x.fill(); x.fillStyle = '#fff6e3'; x.textBaseline = 'middle'; x.fillText(r.name, 128 - w / 2 + 36, 34, w - 48);
      const map = new T.CanvasTexture(c); map.colorSpace = T.SRGBColorSpace; const mat = new T.SpriteMaterial({ map, transparent: true, depthWrite: false, depthTest: true, fog: false }); s = new T.Sprite(mat); s.renderOrder = 6; this.tags.set(r.id, s); this.world.scene.add(s); this.own.push(map, mat);
    }
    return s;
  }
  private draw(a: Actor) {
    const cam = this.world.camera.position, distance = Math.hypot(a.x - cam.x, a.z - cam.z), night = this.night;
    this.m.compose(this.v.set(a.x, a.y, a.z), this.q.setFromEuler(this.e.set(a.pitch, a.yaw, -a.roll, 'YXZ')), this.one);
    this.leanM.makeRotationZ(a.lean); this.lamps.set(0.4 + night * 3.6, a.braking ? 4 : 0.25 + night * 0.5, a.boosting ? 3 : 0);
    if (distance > 3.4) this.set.add(this.m, this.color.set(a.racer.color), this.lamps, distance, a.spin, a.steer, this.leanM);
    const tag = this.tag(a.racer); tag.visible = this.showNames && distance < 130 && distance > 5; tag.position.set(a.x, a.y + 2.75 + distance * 0.012, a.z); const size = 1.15 + distance * 0.027; tag.scale.set(size * 2, size * 0.5, 1); (tag.material as T.SpriteMaterial).opacity = clamp((130 - distance) / 30, 0, 1) * 0.95;
  }
  get night() { return clamp(((this.world as unknown as { skyNow: { darkness: number } }).skyNow.darkness - 0.05) * 1.3, 0, 1); }
  /** Runs once the player's truck is placed, before the frame is drawn. */
  private frame = (dt: number, alpha: number) => {
    const e = this.engine, truck = this.world.truck.root, dust = this.world.dust; this.time += dt;
    truck.quaternion.multiply(this.q.setFromEuler(this.e.set(e.pitchLean, 0, e.lean, 'YXZ')));
    this.world.truck.body.lamps.z = e.boosting || e.surge > 0 ? 3 : 0;
    for (let i = 0; i < 2; i++) this.world.truck.wheels[i].rotation.y = e.steering;
    this.set.begin();
    for (const a of this.actors) { this.draw(a); const wet = e.mission.rain, d = Math.hypot(a.x - truck.position.x, a.z - truck.position.z); if (!a.air && a.racer.speed > 3 && d < 75) dust.wake(a.x, a.y, a.z, a.yaw, a.racer.speed, Math.abs(a.slide) * 1.4, wet, dt * (d < 30 ? 0.8 : 0.4)); }
    this.set.end(); const alive = new Set(this.actors.map((a) => a.racer.id)); this.tags.forEach((t, id) => { if (!alive.has(id)) t.visible = false; });
    // ---- exhaust, while the stored sunlight pours out
    const h = e.heading, s = Math.sin(h), c = Math.cos(h), p = truck.position;
    if ((e.boosting || e.surge > 0) && dt > 0) for (let i = 0; i < 2; i++) dust.puff(p.x - s * 2.6 - c * 0.62, p.y - 0.12, p.z - c * 2.6 + s * 0.62, s * e.speed * 0.72 - s * 5, 0.3, c * e.speed * 0.72 - c * 5, 0.22, 0.75, 0.2, 0.34, 2);
    // ---- tyre marks
    const sliding = !e.airborne && e.stage !== 'grid' && (Math.abs(e.slip) > 0.13 || (e.braking > 0.5 && e.speed > 9)); this.marks.lay(sliding, p.x - s * 1.5 + c * 0.86, p.z - c * 1.5 - s * 0.86, p.x - s * 1.5 - c * 0.86, p.z - c * 1.5 + s * 0.86, h, clamp(Math.abs(e.slip) * 2.4 + (e.braking > 0.5 ? 0.4 : 0), 0.2, 0.75), (x, z) => worldHeight(e.mission, x, z));
    // ---- cells
    const facing = this.world.camera.quaternion;
    e.cells.forEach((cell, i) => { const gone = e.elapsed - cell.taken, near = smooth(2.5, 6, Math.hypot(cell.x - this.world.camera.position.x, cell.z - this.world.camera.position.z)), k = near * (gone < 0.25 ? 1 + gone * 5 : gone < 9 ? 0 : smooth(9, 9.5, gone)), y = cell.y + Math.sin(this.time * 2.2 + i) * 0.1; this.m.compose(this.v.set(cell.x, y + (gone < 0.25 ? gone * 5 : 0), cell.z), this.q.setFromEuler(this.e.set(0.5, this.time * 2 + i, 0)), this.one.setScalar(Math.max(k, 0.0001))); this.cells.setMatrixAt(i, this.m); this.m.compose(this.v, facing, this.one.setScalar(Math.max(k, 0.0001) * (1 + (gone < 0.25 ? gone * 4 : 0)))); this.halos.setMatrixAt(i, this.m); }); this.one.setScalar(1);
    this.cells.instanceMatrix.needsUpdate = this.halos.instanceMatrix.needsUpdate = true;
    // ---- ghost
    this.ghostMesh.visible = !!this.ghost; if (this.ghost) { this.ghostMesh.position.set(this.ghost.x, this.ghost.y, this.ghost.z); this.ghostMesh.rotation.y = this.ghost.yaw; }
    void alpha;
  };
  /** Low and close, swinging wide in a slide, pulled back and widened by speed. */
  private camera = (camera: T.PerspectiveCamera, dt: number, p: T.Vector3, heading: number) => {
    const e = this.engine, calm = !!this.settings.reducedMotion, k01 = clamp(Math.abs(e.speed) / 38, 0, 1.25), step = Math.max(dt, 0.0001);
    if (e.contactSerial > this.seen) { this.seen = e.contactSerial; this.shake = Math.min(1, this.shake + e.contactStrength); }
    const last = e.events[e.events.length - 1]; if (last && last.at > this.kick && last.type === 'land') { this.kick = last.at; this.shake = Math.min(1, this.shake + clamp(last.value * 0.45, 0, 0.6)); }
    this.shake = Math.max(0, this.shake - dt * 1.9);
    const portrait = camera.aspect < 1, base = portrait ? 72 : 60, power = e.boosting || e.surge > 0 ? 1 : 0;
    if (e.stage === 'grid' && e.clock < -0.9 && !calm) {
      // A slow walk round the grid before the lights.
      const t = clamp((e.clock + 5.2) / 4.3, 0, 1), a = heading + Math.PI * (0.72 - 0.72 * smooth(0, 1, t)) + 0.0, r = 9.5 - t * 1.6; this.eye.set(p.x - Math.sin(a) * r, p.y + 1.0 + t * 1.45, p.z - Math.cos(a) * r); this.aim.set(p.x + Math.sin(heading) * 6 * t, p.y + 0.55, p.z + Math.cos(heading) * 6 * t); this.camYaw = heading; this.camReady = false; this.fov = base - 8 + t * 8;
    } else if (e.stage === 'finished') {
      const t = e.clock - (e.finishTime ?? 0), a = this.camYaw + Math.min(2.4, t * 0.42), r = 7.6 + Math.min(3.5, t * 0.6); const goal = this.v.set(p.x - Math.sin(a) * r, p.y + 1.7 + Math.min(1.6, t * 0.22), p.z - Math.cos(a) * r); this.eye.lerp(goal, 1 - Math.exp(-step * 5)); this.aim.lerp(new T.Vector3(p.x, p.y + 0.5, p.z), 1 - Math.exp(-step * 7)); this.fov += (base - 6 - this.fov) * (1 - Math.exp(-step * 1.6));
    } else {
      const slide = clamp(e.slip, -0.7, 0.7), want = heading + (this.lookBack ? Math.PI : slide * 0.55);
      if (!this.camReady || this.lookBack !== this.wasBack) { this.camYaw = want; }
      this.camYaw = wrap(this.camYaw + wrap(want - this.camYaw) * (1 - Math.exp(-step * (calm ? 12 : 6.5))));
      const s = Math.sin(this.camYaw), c = Math.cos(this.camYaw), dist = (portrait ? 8.6 : 6.9) + k01 * 0.9 + power * 0.7, height = (portrait ? 3.4 : 2.25) + k01 * 0.12;
      const goal = this.v.set(p.x - s * dist, p.y + height, p.z - c * dist), snap = !this.camReady || this.lookBack !== this.wasBack; this.wasBack = this.lookBack;
      // Horizontal follow is rigid, so speed never smears it; height is softened, so bumps do not nod the horizon.
      const y = snap ? goal.y : this.eye.y + (goal.y - this.eye.y) * (1 - Math.exp(-step * (e.airborne ? 5 : 11))); this.eye.set(goal.x, y, goal.z);
      const lead = 9 + k01 * 7, ay = p.y + 0.95 + (e.airborne ? -0.4 : 0); this.aim.set(p.x + s * lead, snap ? ay : this.aim.y + (ay - this.aim.y) * (1 - Math.exp(-step * 9)), p.z + c * lead);
      this.fov += (base + (calm ? 0 : Math.pow(k01, 1.6) * 13 + power * 8) - this.fov) * (1 - Math.exp(-step * 3.4)); this.camReady = true;
    }
    this.eye.y = Math.max(this.eye.y, worldHeight(e.mission, this.eye.x, this.eye.z) + 0.75);
    camera.position.copy(this.eye);
    if (!calm) { const t = this.time * 31, j = this.shake * this.shake * 0.28 + e.offRoad * k01 * 0.035 + (power ? 0.012 : 0) + Math.max(0, k01 - 0.7) * 0.012; camera.position.x += Math.sin(t * 1.13) * j; camera.position.y += Math.sin(t * 1.71 + 2) * j; camera.position.z += Math.sin(t * 0.93 + 4) * j; }
    camera.lookAt(this.aim); if (!calm && e.stage === 'racing') camera.rotateZ(clamp(-e.lean * 0.42 + e.slip * 0.03, -0.06, 0.06));
    camera.fov = this.fov; camera.updateProjectionMatrix(); camera.updateMatrixWorld();
  };
  private wasBack = false;
  render(dt: number, raw = dt) { this.world.render(dt, raw); }
  dispose() { this.own.forEach((o) => o.dispose()); this.world.dispose(); }
}

/** Dark ribbons where tyres slid: a ring of short segments that fades as it is reused. */
class Marks {
  mesh: T.Mesh; private max = 700; private p = new Float32Array(this.max * 12); private a = new Float32Array(this.max * 4); private n = 0; private last: { x: number; z: number }[] | null = null; private g = new T.BufferGeometry(); private mat: T.MeshBasicMaterial;
  constructor() {
    const idx: number[] = []; for (let i = 0; i < this.max; i++) idx.push(i * 4, i * 4 + 2, i * 4 + 1, i * 4 + 1, i * 4 + 2, i * 4 + 3);
    this.g.setAttribute('position', new T.BufferAttribute(this.p, 3).setUsage(T.DynamicDrawUsage)); this.g.setAttribute('shade', new T.BufferAttribute(this.a, 1).setUsage(T.DynamicDrawUsage)); this.g.setIndex(idx);
    this.mat = new T.MeshBasicMaterial({ color: '#2a1a11', transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3, side: T.DoubleSide });
    this.mat.onBeforeCompile = (s) => { s.vertexShader = 'attribute float shade; varying float vShade;\n' + s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvShade = shade;'); s.fragmentShader = 'varying float vShade;\n' + s.fragmentShader.replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.a *= vShade;'); };
    this.mesh = new T.Mesh(this.g, this.mat); this.mesh.frustumCulled = false; this.mesh.renderOrder = 1;
  }
  lay(on: boolean, lx: number, lz: number, rx: number, rz: number, yaw: number, strength: number, ground: (x: number, z: number) => number) {
    if (!on) { this.last = null; return; }
    const now = [{ x: lx, z: lz }, { x: rx, z: rz }]; if (!this.last) { this.last = now; return; }
    if (Math.hypot(now[0].x - this.last[0].x, now[0].z - this.last[0].z) < 0.55) return;
    const wx = Math.cos(yaw) * 0.13, wz = -Math.sin(yaw) * 0.13;
    for (const i of [0, 1]) { const k = (this.n++ % this.max) * 12, A = this.last[i], B = now[i]; [[A.x - wx, A.z - wz], [A.x + wx, A.z + wz], [B.x - wx, B.z - wz], [B.x + wx, B.z + wz]].forEach(([x, z], j) => { this.p[k + j * 3] = x; this.p[k + j * 3 + 1] = ground(x, z) + 0.085; this.p[k + j * 3 + 2] = z; this.a[(k / 12) * 4 + j] = strength; }); }
    this.last = now; this.g.attributes.position.needsUpdate = this.g.attributes.shade.needsUpdate = true;
  }
  dispose() { this.g.dispose(); this.mat.dispose(); }
}
/** Rival → what the scene needs, blended between physics steps. */
export const actorOf = (r: Rival, alpha: number): Actor => {
  const a = r.previous, mix = (x: number, y: number) => x + (y - x) * alpha;
  return { racer: r, x: mix(a.x, r.x), y: mix(a.y, r.y), z: mix(a.z, r.z), yaw: a.yaw + wrap(r.yaw - a.yaw) * alpha, pitch: mix(a.pitch, r.pitch), roll: mix(a.roll, r.roll), lean: r.lean, spin: r.spin, steer: r.steer, braking: r.braking, boosting: r.boosting > 0, slide: r.slide, air: r.air > 0.05 };
};
export { roadWidth };
