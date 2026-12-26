import * as T from 'three';
import { describe, expect, it, vi } from 'vitest';
import { fitPortrait, portraitGeometry, type Portrait } from '../src/portraits';
import { FLORA, floraGeometry } from '../src/flora';

describe('clinic cast', () => {
  const styles: Portrait[] = ['bun', 'crop', 'coils', 'wrap', 'silver', 'braids', 'crew'];
  it.each(styles)('builds a complete %s portrait with two working eyelids', (style) => {
    const geometry = portraitGeometry('#905437', style);
    const position = geometry.getAttribute('position');
    expect(geometry.index!.array.every((i) => i < position.count)).toBe(true);
    for (const attr of [...Object.values(geometry.attributes), ...geometry.morphAttributes.position!]) {
      expect(attr.count).toBe(position.count);
      expect(attr.array.every(Number.isFinite)).toBe(true);
    }
    const [blink, smile] = geometry.morphAttributes.position!;
    const sides = new Set<number>();
    for (let i = 0; i < position.count; i++) if (blink.getY(i) !== 0) sides.add(Math.sign(position.getX(i)));
    expect(sides).toEqual(new Set([-1, 1]));
    expect(smile.array.some((v) => v !== 0)).toBe(true);
    geometry.dispose();
  });
  it('blinks and reopens independently of a smile, releasing its resources', () => {
    const head = new T.Bone();
    const actor = fitPortrait(head, '#864431', 'bun');
    const mesh = head.getObjectByName('Portrait') as T.Mesh<T.BufferGeometry, T.MeshStandardMaterial>;
    const disposeGeo = vi.spyOn(mesh.geometry, 'dispose'),
      disposeMat = vi.spyOn(mesh.material, 'dispose');
    actor.smile(0.74);
    const frames = Array.from({ length: 360 }, () => {
      actor.update(1 / 60);
      return mesh.morphTargetInfluences![0];
    });
    const shut = frames.indexOf(1);
    expect(shut).toBeGreaterThanOrEqual(0);
    expect(frames.slice(shut)).toContain(0);
    expect(mesh.morphTargetInfluences![1]).toBe(0.74);
    actor.dispose();
    expect(disposeGeo).toHaveBeenCalledOnce();
    expect(disposeMat).toHaveBeenCalledOnce();
  });
});
it.each(FLORA)('builds the %s within its near and far triangle budgets', (kind) => {
  const near = floraGeometry(kind, 2),
    mid = floraGeometry(kind, 1);
  const triangles = (g: T.BufferGeometry) => (g.index ? g.index.count : g.getAttribute('position').count) / 3;
  expect(triangles(near)).toBeGreaterThanOrEqual(triangles(mid));
  expect(triangles(near)).toBeLessThan(5200);
  expect(triangles(mid)).toBeLessThan(1500);
  for (const g of [near, mid]) {
    const count = g.getAttribute('position').count;
    for (const name of ['position', 'normal', 'uv']) {
      expect(g.getAttribute(name).count).toBe(count);
      expect(Array.from(g.getAttribute(name).array).every(Number.isFinite)).toBe(true);
    }
    g.dispose();
  }
});
