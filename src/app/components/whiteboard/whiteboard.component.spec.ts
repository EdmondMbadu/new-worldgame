import { Board } from './board/board';
import { along, route } from './board/connect';
import { pathMeets } from './board/geom';
import { clean, delta, El, isId, newId, patch, tidy, voteId } from './board/model';
import { bounds } from './board/paint';
import { decode, encode, recognise } from './board/pen';
import { Store } from './board/store';
import { template, TEMPLATES } from './board/templates';
import { wordsFor } from './board/words';

const note = (id: string, more: Partial<El> = {}): El => ({ id, k: 'note', x: 0, y: 0, w: 200, h: 200, z: 1, ...more });

describe('Whiteboard', () => {
  it('trusts nothing that comes from the network', () => {
    expect(clean('aaaaaa', { k: 'script', x: 0, y: 0 })).toBeNull();
    expect(clean('../meta', { k: 'note', x: 0, y: 0 })).toBeNull();
    expect(clean('aaaaaa', { k: 'note', x: NaN, y: 0 })).toBeNull();
    expect(clean('aaaaaa', { x: 5 })).toBeNull();
    const e = clean('aaaaaa', { k: 'note', x: 1, y: 2, w: -5, h: 9e99, c: 'url(x)', link: 'javascript:alert(1)', src: 'data:text/html,x', t: 'ok', bad: 1 })!;
    expect(e.w).toBe(0); expect(e.h).toBeLessThanOrEqual(1e7);
    expect('c' in e || 'link' in e || 'src' in e || 'bad' in e).toBeFalse();
    expect(e.t).toBe('ok');
  });

  it('sends only what changed, and names what was removed', () => {
    const a = note('aaaaaa', { t: 'one', c: 'gold' }), b = patch(a, { x: 40.004, t: 'two', c: undefined });
    expect(delta(a, a)).toBeNull();
    expect(delta(a, b)).toEqual({ x: 40.004, t: 'two', c: undefined });
    expect(tidy({ x: 1.23456 })).toEqual({ x: 1.23 });
  });

  it('undoes only your own change, and keeps what others did since', () => {
    const s = new Store(); s.receive(new Map([['aaaaaa', note('aaaaaa', { t: 'old' })]]));
    s.commit(new Map([['aaaaaa', { x: 500 }]]));
    s.receive(new Map([['aaaaaa', patch(s.get('aaaaaa')!, { t: 'written by someone else' })]]));
    s.undo();
    expect(s.get('aaaaaa')!.x).toBe(0); expect(s.get('aaaaaa')!.t).toBe('written by someone else');
    s.redo(); expect(s.get('aaaaaa')!.x).toBe(500);
  });

  it('keeps pen strokes exact enough to look the same', () => {
    const pts = Array.from({ length: 80 }, (_, i) => ({ x: 100 + i * 3.3, y: 50 + Math.sin(i / 7) * 40, p: 0.5 })), back = decode(encode(pts, { x: 100, y: 10 }, 4));
    expect(back.length).toBe(80);
    back.forEach((p, i) => { expect(Math.abs(p.x + 100 - pts[i].x)).toBeLessThan(0.13); expect(Math.abs(p.y + 10 - pts[i].y)).toBeLessThan(0.13); });
  });

  it('turns rough shapes into clean ones, and leaves handwriting alone', () => {
    const circle = Array.from({ length: 50 }, (_, i) => ({ x: Math.cos(i / 7.8) * 60, y: Math.sin(i / 7.8) * 58 }));
    expect(recognise(circle)?.k).toBe('ellipse');
    expect(recognise(Array.from({ length: 20 }, (_, i) => ({ x: i * 9, y: i % 2 })))?.k).toBe('line');
    expect(recognise(Array.from({ length: 60 }, (_, i) => ({ x: i * 4, y: Math.sin(i / 2) * 30 })))).toBeNull();
  });

  it('routes connectors from side to side without crossing the items they join', () => {
    const a = note('aaaaaa'), b = note('bbbbbb', { x: 500, y: 320 }), all = new Map([a, b].map((e) => [e.id, e]));
    for (const rt of ['s', 'c', 'e'] as const) {
      const r = route({ id: 'cccccc', k: 'line', x: 0, y: 0, w: 1, h: 1, z: 2, rt, e1: { i: 'aaaaaa', u: 0.5, v: 0.5 }, e2: { i: 'bbbbbb', u: 0.5, v: 0.5 } }, (id) => all.get(id));
      expect(pathMeets(r.pts, { x: 4, y: 4, w: 192, h: 192 })).withContext(rt).toBeFalse();
      expect(pathMeets(r.pts, { x: 504, y: 324, w: 192, h: 192 })).withContext(rt).toBeFalse();
      expect(along(r.pts, 0)).toEqual(r.a);
    }
  });

  it('gives one vote per person and item', () => {
    expect(voteId('aaaaaa', 'u1')).toBe(voteId('aaaaaa', 'u1')); expect(voteId('aaaaaa', 'u1')).not.toBe(voteId('aaaaaa', 'u2'));
    expect(isId(voteId('aaaaaa', 'u1'))).toBeTrue(); expect(voteId('zaaaaa', 'u1')[0]).toBe('z'); expect(isId(newId())).toBeTrue();
  });

  it('makes valid templates in both languages', () => {
    for (const lang of ['en', 'fr']) for (const key of TEMPLATES) {
      const els = template(key, lang), map = new Map(els.map((e) => [e.id, e]));
      expect(map.size).withContext(key).toBe(els.length);
      for (const e of els) { expect(clean(e.id, e)).withContext(key).not.toBeNull(); expect(Number.isFinite(bounds(e, (id) => map.get(id)).x)).toBeTrue(); }
    }
  });

  it('has the same words in English and French', () => {
    const keys = (o: any, p = ''): string[] => Object.entries(o).flatMap(([k, v]) => (v && typeof v === 'object' ? keys(v, `${p}${k}.`) : [p + k]));
    expect(keys(wordsFor('fr'))).toEqual(keys(wordsFor('en')));
  });

  it('keeps a connector in place when the item at its end is deleted, and undoes it in one step', () => {
    const b = new Board({ uid: 'me', name: 'Me', color: '#000000' }, { ui() {}, frame() {}, comment() {}, menu() {}, upload: async () => '', note() {}, open() {}, live() {} }); b.canEdit = true;
    const n = b.make('note', 400, 0, 200, 200), l = b.connector({ x: 0, y: 100 }, { x: 1, y: 1 }, undefined, { i: n.id, u: 0, v: 0.5 });
    b.add([n, l]); b.remove([n.id]);
    const e = b.store.get(l.id)!; expect(e.e2).toBeUndefined(); expect(Math.abs(e.x + e.w - 400)).toBeLessThan(6);
    b.undo(); expect(b.store.get(n.id)).toBeDefined(); expect(b.store.get(l.id)!.e2?.i).toBe(n.id);
  });
});
