import { afterRenderEffect, ChangeDetectionStrategy, Component, computed, effect, ElementRef, inject, signal, untracked, viewChild, viewChildren, ViewEncapsulation } from '@angular/core';
import type { El } from '../board/model';
import type { Peer } from '../board/board';
import { TEMPLATES, TemplateKey, template } from '../board/templates';
import { DARK, LIGHT, personColor } from '../board/color';
import { bounds, draw } from '../board/paint';
import { union } from '../board/geom';
import * as files from '../board/files';
import { Room } from './room';
import { WbIcon } from './icon.component';

const DIALOGS = ['templates', 'export', 'share', 'help'];
/** Everything that opens over the board: templates, downloads, sharing, comments, search, timer, voting. */
@Component({
  selector: 'wb-panels', standalone: true, imports: [WbIcon], changeDetection: ChangeDetectionStrategy.OnPush, encapsulation: ViewEncapsulation.None,
  template: `
@if (room.panel(); as p) {
@if (dialog()) { <div class="wb-veil" (click)="shut()"></div> }
<section #box class="wb-box wb-panel" [class.dialog]="dialog()" [class.side]="p === 'comments' || p === 'find'" [attr.data-p]="p" role="dialog" [attr.aria-modal]="dialog()" [attr.aria-label]="name()" tabindex="-1" (keydown)="keys($event)">
  @if (p !== 'menu') { <header><h2>{{ name() }}</h2><button type="button" class="wb-b" [attr.aria-label]="w().close" (click)="shut()"><wb-icon name="close" /></button></header> }
  @switch (p) {
  @case ('templates') { <p class="wb-sub">{{ w().templateNote }}</p><div class="wb-cards">@for (k of all; track k) { <button type="button" (click)="room.use(k)"><canvas #thumb [attr.data-k]="k" width="480" height="300" aria-hidden="true"></canvas><b>{{ w().templates[k] }}</b><span>{{ w().about[k] }}</span></button> }</div> }
  @case ('export') {
    @if (has()) { <div class="wb-list">@for (k of kinds; track k) { <button type="button" [disabled]="!!busy()" (click)="save(k)"><wb-icon name="download" /><span><b>{{ label(k)[0] }}</b><small>{{ busy() === k ? w().working : label(k)[1] }}</small></span></button> }</div>
    @if (chosen()) { <label class="wb-check"><input type="checkbox" [checked]="only()" (change)="only.set($any($event.target).checked)">{{ w().onlySel }}</label> } <label class="wb-check"><input type="checkbox" [checked]="bare()" (change)="bare.set($any($event.target).checked)">{{ w().clearBg }}</label> } @else { <p class="wb-sub">{{ w().nothingToSave }}</p> }
    @if (room.canEdit()) { <hr><button type="button" class="wb-item" (click)="pick.click()"><wb-icon name="open" />{{ w().open }}</button><input #pick type="file" accept=".json,application/json" hidden (change)="load($event)"> }
  }
  @case ('share') {
    <p class="wb-sub">{{ w().shareText }}</p><div class="wb-copy"><input type="text" readonly [value]="url" [attr.aria-label]="w().copyLink" (focus)="$any($event.target).select()"><button type="button" class="wb-go" (click)="copy()">{{ w().copyLink }}</button></div>
    @if (room.canManage()) { <fieldset><legend>{{ w().whoEdits }}</legend>@for (o of [false, true]; track o) { <label class="wb-check"><input type="radio" name="wbopen" [checked]="!!room.meta().open === o" (change)="room.sync.setMeta({ open: o })">{{ o ? w().everyone : w().teamOnly }}</label> }</fieldset> }
    <p class="wb-sub">{{ w().whoHelp }}</p>
  }
  @case ('help') { <div class="wb-help">@for (g of w().helpGroups; track g[0]) { <div><h3>{{ g[0] }}</h3><dl>@for (k of g[1]; track k[0]) { <dt><kbd>{{ key(k[0]) }}</kbd></dt><dd>{{ k[1] }}</dd> }</dl></div> }</div> }
  @case ('menu') {
    @if (room.phone()) { @for (m of phoneMenu(); track m[0]) { <button type="button" class="wb-item" (click)="go(m[0])"><wb-icon [name]="m[1]" />{{ m[2] }}</button> }<hr> }
    @if (room.canEdit()) { <button type="button" class="wb-item" (click)="room.open('templates')"><wb-icon name="templates" />{{ w().tools.templates }}</button> }
    <button type="button" class="wb-item" (click)="room.open('export')"><wb-icon name="download" />{{ w().exports }}</button>
    <button type="button" class="wb-item" (click)="dark()"><wb-icon [name]="room.dark() ? 'sun' : 'moon'" />{{ room.dark() ? w().light : w().dark }}</button>
    <button type="button" class="wb-item" (click)="room.open('help')"><wb-icon name="help" />{{ w().help }}</button>
    @if (room.canEdit()) { <hr><p class="wb-cap">{{ w().background }}</p><div class="wb-seg">@for (g of grounds; track g) { <button type="button" [class.on]="(room.meta().bg ?? 'dots') === g" (click)="room.sync.setMeta({ bg: g })">{{ w().backgrounds[g] }}</button> }</div> }
  }
  @case ('people') {
    <ul class="wb-people"><li><span class="wb-face" [style.--c]="room.board.me.color">@if (room.board.me.photo) { <img [src]="room.board.me.photo" alt="" referrerpolicy="no-referrer"> } @else { {{ letter(room.board.me.name) }} }</span>{{ room.board.me.name }} <small>{{ w().you }}</small></li>
    @for (q of room.people(); track q.id) { <li><span class="wb-face" [style.--c]="q.color">@if (q.photo) { <img [src]="q.photo" alt="" referrerpolicy="no-referrer"> } @else { {{ letter(q.name) }} }</span>{{ q.name }}<button type="button" class="wb-b" [class.on]="follows(q)" (click)="follow(q)"><wb-icon name="eye" />{{ follows(q) ? w().stopFollow : room.fill(w().follow, { name: '' }) }}</button></li> }</ul>
    @if (room.people().length) { <button type="button" class="wb-go full" (click)="gather()">{{ w().gather }}</button> } @else { <p class="wb-sub">{{ w().alone }}. {{ w().shareText }}</p><button type="button" class="wb-go full" (click)="copy()">{{ w().copyLink }}</button> }
  }
  @case ('timer') { <div class="wb-mins">@for (m of [1, 3, 5, 10, 15, 25]; track m) { <button type="button" (click)="time(m)"><b>{{ m }}</b> {{ w().minutes }}</button> }</div><form class="wb-copy" (submit)="$event.preventDefault(); time(+mins.value)"><input #mins type="number" min="1" max="180" value="8" [attr.aria-label]="w().minutes"><button type="submit" class="wb-go">{{ w().startTimer }}</button></form> }
  @case ('vote') {
    <p class="wb-sub">{{ w().voteText }}</p>
    @if (!room.meta().vote?.on) { <div class="wb-step"><span>{{ w().votesEach }}</span><button type="button" class="wb-b" [attr.aria-label]="w().smaller" (click)="dots.set(max(1, dots() - 1))"><wb-icon name="minus" /></button><b>{{ dots() }}</b><button type="button" class="wb-b" [attr.aria-label]="w().bigger" (click)="dots.set(min(20, dots() + 1))"><wb-icon name="plus" /></button></div><button type="button" class="wb-go full" (click)="vote(true)">{{ w().startVote }}</button> } @else { <button type="button" class="wb-go full" (click)="vote(false)">{{ w().endVote }}</button> }
    @if (results().length) { <h3>{{ w().results }}</h3><ol class="wb-res">@for (r of results(); track r.e.id) { <li><button type="button" (click)="show(r.e)"><span>{{ r.e.t || w().kinds[r.e.k] }}</span><b [style.--n]="r.n / results()[0].n">{{ r.n }}</b></button></li> }</ol><button type="button" class="wb-item" (click)="room.board.clearVotes()"><wb-icon name="trash" />{{ w().clearVotes }}</button> }
  }
  @case ('comments') {
    <label class="wb-check"><input type="checkbox" [checked]="room.board.showResolved" (change)="settled($any($event.target).checked)">{{ w().showResolved }}</label>
    <ul class="wb-talks">@for (c of threads(); track c.id) { <li [class.done]="c.done"><button type="button" (click)="talk(c)"><span class="wb-face" [style.--c]="tone(c)">{{ letter(c.n ?? '?') }}</span><span><b>{{ c.n }}</b> <small>{{ room.ago(c.at) }}</small><span class="t">{{ c.t }}</span>@if (count(c); as n) { <small>{{ n === 1 ? w().oneReply : room.fill(w().replies, { n }) }}</small> }</span></button></li> } @empty { <li class="wb-sub">{{ w().noComments }}</li> }</ul>
  }
  @case ('find') { <input #q type="search" class="wb-q" [placeholder]="w().findHint" [attr.aria-label]="w().find" [value]="query()" (input)="query.set(q.value)" (keydown.enter)="found()[0] && show(found()[0])">
    <ul class="wb-talks">@for (e of found(); track e.id) { <li><button type="button" (click)="show(e)"><span><small>{{ w().kinds[e.k] || w().tools.comment }}</small><span class="t">{{ e.t }}</span></span></button></li> } @empty { @if (query()) { <li class="wb-sub">{{ w().nothing }}</li> } }</ul> }
  }
</section>}`,
  styles: `
.wb-veil{position:absolute;inset:0;background:#0f171740;z-index:19;animation:wb-fade .16s}
.wb-box{position:absolute;top:74px;right:14px;z-index:20;padding:14px;width:290px;max-height:calc(100% - 150px);overflow:auto;display:grid;gap:11px;align-content:start;outline:0;animation:wb-in .15s ease-out;font-size:14px;color:var(--lab-ink)}
.wb-box>header{display:flex;justify-content:space-between;align-items:center;gap:12px}.wb-box h2{font:400 25px/1.1 var(--lab-serif);margin:0}.wb-box h3{font:500 13px/1.3 var(--lab-sans);margin:4px 0 0;color:var(--lab-muted)}
.wb-box hr{border:0;border-top:1px solid var(--lab-line);margin:2px 0}
.wb-box[data-p=menu]{padding:7px;gap:1px;width:250px}.wb-box[data-p=menu] .wb-cap{padding:5px 9px 6px}
.wb-box.side{width:330px;bottom:80px;max-height:none}
.wb-box.dialog{top:50%;left:50%;right:auto;transform:translate(-50%,-50%);animation:wb-fade .15s;width:min(440px,calc(100% - 24px));padding:22px;max-height:calc(100% - 40px)}.wb-box.dialog h2{font-size:32px}
.wb-box[data-p=templates]{width:min(1000px,calc(100% - 24px))}.wb-box[data-p=help]{width:min(880px,calc(100% - 24px))}
.wb-sub{color:var(--lab-muted);line-height:1.5;margin:0}
.wb-cards{display:grid;grid-template-columns:repeat(auto-fill,minmax(210px,1fr));gap:14px}.wb-cards button{display:grid;text-align:left;border-radius:14px;padding:7px 7px 11px;border:1px solid var(--lab-line);gap:1px;align-content:start;transition:border-color .15s,box-shadow .15s}.wb-cards button:hover{border-color:var(--lab-teal);box-shadow:var(--lab-shadow)}
.wb-cards canvas{width:100%;aspect-ratio:1.6;border-radius:9px;background:var(--lab-paper);margin-bottom:8px}.wb-cards b{font:500 14.5px/1.3 var(--lab-sans);padding:0 6px}.wb-cards span{font-size:12.5px;color:var(--lab-muted);padding:0 6px}
.wb-list{display:grid;gap:3px}.wb-list button{display:flex;gap:13px;align-items:center;text-align:left;padding:8px 10px;border-radius:11px}.wb-list button:hover{background:var(--lab-soft)}.wb-list b{display:block;font-weight:500}.wb-list small,.wb-people small,.wb-talks small{color:var(--lab-muted);font-size:12.5px}.wb-list svg{color:var(--lab-teal)}
.wb-check{display:flex;align-items:center;gap:10px;min-height:32px;cursor:pointer}.wb-check input{accent-color:var(--lab-teal);width:17px;height:17px}
.wb-box fieldset{border:0;padding:0;margin:0}.wb-box legend{font-weight:500;padding:0 0 3px}
.wb-copy{display:flex;gap:7px;align-items:center}.wb-copy input{flex:1;min-width:0}.wb-copy .wb-go{margin:0;height:40px;white-space:nowrap}.wb-go.full{width:100%;margin:0;height:42px}
.wb-help{display:grid;grid-template-columns:repeat(3,1fr);gap:8px 34px}.wb-help dl{display:grid;grid-template-columns:auto 1fr;gap:7px 12px;margin:10px 0;align-items:center;font-size:13.5px}.wb-help dt{justify-self:start}.wb-help dd{margin:0;color:var(--lab-copy)}.wb-help kbd{font:500 12px/1 var(--lab-sans);padding:5px 8px;border-radius:7px;background:var(--lab-soft);border:1px solid var(--lab-line);white-space:nowrap;display:inline-block}
.wb-people{list-style:none;margin:0;padding:0;display:grid;gap:6px}.wb-people li{display:flex;align-items:center;gap:10px;min-height:38px}.wb-people .wb-face{margin:0}.wb-people .wb-b{margin-left:auto;white-space:nowrap}
.wb-mins{display:grid;grid-template-columns:repeat(3,1fr);gap:7px}.wb-mins button{padding:9px 4px;border-radius:12px;background:var(--lab-soft);color:var(--lab-muted);font-size:12.5px}.wb-mins button:hover{background:var(--lab-tint)}.wb-mins b{display:block;font:400 26px/1 var(--lab-serif);color:var(--lab-ink)}
.wb-step{display:flex;align-items:center;gap:6px}.wb-step span{flex:1}.wb-step b{min-width:24px;text-align:center;font-weight:500}
.wb-res{list-style:none;margin:0;padding:0;display:grid;gap:3px}.wb-res button{width:100%;display:grid;grid-template-columns:1fr auto;gap:10px;text-align:left;padding:7px 9px;border-radius:9px}.wb-res button:hover{background:var(--lab-soft)}.wb-res span{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.wb-res b{min-width:26px;height:22px;border-radius:11px;background:var(--lab-teal);color:var(--lab-paper);font:500 12.5px/22px var(--lab-sans);text-align:center;opacity:calc(.45 + .55*var(--n))}
.wb-talks{list-style:none;margin:0 -6px;padding:0;display:grid;gap:2px;overflow:auto}.wb-talks button{width:100%;display:flex;gap:11px;text-align:left;padding:9px 8px;border-radius:12px}.wb-talks button:hover{background:var(--lab-soft)}.wb-talks .wb-face{margin:0}.wb-talks button>span:last-child{min-width:0;flex:1}.wb-talks .t{display:-webkit-box;-webkit-line-clamp:3;-webkit-box-orient:vertical;overflow:hidden;color:var(--lab-copy);line-height:1.45;overflow-wrap:anywhere}.wb-talks b{font-weight:500}.wb-talks b+small{margin-left:5px}.wb-talks .done{opacity:.55}.wb-talks .wb-sub{padding:8px}
.wb.phone .wb-box{left:8px;right:8px;width:auto;top:auto;bottom:max(8px,env(safe-area-inset-bottom));transform:none;max-height:min(76%,620px);border-radius:20px;padding:18px}.wb.phone .wb-box.side{max-height:62%}.wb.phone .wb-help{grid-template-columns:1fr}.wb.phone .wb-cards{grid-template-columns:repeat(2,1fr);gap:9px}.wb.phone .wb-box .wb-item{height:44px}
@media(max-width:760px){.wb:not(.phone) .wb-help{grid-template-columns:1fr 1fr}}
`,
})
export class WbPanels {
  protected readonly room = inject(Room); protected readonly w = this.room.w; private readonly box = viewChild<ElementRef<HTMLElement>>('box'); private readonly thumbs = viewChildren<ElementRef<HTMLCanvasElement>>('thumb');
  protected readonly all = TEMPLATES; protected readonly kinds = ['png', 'pdf', 'svg', 'text', 'json'] as const; protected readonly grounds = ['dots', 'grid', 'lines', 'none'] as const;
  protected readonly only = signal(false); protected readonly bare = signal(false); protected readonly busy = signal<string | null>(null); protected readonly dots = signal(3); protected readonly query = signal(''); protected readonly max = Math.max; protected readonly min = Math.min;
  protected readonly dialog = computed(() => DIALOGS.includes(this.room.panel() ?? ''));
  protected readonly name = computed(() => { const w = this.w(); return { templates: w.pickTemplate, export: w.exports, share: w.shareTitle, help: w.shortcuts, comments: w.comments, find: w.find, timer: w.timer, vote: w.vote, people: w.people, menu: w.menu }[this.room.panel() ?? 'menu']; });
  protected readonly has = computed(() => { this.room.tick(); return this.room.board.store.order.length > 0; }); protected readonly chosen = computed(() => { this.room.tick(); return this.room.board.sel.size > 0; });
  protected readonly threads = computed(() => { this.room.tick(); return this.room.board.threads(); });
  protected readonly found = computed(() => { this.room.tick(); return this.room.board.search(this.query()); });
  protected readonly results = computed(() => { this.room.tick(); const b = this.room.board; return [...b.tally()].map(([id, v]) => ({ e: b.store.get(id), n: v.n })).filter((r): r is { e: El; n: number } => !!r.e).sort((a, z) => z.n - a.n).slice(0, 12); });
  protected readonly phoneMenu = computed<[string, string, string][]>(() => { const w = this.w(), e = this.room.canEdit(); return [['share', 'share', w.share], ['comments', 'comment', w.comments], ['find', 'find', w.find], ['present', 'present', w.present], ...(e ? [['timer', 'timer', w.timer], ['vote', 'vote', w.vote]] as [string, string, string][] : [])]; });
  private before: HTMLElement | null = null;
  constructor() {
    afterRenderEffect(() => {
      const p = this.room.panel(), el = this.box()?.nativeElement;
      if (p && el) untracked(() => { if (!el.contains(document.activeElement)) { this.before = document.activeElement as HTMLElement; (el.querySelector<HTMLElement>('input[type=search]') ?? el).focus({ preventScroll: true }); } });
    });
    effect(() => { const t = this.thumbs(), th = this.room.dark() ? DARK : LIGHT, lang = this.room.lang(); if (t.length) untracked(() => requestAnimationFrame(() => t.forEach((c) => this.sketch(c.nativeElement, th, lang)))); });
  }
  private sketch(c: HTMLCanvasElement, th: typeof LIGHT, lang: string): void {
    const els = template(c.dataset['k'] as TemplateKey, lang), map = new Map(els.map((e) => [e.id, e])), find = (id: string) => map.get(id), box = union(els.map((e) => bounds(e, find)))!, x = c.getContext('2d')!, k = Math.min((c.width - 36) / box.w, (c.height - 36) / box.h);
    x.setTransform(1, 0, 0, 1, 0, 0); x.clearRect(0, 0, c.width, c.height); x.setTransform(k, 0, 0, k, (c.width - box.w * k) / 2 - box.x * k, (c.height - box.h * k) / 2 - box.y * k);
    for (const e of els) draw(x, e, { th, find, pics: { get: () => null }, zoom: k });
  }
  protected get url(): string { return location.origin + location.pathname; }
  protected letter(n: string): string { return (n.trim()[0] ?? '?').toUpperCase(); }
  protected tone(e: El): string { return personColor(e.by ?? ''); }
  protected count(e: El): number { return this.room.board.replies(e.id).length; }
  protected key(k: string): string { return /Mac|iP(hone|ad)/.test(navigator.platform) ? k.replace(/Ctrl/g, '⌘').replace(/Alt/g, '⌥') : k; }
  protected shut(): void { this.room.close(); if (this.before?.isConnected) this.before.focus({ preventScroll: true }); else this.room.focus(); this.before = null; }
  protected keys(e: KeyboardEvent): void {
    if (e.key === 'Escape') { e.stopPropagation(); e.preventDefault(); this.shut(); return; }
    if (e.key !== 'Tab' || !this.dialog()) return;
    const f = Array.from((e.currentTarget as HTMLElement).querySelectorAll<HTMLElement>('button:not(:disabled),input:not([hidden]),a')), a = document.activeElement; if (e.shiftKey ? a === f[0] || a === e.currentTarget : a === f[f.length - 1]) { e.preventDefault(); f[e.shiftKey ? f.length - 1 : 0]?.focus(); }
  }
  protected label(k: string): [string, string] { const w = this.w(); return { png: [w.png, w.pngNote], pdf: [w.pdf, w.pdfNote], svg: [w.svg, w.svgNote], text: [w.textFile, w.textNote], json: [w.json, w.jsonNote] }[k] as [string, string]; }
  protected async save(k: (typeof this.kinds)[number]): Promise<void> {
    const { board: b, stage } = this.room, name = (this.room.title() || this.w().board).replace(/[^\p{L}\p{N} _-]+/gu, ' ').trim().slice(0, 70) + ' - ' + this.w().board, sel = this.only() && this.chosen(), a = files.area(b, sel ? 'sel' : 'all'); if (!a) return;
    this.busy.set(k); await new Promise((r) => setTimeout(r, 30));
    try {
      if (k === 'png') files.save(await files.blob(await files.picture(b, stage, a, 2, LIGHT, this.bare())), name + '.png'); else if (k === 'pdf') files.save(await files.pdf(b, stage, name, sel), name + '.pdf'); else if (k === 'svg') files.save(await files.svg(b, a, LIGHT, this.bare()), name + '.svg', 'image/svg+xml'); else if (k === 'text') files.save(files.words(b), name + '.txt'); else files.save(files.backup(b, this.room.title()), name + '.json', 'application/json');
    } catch (e) { console.error(e); this.room.say(this.w().exportFailed); }
    this.busy.set(null);
  }
  protected async load(e: Event): Promise<void> {
    const i = e.target as HTMLInputElement, f = i.files?.[0]; i.value = ''; if (!f) return; const b = this.room.board;
    try { const els = files.readBackup(await f.text()).filter((x) => !['vote', 'comment', 'reply'].includes(x.k)); if (!els.length) throw new Error('empty'); const all = b.everything, made = b.copies(els, 0, 0), map = new Map(made.map((x) => [x.id, x])), box = union(made.map((x) => bounds(x, (id) => map.get(id))))!, dx = all ? all.x + all.w + 160 - box.x : 0, dy = all ? all.y - box.y : 0; b.add(made.map((x) => ({ ...x, x: x.x + dx, y: x.y + dy })), false); b.fly(b.camFor({ ...box, x: box.x + dx, y: box.y + dy }, 1), 500); this.shut(); } catch { this.room.say(this.w().badCopy); }
  }
  protected async copy(): Promise<void> { try { await navigator.clipboard.writeText(this.url); } catch { const i = this.box()?.nativeElement.querySelector<HTMLInputElement>('.wb-copy input'); i?.select(); document.execCommand('copy'); } this.room.say(this.w().copied); }
  protected dark(): void { const on = !this.room.dark(); document.documentElement.classList.toggle('dark', on); try { localStorage.setItem('theme', on ? 'dark' : 'light'); } catch { /* for this visit only */ } }
  protected go(p: string): void { if (p === 'present') { this.room.close(); if (this.room.board.frames.length) this.room.board.present(); else this.room.say(this.w().notes['noFrames']); } else this.room.open(p as 'share'); }
  protected follows(p: Peer): boolean { this.room.tick(); return this.room.board.following === p.id; }
  protected follow(p: Peer): void { const b = this.room.board; b.spotlight = null; b.following = b.following === p.id ? null : p.id; b.redraw(); this.room.refresh(); if (this.room.phone()) this.shut(); }
  protected gather(): void { this.room.live?.gather(); this.room.say(this.w().gathered); this.shut(); }
  protected time(m: number): void { if (!(m > 0)) return; const len = Math.min(180, m) * 6e4; this.room.sync.setMeta({ timer: { len, end: Date.now() + (this.room.live?.offset ?? 0) + len } }); this.shut(); }
  protected vote(on: boolean): void { this.room.sync.setMeta({ vote: { on, max: this.dots() } }); if (on) this.shut(); }
  protected settled(on: boolean): void { this.room.board.showResolved = on; this.room.board.redraw('top'); this.room.refresh(); }
  protected show(e: El): void { const b = this.room.board; if (e.k === 'reply') { const c = b.store.get(e.pid); if (c) this.talk(c); return; } if (e.k === 'comment') { this.talk(e); return; } if (this.room.canEdit()) { b.setTool('select'); b.select([e.id]); } b.goTo(e); if (this.room.phone()) this.shut(); }
  protected talk(e: El): void { const b = this.room.board; b.goTo(e); b.hooks.comment(e.id); if (this.room.phone()) this.room.panel.set(null); }
}
