import { computed, Injectable, NgZone, inject, signal } from '@angular/core';
import type { Board, Peer } from '../board/board';
import type { Stage } from '../board/stage';
import type { Input } from '../board/input';
import type { Meta, Status, Sync } from '../board/sync';
import type { Live } from '../board/live';
import type { El } from '../board/model';
import { fill, Words, wordsFor } from '../board/words';
import { template, TemplateKey } from '../board/templates';
import { bounds } from '../board/paint';
import { newId, patch } from '../board/model';
import { union } from '../board/geom';

export type Panel = 'templates' | 'export' | 'share' | 'help' | 'comments' | 'find' | 'timer' | 'vote' | 'people' | 'menu';
export interface Toast { text: string; label?: string; run?: () => void }

/** What every part of the whiteboard page shares: the board, the words, who is here and which panel is open. */
@Injectable()
export class Room {
  private readonly zone = inject(NgZone);
  board!: Board; stage!: Stage; input!: Input; sync!: Sync; live?: Live;
  title = signal(''); solutionId = '';
  /** Goes up whenever the board has something new to show in the interface. */
  readonly tick = signal(0);
  readonly lang = signal('en'); readonly w = computed<Words>(() => wordsFor(this.lang()));
  readonly status = signal<Status>('loading'); readonly ready = signal(false); readonly people = signal<Peer[]>([]); readonly meta = signal<Meta>({});
  readonly panel = signal<Panel | null>(null); readonly flyout = signal<string | null>(null); readonly phone = signal(false); readonly dark = signal(false);
  readonly toast = signal<Toast | null>(null); readonly now = signal(Date.now()); readonly menuAt = signal<{ x: number; y: number } | null>(null); readonly talk = signal<string | 'new' | null>(null);
  readonly canEdit = signal(false); readonly canManage = signal(false);
  private toastTimer = 0; private asked = 0;

  /** At most one refresh of the interface for each frame, however many things changed. */
  refresh(): void { if (!this.asked) this.asked = requestAnimationFrame(() => { this.asked = 0; this.zone.run(() => this.tick.update((n) => n + 1)); }); }
  run(f: () => void): void { this.zone.run(f); }
  say(text: string, label?: string, run?: () => void): void { clearTimeout(this.toastTimer); this.zone.run(() => this.toast.set({ text, label, run })); this.toastTimer = window.setTimeout(() => this.zone.run(() => this.toast.set(null)), label ? 9000 : Math.max(4200, text.length * 62)); }
  fill = fill;
  open(p: Panel): void { this.flyout.set(null); this.menuAt.set(null); this.panel.set(this.panel() === p ? null : p); }
  close(): void { this.panel.set(null); this.flyout.set(null); this.menuAt.set(null); }
  /** Back to the board, so that keys work there again. */
  focus(): void { document.querySelector<HTMLElement>('.wb-stage')?.focus({ preventScroll: true }); }

  /** Puts a template in free space, next to what is there, and shows it. */
  use(key: TemplateKey): void {
    const b = this.board, els = template(key, this.lang()), map = new Map(els.map((e) => [e.id, e])), box = union(els.map((e) => bounds(e, (id) => map.get(id))))!, all = b.everything, v = b.clear;
    const at = all ? { x: all.x + all.w + 160, y: all.y } : { x: v.x + v.w / 2 - box.w / 2, y: v.y + v.h / 2 - box.h / 2 }, dx = at.x - box.x, dy = at.y - box.y, z = b.store.top;
    // Frames go to the back, and everything keeps its own order.
    b.add(els.map((e, i): El => patch(e, { x: e.x + dx, y: e.y + dy, z: z + i, by: b.me.uid })), false); b.setTool('select');
    b.fly(b.camFor({ ...box, x: at.x, y: at.y }, 1), 520); this.close(); this.focus();
  }
  addNote(): void { const b = this.board, v = b.clear, n = b.note({ x: v.x + v.w / 2, y: v.y + v.h / 2 }); b.add([n]); b.setTool('select'); b.select([n.id]); b.startEdit(n.id); }
  addFrame(): void { const b = this.board, v = b.clear, w = Math.min(960, v.w * 0.8), h = (w * 9) / 16; b.add([{ ...b.make('frame', v.x + (v.w - w) / 2, v.y + (v.h - h) / 2, w, h, { t: `${this.w().frame} ${b.frames.length + 1}` }), id: newId() }]); }
  ago(at: number | undefined): string {
    const s = Math.max(0, (Date.now() - (at ?? 0)) / 1000), f = new Intl.RelativeTimeFormat(this.lang(), { numeric: 'auto', style: 'short' });
    return s < 60 ? this.w().now : s < 3600 ? f.format(-Math.round(s / 60), 'minute') : s < 86400 ? f.format(-Math.round(s / 3600), 'hour') : s < 6e5 ? f.format(-Math.round(s / 86400), 'day') : new Date(at ?? 0).toLocaleDateString(this.lang(), { day: 'numeric', month: 'short', year: 'numeric' });
  }
}
