/** Colours are saved by name, so a board reads well in light and in dark. A custom colour is saved as it is. */
export interface Theme { dark: boolean; paper: string; dots: string; ink: string; muted: string; line: string; accent: string; panel: string }
export const LIGHT: Theme = { dark: false, paper: '#faf9f6', dots: '#d5d6cf', ink: '#1d2323', muted: '#69716f', line: '#dedfd9', accent: '#10685f', panel: '#ffffff' };
export const DARK: Theme = { dark: true, paper: '#14191b', dots: '#30393b', ink: '#f1efe8', muted: '#9aa5a4', line: '#353e3e', accent: '#86d9c9', panel: '#1b2123' };

export const COLORS = ['ink', 'gray', 'red', 'orange', 'gold', 'green', 'teal', 'blue', 'violet', 'pink'] as const;
const LINE: Record<string, [string, string]> = {
  ink: ['#1d2323', '#f1efe8'], gray: ['#808a88', '#98a3a1'], red: ['#c9453a', '#f08a7e'], orange: ['#d9742a', '#f2a566'], gold: ['#d19a13', '#ecc558'],
  green: ['#3f8f54', '#84c995'], teal: ['#10685f', '#6fcfbd'], blue: ['#2f6fb3', '#86b8ee'], violet: ['#7455b8', '#b7a1ee'], pink: ['#cf4f86', '#f199bd'],
  white: ['#dcdcd5', '#4a5453'],
};
export const NOTES = ['gold', 'orange', 'red', 'pink', 'violet', 'blue', 'teal', 'green', 'gray', 'white'] as const;
const PAPER: Record<string, string> = {
  gold: '#fbe48d', orange: '#fed2a8', red: '#fdc3b8', pink: '#fbcbdf', violet: '#dccff6', blue: '#c3dffa', teal: '#bde6db', green: '#d2ebb9', gray: '#e4e4de', white: '#ffffff', ink: '#33403f',
};
const rgb = (h: string): number[] => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
const hex = (v: number[]): string => '#' + v.map((x) => Math.round(x).toString(16).padStart(2, '0')).join('');
export const mix = (a: string, b: string, t: number): string => { const p = rgb(a), q = rgb(b); return hex(p.map((v, i) => v + (q[i] - v) * t)); };
export const isDark = (h: string): boolean => { const [r, g, b] = rgb(h); return r * 0.299 + g * 0.587 + b * 0.114 < 140; };
export const line = (c: string | undefined, th: Theme): string => (c?.[0] === '#' ? c : LINE[c ?? 'ink']?.[th.dark ? 1 : 0] ?? th.ink);
export const tint = (c: string | undefined, th: Theme): string => (c === 'white' || (c ?? 'ink') === 'ink' ? th.panel : mix(line(c, th), th.dark ? '#1b2123' : '#ffffff', th.dark ? 0.72 : 0.82));
export const paper = (c: string | undefined): string => (c?.[0] === '#' ? c : PAPER[c ?? 'gold'] ?? PAPER['gold']);
/** Ink that can be read on top of a given background. */
export const on = (bg: string): string => (isDark(bg) ? '#fbfaf5' : '#1d2323');

const PEOPLE = ['#0f766e', '#b4532a', '#5b4bb5', '#1f6fb2', '#a83a6d', '#4d7c0f', '#9a6700', '#0e7490', '#b3363f', '#6b5b95', '#2f7d4f', '#86489a'];
/** Everyone who is here at the same time gets a colour of their own. Every screen works out the same ones. */
export function sharedColors(uids: Iterable<string>): Map<string, string> {
  const out = new Map<string, string>(), used = new Set<string>();
  for (const uid of [...new Set(uids)].sort()) { const own = personColor(uid), at = PEOPLE.indexOf(own); let c = own; for (let i = 1; used.has(c) && i < PEOPLE.length; i++) c = PEOPLE[(at + i * 5) % PEOPLE.length]; used.add(c); out.set(uid, c); }
  return out;
}
export function personColor(uid: string): string {
  let h = 7;
  for (const c of uid) h = (Math.imul(h, 31) + c.charCodeAt(0)) >>> 0;
  return PEOPLE[h % PEOPLE.length];
}
