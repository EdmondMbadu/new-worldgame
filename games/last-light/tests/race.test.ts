import { beforeAll, describe, expect, it } from 'vitest';
import { initPhysics } from '../src/engine';
import { RaceEngine } from '../src/race/race-engine';
import { TRACKS } from '../src/race/tracks';
import { Rival } from '../src/race/rivals';
import { pilot } from '../src/race/pilot';

beforeAll(() => initPhysics());
const log = process.env.RACE_LOG ? console.log : () => {};

describe('race tracks', () => {
  it.each(TRACKS)('$name can be raced start to finish on ordinary controls', ({ mission }) => {
    const e = new RaceEngine(mission, 0); e.clock = -1;
    let flights = 0, air = 0, tilt = 0, worst = 0, offs = 0;
    for (let i = 0; i < 60 * 160 && e.stage !== 'finished'; i++) {
      e.raceStep(1 / 60, pilot(e));
      if (e.airTime > 0.3 && air <= 0.3) flights++; air = e.airTime; worst = Math.max(worst, air);
      tilt = Math.max(tilt, 1 - (1 - 2 * (e.rotation.x ** 2 + e.rotation.z ** 2))); if (e.offRoad > 0.5) offs++;
      expect(Number.isFinite(e.position.x + e.position.y + e.position.z)).toBe(true);
    }
    log(mission.title, 'time', e.finishTime?.toFixed(1), 'metres', e.path.total.toFixed(0), 'top km/h', (e.topSpeed * 3.6).toFixed(0), 'flights', flights, 'longest', worst.toFixed(2), 'resets', e.resets, 'bumps', e.events.filter((x) => x.type === 'bump').length, 'off s', (offs / 60).toFixed(1), 'tilt', tilt.toFixed(2));
    expect(e.stage).toBe('finished'); expect(e.finishTime!).toBeGreaterThan(45); expect(e.finishTime!).toBeLessThan(110); expect(e.resets).toBeLessThan(2); expect(flights).toBeGreaterThan(0);
    e.dispose();
  });
  it.each(TRACKS)('rivals finish $name in order of skill without leaving the road', ({ mission }) => {
    const e = new RaceEngine(mission, 0), times: number[] = [];
    for (const skill of ['easy', 'normal', 'hard'] as const) {
      const field = Array.from({ length: 5 }, (_, i) => new Rival(e.path, i, i + 1, skill, 7));
      let t = 0; for (; t < 160 && field.some((r) => r.finished === null); t += 1 / 60) for (const r of field) { r.step(1 / 60, t, { d: -99, offset: 0, racing: false }, field); expect(Math.abs(r.offset)).toBeLessThan(11); }
      const f = field.map((r) => r.finished!); times.push(Math.min(...f)); log(mission.title, skill, f.map((x) => x.toFixed(1)).join(' '));
    }
    expect(times[0]).toBeGreaterThan(times[1]); expect(times[1]).toBeGreaterThan(times[2]);
    e.dispose();
  });
});
describe('handling', () => {
  it('drifts on demand, holds speed through the slide and pays it back', () => {
    const e = new RaceEngine(TRACKS[0].mission, 0); e.clock = 0;
    for (let i = 0; i < 60 * 5; i++) e.raceStep(1 / 60, pilot(e));
    const before = e.speed, boost = (e.boost = 0.2); let slip = 0;
    for (let i = 0; i < 80; i++) { e.raceStep(1 / 60, { ...pilot(e), throttle: 1, brake: 0, steer: i < 60 ? 0.8 : 0.2, drift: true, boost: false }); slip = Math.max(slip, Math.abs(e.slip)); }
    log('drift slip', slip.toFixed(2), 'speed', before.toFixed(1), '→', e.speed.toFixed(1), 'boost', e.boost.toFixed(2));
    expect(slip).toBeGreaterThan(0.18); expect(e.boost).toBeGreaterThan(boost + 0.05); expect(e.speed).toBeGreaterThan(before * 0.6);
    for (let i = 0; i < 40; i++) e.raceStep(1 / 60, { ...pilot(e), drift: false });
    expect(e.events.some((x) => x.type === 'spark')).toBe(true);
    e.dispose();
  });
  it('puts a stuck or fallen truck back on the road by itself', () => {
    const e = new RaceEngine(TRACKS[2].mission, 0); e.clock = 0;
    for (let i = 0; i < 60 * 6; i++) e.raceStep(1 / 60, pilot(e));
    const d = e.d; e.body.setTranslation({ x: e.position.x + 60, y: e.position.y + 3, z: e.position.z }, true);
    for (let i = 0; i < 120; i++) e.raceStep(1 / 60, pilot(e));
    expect(e.resets).toBeGreaterThan(0); expect(e.d).toBeGreaterThan(d - 80); e.dispose();
  });
});
