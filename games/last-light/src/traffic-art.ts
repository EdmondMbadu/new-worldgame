import * as T from 'three';
import type { GameEngine } from './engine';
import { clamp } from './missions';
import type { TrafficCar, TrafficFlow } from './traffic-flow';
import { VehicleSet } from './fleet';

/** Local colours: the yellow of the shared taxis, and paint that has seen some sun. */
const PAINTS = ['#d9a221', '#b9bcb6', '#8f2f22', '#2f5f78', '#dcd6c4', '#3f6b4c', '#d9a221', '#5b5f63'].map((c) => new T.Color(c));
/** Everyday traffic: a few shared draws for every car on the road, whatever their number. */
export class TrafficArt {
  /** Lamps throw real light only as the day fades. */
  lightScale = 1;
  group = new T.Group();
  /** Ground positions and speeds of nearby vehicles, for the dust they raise. */
  wakes: { x: number; y: number; z: number; yaw: number; speed: number }[] = [];
  private sets: Record<'car' | 'pickup' | 'van', VehicleSet>;
  private lights: T.SpotLight[] = [];
  private pose = new T.Matrix4(); private lean = new T.Matrix4(); private euler = new T.Euler(); private q = new T.Quaternion(); private at = new T.Vector3(); private one = new T.Vector3(1, 1, 1); private lamps = new T.Vector3();
  constructor(flow: TrafficFlow, low: boolean) {
    const n = Math.max(1, flow.cars.length);
    this.sets = { car: new VehicleSet('car', n, low ? 0 : 34), pickup: new VehicleSet('pickup', n, 0), van: new VehicleSet('van', n, low ? 0 : 34) };
    for (const set of Object.values(this.sets)) this.group.add(set.group);
    // Fixed light count avoids shader recompilation as different cars approach.
    const light = new T.SpotLight('#ffe7ad', 0, 42, 0.4, 0.75, 1.5);
    this.group.add(light, light.target);
    this.lights.push(light);
  }
  get beams() { return this.lights; }
  update(e: GameEngine, alpha: number, reducedMotion: boolean) {
    let nearest: TrafficCar | null = null, best = 85;
    const active = e.phase === 'ready' || e.phase === 'driving';
    for (const set of Object.values(this.sets)) set.begin();
    this.wakes.length = 0;
    if (active) for (const car of e.traffic.cars) {
      const a = car.previous, b = car.pose, distance = Math.hypot(b.x - e.position.x, b.z - e.position.z);
      if (distance > 320 || car.station < -45 || car.station > e.mission.length + 55) continue;
      let turn = b.yaw - a.yaw;
      while (turn > Math.PI) turn -= Math.PI * 2;
      while (turn < -Math.PI) turn += Math.PI * 2;
      this.at.set(a.x + (b.x - a.x) * alpha, a.y + (b.y - a.y) * alpha, a.z + (b.z - a.z) * alpha);
      this.pose.compose(this.at, this.q.setFromEuler(this.euler.set(a.pitch + (b.pitch - a.pitch) * alpha, a.yaw + turn * alpha, 0, 'YXZ')), this.one);
      const bounce = e.phase === 'driving' && !reducedMotion ? Math.sin(car.wheelSpin * 0.7 + car.id) * Math.min(0.018, car.speed * 0.0016) : 0;
      this.lean.makeRotationZ(clamp(-turn * car.speed * 1.5, -0.03, 0.03) + bounce * 0.4).setPosition(0, bounce, 0);
      const kind = car.kind === 'pickup' ? 'pickup' : car.id % 3 === 1 ? 'van' : 'car';
      this.lamps.set(0.5 + this.lightScale * 3.4, car.braking ? 3.6 : 0.35 + this.lightScale * 0.5, 0.12);
      this.sets[kind].add(this.pose, PAINTS[(car.id * 5 + (kind === 'pickup' ? 1 : 0)) % PAINTS.length], this.lamps, distance, car.wheelSpin * (kind === 'pickup' ? 1 : 1.35), 0, this.lean);
      if (car.speed > 3 && distance < 90) this.wakes.push({ x: this.at.x, y: this.at.y, z: this.at.z, yaw: b.yaw, speed: car.speed });
      if (distance < best) { best = distance; nearest = car; }
    }
    for (const set of Object.values(this.sets)) set.end();
    const light = this.lights[0];
    light.intensity = nearest ? 60 * this.lightScale : 0;
    if (nearest) {
      const p = nearest.pose, s = Math.sin(p.yaw), c = Math.cos(p.yaw);
      light.position.set(p.x + s * 2, p.y + 0.85, p.z + c * 2);
      light.target.position.set(p.x + s * 24, p.y - Math.sin(p.pitch) * 24, p.z + c * 24);
    }
  }
  dispose() { for (const set of Object.values(this.sets)) set.dispose(); }
}
