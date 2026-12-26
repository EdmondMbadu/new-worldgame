import * as T from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { label, material, materials, box } from './art';

/**
 * The vehicles: the delivery pickup, the loaded estate taxi and the minibus.
 * They are modelled in Blender (see ASSETS.md) with every part's paint, metal,
 * rubber and lamps stored per vertex, so a whole vehicle is one opaque draw
 * plus its glass, and any number of them share the same buffers.
 */
export type VehicleKind = 'pickup' | 'car' | 'van';
type Spec = { wheel: { x: number; y: number; r: number; front: number; rear: number }; lift: number };
/** Wheel centres in model space, and the height of the model's origin above the road. */
export const SPECS: Record<VehicleKind, Spec> = {
  pickup: { wheel: { x: 0.86, y: -0.4, r: 0.43, front: 1.45, rear: -1.5 }, lift: 0.83 },
  car: { wheel: { x: 0.736, y: 0.305, r: 0.305, front: 1.24, rear: -1.2 }, lift: 0 },
  van: { wheel: { x: 0.81, y: 0.335, r: 0.335, front: 1.52, rear: -1.38 }, lift: 0 },
};
const parts = new Map<string, T.BufferGeometry>();
let pending: Promise<void> | null = null;

/** Unpacks one mesh: true positions, and the four surface values in one byte each. */
function unpack(mesh: T.Mesh) {
  const from = mesh.geometry, g = new T.BufferGeometry(), P = from.attributes.position, n = P.count;
  const p = new Float32Array(n * 3), v = new T.Vector3();
  for (let i = 0; i < n; i++) { v.fromBufferAttribute(P, i).applyMatrix4(mesh.matrixWorld); v.toArray(p, i * 3); }
  const a = from.attributes.uv, b = from.attributes.uv1, C = from.attributes.color, N = from.attributes.normal;
  const pbr = new Uint8Array(n * 4), color = new Uint8Array(n * 4), normal = new Int8Array(n * 4);
  for (let i = 0; i < n; i++) {
    pbr[i * 4] = a.getX(i) * 255; pbr[i * 4 + 1] = a.getY(i) * 255; pbr[i * 4 + 2] = b.getX(i) * 255; pbr[i * 4 + 3] = b.getY(i) * 255;
    // Square-root encoding keeps the dark rubber and plastics smooth in eight bits.
    color[i * 4] = Math.sqrt(C.getX(i)) * 255; color[i * 4 + 1] = Math.sqrt(C.getY(i)) * 255; color[i * 4 + 2] = Math.sqrt(C.getZ(i)) * 255; color[i * 4 + 3] = 255;
    v.set(N.getX(i), N.getY(i), N.getZ(i)).normalize(); normal[i * 4] = v.x * 127; normal[i * 4 + 1] = v.y * 127; normal[i * 4 + 2] = v.z * 127;
  }
  g.setAttribute('position', new T.BufferAttribute(p, 3)); g.setAttribute('normal', new T.BufferAttribute(normal, 4, true));
  g.setAttribute('pbr', new T.BufferAttribute(pbr, 4, true)); g.setAttribute('tone', new T.BufferAttribute(color, 4, true));
  g.setIndex(from.index); g.computeBoundingSphere();
  return g;
}
export function loadFleet() {
  return (pending ??= (async () => {
    const gltf = await new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).loadAsync(`${import.meta.env.BASE_URL}models/fleet.glb`);
    gltf.scene.updateMatrixWorld(true);
    gltf.scene.traverse((o) => { if (o instanceof T.Mesh) parts.set(o.name.replace(/[._]?\d{3}$/, ''), unpack(o)); });
  })().catch((e) => { pending = null; throw e; }));
}
export const fleetReady = () => parts.has('pickup');
export const vehiclePart = (name: string) => parts.get(name)!;

