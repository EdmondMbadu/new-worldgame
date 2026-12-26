import type { RaceEngine, RaceEvent } from './race-engine';
import { clamp } from '../missions';

/** The sounds only a race has, made on the spot: lights, tyres letting go, stored sunlight, a horn. */
export class RaceSounds {
  private c: AudioContext | null = null; private out: GainNode | null = null; private skid: GainNode | null = null; private skidTone: BiquadFilterNode | null = null; private rush: GainNode | null = null; private noise: AudioBuffer | null = null; private loops: AudioScheduledSourceNode[] = []; private seen = 0; private beat = 9; private honking = false; volume = 1;
  attach(context: AudioContext | null) {
    if (!context || this.c) return; const c = (this.c = context); this.out = c.createGain(); this.out.connect(c.destination);
    const b = (this.noise = c.createBuffer(1, c.sampleRate * 2, c.sampleRate)), d = b.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    const loop = (type: BiquadFilterType, f: number, q: number) => { const s = c.createBufferSource(); s.buffer = b; s.loop = true; const filter = c.createBiquadFilter(); filter.type = type; filter.frequency.value = f; filter.Q.value = q; const g = c.createGain(); g.gain.value = 0; s.connect(filter).connect(g).connect(this.out!); s.start(); this.loops.push(s); return { g, filter }; };
    const skid = loop('bandpass', 620, 1.1); this.skid = skid.g; this.skidTone = skid.filter; this.rush = loop('bandpass', 1500, 0.6).g;
  }
  private tone(f: number, to: number, length: number, gain: number, type: OscillatorType = 'sine', delay = 0) { const c = this.c; if (!c || !this.out) return; const t = c.currentTime + delay, o = c.createOscillator(), g = c.createGain(); o.type = type; o.frequency.setValueAtTime(f, t); o.frequency.exponentialRampToValueAtTime(Math.max(20, to), t + length); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(gain, t + 0.012); g.gain.exponentialRampToValueAtTime(0.0001, t + length); o.connect(g).connect(this.out); o.start(t); o.stop(t + length + 0.05); }
  private hiss(f: number, length: number, gain: number, type: BiquadFilterType = 'lowpass') { const c = this.c; if (!c || !this.out || !this.noise) return; const t = c.currentTime, s = c.createBufferSource(), q = c.createBiquadFilter(), g = c.createGain(); s.buffer = this.noise; q.type = type; q.frequency.setValueAtTime(f, t); q.frequency.exponentialRampToValueAtTime(Math.max(60, f * 0.3), t + length); g.gain.setValueAtTime(gain, t); g.gain.exponentialRampToValueAtTime(0.0001, t + length); s.connect(q).connect(g).connect(this.out); s.start(t, Math.random()); s.stop(t + length); }
  private play(type: RaceEvent, v: number) {
    if (type === 'cell') { this.tone(880, 1320, 0.16, 0.07); this.tone(1320, 1980, 0.22, 0.05, 'sine', 0.06); } else if (type === 'boost' || type === 'launch') { this.hiss(2600, 0.7, 0.16, 'bandpass'); this.tone(150, 420, 0.5, 0.06, 'sawtooth'); } else if (type === 'spark') { this.tone(420, 900, 0.22, 0.06, 'triangle'); this.hiss(1800, 0.35, 0.09, 'bandpass'); }
    else if (type === 'land') { if (v > 0.25) { this.hiss(420, 0.26, clamp(v * 0.4, 0.05, 0.38)); this.tone(95, 42, 0.24, clamp(v * 0.35, 0.05, 0.3)); } } else if (type === 'bump') { this.hiss(900, 0.2, 0.1 + v * 0.35); this.tone(150, 60, 0.16, 0.1 + v * 0.2, 'square'); } else if (type === 'draft') this.tone(300, 380, 0.3, 0.025); else if (type === 'finish') [523, 659, 784, 1047].forEach((f, i) => this.tone(f, f, 0.5, 0.07, 'triangle', i * 0.11)); else if (type === 'reset') this.tone(500, 250, 0.2, 0.05); else if (type === 'late') this.tone(180, 120, 0.3, 0.06, 'square');
  }
  honk(on: boolean) { if (on && !this.honking) { this.tone(392, 388, 0.42, 0.06, 'sawtooth'); this.tone(494, 489, 0.42, 0.05, 'sawtooth'); } this.honking = on; }
  update(e: RaceEngine, active: boolean, volume: number) {
    if (!this.c || !this.out) return; const t = this.c.currentTime, on = active ? volume : 0; this.out.gain.setTargetAtTime(on, t, 0.04);
    const slide = e.airborne || e.stage === 'grid' ? 0 : clamp(Math.abs(e.slip) * 2.4 - 0.22, 0, 1) * clamp(Math.abs(e.speed) / 14, 0, 1); this.skid?.gain.setTargetAtTime(slide * 0.17, t, 0.05); this.skidTone?.frequency.setTargetAtTime(480 + Math.abs(e.speed) * 11, t, 0.08); this.rush?.gain.setTargetAtTime((e.boosting || e.surge > 0 ? 0.09 : 0) + e.drafting * 0.04, t, 0.08);
    const n = Math.ceil(-e.clock); if (e.stage === 'grid' && n !== this.beat && n >= 1 && n <= 3 && e.clock > -3.05) this.tone(440, 440, 0.22, 0.12, 'triangle'); if (this.beat >= 1 && n <= 0 && this.beat < 9) this.tone(880, 880, 0.6, 0.14, 'triangle'); this.beat = n;
    for (const x of e.events) if (x.at > this.seen) this.play(x.type, x.value); if (e.events.length) this.seen = Math.max(this.seen, e.events[e.events.length - 1].at);
  }
  dispose() { this.loops.forEach((s) => { try { s.stop(); } catch { /* never started */ } }); this.out?.disconnect(); this.c = null; }
}
