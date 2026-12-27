import type firebase from 'firebase/compat/app';
import { clean, delta, El, fullPages, PAGES, Patch, patch, randomId, tidy } from './model';
import type { Board } from './board';
import type { Change } from './store';

type FS = firebase.firestore.Firestore; type Doc = firebase.firestore.DocumentData;
export interface Timer { len: number; end?: number; left?: number }
export interface Meta { key?: string; open?: boolean; bg?: Board['bg']; timer?: Timer | null; vote?: { on: boolean; max: number } | null }
export type Status = 'loading' | 'saved' | 'saving' | 'offline' | 'denied' | 'failed';
const KEEP = 7 * 864e5, NEAR = 700_000, VALUES = 14_000;
type Kept = Record<string, Record<string, unknown> | null>;

/** Saves the board and brings in what others save. Only the values that changed are sent, so two people can work on the same item: one moves it while the other writes in it. */
export class Sync {
  status: Status = 'loading'; ready = false; meta: Meta = {};
  /** Every item as the server has it, with what was sent since. */
  private readonly known = new Map<string, El>(); private readonly raw = new Map<string, Map<string, string>>(); private readonly loose = new Map<string, string[]>(); private readonly dirty = new Set<string>();
  private timer = 0; private flying = 0; private stopped = false; private restored = false; private shut = false; private tries = 0; private again = 0; private off: () => void = () => {}; private pendingMeta = false; private metaSeen = false; private readonly key: string;
  private readonly boxes: firebase.firestore.CollectionReference<Doc>;

  constructor(private readonly db: FS, private readonly FieldValue: typeof firebase.firestore.FieldValue, private readonly sid: string, private readonly board: Board, private readonly hooks: { status(s: Status): void; meta(m: Meta): void; ready(first: boolean): void; edited(): void }) {
    this.key = `wb:pending:${sid}:${board.me.uid}`; this.boxes = db.collection('solutions').doc(sid).collection('whiteboard');
    board.store.listen((ids, from) => { if (from !== 'me') return; for (const id of ids) this.dirty.add(id); this.plan(); this.hooks.edited(); });
    addEventListener('pagehide', this.leaving); addEventListener('online', this.net); addEventListener('offline', this.net);
  }
  start(): void {
    clearTimeout(this.again); this.off();
    this.off = this.boxes.onSnapshot({ includeMetadataChanges: true }, (snap) => this.arrived(snap), (e) => {
      // The server closed the door. Knock again now and then: the board opens by itself when access is given.
      this.shut = true; if (!this.tries) console.error(`Whiteboard: the database refused to open this board (${e.code}). If its access rules are new, publish them: firebase deploy --only firestore:rules,database`);
      this.set(e.code === 'permission-denied' ? 'denied' : 'failed');
      if (!this.stopped) this.again = window.setTimeout(() => this.start(), Math.min(30000, 3000 * 1.5 ** this.tries++));
    });
  }
  stop(): void {
    if (this.stopped) return; this.flush(); this.stopped = true; this.off(); clearTimeout(this.timer); clearTimeout(this.again);
    removeEventListener('pagehide', this.leaving); removeEventListener('online', this.net); removeEventListener('offline', this.net);
    fullPages.clear();
  }
  private set(s: Status): void { if (s !== this.status) { this.status = s; this.hooks.status(s); } }
  private readonly net = (): void => this.state();
  private state(cached = false): void {
    if (this.status === 'denied' || this.status === 'failed' || !this.ready) { if (!this.ready && !navigator.onLine) this.set('offline'); return; }
    this.set(!navigator.onLine || (cached && !this.flying && !this.dirty.size) ? 'offline' : this.flying || this.dirty.size ? 'saving' : 'saved');
  }

  private arrived(snap: firebase.firestore.QuerySnapshot<Doc>): void {
    if (this.shut) { this.shut = false; this.tries = 0; this.set('loading'); }
    const news = new Map<string, Change>();
    for (const c of snap.docChanges({ includeMetadataChanges: false })) {
      const id = c.doc.id;
      if (id === 'meta') { this.metaSeen = true; const d = c.type === 'removed' ? {} : c.doc.data(); this.meta = d as Meta; this.hooks.meta(this.meta); continue; }
      if (!/^s[0-9a-z]$/.test(id)) continue;
      const page = id[1], els = (c.type === 'removed' ? {} : c.doc.get('els') ?? {}) as Record<string, unknown>, had = this.raw.get(page) ?? new Map<string, string>(), now = new Map<string, string>(); let size = 0, values = 0;
      for (const [k, v] of Object.entries(els)) {
        if (k[0] !== page) continue;
        const json = JSON.stringify(v); size += json.length + k.length + 8; values += json.split('":').length;
        if (had.get(k) === json) { now.set(k, json); continue; }
        // One person removed the item while another changed it: a few loose values are left. The item is gone.
        const e = clean(k, v), was = this.known.get(k); if (!e) { this.loose.set(k, Object.keys(v ?? {})); continue; }
        now.set(k, json); if (was && !delta(was, e)) continue;
        this.known.set(k, e);
        if (!this.dirty.has(k)) { news.set(k, e); continue; }
        // Changed here as well, and not sent yet: keep both changes.
        const here = this.board.store.get(k), mine = here && was ? delta(was, here) : null; if (here && was) news.set(k, mine ? patch(e, mine) : e);
      }
      for (const k of had.keys()) if (!now.has(k)) { this.known.delete(k); this.dirty.delete(k); news.set(k, null); }
      this.raw.set(page, now); // The server allows a page about a megabyte and 40,000 index entries, two for each value.
      if (size > NEAR || values > VALUES) fullPages.add(page); else fullPages.delete(page);
    }
    if (news.size) this.board.store.receive(news);
    if (!this.ready && (!snap.metadata.fromCache || snap.size)) {
      this.ready = true; const first = !this.metaSeen; this.restore(); this.hooks.ready(first);
    }
    this.state(snap.metadata.fromCache);
  }

