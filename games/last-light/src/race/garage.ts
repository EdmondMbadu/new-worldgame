import { COLORS, makeMe, validMe, cleanName, type Me } from './net/room';
export { COLORS };
import type { Skill } from './rivals';

/** What this device remembers between races: who you are, your colour, and your best runs. */
export type Ghost = { step: number; data: number[] };
export type Best = { time: number; ghost: Ghost };
export type Garage = { name: string; color: string; track: string; skill: Skill; best: Record<string, Best>; me: Me; wins: number; hinted: boolean };
const KEY = 'last-light.race.v1';
/** One identity per tab, kept through a reload, so two tabs on one computer can race each other. */
function tabIdentity(): Me { let m: any = null; try { m = JSON.parse(sessionStorage.getItem(KEY) || 'null'); } catch { /* storage is off */ } if (!validMe(m)) { m = makeMe(); try { sessionStorage.setItem(KEY, JSON.stringify(m)); } catch { /* fine */ } } return m; }
export function readGarage(): Garage {
  let s: any = {}; try { s = JSON.parse(localStorage.getItem(KEY) || '{}') || {}; } catch { /* first visit, or storage is off */ }
  const best: Record<string, Best> = {}; for (const [k, b] of Object.entries((s.best || {}) as Record<string, any>)) if (Number.isFinite(b?.time) && Array.isArray(b?.ghost?.data) && b.ghost.data.length < 20000) best[k] = b;
  return { name: cleanName(s.name) || `Driver ${10 + Math.floor(Math.random() * 90)}`, color: COLORS.includes(s.color) ? s.color : COLORS[0], track: typeof s.track === 'string' ? s.track : 'savanna', skill: ['easy', 'normal', 'hard'].includes(s.skill) ? s.skill : 'normal', best, me: tabIdentity(), wins: Number(s.wins) || 0, hinted: !!s.hinted };
}
export function writeGarage(g: Garage) { try { localStorage.setItem(KEY, JSON.stringify({ ...g, me: undefined })); } catch { /* play on without it */ } }
/** Ten poses a second, in centimetres and hundredths of a radian. */
export class GhostRecorder { data: number[] = []; private next = 0; constructor(public step = 0.1) {} add(t: number, x: number, y: number, z: number, yaw: number) { while (t >= this.next) { this.data.push(Math.round(x * 100), Math.round(y * 100), Math.round(z * 100), Math.round(yaw * 100)); this.next += this.step; } } get ghost(): Ghost { return { step: this.step, data: this.data }; } }
export function ghostAt(g: Ghost, t: number) {
  const n = g.data.length / 4; if (n < 2 || t < 0) return null; const f = t / g.step, i = Math.min(n - 2, Math.floor(f)), k = Math.min(1, f - i); if (f > n + 20) return null; const v = (j: number, o: number) => g.data[j * 4 + o] / 100, turn = v(i + 1, 3) - v(i, 3);
  return { x: v(i, 0) + (v(i + 1, 0) - v(i, 0)) * k, y: v(i, 1) + (v(i + 1, 1) - v(i, 1)) * k, z: v(i, 2) + (v(i + 1, 2) - v(i, 2)) * k, yaw: v(i, 3) + Math.atan2(Math.sin(turn), Math.cos(turn)) * k };
}
export const MEDALS: Record<string, [number, number, number]> = { savanna: [52, 55.5, 62], forest: [56, 60, 69], escarpment: [71.5, 76, 86] };
export const medal = (track: string, time: number) => { const m = MEDALS[track]; return !m ? -1 : time <= m[0] ? 0 : time <= m[1] ? 1 : time <= m[2] ? 2 : -1; };
