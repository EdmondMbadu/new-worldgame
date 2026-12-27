/** What a board is made of. Every item is one small, flat record, saved on its own, so people can work on different items at once. */
export type Kind = 'pen' | 'note' | 'shape' | 'text' | 'line' | 'image' | 'frame' | 'stamp' | 'comment' | 'reply' | 'vote';
export type ShapeName =
  | 'rect' | 'round' | 'ellipse' | 'diamond' | 'triangle' | 'pill' | 'hexagon' | 'parallelogram'
  | 'cylinder' | 'cloud' | 'bubble' | 'star' | 'arrow';
export type FontName = 'sans' | 'serif' | 'hand' | 'mono';
/** Where a connector is attached: an item, and a spot on it (0–1). The centre means "whichever side faces the other end". */
export interface Bind { i: string; u: number; v: number }

export interface El {
  readonly id: string;
  readonly k: Kind;
  readonly x: number; readonly y: number; readonly w: number; readonly h: number;
  /** Rotation, in radians. */
  readonly r?: number;
  /** Stacking order: higher is in front. */
  readonly z: number;
  /** Who made it. */
  readonly by?: string; readonly n?: string;
  readonly g?: string; readonly lock?: 1;
  /** Colour name or #hex, fill (0 none, 1 tint, 2 solid), line width, dash (0 solid, 1 dashed, 2 dotted), opacity. */
  readonly c?: string; readonly f?: 0 | 1 | 2; readonly s?: number; readonly d?: 0 | 1 | 2; readonly o?: number;
  /** Words. */
  readonly t?: string; readonly fs?: number; readonly ff?: FontName; readonly a?: 'l' | 'c' | 'r'; readonly va?: 't' | 'm' | 'b';
  readonly b?: 1; readonly i?: 1; readonly u?: 1; readonly st?: 1;
  /** Text box with a width set by hand. */
  readonly fw?: 1;
  readonly link?: string;
  readonly sh?: ShapeName;
  /** Pen points, and the size they were drawn at. */
  readonly p?: string; readonly pw?: number; readonly ph?: number; readonly hl?: 1;
  /** Connectors: route (straight, curved, elbow), bend, ends (0 plain, 1 arrow, 2 triangle, 3 dot) and attachments. */
  readonly rt?: 's' | 'c' | 'e'; readonly bend?: number; readonly m1?: number; readonly m2?: number; readonly e1?: Bind; readonly e2?: Bind;
  readonly src?: string; readonly alt?: string;
  /** Comments: when, what it belongs to, and whether it is settled. Votes use `on` too. */
  readonly at?: number; readonly on?: string; readonly done?: 1; readonly pid?: string;
}
export type Patch = Partial<Omit<El, 'id' | 'k'>>;

const KINDS = new Set<Kind>(['pen', 'note', 'shape', 'text', 'line', 'image', 'frame', 'stamp', 'comment', 'reply', 'vote']);
export const SHAPES: ShapeName[] = ['rect', 'round', 'ellipse', 'diamond', 'triangle', 'pill', 'hexagon', 'parallelogram', 'cylinder', 'cloud', 'bubble', 'star', 'arrow'];
const SHAPE_SET = new Set<string>(SHAPES);
const FONTS = new Set<string>(['sans', 'serif', 'hand', 'mono']);
const ABC = '0123456789abcdefghijklmnopqrstuvwxyz';
/** The first letter of an id says which saved page of the board the item lives on. */
export const PAGES = 36;

export function randomId(length = 12): string {
  const bytes = crypto.getRandomValues(new Uint8Array(length));
  let id = '';
  for (const b of bytes) id += ABC[b % 36];
  return id;
}
/** Pages of the board that have no room left; new items go on the others. */
export const fullPages = new Set<string>();
export function newId(): string {
  let page = ABC[Math.floor(Math.random() * PAGES)];
  for (let i = 0; fullPages.has(page) && i < 200; i++) page = ABC[Math.floor(Math.random() * PAGES)];
  return page + randomId(11);
}
/** The same person voting for the same item always writes the same record. */
export function voteId(target: string, uid: string): string {
  let a = 0x811c9dc5, b = 0x1000193;
  for (const ch of `${target}|${uid}`) { const c = ch.charCodeAt(0); a = Math.imul(a ^ c, 0x01000193) >>> 0; b = Math.imul(b + c, 0x85ebca6b) >>> 0; }
  return target[0] + 'v' + (a.toString(36) + b.toString(36)).padStart(10, '0').slice(0, 12);
}
export const isId = (v: unknown): v is string => typeof v === 'string' && /^[0-9a-z]{6,24}$/.test(v);
export const isVisual = (e: El): boolean => e.k !== 'reply' && e.k !== 'vote' && e.k !== 'comment';
export const isBox = (e: El): boolean => e.k === 'note' || e.k === 'shape' || e.k === 'image' || e.k === 'text' || e.k === 'stamp' || e.k === 'frame';
export const hasText = (e: El): boolean => e.k === 'note' || e.k === 'shape' || e.k === 'text' || e.k === 'line' || e.k === 'frame';

const num = (v: unknown, lo: number, hi: number): number | undefined =>
  typeof v === 'number' && Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : undefined;