const DUST = new T.Color('#8d6a50');
/** Paint, metal, rubber and lamps in one material. `lamps`: head, tail, amber brightness. */
export function bodyMaterial(options: { instanced?: boolean; paint?: T.ColorRepresentation; dust?: number; hero?: boolean } = {}) {
  const paint = { value: new T.Color(options.paint ?? '#d9cfae') }, lamps = { value: new T.Vector3(1.4, 0.5, 0.15) }, dust = { value: options.dust ?? 0.55 };
  const mat: T.MeshStandardMaterial = options.hero ? new T.MeshPhysicalMaterial({ clearcoat: 1, clearcoatRoughness: 0.08 }) : new T.MeshStandardMaterial();
  mat.roughness = 1; mat.metalness = 1; mat.envMapIntensity = 1.25;
  materials.add(mat);
  mat.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, { uPaint: paint, uLamps: lamps, uDust: dust, uDustColor: { value: DUST } });
    shader.vertexShader = `attribute vec4 pbr, tone; varying vec4 vPbr; varying vec3 vTone, vPart, vPaint, vLamps;\n${options.instanced ? 'attribute vec3 lamps, paint;' : 'uniform vec3 uPaint, uLamps;'}\n` + shader.vertexShader
      .replace('#include <begin_vertex>', `#include <begin_vertex>\n vPbr = pbr; vTone = tone.rgb * tone.rgb; vPart = position; ${options.instanced ? 'vPaint = paint; vLamps = lamps;' : 'vPaint = uPaint; vLamps = uLamps;'}`);
    shader.fragmentShader = `varying vec4 vPbr; varying vec3 vTone, vPart, vPaint, vLamps; uniform float uDust; uniform vec3 uDustColor;
      float vh(vec3 p){ p = fract(p * .3183099 + .1); p *= 17.; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
      float vn(vec3 x){ vec3 i = floor(x), f = fract(x); f = f * f * (3. - 2. * f); return mix(mix(mix(vh(i), vh(i + vec3(1,0,0)), f.x), mix(vh(i + vec3(0,1,0)), vh(i + vec3(1,1,0)), f.x), f.y), mix(mix(vh(i + vec3(0,0,1)), vh(i + vec3(1,0,1)), f.x), mix(vh(i + vec3(0,1,1)), vh(i + vec3(1,1,1)), f.x), f.y), f.z); }\n` + shader.fragmentShader
      .replace('#include <color_fragment>', `
        float isPaint = step(.5, vPbr.z);
        diffuseColor.rgb = vTone * mix(vec3(1.), vPaint, isPaint);
        // Laterite climbs the sills and tail, streaked rather than sprayed.
        float grime = vn(vPart * vec3(5., 2.2, 5.)) * .55 + vn(vPart * vec3(17., 6., 17.)) * .45;
        float low = smoothstep(.62, -.28, vPart.y - (vPart.z < -2. ? .25 : 0.));
        float dustAmount = clamp((low * 1.1 - .62 + grime * .75) * uDust, 0., mix(.34, .66, isPaint)) * step(vPbr.w, .1);
        diffuseColor.rgb = mix(diffuseColor.rgb, uDustColor * (.6 + grime * .5), dustAmount);`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = mix(vPbr.x, .93, dustAmount);')
      .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = vPbr.y * (1. - dustAmount);')
      .replace('#include <emissivemap_fragment>', `
        float id = floor(vPbr.w * 4. + .5);
        vec3 glow = id == 1. ? vec3(1., .86, .62) * vLamps.x : id == 2. ? vec3(1., .012, .004) * vLamps.y : id == 3. ? vec3(1., .33, .02) * vLamps.z : vec3(0.);
        totalEmissiveRadiance += glow;`)
      .replace('material.clearcoat = clearcoat;', 'material.clearcoat = clearcoat * isPaint * (1. - dustAmount);');
  };
  mat.customProgramCacheKey = () => `fleet-${options.instanced ? 1 : 0}-${options.hero ? 1 : 0}`;
  return { material: mat, paint: paint.value, lamps: lamps.value, dust };
}
export function glassMaterial() {
  const glass = new T.MeshStandardMaterial({ color: '#0b1214', roughness: 0.05, metalness: 0.2, transparent: true, opacity: 0.62, envMapIntensity: 1.9, depthWrite: false });
  materials.add(glass);
  return glass;
}
type Lamp = { emissiveIntensity: number };
/** One free-standing vehicle for scripted moments. Lamp brightness follows the given materials. */
export function createVehicle(kind: 'car' | 'van' | 'pickup', paint: T.ColorRepresentation, lamps?: { head?: Lamp; tail?: Lamp; amber?: Lamp[] }) {
  const root = new T.Group(), body = bodyMaterial({ paint, dust: 0.75 }), { wheel, lift } = SPECS[kind];
  const mesh = new T.Mesh(vehiclePart(kind === 'pickup' ? 'pickup_lod' : kind), body.material), glass = new T.Mesh(vehiclePart(`${kind}_glass`), glassMaterial());
  mesh.castShadow = mesh.receiveShadow = true; mesh.position.y = glass.position.y = lift; glass.renderOrder = 2;
  mesh.onBeforeRender = () => {
    if (lamps?.head) body.lamps.x = lamps.head.emissiveIntensity;
    if (lamps?.tail) body.lamps.y = lamps.tail.emissiveIntensity;
    if (lamps?.amber) body.lamps.z = Math.max(...lamps.amber.map((l) => l.emissiveIntensity));
  };
  root.add(mesh, glass);
  const wheels: T.Object3D[] = [];
  for (const z of [wheel.front, wheel.rear]) for (const side of [1, -1]) {
    const w = new T.Mesh(vehiclePart(kind === 'pickup' ? 'wheel_lod' : `${kind}_wheel`), body.material), pivot = new T.Group();
    pivot.position.set(side * wheel.x, wheel.y + lift, z); if (side < 0) pivot.rotation.y = Math.PI;
    w.castShadow = true; pivot.add(w); root.add(pivot);
    // The far side is mounted turned round, so it must roll the other way.
    wheels.push({ rotation: { set x(a: number) { w.rotation.x = a * side; }, get x() { return w.rotation.x * side; } } } as unknown as T.Object3D);
  }
  return { root, wheels, lamps: body.lamps };
}

