import type { El, FontName } from './model';
const STACK: Record<FontName, string> = {
  sans: 'LabSans, "DM Sans", system-ui, sans-serif', serif: 'LabDisplay, Georgia, serif', hand: 'BoardHand, "Comic Sans MS", cursive', mono: 'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace',
};
export const LINE_HEIGHT: Record<FontName, number> = { sans: 1.32, serif: 1.16, hand: 1.18, mono: 1.4 };
export const family = (f?: FontName): string => STACK[f ?? 'sans'];
export const fontOf = (e: Pick<El, 'ff' | 'b' | 'i'>, size: number): string => `${e.i ? 'italic ' : ''}${e.b ? 600 : 400} ${size}px ${family(e.ff)}`;

const REF = 100;
let ctx: CanvasRenderingContext2D | null = null;
let widths = new Map<string, Map<string, number>>();
/** Fonts can arrive after the first drawing: measure again. */
export function forgetWidths(): void { widths = new Map(); }
function measure(font: string, s: string): number {
  let m = widths.get(font);
  if (!m) widths.set(font, (m = new Map()));
  let w = m.get(s);
  if (w === undefined) {
    ctx ??= document.createElement('canvas').getContext('2d')!;
    ctx.font = font; w = ctx.measureText(s).width / REF;
    if (m.size > 20000) m.clear();
    m.set(s, w);
  }
  return w;
}
export interface Layout { lines: { s: string; w: number }[]; w: number; h: number; size: number; lh: number }
type Font = Pick<El, 'ff' | 'b' | 'i'>;
/** Breaks text into lines the way a text box does: at spaces, and inside a word only when it must. */
export function layout(text: string, e: Font, size: number, max = Infinity): Layout {
  const font = fontOf(e, REF), lh = size * LINE_HEIGHT[e.ff ?? 'sans'], limit = max / size, lines: { s: string; w: number }[] = [];
  let widest = 0;
  const push = (s: string): void => { const t = s.trimEnd(), w = measure(font, t) * size; lines.push({ s: t, w }); widest = Math.max(widest, w); };
  for (const para of text.replace(/\t/g, '    ').split('\n')) {
    if (measure(font, para.length < 400 ? para : para.slice(0, 400)) <= limit && para.length < 400) { push(para); continue; }
    let now = '';
    for (const word of para.match(/\S+\s*|\s+/g) ?? ['']) {
      if (measure(font, (now + word).trimEnd()) <= limit) { now += word; continue; }
      if (now) { push(now); now = ''; }
      let rest = word;
      while (measure(font, rest.trimEnd()) > limit && [...rest.trimEnd()].length > 1) {
        const chars = [...rest]; let lo = 1, hi = chars.length;
        while (lo < hi) { const m = (lo + hi + 1) >> 1; if (measure(font, chars.slice(0, m).join('')) <= limit) lo = m; else hi = m - 1; }
        push(chars.slice(0, lo).join('')); rest = chars.slice(lo).join('');
      }
      now = rest;
    }
    push(now);
  }
  return { lines, w: widest, h: lines.length * lh, size, lh };
}
/** The biggest size, up to the chosen one, at which the words fit the space. */
export function fit(text: string, e: Font, size: number, w: number, h: number, least = 6): Layout {
  let l = layout(text, e, size, w);
  const long = (s: number): boolean => text.split(/\s+/).some((x) => x.length < 30 && measure(fontOf(e, REF), x) * s > w);
  for (let s = size; (l.h > h || long(s)) && s > least; ) {
    s = Math.max(least, l.h > h * 1.6 ? s * 0.84 : s - Math.max(0.5, s * 0.05));
    l = layout(text, e, s, w);
  }
  return l;
}
