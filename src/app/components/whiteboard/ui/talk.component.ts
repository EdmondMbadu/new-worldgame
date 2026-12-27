import { afterRenderEffect, ChangeDetectionStrategy, Component, computed, effect, ElementRef, inject, untracked, viewChild, ViewEncapsulation } from '@angular/core';
import type { El } from '../board/model';
import { personColor } from '../board/color';
import { Room } from './room';
import { WbIcon } from './icon.component';

/** One conversation, beside its pin. */
@Component({
  selector: 'wb-talk', standalone: true, imports: [WbIcon], changeDetection: ChangeDetectionStrategy.OnPush, encapsulation: ViewEncapsulation.None,
  template: `
@if (room.talk(); as id) {
<section class="wb-talk wb-panel" role="dialog" [attr.aria-label]="w().tools.comment" (keydown)="keys($event)">
  @if (c(); as c) {
    <header><button type="button" class="wb-b wide" (click)="settle(c)" [disabled]="!room.board.canComment"><wb-icon name="check" />{{ c.done ? w().reopen : w().resolve }}</button><button type="button" class="wb-b" [attr.aria-label]="w().close" (click)="close()"><wb-icon name="close" /></button></header>
    <ol>@for (m of all(); track m.id) { <li><span class="wb-face" [style.--c]="tone(m)">{{ (m.n ?? '?')[0].toUpperCase() }}</span><div><b>{{ m.n }}</b> <small>{{ room.ago(m.at) }}</small>@if (mine(m)) { <button type="button" class="wb-x" (click)="remove(m)">{{ w().deleteComment }}</button> }<p>{{ m.t }}</p></div></li> }</ol>
  }
  @if (room.board.canComment) { <form (submit)="$event.preventDefault(); send()"><textarea #box rows="1" maxlength="4000" [placeholder]="id === 'new' ? w().writeComment : w().reply" [attr.aria-label]="id === 'new' ? w().writeComment : w().reply" (input)="fit()"></textarea><button type="submit" class="wb-go" [attr.aria-label]="w().send"><wb-icon name="send" /></button></form> }
</section>}`,
  styles: `
wb-talk{position:absolute;left:0;top:0;z-index:8;will-change:transform}
.wb-talk{width:310px;padding:10px;display:grid;gap:8px;font-size:14px;animation:wb-in .14s ease-out;color:var(--lab-ink)}
.wb-talk header{display:flex;justify-content:space-between;border-bottom:1px solid var(--lab-line);padding-bottom:6px;margin:-3px -2px 0}
.wb-talk ol{list-style:none;margin:0;padding:2px;display:grid;gap:13px;max-height:min(330px,44vh);overflow:auto}.wb-talk li{display:flex;gap:10px}.wb-talk li>div{min-width:0;flex:1}.wb-talk .wb-face{margin:0}
.wb-talk b{font-weight:500}.wb-talk small{margin-left:5px;color:var(--lab-muted);font-size:12.5px}.wb-talk p{margin:2px 0 0;line-height:1.45;white-space:pre-wrap;overflow-wrap:anywhere;color:var(--lab-copy)}
.wb-x{float:right;font-size:12px;color:var(--lab-muted);opacity:0}.wb-talk li:hover .wb-x,.wb-x:focus-visible{opacity:1}@media(hover:none){.wb-x{opacity:1}}
.wb-talk form{display:flex;gap:7px;align-items:flex-end}.wb-talk textarea{flex:1;min-width:0;resize:none;min-height:40px;max-height:170px}.wb-talk .wb-go{width:40px;height:40px;padding:0;margin:0;display:grid;place-items:center;flex:none}.wb-talk .wb-go svg{width:18px;height:18px}
.wb.phone wb-talk{left:8px;right:8px;top:auto;bottom:max(8px,env(safe-area-inset-bottom));transform:none!important;visibility:visible!important}.wb.phone .wb-talk{width:auto}
`,
})
export class WbTalk {
  protected readonly room = inject(Room); protected readonly w = this.room.w; private readonly host = inject<ElementRef<HTMLElement>>(ElementRef); private readonly box = viewChild<ElementRef<HTMLTextAreaElement>>('box');
  protected readonly c = computed(() => { this.room.tick(); const t = this.room.talk(); return t && t !== 'new' ? this.room.board.store.get(t) : undefined; });
  protected readonly all = computed(() => { this.room.tick(); const c = this.c(); return c ? [c, ...this.room.board.replies(c.id)] : []; });
  constructor() {
    afterRenderEffect(() => { this.room.talk(); this.all(); this.place(); });
    afterRenderEffect(() => { const t = this.room.talk(), b = this.box()?.nativeElement; if (t && b) b.focus({ preventScroll: true }); });
    // Someone else deleted the conversation that is open.
    effect(() => { if (this.room.ready() && this.room.talk() && this.room.talk() !== 'new' && !this.c()) untracked(() => this.close()); });
  }
  protected tone(e: El): string { return personColor(e.by ?? ''); }
  protected mine(e: El): boolean { return this.room.board.canComment && (e.by === this.room.board.me.uid || this.room.canManage()); }
  protected fit(): void { const b = this.box()!.nativeElement; b.style.height = 'auto'; b.style.height = b.scrollHeight + 2 + 'px'; }
  protected send(): void {
    const el = this.box()?.nativeElement, t = el?.value.trim(), b = this.room.board; if (!el || !t) return;
    el.value = ''; this.fit(); const id = this.room.talk();
    if (id === 'new') { const at = b.pendingPin; b.pendingPin = null; if (at) { const e = b.comment(t, at); b.openComment = e.id; this.room.talk.set(e.id); } } else if (id) b.reply(id, t);
    b.redraw('top'); this.room.refresh();
  }
  protected settle(c: El): void { this.room.board.resolve(c.id, !c.done); if (!c.done) this.close(); }
  protected remove(m: El): void { if (m.k === 'comment') { this.room.board.removeComment(m.id); this.close(); } else this.room.board.store.commit(new Map([[m.id, null]]), false); }
  close(): void { const b = this.room.board; b.openComment = null; b.pendingPin = null; this.room.talk.set(null); b.redraw('top'); this.room.focus(); }
  protected keys(e: KeyboardEvent): void { e.stopPropagation(); if (e.key === 'Escape') this.close(); else if (e.key === 'Enter' && !e.shiftKey && !e.isComposing && e.target === this.box()?.nativeElement && !this.room.phone()) { e.preventDefault(); this.send(); } }
  place(): void {
    const el = this.host.nativeElement, b = this.room.board, card = el.firstElementChild as HTMLElement | null; if (!card || this.room.phone()) return;
    const c = b.openComment ? b.store.get(b.openComment) : undefined, p = c ? b.pin(c) : b.pendingPin; if (!p) return;
    const q = b.toScreen(p), w = card.offsetWidth, h = card.offsetHeight, right = q.x + 44 + w < b.size.w - 10, x = right ? q.x + 44 : q.x - w - 12, y = Math.min(Math.max(q.y - 40, 78), b.size.h - h - 14);
    el.style.transform = `translate(${Math.round(x)}px,${Math.round(y)}px)`; el.style.visibility = q.x < -30 || q.y < -30 || q.x > b.size.w + 30 || q.y > b.size.h + 60 ? 'hidden' : '';
  }
}
