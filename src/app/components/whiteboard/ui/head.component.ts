import { ChangeDetectionStrategy, Component, computed, inject, ViewEncapsulation } from '@angular/core';
import { RouterLink } from '@angular/router';
import { Room } from './room';
import { WbIcon } from './icon.component';
import type { Peer } from '../board/board';

/** The top of the page: where you are, who is here, and what the team can do together. */
@Component({
  selector: 'wb-head', standalone: true, imports: [RouterLink, WbIcon], changeDetection: ChangeDetectionStrategy.OnPush, encapsulation: ViewEncapsulation.None,
  template: `
<header class="wb-top">
  <div class="wb-title wb-panel">
    <a class="wb-b" [routerLink]="['/dashboard', room.solutionId]" [attr.aria-label]="w().back" [attr.data-tip]="w().back"><wb-icon name="back" /></a>
    <div><h1 [title]="room.title()">{{ room.title() || w().untitled }}</h1>
    @if (room.ready() || room.status() === 'loading') { <p role="status" [attr.data-s]="room.status()"><i></i><span>{{ w().status[room.status()] }}</span></p> }</div>
  </div>
  <div class="wb-acts wb-panel">
    <button type="button" class="wb-faces" [attr.aria-label]="w().people" [attr.data-tip]="w().people" [attr.aria-expanded]="room.panel() === 'people'" (click)="room.open('people')">
      @for (p of faces(); track p.id) { <span class="wb-face" [style.--c]="p.color" [class.me]="p.me">@if (p.photo) { <img [src]="p.photo" alt="" referrerpolicy="no-referrer" (error)="p.photo = undefined; room.refresh()"> } @else { {{ letter(p.name) }} }</span> }
      @if (hidden(); as n) { <span class="wb-face more">+{{ n }}</span> }
    </button>
    @if (!room.phone() && room.ready()) {
      <i class="wb-sep"></i>
      @if (room.canEdit()) { <button type="button" class="wb-b" [class.on]="room.panel() === 'timer'" [attr.aria-label]="w().timer" [attr.data-tip]="w().timer" (click)="room.open('timer')"><wb-icon name="timer" /></button>
      <button type="button" class="wb-b" [class.on]="room.panel() === 'vote'" [attr.aria-label]="w().vote" [attr.data-tip]="w().vote" (click)="room.open('vote')"><wb-icon name="vote" /></button> }
      <button type="button" class="wb-b" [attr.aria-label]="w().present" [attr.data-tip]="w().present" (click)="present()"><wb-icon name="present" /></button>
      <button type="button" class="wb-b" [class.on]="room.panel() === 'find'" [attr.aria-label]="w().find" [attr.data-tip]="w().find" (click)="room.open('find')"><wb-icon name="find" /></button>
      <button type="button" class="wb-b" [class.on]="room.panel() === 'comments'" [attr.aria-label]="w().comments" [attr.data-tip]="w().comments" (click)="room.open('comments')"><wb-icon name="comment" />@if (talks(); as n) { <b class="wb-num">{{ n }}</b> }</button>
      <button type="button" class="wb-go" [attr.aria-expanded]="room.panel() === 'share'" (click)="room.open('share')">{{ w().share }}</button>
    }
    <button type="button" class="wb-b" [class.on]="room.panel() === 'menu'" [attr.aria-label]="w().menu" [attr.data-tip]="w().menu" [attr.aria-expanded]="room.panel() === 'menu'" (click)="room.open('menu')"><wb-icon name="more" />@if (room.phone() && talks()) { <b class="wb-num dot"></b> }</button>
  </div>
</header>
<div class="wb-notices">
  @if (room.ready() && (room.status() === 'denied' || room.status() === 'failed' || room.status() === 'offline')) { <span class="wb-chip bad" role="alert">{{ w().status[room.status()] }}</span> }
  @if (room.ready() && !room.canEdit()) { <button type="button" class="wb-chip" (click)="room.say(w().viewOnlyWhy)"><wb-icon name="eye" />{{ w().viewOnly }}</button> }
  @if (led(); as p) { <span class="wb-chip" [style.--c]="p.color" [class.led]="true">{{ room.fill(p.called ? w().spotlight : w().following, { name: p.name }) }}<button type="button" (click)="stop()">{{ w().stopFollow }}</button></span> }
  @if (clock(); as c) { <span class="wb-chip wb-clock" [class.late]="c.late" role="timer"><wb-icon name="timer" /><b>{{ c.text }}</b>@if (room.canEdit()) { <button type="button" [attr.aria-label]="c.on ? w().pause : w().resume" (click)="pause()"><wb-icon [name]="c.on ? 'pause' : 'play'" /></button><button type="button" (click)="more()">{{ w().addMinute }}</button><button type="button" [attr.aria-label]="w().stop" (click)="end()"><wb-icon name="close" /></button> }</span> }
  @if (room.meta().vote?.on) { <span class="wb-chip"><wb-icon name="vote" /><b>{{ room.fill(w().votesLeft, { n: left() }) }}</b><em>{{ w().voteNow }}</em>@if (room.canEdit()) { <button type="button" (click)="endVote()">{{ w().endVote }}</button> }</span> }
</div>`,
  styles: `
.wb-top{position:absolute;inset:14px 14px auto;display:flex;justify-content:space-between;gap:12px;z-index:5;pointer-events:none}.wb-top>*{pointer-events:auto}
.wb-title{display:flex;align-items:center;gap:6px;padding:6px 18px 6px 6px;min-width:0;max-width:min(430px,44vw)}.wb-title>div{min-width:0}
.wb-title h1{font:400 21px/1.1 var(--lab-serif);letter-spacing:-.01em;margin:0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;color:var(--lab-ink)}
.wb-title p{display:flex;align-items:center;gap:6px;font-size:12px;line-height:1.35;color:var(--lab-muted);margin:0;white-space:nowrap;overflow:hidden}.wb-title p span{overflow:hidden;text-overflow:ellipsis}.wb-title p i{width:6px;height:6px;border-radius:50%;background:#30907c;flex:none}.wb-title p[data-s=saving] i,.wb-title p[data-s=loading] i{background:#d19a13}.wb-title p:is([data-s=offline],[data-s=failed],[data-s=denied]) i{background:var(--lab-danger)}
.wb-acts{display:flex;align-items:center;gap:1px;padding:5px 5px 5px 8px;flex:none}
.wb-acts .wb-b{position:relative;height:38px;min-width:38px}
.wb-faces{display:flex;padding:4px 6px 4px 4px;border-radius:20px}.wb-faces:hover{background:var(--lab-soft)}
.wb-num{position:absolute;top:2px;right:1px;min-width:16px;height:16px;padding:0 4px;border-radius:9px;background:var(--lab-teal);color:var(--lab-paper);font:600 10.5px/16px var(--lab-sans);text-align:center}.wb-num.dot{min-width:9px;width:9px;height:9px;padding:0;top:5px;right:5px}
.wb-notices{position:absolute;top:78px;left:12px;right:12px;display:flex;flex-direction:column;align-items:center;gap:7px;z-index:4;pointer-events:none}
.wb-chip{pointer-events:auto;display:flex;align-items:center;gap:9px;min-height:36px;padding:4px 14px;border-radius:20px;background:var(--lab-panel);border:1px solid var(--lab-line);box-shadow:var(--lab-shadow);font-size:13.5px;color:var(--lab-ink);animation:wb-in .16s ease-out}.wb-chip svg{width:17px;height:17px}.wb-chip b{font-weight:500;font-variant-numeric:tabular-nums;white-space:nowrap}.wb-chip em{font-style:normal;color:var(--lab-muted)}
.wb-chip button{height:28px;padding:0 10px;border-radius:14px;background:var(--lab-soft);font-size:13px;display:grid;place-items:center;white-space:nowrap}.wb-chip button:hover{background:var(--lab-tint)}
.wb-chip.bad{border-color:var(--lab-danger);color:var(--lab-danger)}.wb-chip.led{background:var(--c);border-color:transparent;color:#fff}.wb-chip.led button{background:#ffffff33}
.wb-clock b{font-size:17px}.wb-clock.late{background:var(--lab-danger);color:var(--lab-paper);border-color:transparent}.wb-clock.late button{background:#ffffff33}
@media(max-width:1020px){.wb-title{max-width:34vw}}
.wb.phone .wb-top{inset:max(8px,env(safe-area-inset-top)) 8px auto;gap:8px}.wb.phone .wb-title{max-width:none;flex:0 1 auto;padding-right:14px}.wb.phone .wb-title h1{font-size:18px}.wb.phone .wb-acts{padding-left:5px}.wb.phone .wb-notices{top:calc(max(8px,env(safe-area-inset-top)) + 110px)}.wb.phone .wb-chip em{display:none}
`,
})
export class WbHead {
  protected readonly room = inject(Room); protected readonly w = this.room.w;
  protected readonly everyone = computed(() => { this.room.tick(); const m = this.room.board.me; return [{ id: 'me', me: true, name: m.name, color: m.color, photo: m.photo }, ...this.room.people().map((p) => ({ id: p.id, me: false, name: p.name, color: p.color, photo: p.photo }))]; });
  protected readonly faces = computed(() => { const n = this.room.phone() ? 2 : 5, all = this.everyone(); return all.length > n + 1 ? all.slice(0, n) : all; });
  protected readonly hidden = computed(() => this.everyone().length - this.faces().length);
  protected readonly talks = computed(() => { this.room.tick(); return this.room.board.threads(false).length; });
  protected readonly led = computed<(Peer & { called: boolean }) | null>(() => { this.room.tick(); const b = this.room.board, id = b.following ?? b.spotlight, p = id ? b.peers.get(id) : null; return p ? { ...p, called: !b.following } : null; });
  protected readonly left = computed(() => { this.room.tick(); return this.room.board.votesLeft; });
  protected readonly clock = computed(() => { const t = this.room.meta().timer; if (!t) return null; const ms = t.end ? t.end - (this.room.now() + (this.room.live?.offset ?? 0)) : t.left ?? 0, s = Math.max(0, Math.ceil(ms / 1000)); return { on: !!t.end, late: !!t.end && ms <= 0, text: ms <= 0 && t.end ? this.w().timeUp : `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}` }; });
  private get server(): number { return Date.now() + (this.room.live?.offset ?? 0); }
  protected letter(n: string): string { return (n.trim()[0] ?? '?').toUpperCase(); }
  protected present(): void { this.room.close(); if (!this.room.board.frames.length) this.room.say(this.w().notes['noFrames'], this.room.canEdit() ? this.w().addFrame : undefined, () => this.room.addFrame()); else this.room.board.present(); this.room.focus(); }
  protected stop(): void { const b = this.room.board; b.following = b.spotlight = null; this.room.refresh(); }
  protected pause(): void { const t = this.room.meta().timer; if (!t) return; this.room.sync.setMeta({ timer: t.end ? { len: t.len, left: Math.max(0, t.end - this.server) } : { len: t.len, end: this.server + (t.left ?? 0) } }); }
  protected more(): void { const t = this.room.meta().timer; if (!t) return; this.room.sync.setMeta({ timer: t.end ? { len: t.len + 6e4, end: Math.max(t.end, this.server) + 6e4 } : { len: t.len + 6e4, left: (t.left ?? 0) + 6e4 } }); }
  protected end(): void { this.room.sync.setMeta({ timer: null }); }
  protected endVote(): void { this.room.sync.setMeta({ vote: { ...this.room.meta().vote!, on: false } }); }
}
