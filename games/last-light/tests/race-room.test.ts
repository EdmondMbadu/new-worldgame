import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Hub, hubStore, type Patch } from '../src/race/net/store';
import { cleanName, LOBBY_WAIT, makeMe, nameAllowed, normalCode, Room, RoomError, ROOT, type Me } from '../src/race/net/room';
import { decode, encode, FLAG } from '../src/race/net/remote';
// @ts-expect-error a plain script, shared with the rules file
import { raceRules } from '../scripts/race-rules.mjs';

// With `npm i --no-save targaryen`, everything below also runs against the real security rules.
const targaryen: any = await import(/* @vite-ignore */ 'targaryen' as string).then((m) => m.default ?? m).catch(() => null);
const rules = JSON.parse(readFileSync(new URL('../../../database.rules.json', import.meta.url), 'utf8'));
const who = (name: string) => ({ name, color: '#c8402c' });
let hub: Hub;
const guarded = () => {
  if (!targaryen) return hubStore(hub);
  const db = () => targaryen.database(rules, hub.tree, hub.now()).as(null), no = (what: string, info: string) => Object.assign(new Error(`PERMISSION_DENIED ${what}\n${info}`), { code: 'PERMISSION_DENIED' });
  const stamp = (v: any) => hub.stamp(JSON.parse(JSON.stringify(v ?? null)));
  return hubStore(hub, {
    read: (path) => { const r = db().read(path); if (!r.allowed) throw no(`read ${path}`, ''); },
    write: (path, patch: Patch) => { const r = db().update(path, Object.fromEntries(Object.entries(patch).map(([k, v]) => [k, stamp(v)])), { now: hub.now() }); if (!r.allowed) throw no(`write ${path} ${Object.keys(patch).join(' ')}`, process.env.RULES_LOG ? r.info : ''); },
  });
};
const settle = async () => { for (let i = 0; i < 12; i++) await Promise.resolve(); };
const pass = async (ms: number) => { for (let t = 0; t < ms; t += 1000) { await vi.advanceTimersByTimeAsync(1000); await settle(); } };
beforeEach(() => { vi.useFakeTimers({ now: 1798270000000 }); hub = new Hub(); });
afterEach(() => vi.useRealTimers());

