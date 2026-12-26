/**
 * The few database operations a race room needs. Firebase Realtime Database
 * provides them on the site (firebase.ts); the hub below provides them in
 * tests and in a local preview (`?mock`), where browser tabs race each other.
 */
export type Patch = Record<string, unknown>;
export type Store = {
  /** The shared clock, in milliseconds. */
  now(): number;
  get(path: string): Promise<any>;
  /** Sets several paths at once, relative to `path`; null deletes. All or nothing. */
  update(path: string, patch: Patch): Promise<void>;
  on(path: string, cb: (value: any) => void, fail?: (e: unknown) => void): () => void;
  /** Every child of `path` as it appears or changes, on its own. */
  onChild(path: string, cb: (key: string, value: any) => void): () => void;
  /** What the server should write by itself if this device drops off. */
  onDrop(path: string, patch: Patch): void;
  connected(cb: (on: boolean) => void): () => void;
  close?(): void;
};
export const TIME = { '.sv': 'timestamp' };
export const denied = (e: any) => /permission|denied/i.test(`${e?.code || ''} ${e?.message || ''}`);
const clone = (v: any) => (v == null ? null : JSON.parse(JSON.stringify(v)));
const parts = (p: string) => String(p).split('/').filter(Boolean);

export class Hub {
  tree: any = {}; skew = 0; protected subs = new Set<{ path: string; cb: (v: any) => void; last?: string }>();
  now() { return Date.now() + this.skew; }
  read(path: string) { let n = this.tree; for (const k of parts(path)) { if (n == null || typeof n !== 'object') return null; n = n[k]; } return n ?? null; }
  stamp(v: any): any {
    if (v && typeof v === 'object') { if (v['.sv'] === 'timestamp') return this.now(); const out: any = {}; for (const [k, x] of Object.entries(v)) { const s = this.stamp(x); if (s != null) out[k] = s; } return Object.keys(out).length ? out : null; }
    return v ?? null;
  }
  put(path: string, value: any) {
    const keys = parts(path), trail: [any, string][] = []; let n = this.tree;
    for (const k of keys.slice(0, -1)) { if (n[k] == null || typeof n[k] !== 'object') { if (value == null) return; n[k] = {}; } trail.push([n, k]); n = n[k]; }
    const last = keys[keys.length - 1]; if (value == null) delete n[last]; else n[last] = value;
    for (const [parent, k] of trail.reverse()) { if (Object.keys(parent[k]).length) break; delete parent[k]; }
  }
  apply(ops: { path: string; value: any }[], quiet = false) { const done = ops.map(({ path, value }) => ({ path, value: this.stamp(clone(value)) })); for (const o of done) this.put(o.path, o.value); if (!quiet) this.changed(done); this.flush(); }
  protected changed(_: { path: string; value: any }[]) { /* other tabs, in the browser hub */ }
  flush() { for (const s of [...this.subs]) { const v = this.read(s.path), text = JSON.stringify(v); if (text !== s.last) { s.last = text; s.cb(clone(v)); } } }
  listen(path: string, cb: (v: any) => void) { const s: { path: string; cb: (v: any) => void; last?: string } = { path, cb }; this.subs.add(s); queueMicrotask(() => { if (this.subs.has(s) && s.last === undefined) { const v = this.read(path); s.last = JSON.stringify(v); cb(clone(v)); } }); return () => void this.subs.delete(s); }
}
/** Shared by every tab of one browser. */
export class TabHub extends Hub {
  private channel = new BroadcastChannel('last-light.race.mock');
  constructor() {
    super();
    this.channel.onmessage = ({ data }) => { if (data.ask) this.channel.postMessage({ tree: this.tree }); else if (data.tree) { if (!Object.keys(this.tree).length) { this.tree = data.tree; this.flush(); } } else { for (const o of data.ops) this.put(o.path, o.value); this.flush(); } };
    this.channel.postMessage({ ask: true });
  }
  protected changed(ops: { path: string; value: any }[]) { this.channel.postMessage({ ops }); }
}
/** `check` lets tests run every read and write past the real security rules first. */
export function hubStore(hub: Hub, check?: { read(path: string): void; write(path: string, patch: Patch): void }): Store & { drop(): void } {
  const dropped: { path: string; patch: Patch }[] = []; const conn = new Set<(on: boolean) => void>();
  const write = (path: string, patch: Patch) => { check?.write(path, patch); hub.apply(Object.entries(patch).map(([k, value]) => ({ path: `${path}/${k}`, value }))); };
  return {
    now: () => hub.now(),
    get: async (path) => { check?.read(path); return clone(hub.read(path)); },
    update: async (path, patch) => write(path, patch),
    on: (path, cb) => { check?.read(path); return hub.listen(path, cb); },
    onChild: (path, cb) => { check?.read(path); const seen: Record<string, string> = {}; return hub.listen(path, (all) => { for (const [k, v] of Object.entries(all || {})) { const text = JSON.stringify(v); if (seen[k] !== text) { seen[k] = text; cb(k, v); } } }); },
    onDrop: (path, patch) => { const i = dropped.findIndex((d) => d.path === path); if (i >= 0) dropped.splice(i, 1); dropped.push({ path, patch }); },
    connected: (cb) => { conn.add(cb); queueMicrotask(() => conn.has(cb) && cb(true)); return () => void conn.delete(cb); },
    drop: () => { conn.forEach((cb) => cb(false)); for (const d of dropped.splice(0)) { try { write(d.path, d.patch); } catch { /* refused, as the server would */ } } },
  };
}
