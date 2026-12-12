import * as T from 'three';
import { describe, expect, it, vi } from 'vitest';
import { fitPortrait, portraitGeometry, type Portrait } from '../src/portraits';
import { speciesGeometry, paletteFor } from '../src/biome';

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
it('uses the leaf atlas only for detailed trees', () => {
  const palette = paletteFor(0.55);
  const near = speciesGeometry('mango', 1, palette),
    far = speciesGeometry('mango', 0, palette);
  const uv = near.getAttribute('uv');
  expect(uv.count).toBe(near.getAttribute('position').count);
  expect(uv.array.every((v) => v >= 0 && v <= 1)).toBe(true);
  expect(uv.array.some((v) => v > 0.9)).toBe(true);
  expect(far.hasAttribute('uv')).toBe(false);
  near.dispose();
  far.dispose();
});
it.each(['palm', 'oilpalm'] as const)(
  'keeps the %s silhouette within the near and far triangle budgets',
  (kind) => {
    const palette = paletteFor(0.55);
    const near = speciesGeometry(kind, 1, palette),
      far = speciesGeometry(kind, 0, palette);
    const nearCount = near.getAttribute('position').count;
    expect(nearCount).toBeGreaterThan(far.getAttribute('position').count);
    expect(nearCount / 3).toBeLessThan(1100);
    for (const g of [near, far]) {
      expect(g.getAttribute('position').array.every(Number.isFinite)).toBe(true);
      expect(g.getAttribute('normal').array.every(Number.isFinite)).toBe(true);
      g.dispose();
    }
  },
);
