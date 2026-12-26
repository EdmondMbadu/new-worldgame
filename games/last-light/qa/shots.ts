// Development-only: renders any place on any road to a still, without the app shell.
import { GameEngine, initPhysics, emptyInput } from '../src/engine';
import { GameWorld } from '../src/world';
import { MISSIONS, missionVariant } from '../src/missions';
import { defaultSettings } from '../src/save';
const q = new URLSearchParams(location.search);
const canvas = document.getElementById('c') as HTMLCanvasElement;
canvas.style.width = (q.get('w') || 1280) + 'px';
canvas.style.height = (q.get('h') || 720) + 'px';
const settings = { ...defaultSettings(), quality: (q.get('quality') || 'high') as any };
(async () => {
  try {
    await initPhysics(); const { loadSurfaces } = await import('../src/surfaces'); const { loadFlora } = await import('../src/flora'); const { loadStaff } = await import('../src/staff'); const { loadFleet } = await import('../src/fleet'); await Promise.all([loadSurfaces(), loadFlora(), loadStaff(), loadFleet()]);
    const t0 = performance.now();
    const engine = new GameEngine(missionVariant(MISSIONS[Number(q.get('m') || 0)], 0));
    const t1 = performance.now();
    const world = new GameWorld(canvas, engine, settings);
    await (world as any).prepare();
    const t2 = performance.now();
    (window as any).shots = {
      engine, world, build: { engine: t1 - t0, world: t2 - t1 },
      /** Settle the truck at a station, drive briefly, then draw one frame. */
      at(z: number, seconds = 0.6, throttle = 0.5) {
        (engine as any).setPose(z);
        engine.phase = 'driving';
        const input = { ...emptyInput(), throttle };
        for (let i = 0; i < seconds * 60; i++) { engine.step(1 / 60, input); }
        world.finishOpening();
        const rig = (world as any).rig; rig.eye.set(0,0,0); rig.aim.set(0,0,0); rig.ready = false;
        world.render(0.5); world.render(0.5); world.render(1 / 60);
        const i = (world as any).renderer.info.render;
        return { calls: i.calls, tris: i.triangles, z: engine.progress, speed: engine.speed };
      },
      /** Looks at the truck (or anything near it) from a chosen place: offsets in truck space. */
      view(eye: number[], aim: number[], fov = 45) {
        const w = world as any, T = (window as any).__T, p = engine.position, h = engine.heading, c = Math.cos(h), s = Math.sin(h);
        const at = (o: number[]) => new T.Vector3(p.x + o[0] * c + o[2] * s, p.y + o[1], p.z - o[0] * s + o[2] * c);
        w.rig.update = (_: unknown, camera: any) => { camera.position.copy(at(eye)); camera.fov = fov; camera.updateProjectionMatrix(); camera.lookAt(at(aim)); camera.updateMatrixWorld(); };
        w.speedFov = fov; world.render(0.5); w.camera.fov = fov; w.camera.updateProjectionMatrix(); world.render(0.001);
      },
      png: () => { world.render(0); return canvas.toDataURL('image/jpeg', 0.9); },
    };
  } catch (e) { (window as any).shotError = String((e as Error).stack || e); }
})();
