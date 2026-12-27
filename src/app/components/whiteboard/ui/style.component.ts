import { afterRenderEffect, ChangeDetectionStrategy, Component, computed, ElementRef, inject, signal, ViewEncapsulation } from '@angular/core';
import { COLORS, DARK, LIGHT, line, NOTES, paper } from '../board/color';
import { cleanLink, El, FontName, Kind, Patch, SHAPES } from '../board/model';
import { shapePath } from '../board/shapes';
import { family } from '../board/text';
import { Room } from './room';
import { WbIcon } from './icon.component';

/** The small bar beside what is selected: only the choices that make sense for it. */
@Component({
  selector: 'wb-style', standalone: true, imports: [WbIcon], changeDetection: ChangeDetectionStrategy.OnPush, encapsulation: ViewEncapsulation.None,
  template: `
@if (v(); as v) {
<div class="wb-style wb-panel" role="toolbar" [attr.aria-label]="w().edit" (keydown.escape)="leave($event)">
  @if (v.locked) { <button type="button" class="wb-b wide" (click)="b.lock()"><wb-icon name="unlock" />{{ w().unlock }}</button> } @else {
  @if (v.n > 1) { <span class="wb-count">{{ room.fill(w().selected, { n: v.n }) }}</span> }
  @if (v.color) { <button type="button" class="wb-b" [class.on]="pop() === 'color'" [attr.aria-label]="w().color" [attr.data-tip]="w().color" [attr.aria-expanded]="pop() === 'color'" (click)="flip('color', $event)"><span class="wb-now" [class.sq]="v.kind === 'note'" [style.background]="v.swatch"></span></button> }
  @if (v.kind === 'shape') { <button type="button" class="wb-b" [class.on]="pop() === 'shape'" [attr.aria-label]="w().tools.shape" [attr.data-tip]="w().tools.shape" (click)="flip('shape', $event)"><wb-icon name="shape" /></button> }
  @if (v.kind === 'line') {
    @for (r of routes; track r) { <button type="button" class="wb-b" [class.on]="(v.e.rt ?? 's') === r" [attr.aria-label]="w().routes[r]" [attr.data-tip]="w().routes[r]" (click)="set({ rt: r, bend: undefined })"><wb-icon [name]="r" /></button> }
    <i class="wb-sep"></i>
    <button type="button" class="wb-b" [class.on]="pop() === 'ends'" [attr.aria-label]="w().heads[1]" [attr.data-tip]="w().heads[1]" (click)="flip('ends', $event)"><wb-icon name="next" /></button>
    <button type="button" class="wb-b" [attr.aria-label]="w().edit" [attr.data-tip]="w().edit" (click)="edit()"><wb-icon name="text" /></button>
  }
  @if (v.text) {
    <i class="wb-sep"></i>
    <button type="button" class="wb-b slim" [attr.aria-label]="w().smaller" [attr.data-tip]="w().smaller" (click)="size(-1)"><wb-icon name="minus" /></button><span class="wb-size" [attr.aria-label]="w().size">{{ v.size }}</span><button type="button" class="wb-b slim" [attr.aria-label]="w().bigger" [attr.data-tip]="w().bigger" (click)="size(1)"><wb-icon name="plus" /></button>
    <button type="button" class="wb-b" [class.on]="pop() === 'font'" [attr.aria-label]="w().font" [attr.data-tip]="w().font" (click)="flip('font', $event)"><span [style.font-family]="face(v.e.ff)" class="wb-aa">Aa</span></button>
    <button type="button" class="wb-b" [class.on]="v.e.b" [attr.aria-pressed]="!!v.e.b" [attr.aria-label]="w().bold" [attr.data-tip]="w().bold" (click)="set({ b: v.e.b ? undefined : 1 })"><wb-icon name="bold" /></button>
    @if (v.kind !== 'line') { <button type="button" class="wb-b" [class.on]="pop() === 'text'" [attr.aria-label]="w().alignText" [attr.data-tip]="w().alignText" (click)="flip('text', $event)"><wb-icon [name]="'text-' + v.align" /></button> }
  }
  @if (v.linkable) { <button type="button" class="wb-b" [class.on]="pop() === 'link' || !!v.e.link" [attr.aria-label]="w().link" [attr.data-tip]="w().link" (click)="flip('link', $event)"><wb-icon name="link" /></button> }
  @if (v.kind === 'frame') { <button type="button" class="wb-b" [attr.aria-label]="w().presentFrom" [attr.data-tip]="w().presentFrom" (click)="b.present(v.e.id)"><wb-icon name="present" /></button> }
  @if (v.n > 1) { <button type="button" class="wb-b" [class.on]="pop() === 'arrange'" [attr.aria-label]="w().arrange" [attr.data-tip]="w().arrange" (click)="flip('arrange', $event)"><wb-icon name="al-l" /></button>
    <button type="button" class="wb-b" [attr.aria-label]="v.grouped ? w().ungroup : w().group" [attr.data-tip]="v.grouped ? w().ungroup : w().group" (click)="v.grouped ? b.ungroup() : b.group()"><wb-icon name="group" /></button> }
  <i class="wb-sep"></i>
  @if (v.n === 1) { <button type="button" class="wb-b" [attr.aria-label]="w().commentHere" [attr.data-tip]="w().commentHere" (click)="comment(v.e)"><wb-icon name="comment" /></button> }
  <button type="button" class="wb-b" [attr.aria-label]="w().duplicate" [attr.data-tip]="w().duplicate" (click)="b.duplicate()"><wb-icon name="copy" /></button>
  <button type="button" class="wb-b" [attr.aria-label]="w().remove" [attr.data-tip]="w().remove" (click)="b.remove(); room.focus()"><wb-icon name="trash" /></button>
  <button type="button" class="wb-b" [class.on]="pop() === 'more'" [attr.aria-label]="w().more" [attr.data-tip]="w().more" (click)="flip('more', $event)"><wb-icon name="more" /></button>
  }
  @if (pop(); as p) {
  <div class="wb-pop wb-panel" [attr.data-pop]="p" [style.left]="left()" [style.right]="right()">
    @switch (p) {
      @case ('color') {
        @if (v.kind === 'note') { <div class="wb-swatches">@for (c of notes; track c) { <button type="button" class="wb-sheet" [style.background]="paper(c)" [class.on]="(v.e.c ?? 'gold') === c" [attr.aria-label]="w().colors[c]" (click)="set({ c })"></button> }</div> }
        @else { <div class="wb-swatches round">@for (c of colors; track c) { <button type="button" class="wb-ink" [style.--c]="tone(c)" [class.on]="(v.e.c ?? 'ink') === c" [attr.aria-label]="w().colors[c]" (click)="set({ c })"></button> }</div> }
        <label class="wb-line">{{ w().custom }}<input type="color" [value]="v.hex" (change)="set({ c: $any($event.target).value })"></label>
        @if (v.kind === 'shape') { <div class="wb-seg" role="group" [attr.aria-label]="w().fill">@for (f of fills; track f) { <button type="button" [class.on]="(v.e.f ?? 0) === f" (click)="set({ f: f || undefined })">{{ w().fills[f] }}</button> }</div> }
        @if (v.stroke) { <div class="wb-row between">@for (s of widths(v.e); track s; let i = $index) { <button type="button" class="wb-cell" [class.on]="near(v.e.s ?? 2, s)" [attr.aria-label]="w().widths[i]" [attr.data-tip]="w().widths[i]" (click)="set({ s })"><span class="wb-bar" [style.height.px]="[1.5, 3, 5, 8][i]"></span></button> }
          @if (v.kind !== 'pen') { <i class="wb-rule"></i>@for (d of dashes; track d) { <button type="button" class="wb-cell" [class.on]="(v.e.d ?? 0) === d" [attr.aria-label]="w().dashes[d]" [attr.data-tip]="w().dashes[d]" (click)="set({ d: d || undefined })"><span class="wb-dash" [attr.data-d]="d"></span></button> } }</div> }
      }
      @case ('shape') { <div class="wb-grid6">@for (n of shapes; track n) { <button type="button" class="wb-cell" [class.on]="v.e.sh === n" [attr.aria-label]="w().shapes[n]" [attr.data-tip]="w().shapes[n]" (click)="set({ sh: n })"><svg viewBox="-3 -3 34 28" aria-hidden="true"><path [attr.d]="path(n)" /></svg></button> }</div> }
      @case ('ends') { @for (k of ends; track k) { <div class="wb-seg icons" role="group" [attr.aria-label]="k === 'm1' ? w().start : w().end"><b>{{ k === 'm1' ? w().start : w().end }}</b>@for (h of heads; track h) { <button type="button" [class.on]="(v.e[k] ?? 0) === h" [attr.aria-label]="w().heads[h]" [attr.data-tip]="w().heads[h]" (click)="set(k === 'm1' ? { m1: h || undefined } : { m2: h || undefined })"><svg viewBox="0 0 34 16" [class.flip]="k === 'm1'" aria-hidden="true"><path [attr.d]="tips[h]" [class.full]="h === 2" /></svg></button> }</div> } <button type="button" class="wb-item" (click)="swap(v.e)"><wb-icon name="swap" />{{ w().swap }}</button> }
      @case ('font') { @for (f of fonts; track f) { <button type="button" class="wb-item" [class.on]="(v.e.ff ?? 'sans') === f" [style.font-family]="face(f)" (click)="set({ ff: f === 'sans' ? undefined : f }); pop.set(null)">{{ w().fonts[f] }}</button> } }
      @case ('text') { <div class="wb-row">@for (a of aligns; track a) { <button type="button" class="wb-cell" [class.on]="v.align === a" [attr.aria-label]="w().aligns[a]" [attr.data-tip]="w().aligns[a]" (click)="set({ a })"><wb-icon [name]="'text-' + a" /></button> } @if (v.kind !== 'text') { <i class="wb-rule"></i> @for (a of vertical; track a) { <button type="button" class="wb-cell" [class.on]="(v.e.va ?? 'm') === a" [attr.aria-label]="w().vertical[a]" [attr.data-tip]="w().vertical[a]" (click)="set({ va: a })"><wb-icon [name]="'va-' + a" /></button> } }</div>
        <div class="wb-row"><button type="button" class="wb-cell" [class.on]="v.e.i" [attr.aria-label]="w().italic" [attr.data-tip]="w().italic" (click)="set({ i: v.e.i ? undefined : 1 })"><wb-icon name="italic" /></button><button type="button" class="wb-cell" [class.on]="v.e.u" [attr.aria-label]="w().underline" [attr.data-tip]="w().underline" (click)="set({ u: v.e.u ? undefined : 1 })"><wb-icon name="underline" /></button></div> }
      @case ('link') { <form class="wb-linkform" (submit)="$event.preventDefault(); link(url.value)"><input #url type="text" inputmode="url" [value]="v.e.link ?? ''" [placeholder]="w().linkHint" [attr.aria-label]="w().linkHint"><button type="submit" class="wb-b on" [attr.aria-label]="w().done"><wb-icon name="check" /></button></form>
        @if (v.e.link) { <button type="button" class="wb-item" (click)="b.hooks.open(v.e.link!)"><wb-icon name="out" />{{ w().linkOpen }}</button><button type="button" class="wb-item" (click)="set({ link: undefined }); pop.set(null)"><wb-icon name="trash" />{{ w().linkRemove }}</button> } }
      @case ('arrange') { <div class="wb-row">@for (a of arr; track a) { <button type="button" class="wb-cell" [attr.aria-label]="w().align[a]" [attr.data-tip]="w().align[a]" (click)="b.align(a)"><wb-icon [name]="'al-' + a" /></button> }</div><div class="wb-row"><button type="button" class="wb-cell" [attr.aria-label]="w().spreadX" [attr.data-tip]="w().spreadX" (click)="b.spread('x')"><wb-icon name="spreadX" /></button><button type="button" class="wb-cell" [attr.aria-label]="w().spreadY" [attr.data-tip]="w().spreadY" (click)="b.spread('y')"><wb-icon name="spreadY" /></button><button type="button" class="wb-item" (click)="b.spread('grid')"><wb-icon name="grid" />{{ w().grid }}</button></div> }
      @case ('more') { <button type="button" class="wb-item" (click)="b.toFront()"><wb-icon name="front" />{{ w().front }}</button><button type="button" class="wb-item" (click)="b.shift(true)"><wb-icon name="order" />{{ w().forward }}</button><button type="button" class="wb-item" (click)="b.shift(false)"><wb-icon name="order" />{{ w().backward }}</button><button type="button" class="wb-item" (click)="b.toBack()"><wb-icon name="copy" />{{ w().toBack }}</button><button type="button" class="wb-item" (click)="b.lock(); pop.set(null)"><wb-icon name="lock" />{{ w().lock }}</button> }
    }
  </div> }
</div>}`,
  styles: `
.wb-line{display:flex;justify-content:space-between;align-items:center;font-size:13px;color:var(--lab-muted);gap:12px}.wb-line input[type=color]{width:30px;height:26px;padding:0;border:0;background:none;border-radius:6px;cursor:pointer}
wb-style{position:absolute;left:0;top:0;z-index:7;will-change:transform}
.wb-style{position:relative;display:flex;align-items:center;gap:1px;padding:4px;border-radius:13px;width:max-content;animation:wb-in .12s ease-out}
.wb-count{font-size:13px;color:var(--lab-muted);padding:0 8px;white-space:nowrap}
.wb-now{width:19px;height:19px;border-radius:50%;box-shadow:inset 0 0 0 1px #0002}.wb-now.sq{border-radius:4px}
.wb-size{min-width:23px;text-align:center;font-size:13px;font-variant-numeric:tabular-nums;color:var(--lab-ink)}.wb-aa{font-size:16px}
.wb-pop{position:absolute;top:calc(100% + 8px);left:0;padding:10px;display:grid;gap:9px;min-width:176px;animation:wb-in .12s ease-out}
.below .wb-pop{top:calc(100% + 8px)}.wb-style.up .wb-pop,.up .wb-pop{top:auto;bottom:calc(100% + 8px)}
.wb-pop[data-pop=more],.wb-pop[data-pop=font]{gap:1px;padding:6px}
.wb-seg.icons b{font:400 13px/30px var(--lab-sans);color:var(--lab-muted);min-width:48px;padding-left:8px}.wb-seg svg{width:32px;height:16px;fill:none;stroke:currentColor;stroke-width:1.7;stroke-linecap:round;stroke-linejoin:round}.wb-seg svg .full{fill:currentColor}.wb-seg svg.flip{transform:scaleX(-1)}
.wb-row.between{justify-content:space-between}.wb-bar{width:20px;border-radius:4px;background:currentColor}
.wb-dash{width:22px;border-top:2px solid currentColor}.wb-dash[data-d='1']{border-top-style:dashed}.wb-dash[data-d='2']{border-top-style:dotted;border-top-width:3px}
.wb-linkform{display:flex;gap:6px}.wb-linkform input{width:230px}
.wb.phone wb-style{left:8px!important;right:8px;top:auto;bottom:calc(max(10px,env(safe-area-inset-bottom)) + 62px);transform:none!important;display:flex;justify-content:center;pointer-events:none}
.wb.phone .wb-style{pointer-events:auto;max-width:100%;overflow-x:auto;scrollbar-width:none}.wb.phone .wb-b{min-width:40px;height:42px;flex:none}.wb.phone .wb-b.slim{min-width:34px}.wb.phone .wb-count{display:none}
.wb.phone wb-style{will-change:auto}.wb.phone .wb-pop{position:fixed;left:50%!important;right:auto!important;translate:-50% 0;top:auto;bottom:calc(max(10px,env(safe-area-inset-bottom)) + 122px);max-width:calc(100vw - 16px)}
`,
})
export class WbStyle {
  protected readonly room = inject(Room); readonly host = inject<ElementRef<HTMLElement>>(ElementRef); protected readonly w = this.room.w; protected readonly pop = signal<string | null>(null); protected readonly left = signal('0'); protected readonly right = signal('auto');
  protected readonly notes = NOTES; protected readonly colors = COLORS; protected readonly shapes = SHAPES; protected readonly routes = ['s', 'c', 'e'] as const; protected readonly fills = [0, 1, 2] as const; protected readonly dashes = [0, 1, 2] as const; protected readonly heads = [0, 1, 2, 3]; protected readonly ends = ['m1', 'm2'] as const;
  protected readonly fonts: FontName[] = ['sans', 'serif', 'hand', 'mono']; protected readonly aligns = ['l', 'c', 'r'] as const; protected readonly vertical = ['t', 'm', 'b'] as const; protected readonly arr = ['l', 'c', 'r', 't', 'm', 'b'] as const; protected readonly paper = paper; protected readonly face = family;
  protected readonly tips = ['M3 8h28', 'M3 8h27M24 3l6 5-6 5', 'M3 8h18M21 3.5L30 8l-9 4.5z', 'M3 8h20M31 8a4 4 0 11-8 0 4 4 0 018 0'];
  private lastKey = '';
  constructor() { afterRenderEffect(() => { this.v(); this.pop(); this.place(); }); }
  protected get b() { return this.room.board; }
  protected readonly v = computed(() => {
    this.room.tick(); const b = this.room.board; if (!this.room.canEdit() || (b.tool !== 'select') || !b.sel.size || b.presenting) { this.lastKey = ''; return null; }
    const els = b.selected; if (!els.length) return null;
    const e = els.find((x) => !x.lock) ?? els[0], kinds = new Set<Kind>(els.map((x) => x.k)), one = kinds.size === 1, kind = one ? e.k : 'mixed', key = [...b.sel].sort().join();
    if (key !== this.lastKey) { this.lastKey = key; queueMicrotask(() => this.pop.set(null)); }
    const texts = ['note', 'shape', 'text', 'line'], text = els.every((x) => texts.includes(x.k)) && !(kind === 'line' && !els.some((x) => x.t)), size = Math.round(b.sizeOf(e) * 10) / 10;
    const c = e.c ?? (e.k === 'note' ? 'gold' : 'ink'), swatch = e.k === 'note' ? paper(c) : this.tone(c);
    return { e, n: els.length, kind, locked: els.every((x) => x.lock), color: els.every((x) => !['image', 'stamp'].includes(x.k)), swatch, hex: swatch, stroke: ['shape', 'line', 'pen'].includes(kind), text, size: size > 99 ? Math.round(size) : size, align: e.a ?? (e.k === 'text' ? 'l' : 'c'), linkable: els.length === 1 && ['note', 'shape', 'text', 'image'].includes(e.k), grouped: !!e.g && els.every((x) => x.g === e.g) };
  });
  protected tone(c: string): string { return line(c, this.room.dark() ? DARK : LIGHT); }
  /** Opens or closes a choice, under (or over) the button that was pressed. */
  protected flip(p: string, e: Event): void {
    const b = e.currentTarget as HTMLElement, bar = b.parentElement!, right = b.offsetLeft > bar.offsetWidth / 2; this.left.set(right ? 'auto' : `${Math.max(0, b.offsetLeft - 5)}px`); this.right.set(right ? `${Math.max(0, bar.offsetWidth - b.offsetLeft - b.offsetWidth - 5)}px` : 'auto');
    this.pop.set(this.pop() === p ? null : p); if (p === 'link' && this.pop()) setTimeout(() => this.host.nativeElement.querySelector<HTMLInputElement>('.wb-linkform input')?.focus());
  }
  protected set(p: Patch): void { this.b.style(p); }
  protected edit(): void { const e = this.b.selected[0]; if (e) this.b.startEdit(e.id); }
  protected size(d: 1 | -1): void {
    const b = this.b, steps = [8, 10, 12, 14, 16, 18, 20, 24, 28, 32, 40, 48, 60, 72, 96, 128, 160, 220, 300], now = b.sizeOf(this.v()!.e);
    b.style({ fs: d > 0 ? steps.find((s) => s > now * 1.02) ?? now * 1.25 : [...steps].reverse().find((s) => s < now * 0.98) ?? Math.max(4, now * 0.8) });
  }
  protected widths(e: El): number[] { return e.k === 'pen' ? (e.hl ? [12, 22, 34, 50] : [2, 4, 7, 12]) : [1, 2, 4, 8]; }
  protected near(a: number, b: number): boolean { return Math.abs(a - b) < 0.4; }
  protected path(n: (typeof SHAPES)[number]): string { return shapePath(n, ['ellipse', 'diamond', 'star', 'triangle'].includes(n) ? 24 : 28, 22); }
  protected swap(e: El): void { this.b.store.commit(new Map([[e.id, { x: e.x + e.w, y: e.y + e.h, w: -e.w, h: -e.h, e1: e.e2, e2: e.e1, bend: e.bend ? -e.bend : undefined }]])); }
  protected link(url: string): void { const l = cleanLink(url); if (!l && url.trim()) return; this.set({ link: l }); this.pop.set(null); this.room.focus(); }
  protected comment(e: El): void { const k = this.b.boundsOf(e); this.b.hooks.comment(null, { x: k.x + k.w * 0.8, y: k.y + k.h * 0.15, on: e.id }); }
  protected leave(e: Event): void { e.stopPropagation(); this.pop.set(null); this.room.focus(); }
  /** Keeps the bar just above the selection, or below it when there is no room. */
  place(): void {
    const b = this.room.board, el = this.host.nativeElement; if (this.room.phone()) { el.style.visibility = ''; return; }
    const box = b.sel.size && !b.busy ? b.selBox() : null; if (!box) { el.style.visibility = 'hidden'; return; }
    const bar = el.firstElementChild as HTMLElement | null; if (!bar) return;
    const w = bar.offsetWidth, h = bar.offsetHeight, p = b.toScreen(box), W = box.w * b.cam.z, H = box.h * b.cam.z, x = Math.min(Math.max(p.x + W / 2 - w / 2, 78), b.size.w - w - 12), frame = b.selected.length === 1 && b.selected[0].k === 'frame', above = p.y - h - (frame ? 38 : 40);
    const up = above > 74, y = up ? above : Math.min(Math.max(p.y + H + 74, 78), b.size.h - h - 20);
    el.classList.toggle('up', y > b.size.h * 0.55 && y > 330); el.style.visibility = p.x + W < 0 || p.y + H < 0 || p.x > b.size.w || p.y > b.size.h ? 'hidden' : ''; el.style.transform = `translate(${Math.round(x)}px,${Math.round(y)}px)`;
  }
}
