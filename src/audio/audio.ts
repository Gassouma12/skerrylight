/** All sound is synthesised here: effects on demand, and music that is composed as it plays. */
import type { Resource } from '@engine';
import { load, save } from '../ui/prefs.ts';
import { Ambience } from './music.ts';

export type Effect = Resource | 'dice' | 'road' | 'settlement' | 'city' | 'trade' | 'offer' | 'robber' | 'steal' | 'card' | 'turn' | 'title' | 'victory' | 'defeat' | 'click' | 'nope' | 'emote' | 'tick';
export interface Volumes { music: number; effects: number; muted: boolean }

const AC: typeof AudioContext | undefined = typeof window === 'undefined' ? undefined : window.AudioContext;

class Sound {
  volumes: Volumes = load('sound', { music: 0.5, effects: 0.7, muted: false });
  private ctx: AudioContext | null = null;
  private master!: GainNode;
  private fx!: GainNode;
  private music!: GainNode;
  private duck!: GainNode;
  private echo!: ConvolverNode;
  private noise!: AudioBuffer;
  private ambience: Ambience | null = null;
  private listeners = new Set<() => void>();

  /** Browsers only allow sound after a gesture, so this runs on the first click or key. */
  arm(): void {
    const start = () => { removeEventListener('pointerdown', start, true); removeEventListener('keydown', start, true); this.start(); };
    addEventListener('pointerdown', start, true); addEventListener('keydown', start, true);
    document.addEventListener('visibilitychange', () => { if (document.hidden) void this.ctx?.suspend(); else void this.ctx?.resume(); });
  }
  subscribe = (f: () => void) => { this.listeners.add(f); return () => { this.listeners.delete(f); }; };
  snapshot = () => this.volumes;
  set(v: Partial<Volumes>): void {
    this.volumes = { ...this.volumes, ...v };
    save('sound', this.volumes);
    this.apply();
    this.listeners.forEach((f) => f());
  }
  get running(): boolean { return this.ctx?.state === 'running'; }

