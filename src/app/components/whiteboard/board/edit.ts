import type { El, Patch } from './model';
import { mid, Pt, rot } from './geom';
import { Board } from './board';
import { family } from './text';
import { route } from './connect';

/** A plain text box laid exactly over the words on the board while they are being changed. */
export class Editor {
  readonly box = document.createElement('textarea');
  private id: string | null = null; private fresh = false; private before = '';
  constructor(host: HTMLElement, private readonly board: Board, label: string) {
    const b = this.box;
    b.className = 'wb-editor'; b.setAttribute('aria-label', label); b.spellcheck = true; b.rows = 1;
    b.style.cssText = 'position:absolute;left:0;top:0;margin:0;padding:0;border:0;outline:0;box-shadow:none;background:none;resize:none;overflow:hidden;transform-origin:0 0;display:none;overflow-wrap:anywhere;user-select:text;-webkit-user-select:text;touch-action:auto;border-radius:0;z-index:2';
    host.append(b);
    b.addEventListener('input', () => this.typed());
    b.addEventListener('keydown', (e) => this.key(e));
    b.addEventListener('blur', () => setTimeout(() => { if (this.id && board.pointerType === 'touch' && document.activeElement === document.body) this.stop(true); }, 150));
    for (const t of ['pointerdown', 'pointermove', 'pointerup', 'wheel', 'contextmenu'] as const) b.addEventListener(t, (e) => { if (t !== 'wheel') e.stopPropagation(); });
    board.startEdit = (id, all) => this.start(id, all); board.stopEdit = (save) => this.stop(save ?? true);
    window.visualViewport?.addEventListener('resize', this.keyboard);
  }
  destroy(): void { window.visualViewport?.removeEventListener('resize', this.keyboard); this.box.remove(); }
  start(id: string, all = false): void {
    const e = this.board.find(id);
    if (!e || !this.board.canEdit || e.lock) return;
    if (this.id) this.stop(true);
    this.id = id; this.before = e.t ?? ''; this.board.editing = id; this.fresh = !this.before && this.board.store.top - e.z <= 2;
    const b = this.box; b.value = this.before; b.style.display = 'block'; b.maxLength = e.k === 'frame' ? 120 : 10000;
    this.board.select([id]); this.place(); b.focus({ preventScroll: true });
    if (all) b.select(); else b.setSelectionRange(b.value.length, b.value.length);
    this.board.redraw(); this.board.hooks.ui(); this.keyboard();
  }
  stop(save: boolean): void {
    const id = this.id;
    if (!id) return;
    this.id = null; this.board.editing = null; this.box.style.display = 'none';
    const text = this.box.value.replace(/\s+$/, ''), e = this.board.store.get(id), b = this.board;
    b.settle(false);
    if (e && save && text !== this.before) { const p = this.patchFor(e, text); b.lastWork = new Map([[id, p]]); b.store.commit(new Map([[id, p]]), this.fresh ? 'join' : true); }
    if (e?.k === 'text' && !(save ? text : this.before)) { b.store.commit(new Map([[id, null]]), 'join'); b.select([]); }
    b.redraw(); b.hooks.ui();
    if (document.activeElement === this.box || document.activeElement === document.body) (this.box.parentElement as HTMLElement).focus({ preventScroll: true });
  }
  private patchFor(e: El, t: string): Patch {
    const p = this.board.measured(e, { t: t || undefined });
    // Centred and right-aligned text grows from its middle or its right edge.
    if (e.k === 'text' && !e.fw && p.w !== undefined && e.a && e.a !== 'l') return { ...p, x: e.x + (e.w - p.w) * (e.a === 'c' ? 0.5 : 1) };
    return p;
  }
  private typed(): void {
    const e = this.id && this.board.store.get(this.id);
    if (!e) return;
    if (e.k === 'frame') this.box.value = this.box.value.replace(/\n/g, ' ');
    this.board.sketch(new Map([[e.id, this.patchFor(e, this.box.value)]])); this.place();
  }
  private key(k: KeyboardEvent): void {
    k.stopPropagation();
    const e = this.id ? this.board.store.get(this.id) : undefined, cmd = k.ctrlKey || k.metaKey;
    if (!e || k.isComposing) return;
    if (k.key === 'Escape' || (k.key === 'Enter' && (cmd || e.k === 'frame'))) { k.preventDefault(); this.stop(true); }
    else if (k.key === 'Tab') { k.preventDefault(); this.stop(true); if (e.k === 'note' || e.k === 'shape') this.board.grow(e.id, k.shiftKey ? 2 : 1); }
    else if (cmd && !k.shiftKey && 'biu'.includes(k.key.toLowerCase()) && e.k !== 'frame') { k.preventDefault(); const f = k.key.toLowerCase() as 'b' | 'i' | 'u'; this.board.style({ [f]: e[f] ? undefined : 1 }); this.typed(); this.place(); }
  }
  /** Follows the item when the board moves. */
  place(): void {
    const e = this.id && this.board.find(this.id);
    if (!e) return;
    const b = this.board, s = this.box.style, z = b.cam.z, text = this.box.value;
    if (e.k === 'frame') {
      const p = b.toScreen(e);
      Object.assign(s, { transform: `translate(${p.x}px,${p.y - 27}px)`, width: Math.max(140, e.w * z) + 'px', height: '22px', font: '500 14px/22px LabSans, system-ui, sans-serif', textAlign: 'left', whiteSpace: 'pre', color: b.theme.ink, textDecoration: 'none' });
      return;
    }
    const r = b.roomOf(e, text), k = Math.max(16, r.l.size * z) / r.l.size, h = Math.max(r.l.h, r.l.lh);
    let w = r.box.w, at: Pt = { x: r.box.x, y: r.va === 't' ? r.box.y : r.va === 'b' ? r.box.y + r.box.h - h : r.box.y + (r.box.h - h) / 2 };
    if (e.k === 'text' && !e.fw) { const wide = r.l.w + r.l.size * 0.6; at.x -= (wide - r.box.w) * (r.a === 'c' ? 0.5 : r.a === 'r' ? 1 : 0); w = wide; }
    let p: Pt, turn = e.r ?? 0;
    if (e.k === 'line') { w = Math.max(40, Math.min(260, r.l.w + r.l.size)); const m = route(e, b.find).mid; p = { x: m.x - w / 2, y: m.y - h / 2 }; turn = 0; at = { x: 0, y: 0 }; }
    else p = rot({ x: e.x + at.x, y: e.y + at.y }, mid(e), turn);
    const q = b.toScreen(p);
    Object.assign(s, {
      transform: `translate(${q.x}px,${q.y}px) rotate(${turn}rad) scale(${z / k})`, width: w * k + 'px', height: h * k + 'px', fontFamily: family(e.ff), fontSize: r.l.size * k + 'px', lineHeight: r.l.lh * k + 'px',
      fontWeight: e.b ? '600' : '400', fontStyle: e.i ? 'italic' : 'normal', textDecoration: e.u ? 'underline' : 'none', textAlign: e.k === 'line' ? 'center' : r.a === 'c' ? 'center' : r.a === 'r' ? 'right' : 'left',
      whiteSpace: e.k === 'text' && !e.fw ? 'pre' : 'pre-wrap', color: r.color, caretColor: r.color,
    });
  }
  /** On a phone, keep the words above the keyboard. */
  private readonly keyboard = (): void => {
    const v = window.visualViewport, e = this.id && this.board.find(this.id), b = this.board;
    if (!v || !e || b.pointerType !== 'touch') return;
    const box = b.boundsOf(e), top = b.toScreen(box).y, bottom = top + box.h * b.cam.z, room = v.height - 70;
    if (bottom > room || top < 60) b.fly({ ...b.cam, y: b.cam.y + ((top + bottom) / 2 - (room + 60) / 2) / b.cam.z }, 200);
  };
}
