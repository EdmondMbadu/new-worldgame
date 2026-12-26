// Development-only: stills from a race in progress.
import { initPhysics } from '../src/engine';
import { defaultSettings } from '../src/save';
import { loadSurfaces } from '../src/surfaces'; import { loadFlora } from '../src/flora'; import { loadFleet } from '../src/fleet'; import { loadStaff } from '../src/staff';
import { RaceEngine } from '../src/race/race-engine'; import { RaceScene, actorOf } from '../src/race/race-scene'; import { Rival } from '../src/race/rivals'; import { TRACKS } from '../src/race/tracks'; import { pilot } from '../src/race/pilot';
const q = new URLSearchParams(location.search), w = window as any, canvas = document.getElementById('c') as HTMLCanvasElement;
(async () => { try {
  await Promise.all([initPhysics(), loadSurfaces(), loadFlora(), loadFleet(), loadStaff()]);
  const t0 = performance.now(), mission = TRACKS[Number(q.get('t') || 0)].mission, e = new RaceEngine(mission, 5), t1 = performance.now(), field = Array.from({ length: 5 }, (_, i) => new Rival(e.path, i, i, 'normal', 3)); e.racers = field; e.clock = -5;
  const scene = new RaceScene(canvas, e, { ...defaultSettings(), quality: (q.get('quality') || 'high') as any }, '#d8cdab', 5), t2 = performance.now(); scene.actors = field.map((r) => actorOf(r, 1)); await scene.prepare();
  w.shots = { e, scene, field, build: { engine: t1 - t0, world: t2 - t1, prepare: performance.now() - t2 },
    /** Races on to a time, drawing only the last moments so the camera settles. */
    at(t: number) { while (e.clock < t && e.elapsed < 200) { const input = pilot(e); if (q.get('drift') && t - e.clock < 0.9) { input.drift = true; input.throttle = 1; input.steer = 0.9; } if (q.get('boost') && t - e.clock < 1.5) { input.boost = true; e.boost = 1; } e.raceStep(1 / 60, input); for (const r of field) r.step(1 / 60, e.clock, { d: e.d, offset: e.offset, racing: true }, field); if (t - e.clock < 1.6 && Math.round(e.elapsed * 60) % 4 === 0) { scene.actors = field.map((r) => actorOf(r, 1)); const cam = (scene.world as any); cam.director(cam.camera, 1 / 15, cam.truck.root.position.set(e.position.x, e.position.y, e.position.z), e.heading); cam.extra(1 / 15, 1); cam.dust.update(1 / 15, 1, 1); } } scene.actors = field.map((r) => actorOf(r, 1)); scene.render(1 / 60); scene.render(1 / 60); const i = (scene.world as any).renderer.info.render; return { calls: i.calls, tris: i.triangles, speed: e.speed, d: e.d }; },
    png: () => { scene.render(0.0001); return canvas.toDataURL('image/jpeg', 0.9); } };
} catch (e) { w.shotError = String((e as Error).stack || e); } })();