/** The player's truck body: paint, glass, hinged tailgate and wheels, ready for the cargo to be added. */
export function createPickup(root: T.Group, light: boolean, paint: T.ColorRepresentation = '#d8cdab') {
  const body = bodyMaterial({ paint, hero: !light, dust: 0.6 }), glass = glassMaterial();
  const headlights = new T.MeshStandardMaterial(), tail = new T.MeshStandardMaterial();
  headlights.emissiveIntensity = 2.5; tail.emissiveIntensity = 0.7; materials.add(headlights); materials.add(tail);
  const mesh = new T.Mesh(vehiclePart(light ? 'pickup_lod' : 'pickup'), body.material), windows = new T.Mesh(vehiclePart('pickup_glass'), glass);
  mesh.castShadow = mesh.receiveShadow = true; windows.renderOrder = 2;
  mesh.onBeforeRender = () => { body.lamps.x = headlights.emissiveIntensity; body.lamps.y = tail.emissiveIntensity; };
  root.add(mesh, windows);
  const tailgate = new T.Group(); tailgate.position.set(0, 0.425, -2.25);
  const gate = new T.Mesh(vehiclePart('tailgate'), body.material); gate.castShadow = gate.receiveShadow = true;
  tailgate.add(gate); root.add(tailgate);
  box(tailgate, label('LET THERE BE LIGHT', '#eff1df', '#1f5f55', 512, 96), 0, 0.165, -0.092, 1.06, 0.135, 0.006);
  box(root, label('GSL  •  02', '#273a37', '#d5d4b9', 256, 64), 0, 0.02, -2.509, 0.34, 0.092, 0.006);
  const wheels: T.Group[] = [], tires: T.Group[] = [], w = SPECS.pickup.wheel;
  for (const z of [w.front, w.rear]) for (const side of [-1, 1]) {
    const pivot = new T.Group(), hub = new T.Group(), spin = new T.Group(), tyre = new T.Mesh(vehiclePart(light ? 'wheel_lod' : 'wheel'), body.material);
    pivot.position.set(side * w.x, w.y, z); if (side < 0) hub.rotation.y = Math.PI;
    tyre.castShadow = tyre.receiveShadow = true; spin.add(tyre); hub.add(spin); pivot.add(hub); root.add(pivot);
    wheels.push(pivot);
    tires.push({ rotation: { set x(a: number) { spin.rotation.x = a * side; } } } as unknown as T.Group);
  }
  const wipers: T.Group[] = [], dark = material('#101312', 0.7);
  for (const x of [-0.5, 0.28]) {
    const g = new T.Group(); g.position.set(x, 0.875, 1.0); g.rotation.x = -0.73; root.add(g);
    box(g, dark, 0, 0.22, 0, 0.014, 0.44, 0.014); box(g, dark, 0, 0.42, 0, 0.34, 0.02, 0.018); wipers.push(g);
  }
  return { body, headlights, tail, wheels, tires, tailgate, wipers };
}

