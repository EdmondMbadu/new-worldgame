import type { ShapeName } from './model';
import { Box, n2, poly, Pt } from './geom';
const K = 0.5523;
const ell = (x: number, y: number, a: number, b: number): string =>
  `M${n2(x - a)} ${n2(y)}C${n2(x - a)} ${n2(y - b * K)} ${n2(x - a * K)} ${n2(y - b)} ${n2(x)} ${n2(y - b)}S${n2(x + a)} ${n2(y - b * K)} ${n2(x + a)} ${n2(y)}S${n2(x + a * K)} ${n2(y + b)} ${n2(x)} ${n2(y + b)}S${n2(x - a)} ${n2(y + b * K)} ${n2(x - a)} ${n2(y)}Z`;
export function rounded(x: number, y: number, w: number, h: number, r: number): string {
  const q = Math.max(0, Math.min(r, w / 2, h / 2));
  const c = `A${n2(q)} ${n2(q)} 0 0 1 `;
  return `M${n2(x + q)} ${n2(y)}H${n2(x + w - q)}${c}${n2(x + w)} ${n2(y + q)}V${n2(y + h - q)}${c}${n2(x + w - q)} ${n2(y + h)}H${n2(x + q)}${c}${n2(x)} ${n2(y + h - q)}V${n2(y + q)}${c}${n2(x + q)} ${n2(y)}Z`;
}
const star = (w: number, h: number): Pt[] => Array.from({ length: 10 }, (_, i) => {
  const a = -Math.PI / 2 + (i * Math.PI) / 5, r = i % 2 ? 0.42 : 1;
  return { x: w / 2 + Math.cos(a) * r * (w / 2) * 1.05, y: h * 0.527 + Math.sin(a) * r * h * 0.527 };
});
/** Straight-sided outline, used to find where a connector meets the shape. Round shapes are sampled. */
export function polygon(s: ShapeName, w: number, h: number): Pt[] {
  const P = (...v: number[]): Pt[] => { const o: Pt[] = []; for (let i = 0; i < v.length; i += 2) o.push({ x: v[i] * w, y: v[i + 1] * h }); return o; };
  switch (s) {
    case 'ellipse': case 'cloud': return Array.from({ length: 40 }, (_, i) => ({ x: w / 2 + (Math.cos((i * Math.PI) / 20) * w) / 2, y: h / 2 + (Math.sin((i * Math.PI) / 20) * h) / 2 }));
    case 'diamond': return P(0.5, 0, 1, 0.5, 0.5, 1, 0, 0.5);
    case 'triangle': return P(0.5, 0, 1, 1, 0, 1);
    case 'hexagon': { const i = Math.min(w * 0.25, h * 0.5) / (w || 1); return P(i, 0, 1 - i, 0, 1, 0.5, 1 - i, 1, i, 1, 0, 0.5); }
    case 'parallelogram': { const i = Math.min(w * 0.3, h * 0.35) / (w || 1); return P(i, 0, 1, 0, 1 - i, 1, 0, 1); }
    case 'star': return star(w, h);
    case 'arrow': { const i = 1 - Math.min(w * 0.5, h * 0.6) / (w || 1); return P(0, 0.25, i, 0.25, i, 0, 1, 0.5, i, 1, i, 0.75, 0, 0.75); }
    case 'bubble': return P(0, 0, 1, 0, 1, 0.82, 0, 0.82);
    default: return P(0, 0, 1, 0, 1, 1, 0, 1);
  }
}
export function shapePath(s: ShapeName, w: number, h: number): string {
  switch (s) {
    case 'rect': return rounded(0, 0, w, h, 2);
    case 'round': return rounded(0, 0, w, h, Math.min(16, Math.min(w, h) * 0.22));
    case 'pill': return rounded(0, 0, w, h, Math.min(w, h) / 2);
    case 'ellipse': return ell(w / 2, h / 2, w / 2, h / 2);
    case 'cylinder': { const c = Math.min(h * 0.16, w * 0.2); return `M0 ${n2(c)}C0 ${n2(-c * 0.33)} ${n2(w)} ${n2(-c * 0.33)} ${n2(w)} ${n2(c)}V${n2(h - c)}C${n2(w)} ${n2(h + c * 0.33)} 0 ${n2(h + c * 0.33)} 0 ${n2(h - c)}ZM0 ${n2(c)}C0 ${n2(c * 2.33)} ${n2(w)} ${n2(c * 2.33)} ${n2(w)} ${n2(c)}`; }
    case 'cloud': {
      const c = (a: number, b: number, d: number, e: number, f: number, g: number): string => `C${n2(a * w)} ${n2(b * h)} ${n2(d * w)} ${n2(e * h)} ${n2(f * w)} ${n2(g * h)}`;
      return `M${n2(0.22 * w)} ${n2(0.9 * h)}` + c(0.02, 0.92, -0.05, 0.6, 0.11, 0.51) + c(0.04, 0.27, 0.22, 0.13, 0.34, 0.22) + c(0.42, -0.04, 0.68, -0.02, 0.73, 0.2) + c(0.93, 0.15, 1.02, 0.4, 0.91, 0.52) + c(1.06, 0.66, 0.97, 0.95, 0.78, 0.9) + c(0.68, 1.04, 0.32, 1.03, 0.22, 0.9) + 'Z';
    }
    case 'bubble': {
      const b = h * 0.82, r = Math.min(16, Math.min(w, b) * 0.22), x = w * 0.2, t = Math.min(w * 0.14, h * 0.22);
      return `M${n2(r)} 0H${n2(w - r)}Q${n2(w)} 0 ${n2(w)} ${n2(r)}V${n2(b - r)}Q${n2(w)} ${n2(b)} ${n2(w - r)} ${n2(b)}H${n2(x + t)}L${n2(x)} ${n2(h)}V${n2(b)}H${n2(Math.min(r, x))}Q0 ${n2(b)} 0 ${n2(b - r)}V${n2(r)}Q0 0 ${n2(r)} 0Z`;
    }
    default: return poly(polygon(s, w, h), true);
  }
}
/** The part of a shape that words may use. */
export function textBox(s: ShapeName, w: number, h: number): Box {
  const pad = Math.min(14, Math.min(w, h) * 0.1), b = (x: number, y: number, a: number, c: number): Box => ({ x: x * w + pad * 0.5, y: y * h + pad * 0.4, w: Math.max(8, a * w - pad), h: Math.max(8, c * h - pad * 0.8) });
  switch (s) {
    case 'ellipse': case 'cloud': return b(0.12, 0.14, 0.76, 0.72);
    case 'diamond': return b(0.22, 0.22, 0.56, 0.56);
    case 'triangle': return b(0.24, 0.44, 0.52, 0.52);
    case 'hexagon': return b(0.13, 0.06, 0.74, 0.88);
    case 'parallelogram': return b(0.14, 0.04, 0.72, 0.92);
    case 'star': return b(0.27, 0.34, 0.46, 0.4);
    case 'arrow': return b(0.03, 0.26, 0.76, 0.48);
    case 'cylinder': return b(0.03, 0.24, 0.94, 0.68);
    case 'bubble': return b(0.02, 0.02, 0.96, 0.78);
    default: return { x: pad, y: pad * 0.7, w: Math.max(8, w - pad * 2), h: Math.max(8, h - pad * 1.4) };
  }
}
