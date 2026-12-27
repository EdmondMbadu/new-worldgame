import { ChangeDetectionStrategy, Component, computed, ElementRef, inject, viewChild, ViewEncapsulation } from '@angular/core';
import type { Defaults, Tool } from '../board/board';
import { COLORS, LIGHT, DARK, line, NOTES, paper } from '../board/color';
import { SHAPES } from '../board/model';
import { shapePath } from '../board/shapes';
import { Room } from './room';
import { WbIcon } from './icon.component';

const STICKERS = ['👍', '❤️', '⭐', '✅', '❓', '❗', '💡', '🔥', '🎯', '🚀', '🌍', '💧', '🌱', '☀️', '🏆', '👏', '😀', '🤔', '👀', '🙏', '💪', '🎉', '🚧', '🔁'];
export const REACTIONS = ['👏', '❤️', '🎉', '😂', '🤔', '👍'];

/** The tools: a column on the left on a computer, a bar at the bottom on a phone. */
@Component({
  selector: 'wb-tools', standalone: true, imports: [WbIcon], changeDetection: ChangeDetectionStrategy.OnPush, encapsulation: ViewEncapsulation.None,
  template: `
<nav class="wb-rail wb-panel" role="toolbar" [attr.aria-label]="w().toolbar" [attr.aria-orientation]="room.phone() ? 'horizontal' : 'vertical'" (keydown)="arrows($event)">
  @for (t of shown(); track t) {
    @if (t === '|') { <i class="wb-rule"></i> } @else {
      <button type="button" class="wb-tool" [class.on]="on(t)" [attr.aria-pressed]="on(t)" [attr.aria-label]="w().tools[t]" [attr.data-tip]="tip(t)" [style.--swatch]="swatch(t)" [class.inked]="!!swatch(t)" (click)="pick(t, $event)" (dblclick)="keep(t)" [class.kept]="kept(t)">
        <wb-icon [name]="icon(t)" />
      </button>
    }
  }
  @if (room.phone() && room.canEdit()) { <button type="button" class="wb-tool" [class.on]="room.flyout() === 'more'" [attr.aria-label]="w().more" (click)="flip('more')"><wb-icon name="more" /></button> }
</nav>
@if (room.flyout(); as f) {
  <div class="wb-fly wb-panel" [attr.data-for]="f" role="group">
    @switch (f) {
      @case ('note') { <div class="wb-swatches" role="group" [attr.aria-label]="w().color">@for (c of notes; track c) { <button type="button" class="wb-sheet" [style.background]="paper(c)" [class.on]="s().note.c === c" [attr.aria-pressed]="s().note.c === c" [attr.aria-label]="w().colors[c]" (click)="note(c)"></button> }</div> }
      @case ('shape') { <div class="wb-grid6">@for (n of shapes; track n) { <button type="button" class="wb-cell" [class.on]="s().shape.sh === n" [attr.aria-label]="w().shapes[n]" [attr.data-tip]="w().shapes[n]" (click)="set('shape', { sh: n })"><svg viewBox="-3 -3 34 28" aria-hidden="true"><path [attr.d]="path(n)" /></svg></button> }</div> }
      @case ('line') {
        <div class="wb-row">@for (r of routes; track r) { <button type="button" class="wb-cell" [class.on]="s().line.rt === r" [attr.aria-label]="w().routes[r]" [attr.data-tip]="w().routes[r]" (click)="set('line', { rt: r })"><wb-icon [name]="r" /></button> }
          <i class="wb-rule"></i><button type="button" class="wb-cell" [class.on]="!!s().line.m2" [attr.aria-label]="w().heads[1]" [attr.data-tip]="w().heads[1]" (click)="set('line', { m2: s().line.m2 ? 0 : 1 })"><wb-icon name="next" /></button></div>
      }
      @case ('pen') {
        <div class="wb-row">@for (t of inks; track t) { <button type="button" class="wb-cell" [class.on]="room.board.tool === t" [attr.aria-label]="w().tools[t]" [attr.data-tip]="tip(t)" (click)="room.board.setTool(t)"><wb-icon [name]="t" /></button> }<i class="wb-rule"></i>
          @for (v of sizes(); track v; let i = $index) { <button type="button" class="wb-cell" [class.on]="ink().s === v" [attr.aria-label]="w().widths[i]" [attr.data-tip]="w().widths[i]" (click)="set(inkKey(), { s: v })"><span class="wb-dot" [style.--d.px]="[4, 7, 11, 16][i]"></span></button> }</div>
        <div class="wb-swatches round" role="group" [attr.aria-label]="w().color">@for (c of colors; track c) { <button type="button" class="wb-ink" [style.--c]="tone(c)" [class.on]="ink().c === c" [attr.aria-pressed]="ink().c === c" [attr.aria-label]="w().colors[c]" (click)="set(inkKey(), { c })"></button> }</div>
      }
      @case ('stamp') {
        <p class="wb-cap">{{ w().stickers }}</p><div class="wb-grid6 wb-emo">@for (e of stickers; track e) { <button type="button" class="wb-cell" [class.on]="s().stamp === e" [attr.aria-label]="e" (click)="sticker(e)">{{ e }}</button> }</div>
        <p class="wb-cap">{{ w().reactions }}</p><div class="wb-grid6 wb-emo">@for (e of reactions; track e) { <button type="button" class="wb-cell" [attr.aria-label]="e" (click)="react(e)">{{ e }}</button> }</div>
      }
      @case ('more') { <div class="wb-more">@for (t of rest; track t) { <button type="button" [class.on]="on(t)" (click)="pick(t, $event)"><wb-icon [name]="icon(t)" /><span>{{ w().tools[t] }}</span></button> }</div> }
    }
  </div>
}
<input #file type="file" accept="image/png,image/jpeg,image/webp,image/gif,image/svg+xml" multiple hidden (change)="files($event)">`,
  styles: `
.wb-rail{position:absolute;left:14px;top:50%;transform:translateY(-50%);display:grid;grid-auto-flow:row;gap:2px;padding:6px;z-index:5;max-height:calc(100% - 150px);overflow:auto;scrollbar-width:none}
.wb-tool{position:relative;width:40px;height:40px;border-radius:12px;display:grid;place-items:center;color:var(--lab-copy);transition:background .12s,color .12s}
.wb-tool:hover{background:var(--lab-soft);color:var(--lab-ink)}
.wb-tool.kept{box-shadow:0 0 0 2px var(--lab-panel),0 0 0 4px var(--lab-teal)}
.wb-tool.on{background:var(--lab-teal);color:var(--lab-paper)}
.wb-tool.inked::after{content:'';position:absolute;right:5px;bottom:5px;width:8px;height:8px;border-radius:50%;background:var(--swatch);box-shadow:0 0 0 1.5px var(--lab-panel)}
.wb-rule{display:block;background:var(--lab-line);height:1px;margin:4px 6px}.wb-row .wb-rule{height:22px;width:1px;margin:auto 5px}
.wb-fly{position:absolute;left:76px;top:50%;transform:translateY(-50%);padding:12px;z-index:6;display:grid;gap:10px;animation:wb-in .14s ease-out}
.wb-fly[data-for=more]{padding:8px}
.wb-grid6{display:grid;grid-template-columns:repeat(5,1fr);gap:3px}.wb-emo{grid-template-columns:repeat(6,1fr);font-size:21px;line-height:1}
.wb-sheet{width:36px;height:36px;border-radius:5px;box-shadow:0 1px 3px #0002,inset 0 0 0 1px #0000000d;transition:transform .12s}.wb-sheet:hover{transform:scale(1.07)}
.wb-sheet.on,.wb-ink.on{outline:2.5px solid var(--lab-teal);outline-offset:2.5px}
.wb-ink{width:26px;height:26px;border-radius:50%;background:var(--c);box-shadow:inset 0 0 0 1px #0002;margin:auto}
.wb-dot{width:var(--d);height:var(--d);border-radius:50%;background:currentColor}
.wb-more{display:grid;grid-template-columns:repeat(4,1fr);gap:4px}.wb-more button{display:grid;justify-items:center;gap:5px;padding:12px 4px;border-radius:12px;font-size:12px;line-height:1.2;color:var(--lab-copy)}.wb-more button.on{background:var(--lab-tint);color:var(--lab-teal)}
.wb.phone .wb-rail{left:50%;top:auto;bottom:max(10px,env(safe-area-inset-bottom));transform:translateX(-50%);grid-auto-flow:column;max-width:calc(100% - 16px);max-height:none;padding:5px;gap:0}
.wb.phone .wb-tool{width:43px;height:44px}.wb.phone .wb-rail .wb-rule{width:1px;height:auto;margin:8px 3px}
.wb.phone .wb-fly{left:50%;top:auto;bottom:calc(max(10px,env(safe-area-inset-bottom)) + 64px);transform:translateX(-50%);width:max-content;max-width:calc(100% - 16px)}
.wb.phone .wb-fly[data-for=more]{width:calc(100% - 16px)}
@media(max-height:795px){.wb:not(.phone) .wb-rail{top:calc(50% + 30px);max-height:calc(100% - 90px)}.wb:not(.phone) .wb-undo{left:80px}.wb:not(.phone) .wb-tool{width:36px;height:36px}.wb:not(.phone) .wb-rail .wb-rule{margin:2px 6px}}
@media(max-height:700px){.wb:not(.phone) .wb-tool{width:35px;height:34px}}
@media(max-height:634px){.wb:not(.phone) .wb-rail{grid-template-columns:repeat(2,auto)}.wb:not(.phone) .wb-rail .wb-rule{display:none}.wb:not(.phone) .wb-fly{left:112px}.wb:not(.phone) .wb-undo{left:104px}}
@media print{.wb>:not(.wb-stage){display:none!important}}
`,
})
export class WbTools {
  protected readonly room = inject(Room); protected readonly w = this.room.w; private readonly file = viewChild<ElementRef<HTMLInputElement>>('file');
  protected readonly notes = NOTES; protected readonly colors = COLORS; protected readonly shapes = SHAPES; protected readonly routes = ['s', 'c', 'e'] as const; protected readonly inks = ['pen', 'marker'] as const; protected readonly stickers = STICKERS; protected readonly reactions = REACTIONS; protected readonly paper = paper;
  protected readonly rest: (Tool | 'image' | 'templates')[] = ['eraser', 'line', 'frame', 'stamp', 'image', 'comment', 'laser', 'templates'];
  protected readonly s = computed<Defaults>(() => { this.room.tick(); return this.room.board.defaults; });
  protected readonly shown = computed<(Tool | 'image' | 'templates' | '|')[]>(() => {
    const vote: (Tool | '|')[] = this.room.meta().vote?.on ? ['vote', '|'] : [];
    if (!this.room.canEdit()) return ['select', ...vote.slice(0, 1), 'laser'];
    return this.room.phone() ? [...vote.slice(0, 1), 'select', 'note', 'text', 'shape', 'pen'] : [...vote, 'select', 'hand', '|', 'note', 'text', 'shape', 'line', 'pen', 'eraser', '|', 'frame', 'image', 'stamp', 'comment', 'laser', '|', 'templates'];
  });
  protected on(t: string): boolean { this.room.tick(); const now = this.room.board.tool; return now === t || (t === 'pen' && now === 'marker'); }
  protected icon(t: string): string { this.room.tick(); return t === 'pen' && this.room.board.tool === 'marker' ? 'marker' : t; }
  protected tone(c: string): string { return line(c, this.room.dark() ? DARK : LIGHT); }
  protected swatch(t: string): string | null { const s = this.s(); return t === 'note' ? paper(s.note.c) : t === 'shape' ? this.tone(s.shape.c) : t === 'pen' ? this.tone(this.ink().c) : null; }
  protected inkKey(): 'pen' | 'marker' { this.room.tick(); return this.room.board.tool === 'marker' ? 'marker' : 'pen'; }
  protected ink() { return this.s()[this.inkKey()]; }
  protected sizes(): number[] { return this.inkKey() === 'marker' ? [12, 22, 34, 50] : [2, 4, 7, 12]; }
  protected path(n: (typeof SHAPES)[number]): string { return ['rect', 'round', 'pill', 'parallelogram', 'cylinder', 'cloud', 'bubble', 'arrow', 'hexagon'].includes(n) ? shapePath(n, 28, 22) : shapePath(n, 24, 22); }
  protected tip(t: string): string { const k: Record<string, string> = { select: 'V', hand: 'H', note: 'N', text: 'T', shape: 'R', line: 'A', pen: 'P', marker: 'M', eraser: 'E', frame: 'F', comment: 'C', laser: 'K' }; const name = this.w().tools[t as Tool]; return k[t] ? `${name} · ${k[t]}` : name; }
  protected flip(f: string): void { this.room.panel.set(null); this.room.flyout.set(this.room.flyout() === f ? null : f); }
  protected pick(t: Tool | 'image' | 'templates' | '|', e: Event): void {
    const r = this.room, b = r.board, fly = ['note', 'shape', 'line', 'pen', 'stamp'].includes(t);
    if (t === '|') return;
    if (t === 'image') { r.flyout.set(null); this.file()?.nativeElement.click(); return; }
    if (t === 'templates') { r.open('templates'); return; }
    const again = b.tool === t || (t === 'pen' && b.tool === 'marker'), was = r.flyout();
    // Pressing a tool a second time opens its choices, or closes them.
    r.panel.set(null); r.input.sticky = false; if (!again) b.setTool(t);
    r.flyout.set(fly && !(again && was === t) ? t : null); r.input.cursor();
    if ((e as MouseEvent).detail) r.focus();
  }
  /** Double click: the tool stays, to put down several things in a row. */
  protected keep(t: string): void { if (!['note', 'shape', 'line', 'text', 'frame'].includes(t)) return; this.room.input.sticky = true; this.room.flyout.set(null); this.room.refresh(); }
  protected kept(t: string): boolean { this.room.tick(); return this.room.input.sticky && this.room.board.tool === t; }
  protected set<K extends 'shape' | 'line' | 'pen' | 'marker'>(k: K, v: Partial<Defaults[K]>): void { this.room.board.setDefaults(k, v); }
  protected note(c: string): void { this.room.board.setDefaults('note', { c }); this.room.focus(); }
  protected sticker(e: string): void { this.room.board.setDefaults('stamp', e); this.room.board.setTool('stamp'); if (this.room.phone()) this.room.flyout.set(null); }
  protected react(e: string): void { const b = this.room.board, v = b.clear, at = { x: v.x + v.w * (0.3 + Math.random() * 0.4), y: v.y + v.h * 0.72 }; this.room.live?.react(e, at); this.room.board.hooks.react?.({ e, ...at, name: '', color: b.me.color }); }
  protected files(e: Event): void { const i = e.target as HTMLInputElement, f = Array.from(i.files ?? []); i.value = ''; if (f.length) void this.room.board.images(f, this.middle()); }
  private middle() { const v = this.room.board.clear; return { x: v.x + v.w / 2, y: v.y + v.h / 2 }; }
  protected arrows(e: KeyboardEvent): void {
    const d = { ArrowDown: 1, ArrowRight: 1, ArrowUp: -1, ArrowLeft: -1 }[e.key]; if (!d) return;
    const all = Array.from((e.currentTarget as HTMLElement).querySelectorAll<HTMLElement>('button')), i = all.indexOf(document.activeElement as HTMLElement); e.preventDefault(); e.stopPropagation(); all[(i + d + all.length) % all.length]?.focus();
  }
}
