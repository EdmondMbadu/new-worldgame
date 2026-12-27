import type { El } from './model';
import { clean, isVisual } from './model';
import type { Board } from './board';
import type { Stage } from './stage';
import { Box, grow, mid, n2, union } from './geom';
import { baseline, draw, left, marks, penWidth } from './paint';
import { LIGHT, Theme } from './color';
import { family } from './text';

const esc = (s: string): string => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
/** What an export holds: the frame, the selection, or the whole board. */
export function area(b: Board, what: 'all' | 'sel' | El): { els: El[]; box: Box } | null {
  if (typeof what === 'object') { const els = b.store.order.filter((e) => e.id === what.id || (e.id !== what.id && touching(b, e, what))); return { els, box: { x: what.x - 24, y: what.y - 56, w: what.w + 48, h: what.h + 80 } }; }
  const els = what === 'sel' ? b.carried().sort((x, y) => x.z - y.z) : [...b.store.order], box = union(els.map((e) => { const k = b.boundsOf(e); return grow(k, e.k === 'pen' ? penWidth(e) : 2); }));
  return box ? { els, box: grow(box, what === 'sel' ? 12 : 48) } : null;
}
const touching = (b: Board, e: El, f: El): boolean => { const k = b.boundsOf(e); return k.x < f.x + f.w && f.x < k.x + k.w && k.y < f.y + f.h && f.y < k.y + k.h; };

export async function picture(b: Board, stage: Stage, a: { els: El[]; box: Box }, scale = 2, th: Theme = LIGHT, clear = false): Promise<HTMLCanvasElement> {
  await stage.pics.load(a.els.flatMap((e) => (e.k === 'image' && e.src ? [e.src] : [])));
  const c = document.createElement('canvas'), most = 8000, k = Math.min(scale, most / a.box.w, most / a.box.h, Math.sqrt(48e6 / (a.box.w * a.box.h)));
  c.width = Math.max(1, Math.round(a.box.w * k)); c.height = Math.max(1, Math.round(a.box.h * k));
  const x = c.getContext('2d')!; if (!clear) { x.fillStyle = th.paper; x.fillRect(0, 0, c.width, c.height); }
  x.setTransform(k, 0, 0, k, -a.box.x * k, -a.box.y * k);
  for (const e of a.els) if (!(e.k === 'image' && e.src && stage.pics.tainted.has(e.src))) draw(x, e, { th, find: b.find, pics: stage.pics, zoom: k, names: 22 });
  return c;
}
export const blob = (c: HTMLCanvasElement, type = 'image/png', q?: number): Promise<Blob> => new Promise((ok, no) => c.toBlob((x) => (x ? ok(x) : no(new Error('empty picture'))), type, q));

