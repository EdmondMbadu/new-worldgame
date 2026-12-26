import type { Settings } from '../save';
import { clamp } from '../missions';
import { emptyRaceInput, type RaceInput } from './race-engine';

/** Racing controls: keyboard, controller and touch, all at once. On touch the truck drives itself forward. */
export class RaceControls {
  held = new Set<string>(); touch = { steer: 0, brake: false, drift: false, boost: false, used: false }; lookBack = false; horn = false; enabled = true; pad = false; private menu = false; private smooth = 0;
  constructor(public settings: Settings, private onPause: () => void) { addEventListener('keydown', this.down); addEventListener('keyup', this.up); addEventListener('blur', this.clear); }
  private typing = (e: KeyboardEvent) => e.target instanceof HTMLInputElement || e.target instanceof HTMLSelectElement;
  private down = (e: KeyboardEvent) => {
    if (this.typing(e)) return;
    if (e.code === 'Escape') { if (!e.repeat) this.onPause(); e.preventDefault(); return; }
    if (!this.enabled) return; const k = this.settings.keys;
    if ([k.left, k.right, k.throttle, k.brake, 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space', 'ShiftLeft', 'ShiftRight', 'KeyR', 'KeyC', 'KeyH', 'KeyX'].includes(e.code)) { this.held.add(e.code); this.touch.used = false; e.preventDefault(); }
  };
  private up = (e: KeyboardEvent) => { this.held.delete(e.code); };
  clear = () => { this.held.clear(); Object.assign(this.touch, { steer: 0, brake: false, drift: false, boost: false }); };
  sample(dt: number): RaceInput {
    const i = emptyRaceInput(), h = this.held, k = this.settings.keys; if (!this.enabled) return i;
    // Keys are all or nothing; easing them in gives small corrections back.
    const want = Number(h.has(k.right) || h.has('ArrowRight')) - Number(h.has(k.left) || h.has('ArrowLeft')), rate = want === 0 ? 11 : Math.sign(want) !== Math.sign(this.smooth) ? 13 : 6.5; this.smooth += clamp(want - this.smooth, -rate * dt, rate * dt);
    i.steer = this.smooth; i.throttle = Number(h.has(k.throttle) || h.has('ArrowUp')); i.brake = Number(h.has(k.brake) || h.has('ArrowDown')); i.drift = h.has('Space'); i.boost = h.has('ShiftLeft') || h.has('ShiftRight') || h.has('KeyX'); i.reset = h.has('KeyR'); this.lookBack = h.has('KeyC'); this.horn = h.has('KeyH');
    const t = this.touch; if (t.used) { i.steer = i.steer || t.steer; i.throttle = t.brake ? 0 : 1; i.brake = Math.max(i.brake, Number(t.brake)); i.drift ||= t.drift; i.boost ||= t.boost; }
    const p = navigator.getGamepads?.().find((x) => x?.connected);
    if (p) {
      const b = (n: number) => p.buttons[n]?.value || 0, x = p.axes[0] || 0; if (Math.abs(x) > 0.1 || b(7) > 0.05 || b(0) > 0.5) this.pad = true;
      if (Math.abs(x) > 0.1) { const s = (Math.abs(x) - 0.1) / 0.9; i.steer = Math.sign(x) * Math.pow(s, 1.35); } i.throttle = Math.max(i.throttle, b(7)); i.brake = Math.max(i.brake, b(6)); i.boost ||= b(0) > 0.5; i.drift ||= b(1) > 0.5 || b(5) > 0.5 || b(2) > 0.5; i.reset ||= b(3) > 0.5; this.lookBack ||= b(4) > 0.5;
      const m = b(9) > 0.5; if (m && !this.menu) this.onPause(); this.menu = m;
    }
    return i;
  }
  rumble(strength: number, ms: number) { if (!this.pad || this.settings.reducedMotion) return; for (const p of navigator.getGamepads?.() ?? []) void (p as any)?.vibrationActuator?.playEffect?.('dual-rumble', { duration: ms, strongMagnitude: clamp(strength, 0, 1), weakMagnitude: clamp(strength * 0.7, 0, 1) })?.catch?.(() => {}); }
  dispose() { this.clear(); removeEventListener('keydown', this.down); removeEventListener('keyup', this.up); removeEventListener('blur', this.clear); }
}
