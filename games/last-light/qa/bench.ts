// Development-only: measures real frame cost on this device, and drives itself to feel for hitches.
import { GameEngine, initPhysics } from '../src/engine';
import { GameWorld } from '../src/world';
import { MISSIONS, missionVariant } from '../src/missions';
import { defaultSettings } from '../src/save';
import { loadSurfaces } from '../src/surfaces';
import { loadFlora } from '../src/flora';
import { loadFleet } from '../src/fleet';
import { loadStaff } from '../src/staff';
import { driveInput } from '../src/qa-driver';
const canvas = document.getElementById('c') as HTMLCanvasElement, out = document.getElementById('o')!;
const say = (s: string) => (out.textContent = s);
const w = window as any;
(async () => {
  try {
    const t0 = performance.now();
    await Promise.all([initPhysics(), loadSurfaces(), loadFlora(), loadFleet(), loadStaff()]);
    const t1 = performance.now();
    const open = async (m = 0, quality = 'auto') => {
      w.bench?.world?.dispose(); w.bench?.engine?.dispose(); w.bench = null;
      const a = performance.now(), engine = new GameEngine(missionVariant(MISSIONS[m], 0)), b = performance.now();
      const world = new GameWorld(canvas, engine, { ...defaultSettings(), quality: quality as any }), c = performance.now();
      world.finishOpening(); await world.prepare(); const d = performance.now();
      const gl = (world as any).renderer.getContext() as WebGL2RenderingContext, px = new Uint8Array(4);
      const bench = {
        engine, world, live: false, times: { load: t1 - t0, engine: b - a, world: c - b, prepare: d - c },
        /** Average cost of a finished frame, waiting for the GPU each time. */
        cost(z: number, frames = 40) {
          (engine as any).setPose(z); engine.phase = 'driving'; const r = (world as any).rig; r.eye.set(0, 0, 0); r.aim.set(0, 0, 0); r.ready = false;
          for (let i = 0; i < 4; i++) world.render(1 / 60);
          gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
          const s = performance.now(); let cpu = 0;
          for (let i = 0; i < frames; i++) { const q = performance.now(); world.render(1 / 60); cpu += performance.now() - q; gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); }
          const i = (world as any).renderer.info.render;
          return { ms: +((performance.now() - s) / frames).toFixed(2), cpu: +(cpu / frames).toFixed(2), calls: i.calls, tris: i.triangles };
        },
        info: () => ({ size: [canvas.width, canvas.height, (world as any).post.target.width, (world as any).post.target.height], tier: world.tier, ratio: devicePixelRatio }),
        frames: [] as number[],
      };
      w.bench = bench;
      let last = 0;
      const loop = (now: number) => {
        if (w.bench !== bench) return;
        requestAnimationFrame(loop);
        const dt = last ? (now - last) / 1000 : 0; last = now;
        if (!bench.live) return;
        const q = performance.now(); engine.advance(dt, driveInput(engine, false, true)); const p = performance.now() - q; world.render(Math.min(dt, 0.06), dt);
        if (dt) bench.frames.push(dt * 1000);
        if (bench.frames.length % 30 === 0) say(`${(1000 / (bench.frames.slice(-30).reduce((n, x) => n + x, 0) / 30)).toFixed(0)} fps · physics ${p.toFixed(1)} ms · ${engine.progress.toFixed(0)} m`);
      };
      requestAnimationFrame(loop);
      say('ready ' + JSON.stringify(bench.times));
      return bench.times;
    };
    w.openBench = open; await open(); w.benchReady = true;
    const bar = document.createElement('div'); bar.style.cssText = 'position:fixed;left:8px;bottom:8px;display:flex;gap:8px'; document.body.append(bar);
    const button = (name: string, run: () => unknown) => { const b = document.createElement('button'); b.textContent = name; b.style.cssText = 'font:16px system-ui;padding:10px 14px'; b.onclick = () => { say('…'); setTimeout(async () => { try { await run(); } catch (e) { say(String((e as Error).stack || e)); } }, 60); }; bar.append(b); };
    button('Cost', () => {
      const b = w.bench, W = b.world as any, lines: string[] = [JSON.stringify(b.info())];
      const row = (name: string, on: () => void, off: () => void) => { on(); let c: unknown = 'failed'; try { c = b.cost(300, 24); } catch (e) { c = String(e); } off(); lines.push(`${name.padEnd(14)} ${JSON.stringify(c)}`); say(lines.join('\n')); };
      for (const z of [30, 300, 520, 860]) lines.push(`at ${z}`.padEnd(14) + ' ' + JSON.stringify(b.cost(z, 24)));
      const no = () => {};
      row('all @300', no, no);
      row('no shadows', () => { W.renderer.shadowMap.enabled = false; W.sun.castShadow = false; }, () => { W.renderer.shadowMap.enabled = true; W.sun.castShadow = true; });
      row('no grass', () => { W.grass.group.visible = false; }, () => { W.grass.group.visible = true; });
      row('no flora', () => { W.flora.group.visible = false; }, () => { W.flora.group.visible = true; });
      row('no ground', () => { W.chunks.forEach((c: any) => (c.mesh.layers.mask = 0)); }, () => { W.chunks.forEach((c: any) => (c.mesh.layers.mask = 1)); });
      row('no sky slice', () => { W.dome.keep = W.dome.update; W.dome.update = no; }, () => { W.dome.update = W.dome.keep; });
      const post = W.post; const occl = post.occlusion; row('no ao', () => { post.occlusion = null; }, () => { post.occlusion = occl; });
      const rays = post.rays; row('no bloom', () => { post.options = { ...post.options, bloom: false }; post.rays = null; }, () => { post.options = { ...post.options, bloom: true }; post.rays = rays; });
      row('no living', () => { W.living.group.visible = false; }, () => { W.living.group.visible = true; });
      row('no truck', () => { W.truck.root.visible = false; }, () => { W.truck.root.visible = true; });
      row('half pixels', () => { post.setSize(canvas.clientWidth, canvas.clientHeight, W.pixelRatio() * .707); }, () => { post.setSize(canvas.clientWidth, canvas.clientHeight, W.pixelRatio()); });
    });
    const drive = async () => {
      const b = w.bench; b.frames.length = 0; (b.engine as any).setPose(8); b.engine.phase = 'driving'; b.live = true; await new Promise((r) => setTimeout(r, 15000)); b.live = false;
      const f = [...b.frames].sort((x: number, y: number) => x - y), at = (q: number) => f[Math.floor(f.length * q)].toFixed(1);
      say(`frames ${f.length} · p50 ${at(.5)} · p95 ${at(.95)} · p99 ${at(.99)} · max ${f[f.length - 1].toFixed(1)} · over 20ms ${f.filter((x) => x > 20).length} · over 40ms ${f.filter((x) => x > 40).length}\n${JSON.stringify(b.info())} z ${b.engine.progress.toFixed(0)} gov ${b.world.governor.scale}`);
    };
    button('Drive 15 s', drive);
    // A whole race with five rivals, driven by the test pilot: the busiest the game gets.
    const { RaceSession } = await import('../src/race/session'), { TRACKS } = await import('../src/race/tracks'), { pilot } = await import('../src/race/pilot'), { makeMe } = await import('../src/race/net/room');
    TRACKS.forEach((track, n) => button('Race ' + (n + 1), async () => {
      w.bench?.world?.dispose(); w.bench?.engine?.dispose(); w.bench = null; w.race?.dispose();
      const fresh = canvas.cloneNode() as HTMLCanvasElement; (document.getElementById('c') as HTMLElement).replaceWith(fresh);
      const slow: string[] = [], frames: number[] = [], cpu: number[] = []; let last = 0, longest = { ms: 0, at: 0 }, started = performance.now(), ready = 0;
      const race = (w.race = new RaceSession({ canvas: fresh, settings: { ...defaultSettings(), quality: 'auto', sound: false } as any, mode: 'rivals', track, skill: 'normal', name: 'Pilot', color: '#d8cdab', id: makeMe().pid, onHud: () => {}, onFinish: () => {}, onPause: () => {}, onError: (e) => say(String(e)) }));
      await race.start(); ready = performance.now() - started; race.controls.sample = () => ({ ...pilot(race.engine), boost: race.engine.boost > 0.5 });
      const inner = (race as any).advance.bind(race); (race as any).advance = (raw: number, now: number) => { const q = performance.now(); inner(raw, now); cpu.push(performance.now() - q); };
      const watch = (now: number) => {
        if (w.race !== race) return; const dt = last ? now - last : 0; last = now; const e = race.engine; if (dt && e.clock > -3) { frames.push(dt); if (dt > 25) slow.push(`${dt.toFixed(0)}@${e.clock.toFixed(1)}`); if (dt > longest.ms) longest = { ms: dt, at: e.clock }; }
        if (frames.length % 60 === 59) say(`${e.clock.toFixed(0)} s · ${(e.speed * 3.6).toFixed(0)} km/h`);
        if (e.stage !== 'finished' && e.clock < 150) return void requestAnimationFrame(watch);
        const f = [...frames].sort((a, b) => a - b), at = (q: number, a = f) => a[Math.floor(a.length * q)].toFixed(1), c = [...cpu].sort((a, b) => a - b), W = race.scene.world as any, i = W.renderer.info.render;
        const gl = W.renderer.getContext() as WebGL2RenderingContext, px = new Uint8Array(4), s = performance.now(); for (let k = 0; k < 20; k++) { race.scene.render(1 / 60); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); }
        say(`${track.name} ${e.finishTime?.toFixed(2)} s · frames ${f.length} · p50 ${at(.5)} · p95 ${at(.95)} · p99 ${at(.99)} · max ${longest.ms.toFixed(1)} at ${longest.at.toFixed(1)} s · over 20 ms ${f.filter((x) => x > 20).length} · long ${slow.join(' ') || 'none'}\ncpu p50 ${at(.5, c)} p99 ${at(.99, c)} · tier ${W.tier} scale ${W.governor.scale} · target ${W.post.target.width}x${W.post.target.height} · calls ${i.calls} · tris ${i.triangles} · opened in ${ready.toFixed(0)} ms · finished frame ${((performance.now() - s) / 20).toFixed(1)} ms`);
      };
      requestAnimationFrame(watch);
    }));
    MISSIONS.forEach((_, i) => button('Road ' + (i + 1), async () => { const t = await open(i); say(JSON.stringify(t)); }));
  } catch (e) { say(String((e as Error).stack || e)); w.benchError = String(e); }
})();