/** Many vehicles of one kind in a handful of draws: near and far bodies, glass and wheels. */
export class VehicleSet {
  group = new T.Group();
  private near: T.InstancedMesh; private far: T.InstancedMesh; private glass: T.InstancedMesh; private wheels: T.InstancedMesh;
  private body = bodyMaterial({ instanced: true, dust: 0.75 }); private pane = glassMaterial();
  private m = new T.Matrix4(); private w = new T.Matrix4(); private r = new T.Matrix4(); private spec: Spec;
  constructor(kind: VehicleKind, private capacity: number, private closeUp = 38) {
    this.spec = SPECS[kind];
    const make = (name: string, count: number, mat: T.Material, lit: boolean) => {
      const g = new T.BufferGeometry().copy(vehiclePart(name));
      if (lit) for (const a of ['lamps', 'paint']) g.setAttribute(a, new T.InstancedBufferAttribute(new Float32Array(count * 3), 3).setUsage(T.DynamicDrawUsage));
      const mesh = new T.InstancedMesh(g, mat, count);
      mesh.instanceMatrix.setUsage(T.DynamicDrawUsage); mesh.frustumCulled = false; mesh.castShadow = lit; mesh.receiveShadow = lit; mesh.count = 0; this.group.add(mesh); return mesh;
    };
    this.near = make(kind, capacity, this.body.material, true); this.far = make(`${kind}_lod`, capacity, this.body.material, true);
    this.glass = make(`${kind}_glass`, capacity, this.pane, false); this.glass.renderOrder = 2;
    this.wheels = make(kind === 'pickup' ? 'wheel_lod' : `${kind}_wheel`, capacity * 4, this.body.material, true);
  }
  begin() { this.near.count = this.far.count = this.glass.count = this.wheels.count = 0; }
  /** `pose` stands on the road; `drop` lets each wheel follow the ground on its own. */
  add(pose: T.Matrix4, paint: T.Color, lamps: T.Vector3, distance: number, spin: number, steer = 0, lean?: T.Matrix4) {
    if (this.glass.count >= this.capacity) return;
    const body = distance < this.closeUp ? this.near : this.far, { wheel, lift } = this.spec;
    this.m.copy(pose); if (lean) this.m.multiply(lean); this.m.multiply(this.w.makeTranslation(0, lift, 0));
    const i = body.count++; body.setMatrixAt(i, this.m); this.glass.setMatrixAt(this.glass.count++, this.m);
    (body.geometry.attributes.paint as T.InstancedBufferAttribute).setXYZ(i, paint.r, paint.g, paint.b); (body.geometry.attributes.lamps as T.InstancedBufferAttribute).setXYZ(i, lamps.x, lamps.y, lamps.z);
    for (const z of [wheel.front, wheel.rear]) for (const side of [1, -1]) {
      this.w.makeTranslation(side * wheel.x, wheel.y + lift, z);
      this.w.multiply(this.r.makeRotationY((z > 0 ? steer : 0) + (side < 0 ? Math.PI : 0))).multiply(this.r.makeRotationX(spin * side)).premultiply(pose);
      this.wheels.setMatrixAt(this.wheels.count++, this.w);
    }
  }
  end() {
    for (const mesh of [this.near, this.far, this.glass, this.wheels]) {
      mesh.visible = mesh.count > 0; mesh.instanceMatrix.needsUpdate = true;
      if (mesh.geometry.attributes.paint && mesh !== this.wheels) mesh.geometry.attributes.paint.needsUpdate = mesh.geometry.attributes.lamps.needsUpdate = true;
    }
  }
  dispose() { for (const mesh of [this.near, this.far, this.glass, this.wheels]) { mesh.geometry.dispose(); mesh.dispose(); } }
}
