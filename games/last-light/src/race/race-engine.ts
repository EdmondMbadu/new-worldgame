import { GameEngine, type Input } from '../engine';
import { clamp, forkOffset, isMud, roadDistance, smooth, type Mission } from '../missions';
import { ridgeAt, toRoute } from '../routes';
import { roadY } from '../missions';
import { RacePath } from './path';
import { finishZ } from './tracks';

export type RaceInput = Input & { drift: boolean; boost: boolean; reset: boolean };
export const emptyRaceInput = (): RaceInput => ({ steer: 0, throttle: 0, brake: 0, action: false, drift: false, boost: false, reset: false });
/** Another truck on the road, whoever drives it. Positions are on the ground. */
export type Racer = { id: string; name: string; color: string; x: number; y: number; z: number; vx: number; vz: number; yaw: number; speed: number; d: number; finished: number | null; push?: (x: number, z: number) => void; ghost?: boolean };
export type RaceEvent = 'cell' | 'boost' | 'launch' | 'land' | 'draft' | 'bump' | 'reset' | 'finish' | 'spark' | 'late';
export const RACE = { top: 37.5, boostTop: 47.5, reverse: 7, accel: 13.5, brake: 24, gripYaw: 11, side: 19.5 };
const MASS_CENTRE = 0.83;

/**
 * Racing on the same trucks and terrain. Rapier still carries the body on its
 * suspension and catches every bump, crest and tree; on top of that the tyres
 * are tuned for play: they bite hard, let go when asked, and pay the driver
 * back in boost for a good slide.
 */