const str = (v: unknown, max: number): string | undefined => typeof v === 'string' && v !== '' ? v.slice(0, max) : undefined;
export const cleanColor = (v: unknown): string | undefined =>
  typeof v === 'string' && (/^[a-z]{2,10}$/.test(v) || /^#[0-9a-f]{6}$/i.test(v)) ? v : undefined;
/** Only web and mail links are ever kept or opened. */
export function cleanLink(v: unknown): string | undefined {
  if (typeof v !== 'string') return undefined;
  let s = v.trim().slice(0, 2000);
  if (!s) return undefined;
  if (!/^[a-z][a-z0-9+.-]*:/i.test(s)) s = (/^[^\s@/]+@[^\s@/]+\.[a-z]{2,}$/i.test(s) ? 'mailto:' : 'https://') + s;
  try { const u = new URL(s); return ['http:', 'https:', 'mailto:'].includes(u.protocol) ? u.href : undefined; } catch { return undefined; }
}
const cleanSrc = (v: unknown): string | undefined => typeof v === 'string' && v.length < 3000 && /^(https:\/\/|blob:|http:\/\/(localhost|127\.0\.0\.1)[:/]|data:image\/(png|jpeg|webp);base64,)/.test(v) ? v : undefined;
function cleanBind(v: any): Bind | undefined {
  if (!v || typeof v !== 'object' || !isId(v.i)) return undefined;
  const u = num(v.u, 0, 1), w = num(v.v, 0, 1);
  return u === undefined || w === undefined ? undefined : { i: v.i, u, v: w };
}
const BIG = 1e7;
/** Anything that comes from the network passes through here before the board trusts it. */
export function clean(id: string, raw: any): El | null {
  if (!isId(id) || !raw || typeof raw !== 'object' || !KINDS.has(raw.k)) return null;
  const signed = raw.k === 'line';
  const x = num(raw.x, -BIG, BIG), y = num(raw.y, -BIG, BIG), z = num(raw.z, -1e12, 1e12) ?? 0;
  const w = num(raw.w, signed ? -BIG : 0, BIG) ?? 0, h = num(raw.h, signed ? -BIG : 0, BIG) ?? 0;
  if (x === undefined || y === undefined) return null;
  const e: any = { id, k: raw.k, x, y, w, h, z };
  const put = (key: string, v: unknown) => { if (v !== undefined && v !== 0 && v !== '') e[key] = v; };
  put('r', num(raw.r, -7, 7)); put('by', str(raw.by, 128)); put('n', str(raw.n, 80)); put('g', isId(raw.g) ? raw.g : undefined);
  put('lock', raw.lock ? 1 : undefined); put('c', cleanColor(raw.c)); put('f', [1, 2].includes(raw.f) ? raw.f : undefined);
  put('s', num(raw.s, 0.5, 80)); put('d', [1, 2].includes(raw.d) ? raw.d : undefined); put('o', num(raw.o, 0.05, 1));
  put('t', str(raw.t, 20000)); put('fs', num(raw.fs, 4, 800)); put('ff', FONTS.has(raw.ff) ? raw.ff : undefined);
  put('a', ['l', 'c', 'r'].includes(raw.a) ? raw.a : undefined); put('va', ['t', 'm', 'b'].includes(raw.va) ? raw.va : undefined);
  for (const k of ['b', 'i', 'u', 'st', 'fw', 'hl', 'done']) put(k, raw[k] ? 1 : undefined);
  put('link', raw.link ? cleanLink(raw.link) : undefined); put('sh', SHAPE_SET.has(raw.sh) ? raw.sh : undefined);
  put('p', str(raw.p, 200000)); put('pw', num(raw.pw, 0, BIG)); put('ph', num(raw.ph, 0, BIG));
  put('rt', ['s', 'c', 'e'].includes(raw.rt) ? raw.rt : undefined); put('bend', num(raw.bend, -BIG, BIG));
  put('m1', num(raw.m1, 0, 3)); put('m2', num(raw.m2, 0, 3)); put('e1', cleanBind(raw.e1)); put('e2', cleanBind(raw.e2));
  put('src', cleanSrc(raw.src)); put('alt', str(raw.alt, 300)); put('at', num(raw.at, 0, 1e14)); put('on', isId(raw.on) ? raw.on : undefined);
  put('pid', isId(raw.pid) ? raw.pid : undefined);
  if (e.k === 'pen' && !e.p) return null;
  if ((e.k === 'reply' && !e.pid) || (e.k === 'vote' && !e.on)) return null;
  return e as El;
}
/** Equal, give or take the rounding that numbers get when they are sent and saved. */
export const same = (a: any, b: any): boolean =>
  typeof a === 'number' && typeof b === 'number' ? Math.abs(a - b) < 0.02 : (a ?? null) === (b ?? null) || (!!a && !!b && typeof a === 'object' && typeof b === 'object' && ['i', 'u', 'v'].every((k) => same(a[k], b[k])));
/** What changed between two versions of an item. A value that is gone is there as undefined. */
export function delta(from: El, to: El): Patch | null {
  const out: any = {}; let any = false;
  for (const k of new Set([...Object.keys(from), ...Object.keys(to)])) if (k !== 'id' && !same((from as any)[k], (to as any)[k])) { out[k] = (to as any)[k]; any = true; }
  return any ? out : null;
}
/** Numbers are saved with two decimals: finer than any screen, and much shorter. */
export function tidy(o: object): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(o)) if (k !== 'id') out[k] = typeof v === 'number' && k !== 'z' && k !== 'at' ? Math.round(v * (k === 'r' || k === 'o' ? 1e4 : 100)) / (k === 'r' || k === 'o' ? 1e4 : 100) : v;
  return out;
}
/** A change that removes a value sets it to undefined; drop those keys so records compare cleanly. */
export function patch(e: El, p: Patch): El {
  const o: any = { ...e, ...p };
  for (const k in o) if (o[k] === undefined) delete o[k];
  return o;
}
