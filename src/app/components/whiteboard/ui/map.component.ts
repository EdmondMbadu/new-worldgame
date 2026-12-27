import { ChangeDetectionStrategy, Component, computed, ElementRef, inject, signal, viewChild, ViewEncapsulation } from '@angular/core';
import { line, paper, tint } from '../board/color';
import { route } from '../board/connect';
import { union } from '../board/geom';
import { Room } from './room';
import { WbIcon } from './icon.component';

/** Undo, zoom, and a small overview of the whole board. */
@Component({
  selector: 'wb-map', standalone: true, imports: [WbIcon], changeDetection: ChangeDetectionStrategy.OnPush, encapsulation: ViewEncapsulation.None,
  template: `
@if (room.canEdit()) { <div class="wb-undo wb-panel"><button type="button" class="wb-b" [disabled]="!can().undo" [attr.aria-label]="w().undo" [attr.data-tip]="w().undo + ' · Ctrl Z'" (click)="b.undo()"><wb-icon name="undo" /></button><button type="button" class="wb-b" [disabled]="!can().redo" [attr.aria-label]="w().redo" [attr.data-tip]="w().redo" (click)="b.redo()"><wb-icon name="redo" /></button></div> }
<div class="wb-corner">
  @if (open() && !room.phone()) { <canvas #mini class="wb-mini wb-panel" width="432" height="272" role="img" [attr.aria-label]="w().map" (pointerdown)="go($event)" (pointermove)="$event.buttons && go($event)"></canvas> }
  <div class="wb-zoom wb-panel" role="group">
    @if (!room.phone()) { <button type="button" class="wb-b" [class.on]="open()" [attr.aria-label]="w().map" [attr.aria-pressed]="open()" [attr.data-tip]="w().map" (click)="flip()"><wb-icon name="map" /></button> }
    <button type="button" class="wb-b" [attr.aria-label]="w().fit" [attr.data-tip]="w().fit + ' · 1'" (click)="b.fit()"><wb-icon name="fit" /></button>
    @if (!room.phone()) { <i class="wb-sep"></i><button type="button" class="wb-b" [attr.aria-label]="w().zoomOut" [attr.data-tip]="w().zoomOut" (click)="b.zoomBy(0.5)"><wb-icon name="minus" /></button>
    <button type="button" class="wb-b wb-pct" [attr.aria-label]="w().zoomReset" [attr.data-tip]="w().zoomReset" (click)="b.zoomTo(1)">{{ pct() }}%</button>
    <button type="button" class="wb-b" [attr.aria-label]="w().zoomIn" [attr.data-tip]="w().zoomIn" (click)="b.zoomBy(2)"><wb-icon name="plus" /></button> }
  </div>
</div>`,
  styles: `
.wb-undo,.wb-zoom{display:flex;align-items:center;padding:4px;border-radius:13px}
.wb-undo{position:absolute;left:14px;bottom:14px;z-index:4}.wb-undo button:disabled{opacity:.32}
.wb-corner{position:absolute;right:14px;bottom:14px;z-index:4;display:grid;gap:8px;justify-items:end}
.wb-pct{min-width:52px;font-variant-numeric:tabular-nums}
.wb-mini{width:216px;height:136px;cursor:pointer;touch-action:none;animation:wb-in .14s ease-out}
.wb.phone .wb-undo{left:8px;bottom:auto;top:calc(max(8px,env(safe-area-inset-top)) + 56px)}.wb.phone .wb-corner{right:8px;bottom:auto;top:calc(max(8px,env(safe-area-inset-top)) + 56px)}
`,
})
export class WbMap {
  protected readonly room = inject(Room); protected readonly w = this.room.w; protected readonly open = signal(false); private readonly mini = viewChild<ElementRef<HTMLCanvasElement>>('mini');
  private seen = ''; private at = 0; private k = 1; private ox = 0; private oy = 0;
  protected get b() { return this.room.board; }
  protected readonly can = computed(() => { this.room.tick(); return { undo: this.b.store.canUndo, redo: this.b.store.canRedo }; });
  protected readonly pct = computed(() => { this.room.tick(); return Math.round(this.b.cam.z * 100); });
  protected flip(): void { this.open.update((v) => !v); this.seen = ''; this.b.redraw('top'); }
  /** Called with every frame of the board; draws only when something moved, and not more than ten times a second. */
  draw(): void {
    const c = this.mini()?.nativeElement; if (!c) return;
    const b = this.b, now = performance.now(), key = `${b.store.version}|${Math.round(b.cam.x * b.cam.z)}|${Math.round(b.cam.y * b.cam.z)}|${b.cam.z}|${b.theme.dark}|${b.size.w}`; if (key === this.seen) return;
    if (now - this.at < 90) { setTimeout(() => b.redraw('top'), 95); return; } this.at = now; this.seen = key;
    const x = c.getContext('2d')!, th = b.theme, v = b.view, all = union([...b.store.order.map((e) => b.boundsOf(e)), v])!, W = c.width, H = c.height;
    this.k = Math.min((W - 24) / all.w, (H - 24) / all.h); this.ox = (W - all.w * this.k) / 2 - all.x * this.k; this.oy = (H - all.h * this.k) / 2 - all.y * this.k;
    x.setTransform(1, 0, 0, 1, 0, 0); x.clearRect(0, 0, W, H); x.setTransform(this.k, 0, 0, this.k, this.ox, this.oy);
    for (const e of b.store.order) {
      if (e.k === 'line') { const r = route(e, b.find); x.strokeStyle = th.muted; x.lineWidth = 1 / this.k; x.beginPath(); x.moveTo(r.a.x, r.a.y); x.lineTo(r.b.x, r.b.y); x.stroke(); continue; }
      const k = b.boundsOf(e); x.fillStyle = e.k === 'note' ? paper(e.c) : e.k === 'frame' ? th.line : e.k === 'shape' ? (e.f === 2 ? line(e.c, th) : tint(e.c, th)) : e.k === 'image' ? th.muted : line(e.c, th); x.globalAlpha = e.k === 'pen' || e.k === 'text' ? 0.35 : e.k === 'frame' ? 0.6 : 1;
      x.fillRect(k.x, e.k === 'text' ? k.y + k.h * 0.3 : k.y, Math.max(k.w, 1 / this.k), Math.max(e.k === 'text' ? k.h * 0.4 : k.h, 1 / this.k)); x.globalAlpha = 1;
    }
    x.strokeStyle = th.accent; x.lineWidth = 3 / this.k; x.strokeRect(v.x, v.y, v.w, v.h);
    for (const p of b.peers.values()) if (p.at) { x.fillStyle = p.color; x.beginPath(); x.arc(p.at.x, p.at.y, 6 / this.k, 0, 7); x.fill(); }
  }
  protected go(e: PointerEvent): void { const r = (e.target as HTMLElement).getBoundingClientRect(), x = ((e.clientX - r.left) * 2 - this.ox) / this.k, y = ((e.clientY - r.top) * 2 - this.oy) / this.k, b = this.b; (e.target as HTMLElement).setPointerCapture(e.pointerId); b.move({ x: x - b.size.w / 2 / b.cam.z, y: y - b.size.h / 2 / b.cam.z }); }
}