export class RaceEngine extends GameEngine {
  path: RacePath;
  stage: 'grid' | 'racing' | 'finished' = 'grid';
  /** Seconds since the lights went green (negative while counting down). */
  clock = -99;
  finishTime: number | null = null;
  boost = 0.35; boosting = false; drifting = 0; driftTime = 0; airTime = 0; airborne = false; drafting = 0; surge = 0; slip = 0; lean = 0; pitchLean = 0; offRoad = 0;
  d = 0; offset = 0; topSpeed = 0; driftBest = 0; flights = 0; resets = 0; bumps = 0; wrongWay = 0;
  racers: Racer[] = [];
  cells: { x: number; y: number; z: number; d: number; taken: number }[];
  events: { type: RaceEvent; at: number; value: number }[] = [];
  private stuck = 0; private launchArmed = 0; private graceUntil = 0; private lastReset = false; private spot = { d: 0, offset: 0 }; private drift = 0;
  constructor(mission: Mission, slot = 0) {
    super(mission);
    this.path = new RacePath(mission);
    this.cells = this.path.cells().map((c) => ({ ...c, taken: -99 }));
    this.phase = 'driving'; this.integrity = 100;
    for (const i of [0, 1, 2, 3]) { this.vehicle.setWheelSuspensionStiffness(i, 46); this.vehicle.setWheelSuspensionCompression(i, 6.2); this.vehicle.setWheelSuspensionRelaxation(i, 7); this.vehicle.setWheelMaxSuspensionForce(i, 26000); this.vehicle.setWheelFrictionSlip(i, 0.0001); this.vehicle.setWheelSideFrictionStiffness(i, 0); }
    this.body.setLinearDamping(0.02); this.body.setAngularDamping(1.6);
    this.place(slot);
  }
  place(slot: number) { const g = this.path.grid(slot); this.putAt(g.d, g.offset, 0); this.spot = { d: g.d, offset: g.offset }; }
  private emit(type: RaceEvent, value = 0) { this.events.push({ type, at: this.elapsed, value }); if (this.events.length > 60) this.events.splice(0, 30); }
  private putAt(d: number, offset: number, speed: number) {
    const p = this.path.pose(d, offset), s = Math.sin(p.yaw), c = Math.cos(p.yaw), ahead = this.path.ground(p.x + s * 1.5, p.z + c * 1.5), behind = this.path.ground(p.x - s * 1.5, p.z - c * 1.5), pitch = -Math.atan2(ahead - behind, 3);
    this.body.setTranslation({ x: p.x, y: Math.max(p.y, (ahead + behind) / 2) + MASS_CENTRE + 0.12, z: p.z }, true);
    const sy = Math.sin(p.yaw / 2), cy = Math.cos(p.yaw / 2), sp = Math.sin(pitch / 2), cp = Math.cos(pitch / 2);
    this.body.setRotation({ x: cy * sp, y: sy * cp, z: -sy * sp, w: cy * cp }, true);
    this.body.setLinvel({ x: s * speed, y: 0, z: c * speed }, true); this.body.setAngvel({ x: 0, y: 0, z: 0 }, true);
    this.world.updateSceneQueries(); this.sync();
    this.previousPosition = { ...this.position }; this.previousRotation = { ...this.rotation }; this.previousSprings.fill(0.45);
    this.drift = this.driftTime = this.drifting = this.surge = this.stuck = 0; this.steering = 0;
  }
  /** Back on the road at the last good place, rolling, briefly untouchable. */
  respawn() { if (this.stage !== 'racing') return; this.putAt(this.spot.d, clamp(this.spot.offset, -3, 3), 9); this.graceUntil = this.elapsed + 1.6; this.resets++; this.emit('reset'); }
  get ghosted() { return this.elapsed < this.graceUntil; }
  get place01() { return clamp((this.d - this.path.start) / this.path.total, 0, 1); }
  advanceRace(delta: number, input: RaceInput) {
    if (!Number.isFinite(delta) || delta < 0 || this.phase !== 'driving') return;
    this.accumulator += Math.min(delta, 0.1); let n = 0;
    while (this.accumulator + 1e-10 >= 1 / 60 && n++ < 6) { this.raceStep(1 / 60, input); this.accumulator = Math.max(0, this.accumulator - 1 / 60); }
  }
  raceStep(dt: number, input: RaceInput) {
    this.previousPosition = { ...this.position }; this.previousRotation = { ...this.rotation };
    this.elapsed += dt; this.clock += dt; this.sync();
    const m = this.mission, body = this.body, p = this.position, q = this.rotation, v = body.linvel(), av = body.angvel();
    const fx = 2 * (q.x * q.z + q.w * q.y), fy = 2 * (q.y * q.z - q.w * q.x), fz = 1 - 2 * (q.x * q.x + q.y * q.y), flat = Math.hypot(fx, fz) || 1;
    const hx = fx / flat, hz = fz / flat, sx = hz, sz = -hx; // driver's left
    const long = v.x * hx + v.z * hz, lat = v.x * sx + v.z * sz, pace = Math.hypot(v.x, v.z);
    const at = this.path.locate(p.x, p.z); this.d = at.d; this.offset = at.offset;
    if (this.stage === 'grid' && this.clock >= 0) {
      this.stage = 'racing';
      // Throttle picked up in the last beat before green: a clean launch.
      if (this.launchArmed > 0.05 && this.launchArmed < 0.75) { this.surge = 1.1; this.emit('launch'); } else if (this.launchArmed >= 0.75) this.emit('late');
    }
    if (this.stage === 'grid') this.launchArmed = input.throttle > 0.3 ? this.launchArmed + dt : 0;
    const live = this.stage === 'racing', done = this.stage === 'finished';
    let throttle = live ? input.throttle : 0, brake = live ? input.brake : done ? clamp(pace / 14, 0.25, 1) : 1, steer = live ? clamp(input.steer, -1, 1) : 0;
    if (done) { const a = this.path.pose(this.d + 9 + pace * 0.4, 0), want = Math.atan2(a.x - p.x, a.z - p.z) - Math.atan2(hx, hz); steer = clamp(-Math.atan2(Math.sin(want), Math.cos(want)) * 2, -1, 1); if (pace < 6 && this.d < this.path.finish + 26) { throttle = 0.35; brake = 0; } }
    let wheels = 0; for (let i = 0; i < 4; i++) if (this.vehicle.wheelIsInContact(i)) wheels++;
    const grounded = wheels >= 2, road = toRoute(m, p.x, p.z), main = Math.abs(at.offset) - this.path.read('width', at.d), fork = forkOffset(m, road.z) > 1 ? roadDistance(m, road.x, road.z) - 4.6 : 99, edge = Math.min(main, fork);
    this.offRoad = smooth(0.7, 4.2, edge);
    const mud = isMud(m, road.x, road.z) ? 1 : 0, wet = m.rain;
    // ---- air
    if (!grounded) { this.airTime += dt; if (this.airTime > 0.22 && !this.airborne) this.airborne = true; }
    else { if (this.airborne) { if (this.airTime > 0.45 && live) { this.flights++; this.boost = Math.min(1, this.boost + Math.min(0.3, this.airTime * 0.2)); } this.emit('land', this.airTime); this.roadPulse = Math.min(1, this.airTime); } this.airborne = false; this.airTime = 0; }
    // ---- slide
    const wants = live && (input.drift || (input.brake > 0.5 && input.throttle > 0.5)) && Math.abs(steer) > 0.2;
    if (!this.drift && wants && long > 11 && grounded) { this.drift = Math.sign(steer); this.driftTime = 0; }
    if (this.drift) {
      this.driftTime += dt; const holding = input.drift || (input.brake > 0.5 && input.throttle > 0.5);
      if ((!holding && Math.abs(this.slip) < 0.16) || long < 7 || (!holding && this.driftTime > 0.25)) {
        if (this.driftTime > 0.75 && live) { this.surge = Math.max(this.surge, this.driftTime > 2 ? 1.25 : this.driftTime > 1.3 ? 0.9 : 0.55); this.emit('spark', this.driftTime); this.driftBest = Math.max(this.driftBest, this.driftTime); }
        this.drift = 0; this.driftTime = 0;
      }
    }
    this.drifting += ((this.drift ? 1 : 0) - this.drifting) * (1 - Math.exp(-dt * 9));
    // ---- slipstream
    let draft = 0;
    for (const r of this.racers) { if (r.ghost || r.finished !== null) continue; const dx = r.x - p.x, dz = r.z - p.z, along = dx * hx + dz * hz, across = Math.abs(dx * sx + dz * sz); if (along > 4.5 && along < 21 && across < 1.9 && r.speed > 16 && long > 18) draft = Math.max(draft, 1 - (along - 4.5) / 22); }
    if (draft && this.drafting < 0.1 && live) this.emit('draft'); this.drafting += (draft - this.drafting) * (1 - Math.exp(-dt * 4));
    // ---- boost
    const asks = live && input.boost && this.boost > (this.boosting ? 0 : 0.08) && !this.airborne; if (asks && !this.boosting) this.emit('boost');
    this.boosting = asks; this.surge = Math.max(0, this.surge - dt);
    if (live) this.boost = clamp(this.boost + dt * ((this.drift ? 0.17 * (0.5 + Math.min(1, Math.abs(this.slip) * 2.2)) : 0) + this.drafting * 0.09 + 0.008) - (asks ? dt * 0.30 : 0), 0, 1);
    const power = asks ? 1 : this.surge > 0 ? 0.8 : 0;
    // ---- drive
    const top = (RACE.top + (RACE.boostTop - RACE.top) * power + this.drafting * 2.6) * (1 - this.offRoad * 0.42 * (1 - power * 0.4)) * (1 - mud * 0.2), left = clamp(1 - Math.pow(Math.max(0, long) / top, 2.2), -1, 1);
    let push = 0;
    if (grounded) {
      if (throttle > 0.02) push = long < -0.5 ? RACE.brake : (RACE.accel + power * 9) * throttle * left; else if (long > top) push = -6;
      if (brake > 0.05 && !this.drift) push = long > 0.6 ? -RACE.brake * brake * (1 - this.offRoad * 0.3) : live && throttle < 0.1 && long > -RACE.reverse ? -8 * brake : push;
      if (throttle < 0.05 && brake < 0.05) push -= Math.sign(long) * Math.min(Math.abs(long) * 0.35, 2.2);
      if (this.stage === 'grid') push = clamp(-long / dt, -30, 30);
    }
    const grip = grounded ? (this.drift ? 1.0 : 9.5) * (1 - this.offRoad * 0.5) * (1 - mud * 0.45) * (1 - wet * 0.25) * (this.elapsed < this.graceUntil ? 1.3 : 1) : 0;
    const shed = lat * (1 - Math.exp(-grip * dt));
    // A slide keeps most of its speed: what the tyres scrub sideways comes back as drive.
    const kept = this.drift ? Math.abs(shed) * 0.82 : Math.abs(shed) * 0.35;
    const fall = this.airTime > 0.05 ? -9.5 * dt : 0;
    body.setLinvel({ x: v.x + (hx * (push * dt + kept)) - sx * shed, y: v.y + (grounded ? fy * push * dt : 0) + fall, z: v.z + (hz * (push * dt + kept)) - sz * shed }, true);
    // ---- turn
    const reach = Math.max(4, Math.abs(long)), limit = Math.min(reach / 6.2, (RACE.side * (1 - wet * 0.12)) / reach) * smooth(0.4, 4, Math.abs(long)) * (long < -0.5 ? -1 : 1);
    let turn = -steer * limit * (1 - this.offRoad * 0.2);
    if (this.drift) turn = -(this.drift * 0.72 + steer * 0.62) * Math.min(reach / 6, 23.5 / reach);
    // Run wide and the verge helps you home: a soft pull and a nudge of the wheel, never enough to steer for you.
    const wide = grounded && live && edge > 0 && edge < 24 && pace > 6 ? smooth(0, 3.2, edge) : 0;
    if (wide) {
      const f = this.path.index(this.d) | 0, side = Math.sign(this.offset), u = body.linvel(), nx = this.path.nx[f] * side, nz = this.path.nz[f] * side, out = u.x * nx + u.z * nz, help = Math.min(wide * clamp(13 + edge * 1.8, 0, 26) * dt, Math.max(0, out + 3.2));
      body.setLinvel({ x: u.x - nx * help, y: u.y, z: u.z - nz * help }, true);
      const home = this.path.pose(this.d + 8, 0).yaw - side * 0.1 - Math.atan2(hx, hz); turn += clamp(Math.atan2(Math.sin(home), Math.cos(home)) * 2.8, -1.5, 1.5) * wide * 0.8;
    }
    const follow = 1 - Math.exp(-dt * (grounded ? (this.drift ? 6 : RACE.gripYaw) : 1.1));
    // Wheels off the ground: the truck levels itself to land on all four.
    const upx = 2 * (q.x * q.y - q.w * q.z), upy = 1 - 2 * (q.x * q.x + q.z * q.z), upz = 2 * (q.y * q.z + q.w * q.x), settle = grounded ? 0 : 6.5;
    let ax = av.x, az = av.z; if (!grounded || upy < 0.8) { const k = (settle || 9) * dt; ax += -upz * k * 1.6 - ax * k * 0.35; az += upx * k * 1.6 - az * k * 0.35; }
    body.setAngvel({ x: ax * (grounded ? 0.965 : 0.99), y: av.y + (turn - av.y) * follow, z: az * (grounded ? 0.95 : 0.99) }, true);
    this.steering += (-steer * (0.5 - clamp(pace / 110, 0, 0.3)) * (this.drift && Math.sign(steer) === this.drift ? -0.35 : 1) - this.steering) * Math.min(1, dt * 13);
    this.slip = Math.atan2(lat, Math.max(4, Math.abs(long)));
    this.lean += (clamp(av.y * long * 0.0052, -0.085, 0.085) - this.lean) * (1 - Math.exp(-dt * 7)); this.pitchLean += (clamp(-push * 0.0028, -0.035, 0.055) - this.pitchLean) * (1 - Math.exp(-dt * 6));
    this.contacts(dt, live);
    // ---- hairpins: a rail along the drop, the rock face on the other side. Either way a scrape, not a fall or a dead stop
    const face = ridgeAt(m, clamp(road.z, 0, m.length)) > 0.12, deck = this.path.read('width', this.d), over = this.offset < 0 ? -this.offset - deck + 1.25 : this.offset - deck + 0.1;
    if ((this.offset < 0 ? this.path.railed(this.d) : face) && over > 0 && over < 5) {
      const f = this.path.index(this.d) | 0, side = Math.sign(this.offset), nx = -this.path.nx[f] * side, nz = -this.path.nz[f] * side, u = body.linvel(), out = -(u.x * nx + u.z * nz), t = body.translation(), back = Math.min(over, 0.45);
      if (out > 3.5) { this.contactSerial++; this.contactStrength = clamp(out / 16, 0.08, 0.5); this.emit('bump', this.contactStrength); }
      body.setTranslation({ x: t.x + nx * back, y: t.y, z: t.z + nz * back }, true); const k = Math.max(0, out) + 1.2; body.setLinvel({ x: u.x * 0.995 + nx * k, y: u.y, z: u.z * 0.995 + nz * k }, true);
    }
    // ---- the world
    for (let i = 0; i < 4; i++) { this.vehicle.setWheelSteering(i, i < 2 ? this.steering : 0); this.vehicle.setWheelEngineForce(i, 0); this.vehicle.setWheelBrake(i, 0); }
    this.vehicle.updateVehicle(dt, undefined, undefined, (c) => c.parent()?.handle !== body.handle && !c.parent()?.isKinematic());
    this.world.step(this.contactQueue);
    let hit = false; this.contactQueue.drainContactForceEvents(() => {}); this.contactQueue.drainCollisionEvents((a, b, start) => { if (start && (this.chassisHandles.has(a) || this.chassisHandles.has(b))) hit = true; });
    const w = body.linvel(), speed = Math.hypot(w.x, w.z), cap = RACE.boostTop + 4; if (speed > cap) body.setLinvel({ x: (w.x * cap) / speed, y: clamp(w.y, -45, 18), z: (w.z * cap) / speed }, true); else if (w.y > 15) body.setLinvel({ x: w.x, y: 15, z: w.z }, true);
    this.sync(); this.sweepPosts();
    if (hit && pace - speed > 2.2) { this.contactSerial++; this.contactStrength = clamp((pace - speed) / 14, 0.08, 1); this.impactPulse = this.contactStrength; this.emit('bump', this.contactStrength); this.drift = 0; }
    this.impactPulse = Math.max(0, this.impactPulse - dt * 3); this.roadPulse *= Math.exp(-dt * 6); this.roadPulse = Math.max(this.roadPulse, this.offRoad * clamp(pace / 40, 0, 0.5));
    this.wheelSpin += ((this.stage === 'grid' ? 0 : this.speed + (this.drift ? 6 : 0) + power * 3) * dt) / 0.43;
    this.throttle = throttle; this.braking = brake > 0.1 && !this.drift && this.stage !== 'grid' ? brake : 0; this.topSpeed = Math.max(this.topSpeed, pace);
    // ---- engine note
    const edges = [0, 9, 17, 25, 33, 99]; if (this.speed > edges[this.gear] && this.gear < 5) { this.gear++; this.shiftPulse = 1; } else if (this.gear > 1 && this.speed < edges[this.gear - 1] - 2.5) this.gear--;
    this.shiftPulse = Math.max(0, this.shiftPulse - dt * 4); const span = clamp((Math.abs(this.speed) - (edges[this.gear - 1] || 0)) / (Math.min(edges[this.gear], 44) - edges[this.gear - 1]), 0, 1.15);
    const rev = this.stage === 'grid' ? 900 + input.throttle * 2700 + (input.throttle > 0.3 ? Math.sin(this.elapsed * 38) * 160 : 0) : 1500 + span * 2900 + throttle * 350 + (grounded ? 0 : 700) + power * 350; this.rpm += (rev - this.rpm) * Math.min(1, dt * 10);
    // ---- cells
    for (const c of this.cells) if (this.elapsed - c.taken > 9 && Math.abs(c.d - this.d) < 30) { const dx = c.x - this.position.x, dz = c.z - this.position.z; if (dx * dx + dz * dz < 6.2 && Math.abs(c.y - this.position.y) < 2.4) { c.taken = this.elapsed; this.boost = Math.min(1, this.boost + 0.12); this.emit('cell'); } }
    // ---- recovery
    const ridge = ridgeAt(m, clamp(road.z, 0, m.length)), fell = ridge > 0.2 && this.position.y < roadY(m, road.z) - 4;
    if (live) {
      if (grounded && edge < -0.6 && ridge < 0.05 && upy > 0.9 && long > 4) this.spot = { d: this.d, offset: this.offset };
      else if (grounded && edge < -0.6 && ridge >= 0.05 && this.d > this.spot.d + 60) this.spot = { d: this.d, offset: 0 };
      this.stuck = (pace < 1.6 && (throttle > 0.3 || upy < 0.5)) || upy < 0.3 || this.airTime > 3.5 ? this.stuck + dt : Math.max(0, this.stuck - dt * 2);
      const facing = long > 3 ? hx * Math.sin(this.path.pose(this.d, 0).yaw) + hz * Math.cos(this.path.pose(this.d, 0).yaw) : 1; this.wrongWay = facing < -0.4 ? this.wrongWay + dt : 0;
      if (fell || this.stuck > 1.1 || edge > 34 || this.position.y < -80 || road.z < -52 || this.wrongWay > 3 || (input.reset && !this.lastReset)) this.respawn();
      if (this.d >= this.path.finish) { this.finishTime = this.clock; this.stage = 'finished'; this.emit('finish', this.clock); }
    } else if (done && (fell || this.d > this.path.finish + 60)) this.putAt(this.path.finish + 20, 0, 0);
    this.lastReset = input.reset; this.progress = clamp(road.z, 0, m.length); this.furthest = Math.max(this.furthest, this.progress); this.distance = Math.max(0, this.path.finish - this.d); this.time = 9999;
    this.wheelSurfaces = [{ name: mud ? 'Mud' : 'Gravel', grip: 1, sideGrip: 1, speed: 1, wet: Math.max(mud, wet) }];
    this.surface = this.offRoad > 0.5 ? 'Verge' : mud ? 'Mud' : 'Gravel';
  }
  /** Truck against truck: two soft circles each, sharing the shove. Kind enough to race side by side. */
  private contacts(dt: number, live: boolean) {
    if (!live || this.ghosted) return;
    const h = this.heading, s = Math.sin(h), c = Math.cos(h), p = this.position, v = this.body.linvel();
    let px = 0, pz = 0, jx = 0, jz = 0;
    for (const r of this.racers) {
      if (r.ghost || Math.abs(r.x - p.x) > 7 || Math.abs(r.z - p.z) > 7 || Math.abs(r.y + MASS_CENTRE - p.y) > 2) continue;
      const rs = Math.sin(r.yaw), rc = Math.cos(r.yaw);
      for (const a of [1.35, -1.35]) for (const b of [1.35, -1.35]) {
        const dx = p.x + s * a - (r.x + rs * b), dz = p.z + c * a - (r.z + rc * b), gap = Math.hypot(dx, dz), overlap = 2.06 - gap; if (overlap <= 0) continue;
        const nx = gap > 0.05 ? dx / gap : c, nz = gap > 0.05 ? dz / gap : -s, closing = -((v.x - r.vx) * nx + (v.z - r.vz) * nz), shove = Math.max(0, closing) * 0.42 + overlap * 5.5;
        jx += nx * shove * 0.5; jz += nz * shove * 0.5; px += nx * overlap * 0.16; pz += nz * overlap * 0.16; r.push?.(-nx * shove * 0.55, -nz * shove * 0.55);
        if (closing > 3) { this.contactSerial++; this.contactStrength = clamp(closing / 16, 0.08, 0.7); this.bumps++; if (closing > 5) this.emit('bump', this.contactStrength); }
      }
    }
    if (px || pz) { const t = this.body.translation(); this.body.setTranslation({ x: t.x + clamp(px, -0.3, 0.3), y: t.y, z: t.z + clamp(pz, -0.3, 0.3) }, true); this.body.setLinvel({ x: v.x + clamp(jx, -7, 7), y: v.y, z: v.z + clamp(jz, -7, 7) }, true); }
    void dt;
  }
  get lastSafe() { return this.spot; }
  /** For placing the finish banner and lights. */
  get finishStation() { return finishZ(this.mission); }
}