const data = async (url: string): Promise<string> => { const f = await (await fetch(url)).blob(); return new Promise((ok, no) => { const r = new FileReader(); r.onload = () => ok(String(r.result)); r.onerror = no; r.readAsDataURL(f); }); };
/** A drawing file that opens the same anywhere: fonts and pictures are inside it. */
export async function svg(b: Board, a: { els: El[]; box: Box }, th: Theme = LIGHT, clear = false): Promise<string> {
  const P = '/assets/fonts/', all: [string, string, string][] = [['LabSans', 'solution-reader/dm-sans-400.woff2', 'font-weight:400'], ['LabSans', 'solution-reader/dm-sans-500.woff2', 'font-weight:500 600'], ['LabDisplay', 'solution-reader/instrument-serif-400.woff2', ''], ['BoardHand', 'board/patrick-hand-400.woff2', '']];
  const used = new Set<string>(a.els.filter((e) => e.t).map((e) => (e.ff === 'serif' ? 'LabDisplay' : e.ff === 'hand' ? 'BoardHand' : 'LabSans'))), bold = a.els.some((e) => e.b || e.k === 'frame'); let faces = '';
  for (const [name, file, more] of all) if (used.has(name) && (bold || !more.includes('600'))) try { faces += `@font-face{font-family:${name};src:url(${await data(P + file)}) format("woff2");${more}}`; } catch { /* falls back to a similar font */ }
  let out = '';
  for (const e of a.els) {
    const c = mid(e), place = e.k === 'line' ? '' : e.r ? `translate(${n2(c.x)} ${n2(c.y)}) rotate(${n2((e.r * 180) / Math.PI)}) translate(${n2(-e.w / 2)} ${n2(-e.h / 2)})` : `translate(${n2(e.x)} ${n2(e.y)})`; let g = '';
    for (const m of marks(e, th, b.find)) {
      if (m.t === 'path') g += `<path d="${m.d}" fill="${m.fill ?? 'none'}"${m.stroke ? ` stroke="${m.stroke}" stroke-width="${m.w ?? 1}" stroke-linecap="round" stroke-linejoin="round"${m.dash ? ` stroke-dasharray="${m.dash.map(n2).join(' ')}"` : ''}` : ''}${m.o ? ` opacity="${m.o}"` : ''}/>`;
      else if (m.t === 'text') m.l.lines.forEach((l, i) => { if (l.s) g += `<text x="${n2(left(m, l.w))}" y="${n2(baseline(m, i))}" fill="${m.fill}" font-size="${n2(m.l.size)}" font-family="${esc(family(m.e.ff))}"${m.e.b ? ' font-weight="600"' : ''}${m.e.i ? ' font-style="italic"' : ''}${m.e.u || m.e.st ? ` text-decoration="${[m.e.u && 'underline', m.e.st && 'line-through'].filter(Boolean).join(' ')}"` : ''} xml:space="preserve">${esc(l.s)}</text>`; });
      else if (m.t === 'shadow') g += `<rect x="2" y="5" width="${n2(m.w - 4)}" height="${n2(m.h - 2)}" rx="3" fill="#18221f" opacity=".18" filter="url(#soft)"/>`;
      else { let src = m.src; try { src = await data(m.src); } catch { /* keep the address */ } g += `<image href="${esc(src)}" width="${n2(m.w)}" height="${n2(m.h)}" preserveAspectRatio="none"/>`; }
    }
    if (e.k === 'frame' && e.t) g += `<text x="0" y="-14" fill="${th.muted}" font-size="22" font-weight="500" font-family="LabSans, sans-serif">${esc(e.t)}</text>`;
    if (g) out += `<g${place ? ` transform="${place}"` : ''}${e.o ? ` opacity="${e.o}"` : ''}>${e.link ? `<a href="${esc(e.link)}">${g}</a>` : g}</g>`;
  }
  const { x, y, w, h } = a.box;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${n2(x)} ${n2(y)} ${n2(w)} ${n2(h)}" width="${n2(w)}" height="${n2(h)}"><defs><style>${faces}</style><filter id="soft" x="-20%" y="-20%" width="140%" height="140%"><feGaussianBlur stdDeviation="7"/></filter></defs>${clear ? '' : `<rect x="${n2(x)}" y="${n2(y)}" width="${n2(w)}" height="${n2(h)}" fill="${th.paper}"/>`}${out}</svg>`;
}
/** One page for each frame, or one page with everything when there are no frames. */
export async function pdf(b: Board, stage: Stage, title: string, sel: boolean): Promise<Blob> {
  const frames = sel ? [] : b.frames, parts = frames.length ? frames.map((f) => area(b, f)!) : [area(b, sel ? 'sel' : 'all')!], { jsPDF } = await import('jspdf'); let doc: InstanceType<typeof jsPDF> | null = null;
  for (const a of parts) {
    const k = Math.min(1, 14000 / Math.max(a.box.w, a.box.h)), w = a.box.w * k * 0.75, h = a.box.h * k * 0.75, o = w > h ? 'landscape' : 'portrait', c = await picture(b, stage, a, 2);
    if (!doc) doc = new jsPDF({ unit: 'pt', format: [w, h], orientation: o, compress: true }); else doc.addPage([w, h], o);
    doc.addImage(c.toDataURL('image/jpeg', 0.92), 'JPEG', 0, 0, w, h);
    c.width = c.height = 1;
  }
  doc!.setProperties({ title }); return doc!.output('blob');
}
/** Everything written on the board, in reading order, frame by frame. */
export function words(b: Board): string {
  const all = b.store.order.filter((e) => isVisual(e) && e.t && e.k !== 'stamp' && e.k !== 'frame'), used = new Set<string>(), sort = (l: El[]): El[] => [...l].sort((p, q) => Math.round(p.y / 60) - Math.round(q.y / 60) || p.x - q.x), item = (e: El): string => (e.k === 'text' ? e.t! : '- ' + e.t!.replace(/\n+/g, ' '));
  const parts = b.frames.map((f) => { const inIt = sort(all.filter((e) => { const c = mid(e); return !used.has(e.id) && c.x > f.x && c.y > f.y && c.x < f.x + f.w && c.y < f.y + f.h; })); inIt.forEach((e) => used.add(e.id)); return `## ${f.t ?? ''}\n\n${inIt.map(item).join('\n')}`; });
  const rest = sort(all.filter((e) => !used.has(e.id))); if (rest.length) parts.push(rest.map(item).join('\n'));
  return parts.join('\n\n').trim() + '\n';
}
export const backup = (b: Board, title: string): string => JSON.stringify({ board: 1, title, at: new Date().toISOString(), els: [...b.store.els.values()] });
export function readBackup(json: string): El[] { const d = JSON.parse(json); return (Array.isArray(d?.els) ? d.els : []).slice(0, 20000).map((e: any) => clean(e?.id, e)).filter((e: El | null): e is El => !!e); }
export function save(what: Blob | string, name: string, type = 'text/plain'): void {
  const u = URL.createObjectURL(typeof what === 'string' ? new Blob([what], { type: type + ';charset=utf-8' }) : what), a = document.createElement('a');
  a.href = u; a.download = name; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(u), 30000);
}
/** Pictures are made small enough to load quickly before they are sent. */
export async function shrink(f: Blob, most = 2200): Promise<Blob> {
  const p = await createImageBitmap(f), k = Math.min(1, most / Math.max(p.width, p.height));
  if (k === 1 && f.size < 700_000 && /image\/(jpeg|png|webp)/.test(f.type)) { p.close(); return f; }
  const c = document.createElement('canvas'); c.width = Math.round(p.width * k); c.height = Math.round(p.height * k); c.getContext('2d')!.drawImage(p, 0, 0, c.width, c.height); p.close();
  const w = await blob(c, 'image/webp', 0.88); return w.type === 'image/webp' ? w : blob(c, 'image/jpeg', 0.88);
}