  private start(): void {
    if (this.ctx || !AC) return;
    const c = (this.ctx = new AC());
    const limit = c.createDynamicsCompressor();
    limit.threshold.value = -14; limit.ratio.value = 5;
    this.master = c.createGain(); this.fx = c.createGain(); this.music = c.createGain(); this.duck = c.createGain();
    this.noise = c.createBuffer(1, c.sampleRate * 7, c.sampleRate);
    const n = this.noise.getChannelData(0);
    for (let i = 0; i < n.length; i++) n[i] = Math.random() * 2 - 1;
    this.echo = c.createConvolver();
    const tail = c.createBuffer(2, c.sampleRate * 2.6, c.sampleRate);
    for (let ch = 0; ch < 2; ch++) { const d = tail.getChannelData(ch); for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / d.length) ** 3.2; }
    this.echo.buffer = tail;
    const wet = c.createGain(); wet.gain.value = 0.16;
    this.fx.connect(this.master); this.fx.connect(this.echo).connect(wet).connect(this.master);
    this.music.connect(this.duck).connect(this.master);
    this.master.connect(limit).connect(c.destination);
    this.apply(true);
    this.ambience = new Ambience(c, this.music, this.echo, this.noise);
    this.ambience.start();
  }
  private apply(now = false): void {
    if (!this.ctx) return;
    const t = this.ctx.currentTime, k = now ? 0.001 : 0.08;
    // Squared, so the slider feels even to the ear.
    this.master.gain.setTargetAtTime(this.volumes.muted ? 0 : 1, t, k);
    this.fx.gain.setTargetAtTime(this.volumes.effects ** 2 * 0.95, t, k);
    this.music.gain.setTargetAtTime(this.volumes.music ** 2 * 0.45, t, k);
  }

  // ---------------------------------------------------------------- voices
  private env(at: number, peak: number, attack: number, decay: number, to: AudioNode = this.fx): GainNode {
    const g = this.ctx!.createGain();
    g.gain.setValueAtTime(0.0001, at);
    g.gain.exponentialRampToValueAtTime(peak, at + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, at + attack + decay);
    g.connect(to);
    return g;
  }
  private tone(at: number, f: number, peak: number, decay: number, type: OscillatorType = 'sine', o: { to?: number; attack?: number } = {}): void {
    const osc = this.ctx!.createOscillator();
    osc.type = type;
    osc.frequency.setValueAtTime(f, at);
    if (o.to) osc.frequency.exponentialRampToValueAtTime(o.to, at + decay);
    osc.connect(this.env(at, peak, o.attack ?? 0.004, decay));
    osc.start(at); osc.stop(at + decay + (o.attack ?? 0.004) + 0.05);
  }
  private hiss(at: number, peak: number, decay: number, type: BiquadFilterType, f: number, q = 1, o: { to?: number; attack?: number } = {}): void {
    const c = this.ctx!, src = c.createBufferSource(), filter = c.createBiquadFilter();
    src.buffer = this.noise;
    filter.type = type; filter.frequency.setValueAtTime(f, at); filter.Q.value = q;
    if (o.to) filter.frequency.exponentialRampToValueAtTime(o.to, at + decay);
    src.connect(filter).connect(this.env(at, peak, o.attack ?? 0.003, decay));
    src.start(at, Math.random() * 5, decay + 0.3);
  }
  private knock(at: number, f: number, peak: number): void {
    this.tone(at, f, peak, 0.09, 'triangle', { to: f * 0.72 });
    this.tone(at, f * 2.76, peak * 0.35, 0.045);
    this.hiss(at, peak * 0.5, 0.03, 'bandpass', f * 5, 1.5);
  }
  private bell(at: number, f: number, peak: number, decay = 1.1): void {
    for (const [m, a, d] of [[1, 1, 1], [2.01, 0.45, 0.7], [2.99, 0.22, 0.45], [4.18, 0.12, 0.28]] as const) this.tone(at, f * m, peak * a, decay * d);
  }

  play(name: Effect): void {
    const c = this.ctx;
    if (!c || c.state !== 'running' || this.volumes.muted) return;
    const t = c.currentTime + 0.005;
    if (name !== 'click' && name !== 'tick') {
      const g = this.duck.gain, long = name === 'victory' ? 2.6 : 0.25;
      g.cancelScheduledValues(t); g.setTargetAtTime(0.32, t, 0.05); g.setTargetAtTime(1, t + long, 0.6);
    }
    switch (name) {
      case 'dice': {
        let at = t;
        for (let i = 0; i < 9; i++) { this.knock(at, 340 + Math.random() * 300, 0.32 * (1 - i * 0.07)); at += 0.035 + Math.random() * 0.03 + i * 0.006; }
        this.knock(at + 0.03, 210, 0.35);
        break;
      }
      case 'lumber': this.knock(t, 230, 0.42); this.knock(t + 0.075, 300, 0.3); break;
      case 'brick': this.tone(t, 520, 0.2, 0.05, 'square', { to: 300 }); this.hiss(t, 0.35, 0.07, 'bandpass', 1500, 2); this.knock(t + 0.06, 150, 0.3); break;
      case 'wool': this.hiss(t, 0.5, 0.24, 'lowpass', 700, 0.6, { to: 260, attack: 0.05 }); this.tone(t + 0.02, 196, 0.12, 0.22, 'sine', { attack: 0.05, to: 220 }); break;
      case 'grain': for (let i = 0; i < 5; i++) this.hiss(t + i * 0.034, 0.2, 0.06, 'highpass', 3800 + i * 500, 0.8, { attack: 0.012 }); break;
      case 'ore': this.bell(t, 1240, 0.13, 0.4); this.tone(t, 1873, 0.08, 0.3); this.hiss(t, 0.22, 0.03, 'highpass', 5000); break;
      case 'road': this.knock(t, 190, 0.45); this.knock(t + 0.13, 215, 0.4); this.hiss(t + 0.13, 0.16, 0.14, 'lowpass', 900); break;
      case 'settlement': [0, 0.11, 0.22].forEach((d, i) => this.knock(t + d, 200 + i * 45, 0.4)); this.bell(t + 0.33, 523, 0.13, 0.7); this.bell(t + 0.33, 784, 0.08, 0.7); break;
      case 'city': this.tone(t, 82, 0.6, 0.4, 'sine', { to: 46 }); this.hiss(t, 0.35, 0.3, 'lowpass', 420); [392, 523, 659, 784].forEach((f, i) => this.bell(t + 0.2 + i * 0.075, f, 0.12, 1.2)); break;
      case 'trade': this.bell(t, 988, 0.12, 0.3); this.bell(t + 0.09, 1319, 0.12, 0.45); this.hiss(t, 0.12, 0.09, 'bandpass', 2600, 2); break;
      case 'offer': this.tone(t, 660, 0.14, 0.16, 'triangle'); this.tone(t + 0.1, 880, 0.12, 0.2, 'triangle'); break;
      case 'robber': this.tone(t, 130, 0.42, 0.7, 'sawtooth', { to: 58, attack: 0.05 }); this.tone(t, 137, 0.26, 0.7, 'sine', { to: 61, attack: 0.05 }); this.hiss(t + 0.08, 0.26, 0.6, 'bandpass', 500, 3, { to: 1700, attack: 0.2 }); break;
      case 'steal': this.hiss(t, 0.35, 0.16, 'bandpass', 900, 2, { to: 3600 }); this.tone(t + 0.12, 311, 0.16, 0.2, 'triangle', { to: 233 }); break;
      case 'card': this.hiss(t, 0.38, 0.1, 'bandpass', 1400, 1.2, { to: 4600 }); this.hiss(t + 0.12, 0.3, 0.05, 'lowpass', 1800); this.bell(t + 0.16, 740, 0.07, 0.6); break;
      case 'turn': this.bell(t, 587, 0.2, 0.9); this.bell(t + 0.16, 880, 0.2, 1.3); break;
      case 'title': [440, 587, 740].forEach((f, i) => this.bell(t + i * 0.1, f, 0.16, 1)); this.tone(t, 147, 0.2, 0.9, 'triangle', { attack: 0.03 }); break;
      case 'victory':
        [294, 370, 440, 587, 740, 880, 1175].forEach((f, i) => { this.bell(t + i * 0.13, f, 0.2, 1.8); this.tone(t + i * 0.13, f / 2, 0.1, 0.5, 'triangle', { attack: 0.02 }); });
        [147, 220, 294, 370].forEach((f) => this.tone(t + 0.95, f, 0.14, 2.6, 'triangle', { attack: 0.25 }));
        break;
      case 'defeat': [440, 392, 330, 294].forEach((f, i) => this.tone(t + i * 0.2, f, 0.17, 0.7, 'triangle', { attack: 0.03 })); break;
      case 'nope': this.tone(t, 170, 0.22, 0.11, 'triangle'); this.tone(t + 0.09, 140, 0.2, 0.13, 'triangle'); break;
      case 'emote': this.tone(t, 520, 0.16, 0.12, 'sine', { to: 780 }); break;
      case 'tick': this.knock(t, 620, 0.12); break;
      case 'click': this.knock(t, 460, 0.12); break;
    }
  }
}
export const sound = new Sound();
