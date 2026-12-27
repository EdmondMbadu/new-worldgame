import { El, isVisual, Patch, patch } from './model';

export type Change = El | null;
interface Step { id: string; before: Change; after: Change }
/** How a change can be taken back: by itself, not at all, together with the step before it, or as one of a quick series of small moves. */
export type Undo = boolean | 'join' | 'nudge';
type Heard = (ids: Set<string>, from: 'me' | 'others') => void;
const same = (a: unknown, b: unknown): boolean => a === b || (typeof a === 'object' && typeof b === 'object' && JSON.stringify(a) === JSON.stringify(b));

/** Everything on the board, with an undo that only ever takes back this person's own changes. */
export class Store {
  readonly els = new Map<string, El>();
  /** Goes up with every change. */
  version = 0;
  private sorted: El[] | null = null;
  private undos: Step[][] = []; private redos: Step[][] = []; private nudged = -1e9;
  private heard: Heard[] = [];

  listen(f: Heard): void { this.heard.push(f); }
  get(id: string | undefined): El | undefined { return id ? this.els.get(id) : undefined; }
  /** Items that can be seen, from back to front. */
  get order(): readonly El[] {
    return (this.sorted ??= [...this.els.values()].filter(isVisual).sort((a, b) => a.z - b.z || (a.id < b.id ? -1 : 1)));
  }
  get top(): number { const o = this.order; return o.length ? o[o.length - 1].z + 1 : 1; }
  get bottom(): number { const o = this.order; return o.length ? o[0].z - 1 : 0; }
  get canUndo(): boolean { return this.undos.length > 0; }
  get canRedo(): boolean { return this.redos.length > 0; }

  private apply(changes: Iterable<[string, Change]>, from: 'me' | 'others'): Set<string> {
    const ids = new Set<string>();
    for (const [id, e] of changes) { if (e) this.els.set(id, e); else if (!this.els.delete(id)) continue; ids.add(id); }
    if (ids.size) { this.sorted = null; this.version++; for (const f of this.heard) f(ids, from); }
    return ids;
  }
  /** Changes made here: new items, removed items (null) or changed values. */
  commit(changes: Map<string, El | Patch | null>, undo: Undo = true): void {
    const next = new Map<string, Change>(), step: Step[] = [];
    for (const [id, c] of changes) {
      const now = this.els.get(id) ?? null;
      const after = c === null ? null : 'k' in c && 'id' in c ? (c as El) : now ? patch(now, c) : null;
      if (after === now || (after && now && JSON.stringify(after) === JSON.stringify(now))) continue;
      next.set(id, after); step.push({ id, before: now, after });
    }
    if (!step.length) return;
    if (undo) {
      const last = this.undos[this.undos.length - 1];
      const quick = undo === 'nudge' && performance.now() - this.nudged < 1200; this.nudged = undo === 'nudge' ? performance.now() : -1e9;
      if ((undo === 'join' || quick) && last && step.every((s) => last.some((l) => l.id === s.id))) for (const s of step) last.find((l) => l.id === s.id)!.after = s.after;
      else { this.undos.push(step); if (this.undos.length > 300) this.undos.shift(); }
      this.redos = [];
    }
    this.apply(next, 'me');
  }
  /** Changes made by other people. */
  receive(changes: Map<string, Change>): void { this.apply(changes, 'others'); }

  private replay(step: Step[], to: 'before' | 'after'): string[] {
    const from = to === 'before' ? 'after' : 'before', next = new Map<string, Change>();
    for (const s of step) {
      const now = this.els.get(s.id) ?? null, want = s[to], was = s[from];
      if (!want) { if (now) next.set(s.id, null); }
      else if (!was) next.set(s.id, want);
      else if (now) {
        // Put back only the values this change touched, and only where nobody has changed them since.
        const p: any = {};
        for (const key of new Set([...Object.keys(want), ...Object.keys(was)])) {
          const a = (want as any)[key], b = (was as any)[key], c = (now as any)[key];
          if (!same(a, b) && same(c, b)) p[key] = a;
        }
        if (Object.keys(p).length) next.set(s.id, patch(now, p));
      }
    }
    this.apply(next, 'me');
    return [...next].filter(([, e]) => e).map(([id]) => id);
  }
  undo(): string[] { const s = this.undos.pop(); if (!s) return []; this.redos.push(s); return this.replay(s, 'before'); }
  redo(): string[] { const s = this.redos.pop(); if (!s) return []; this.undos.push(s); return this.replay(s, 'after'); }
}
