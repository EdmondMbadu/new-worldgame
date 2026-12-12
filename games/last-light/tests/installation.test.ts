import { describe, expect, it } from 'vitest';
import { ARRIVAL } from '../src/arrival';
import { installPose } from '../src/installation';
import { PITCH, modulePosition, roofTop } from '../src/roof-layout';
import { FrameGovernor, sceneRatio } from '../src/quality';

describe('clinic roof', () => {
  it.each([false, true])('leaves safe clearance on both sides of the final module (large=%s)', (large) => {
    const count = large ? 10 : 6;
    const panels = Array.from({ length: count }, (_, i) => modulePosition(i, large));
    for (const panel of panels) {
      expect(panel.y - roofTop(panel.z)).toBeCloseTo(0.215);
      expect(Math.abs(panel.x) + 0.925).toBeLessThan(large ? 9 : 6.5);
      if (panel.x !== 0) expect(Math.abs(panel.x) - 1.85).toBeGreaterThan(1);
      for (const other of panels) {
        if (panel === other) continue;
        expect(Math.abs(panel.x - other.x) >= 1.85 || Math.abs(panel.z - other.z) >= 1.4 * Math.cos(PITCH)).toBe(
          true,
        );
      }
    }
  });
  it('lowers continuously and finishes securing the frame before the ward cut', () => {
    let last = installPose(ARRIVAL.panels);
    expect(last.lift).toBeGreaterThan(0.8);
    for (let t = ARRIVAL.panels; t < ARRIVAL.firstLight; t += 1 / 60) {
      const next = installPose(t);
      expect(next.lift).toBeLessThanOrEqual(last.lift);
      expect(last.lift - next.lift).toBeLessThan(0.012);
      expect(next.lock).toBeGreaterThanOrEqual(last.lock);
      last = next;
    }
    expect(last).toEqual({ lift: 0, pitch: PITCH, lower: 1, lock: 1 });
    expect(installPose(ARRIVAL.panels, true)).toEqual(last);
  });
});
describe('render load', () => {
  it('limits automatic HDR pixel count and preserves manual resolution', () => {
    const ratio = sceneRatio(2, 1, 2, 2560, 1440, true);
    expect(ratio ** 2 * 2560 * 1440).toBeCloseTo(1950000);
    expect(sceneRatio(2, 1, 2, 2560, 1440, false)).toBe(1.5);
    expect(sceneRatio(1, 0.8, 1, 960, 600, true)).toBe(0.8);
  });
  it('reacts to sustained long frames but ignores suspended tabs', () => {
    const g = new FrameGovernor(2, true);
    for (let i = 0; i < 30; i++) g.sample(5);
    expect(g.scale).toBe(1);
    for (let i = 0; i < 18; i++) g.sample(0.31);
    expect(g.scale).toBeLessThan(1);
  });
});