  /* ---- saving ---- */
  private plan(): void { if (!this.timer) this.timer = window.setTimeout(() => this.flush(), 90); this.state(); }
  private flush(): void {
    clearTimeout(this.timer); this.timer = 0;
    if (!this.dirty.size || this.stopped || !this.ready) return;
    const pages = new Map<string, Record<string, unknown>>(), kept: Kept = {}; let bytes = 0;
    for (const id of this.dirty) {
      const e = this.board.store.get(id), was = this.known.get(id), page = id[0]; if (!e && !was) continue;
      const change = e ? (was ? delta(was, e) : e) : null; if (e && !change) continue;
      if (!pages.has(page)) pages.set(page, {});
      if (change) { const t = tidy(change), send: Record<string, unknown> = {}; for (const [k, v] of Object.entries(t)) { send[k] = v === undefined ? this.FieldValue.delete() : v; t[k] ??= null; } if (!was) for (const k of this.loose.get(id) ?? []) send[k] ??= this.FieldValue.delete(); pages.get(page)![id] = send; kept[id] = t; bytes += JSON.stringify(t).length; this.known.set(id, e!); }
      else { pages.get(page)![id] = this.FieldValue.delete(); kept[id] = null; this.known.delete(id); }
    }
    this.dirty.clear(); if (!pages.size) { this.state(); return; }
    this.backup(kept); if (this.full) this.board.hooks.note('full');
    // One go when it fits; very large pastes are sent page by page.
    const parts = bytes > 3_000_000 ? [...pages].map((p) => [p]) : [[...pages]];
    for (const part of parts) {
      const batch = this.db.batch();
      for (const [page, els] of part) batch.set(this.boxes.doc('s' + page), { els, at: this.FieldValue.serverTimestamp() }, { merge: true });
      this.flying++;
      batch.commit().then(() => { if (this.status === 'denied' || this.status === 'failed') this.set('saving'); this.landed(); }, (e) => {
        this.landed();
        if (e?.code === 'permission-denied') this.set('denied'); else { console.error('Whiteboard: not saved', e); this.set('failed'); }
      });
    }
    this.state();
  }
  private landed(): void { this.flying--; if (!this.flying) this.forget(); this.state(); }
  setMeta(m: Partial<Meta>): void {
    const data: any = { ...m };
    // Whole values are replaced, so nothing of an earlier timer or vote stays behind.
    void this.boxes.doc('meta').set(data, { mergeFields: Object.keys(data) }).catch((e) => { if (e?.code === 'permission-denied') this.set('denied'); });
  }
  /** The first person who may edit gives the board its live channel. True when it was this person. */
  async claim(): Promise<boolean> {
    if (this.pendingMeta) return false; this.pendingMeta = true;
    const ref = this.boxes.doc('meta');
    try {
      return await this.db.runTransaction(async (t) => { const d = await t.get(ref); if (d.get('key')) return false; t.set(ref, { v: 1, key: randomId(28), at: this.FieldValue.serverTimestamp(), by: this.board.me.uid }, { merge: true }); return true; });
    } catch { return false; } finally { this.pendingMeta = false; }
  }

  /* ---- if the connection or the browser goes away before it is saved ---- */
  private backup(kept: Kept): void {
    try { const old = (JSON.parse(localStorage.getItem(this.key) || '{}').els ?? {}) as Kept; for (const [id, v] of Object.entries(kept)) old[id] = v && old[id] ? { ...old[id], ...v } : v; localStorage.setItem(this.key, JSON.stringify({ at: Date.now(), els: old })); } catch { /* too big to keep twice */ }
  }
  private forget(): void { try { localStorage.removeItem(this.key); } catch { /* nothing to do */ } }
  /** Brings back what was not saved last time. Waits until it is known that this person may edit. */
  restore(): void {
    if (!this.board.canEdit || !this.ready || this.restored) return; this.restored = true;
    let last: { at: number; els: Kept } | null = null; try { last = JSON.parse(localStorage.getItem(this.key) || 'null'); } catch { /* unreadable: nothing to restore */ }
    if (!last?.els || Date.now() - last.at > KEEP) return this.forget();
    const out = new Map<string, El | Patch | null>();
    for (const [id, v] of Object.entries(last.els)) {
      const now = this.known.get(id); if (v === null) { if (now) out.set(id, null); continue; }
      const e = clean(id, now ? { ...now, ...v } : v); if (e && (!now || delta(now, e))) out.set(id, e);
    }
    if (out.size) this.board.store.commit(out, false); else this.forget();
  }
  private readonly leaving = (): void => this.flush();
  get unsaved(): boolean { return this.flying > 0 || this.dirty.size > 0; }
  get full(): boolean { return fullPages.size >= PAGES; }
}