describe('race rooms', () => {
  it('ships the rules this protocol needs', () => expect(rules.rules.lightRace).toEqual(raceRules));
  it('runs a private race from lobby to results and back', async () => {
    const a = await Room.create(guarded(), makeMe(), who('Edmond'), { track: 'forest' }), b = await Room.join(guarded(), makeMe(), who('edmond'), a.code.toLowerCase()); await settle();
    expect(a.isHost).toBe(true); expect(b.isHost).toBe(false); expect(b.present.map(([, p]) => p.name)).toEqual(['Edmond', 'edmond 2']);
    await pass(30000); expect(a.view.state!.phase).toBe('lobby'); // private rooms wait for their host
    await b.start(); expect(a.view.state!.phase).toBe('lobby'); // only the host can start
    await a.start(); await settle(); const s = b.view.state!; expect(s.phase).toBe('race'); expect(b.gridOf(s)).toHaveLength(2); expect(s.track).toBe('forest'); expect(s.at).toBeGreaterThan(hub.now());
    const heard: string[] = []; b.onLive = (_, d) => heard.push(d); a.send('one'); a.send('two'); await settle(); expect(heard).toEqual(['one', 'two']);
    await pass(70000); await a.done(61.2); await settle(); expect(a.isOver(hub.now())).toBe(false); await b.done(63.4); await pass(4000); expect(b.view.state!.phase).toBe('race'); await a.again(); await settle(); // results stay up until the host moves on
    expect(b.view.state).toMatchObject({ phase: 'lobby', heat: 2 }); expect(b.view.players[a.me.pid].wins).toBe(1); a.dispose(); b.dispose();
  });
  it('quick match fills one room, starts by itself and moves to the next road', async () => {
    const a = await Room.quick(guarded(), makeMe(), who('Ana'), {}); await pass(2000); const b = await Room.quick(guarded(), makeMe(), who('Ben'), {}); await settle(); expect(b.code).toBe(a.code);
    await pass(LOBBY_WAIT); expect(b.view.state!.phase).toBe('race'); expect(hub.read(`${ROOT}/open`)).toBeNull();
    const c = await Room.quick(guarded(), makeMe(), who('Cy'), {}); expect(c.code).not.toBe(a.code); // too late for that heat
    await pass(75000); await a.done(60); await b.done(62); await pass(16000); expect(b.view.state!.phase).toBe('lobby'); expect(b.view.state!.track).not.toBe('savanna'); [a, b, c].forEach((r) => r.dispose());
  });
  it('hands the room to the next player when the host drops', async () => {
    const line = guarded(), a = await Room.create(line, makeMe(), who('Host'), {}), b = await Room.join(guarded(), makeMe(), who('Next'), a.code); await pass(1000); a.dispose(); line.drop(); await pass(2500);
    expect(b.view.players[a.me.pid].on).toBe(false); expect(b.isHost).toBe(true); await b.start(); await settle(); expect(b.view.state!.phase).toBe('race'); b.dispose();
  });
  it('turns away bad codes, full rooms and names no one should have to read', async () => {
    const a = await Room.create(guarded(), makeMe(), who('Solo'), { max: 2 }); await Room.join(guarded(), makeMe(), who('Two'), a.code).then((r) => r.dispose());
    await expect(Room.join(guarded(), makeMe(), who('Three'), a.code)).rejects.toMatchObject({ code: 'full' }); await expect(Room.join(guarded(), makeMe(), who('X'), 'QQQQ')).rejects.toBeInstanceOf(RoomError); await expect(Room.join(guarded(), makeMe(), who('sh1t'), a.code)).rejects.toMatchObject({ code: 'name' });
    expect(nameAllowed('Espérance')).toBe(true); expect(cleanName('  a <b>  c ')).toBe('a b c'); expect(normalCode('ab-cd9')).toBe('ABCD'); a.dispose();
  });
  it.skipIf(!targaryen)('refuses everything a stranger might try', async () => {
    const line = guarded(), a = await Room.create(line, makeMe(), who('Edmond'), {}), b = await Room.join(guarded(), makeMe(), who('Bea'), a.code); await pass(1000); const base = `${ROOT}/rooms/${a.code}`, evil: Me = makeMe(), at = (key: string, n = 9e15) => `${key}.${String(n).padStart(16, '0')}`;
    const no = (patch: Patch, path = base) => expect(line.update(path, patch)).rejects.toMatchObject({ code: 'PERMISSION_DENIED' });
    await no({ [`pub/live/${a.me.pid}`]: 'x' }); // no proof
    await no({ [`pub/live/${a.me.pid}`]: 'x', [`sec/in/${a.me.pid}`]: at(evil.key) }); // wrong key
    await no({ [`sec/pk/${a.me.pid}`]: evil.key, [`pub/live/${a.me.pid}`]: 'x', [`sec/in/${a.me.pid}`]: at(evil.key) }); // key already claimed
    await no({ [`pub/live/${a.me.pid}`]: 'x', [`sec/in/${b.me.pid}`]: at(b.me.key) }); // someone else's proof
    await no({ [`pub/live/${b.me.pid}`]: 'x', [`sec/in/${b.me.pid}`]: at(b.me.key, 1) }); // an old number
    await no({ 'pub/state/phase': 'race', [`sec/in/${b.me.pid}`]: at(b.me.key) }); // not the host
    await no({ 'pub/host': b.me.pid, [`sec/in/${b.me.pid}`]: at(b.me.key) }); // the host is still here
    await no({ [`pub/players/${b.me.pid}/name`]: 'a name far too long to show', [`sec/in/${b.me.pid}`]: at(b.me.key) }); await no({ [`open/${a.code}`]: { at: { '.sv': 'timestamp' }, n: 1 } }, ROOT);
    expect(() => line.on(`${base}/sec`, () => {})).toThrow(); await expect(line.get(`${base}/sec/pk/${a.me.pid}`)).rejects.toBeTruthy(); a.dispose(); b.dispose();
  });
  it('packs a truck into a short line and back', () => {
    const s = { t: 1798270000123, x: -123.45, y: 7.89, z: 2050.12, yaw: -1.234, speed: 41.2, steer: -0.33, flags: FLAG.boost | FLAG.air, d: 1999.9 }, text = encode(s); expect(text.length).toBeLessThan(52); expect(decode(text)).toEqual(s); expect(decode('nonsense')).toBeNull();
  });
});
