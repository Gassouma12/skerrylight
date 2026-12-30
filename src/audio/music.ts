/**
 * An endless, unrepeating night piece. Chords wander between neighbours, notes
 * are plucked at irregular moments from whichever chord is sounding, and the
 * surf swells at random. Nothing is a loop: every length is drawn afresh.
 */
const hz = (midi: number) => 440 * 2 ** ((midi - 69) / 12);
const between = (a: number, b: number) => a + Math.random() * (b - a);
const pick = <T>(a: readonly T[]): T => a[Math.floor(Math.random() * a.length)]!;

/** D dorian colours, each with the chords it may move to. */
const CHORDS: { notes: number[]; next: number[] }[] = [
  { notes: [38, 50, 57, 60, 65], next: [1, 2, 3, 5] },
  { notes: [43, 50, 55, 59, 64], next: [0, 2, 4] },
  { notes: [36, 48, 55, 62, 64], next: [0, 1, 3, 5] },
  { notes: [33, 45, 52, 60, 67], next: [0, 4, 5] },
  { notes: [41, 48, 57, 60, 64], next: [0, 2, 3] },
  { notes: [40, 47, 55, 62, 67], next: [1, 3, 4] },
];
const SCALE = [62, 64, 65, 67, 69, 72, 74, 76, 77, 79, 81];

export class Ambience {
  private c: AudioContext;
  private out: GainNode;
  private hall: GainNode;
  private noise: AudioBuffer;
  private chord = 0;
  private nextChord = 0;
  private nextNote = 0;
  private nextWave = 0;
  private last = 5;
  constructor(c: AudioContext, out: GainNode, echo: ConvolverNode, noise: AudioBuffer) {
    this.c = c; this.out = out; this.noise = noise;
    this.hall = c.createGain();
    this.hall.gain.value = 0.5;
    // A second reverb send inside the music path, so ducking and the slider affect the tail too.
    const room = c.createConvolver();
    room.buffer = echo.buffer;
    this.hall.connect(room).connect(out);
  }
  start(): void {
    const t = this.c.currentTime;
    this.nextChord = t + 0.3; this.nextNote = t + 5; this.nextWave = t;
    this.surf();
    setInterval(() => this.schedule(), 250);
  }
  private schedule(): void {
    if (this.c.state !== 'running') return;
    const t = this.c.currentTime;
    if (this.nextChord < t + 0.6) {
      const at = Math.max(t, this.nextChord), len = between(9, 16);
      this.pad(CHORDS[this.chord]!.notes, at, len);
      this.chord = pick(CHORDS[this.chord]!.next);
      this.nextChord = at + len - between(1.5, 3);
    }
    if (this.nextNote < t + 0.6) {
      let at = Math.max(t, this.nextNote);
      // Mostly single notes, now and then a short phrase.
      const n = Math.random() < 0.34 ? 2 + Math.floor(Math.random() * 3) : 1;
      for (let i = 0; i < n; i++) {
        this.last = Math.min(SCALE.length - 1, Math.max(0, this.last + pick([-3, -2, -1, -1, 1, 1, 2, 3])));
        this.pluck(SCALE[this.last]!, at, between(0.05, 0.11) * (1 - i * 0.12));
        at += between(0.28, 0.75);
      }
      this.nextNote = at + between(2.2, 7.5);
    }
  }
  private pad(notes: number[], at: number, len: number): void {
    const c = this.c, g = c.createGain(), f = c.createBiquadFilter();
    f.type = 'lowpass'; f.Q.value = 0.5;
    f.frequency.setValueAtTime(between(260, 420), at);
    f.frequency.linearRampToValueAtTime(between(620, 1100), at + len * 0.5);
    f.frequency.linearRampToValueAtTime(260, at + len);
    g.gain.setValueAtTime(0, at);
    g.gain.linearRampToValueAtTime(0.085, at + len * 0.36);
    g.gain.setValueAtTime(0.085, at + len * 0.55);
    g.gain.linearRampToValueAtTime(0, at + len);
    f.connect(g); g.connect(this.out); g.connect(this.hall);
    for (const n of notes) for (const cents of [-6, 5]) {
      const o = c.createOscillator();
      o.type = n < 50 ? 'sine' : 'triangle';
      o.frequency.value = hz(n); o.detune.value = cents + between(-2, 2);
      o.connect(f); o.start(at); o.stop(at + len + 0.1);
    }
  }
  private pluck(n: number, at: number, peak: number): void {
    const c = this.c, g = c.createGain(), pan = c.createStereoPanner(), f = c.createBiquadFilter();
    pan.pan.value = between(-0.55, 0.55);
    f.type = 'lowpass'; f.frequency.setValueAtTime(2600, at); f.frequency.exponentialRampToValueAtTime(500, at + 1.2);
    g.gain.setValueAtTime(0.0001, at); g.gain.exponentialRampToValueAtTime(peak, at + 0.008); g.gain.exponentialRampToValueAtTime(0.0001, at + 2.6);
    f.connect(g).connect(pan); pan.connect(this.out); pan.connect(this.hall);
    for (const [m, a] of [[1, 1], [2, 0.36], [3.01, 0.13]] as const) {
      const o = c.createOscillator(), k = c.createGain();
      o.type = m === 1 ? 'triangle' : 'sine'; o.frequency.value = hz(n) * m; k.gain.value = a;
      o.connect(k).connect(f); o.start(at); o.stop(at + 2.7);
    }
  }
  private surf(): void {
    const c = this.c, src = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain();
    src.buffer = this.noise; src.loop = true;
    f.type = 'lowpass'; f.frequency.value = 420; g.gain.value = 0.02;
    src.connect(f).connect(g).connect(this.out);
    src.start();
    const roll = () => {
      if (c.state === 'running') {
        const t = Math.max(c.currentTime, this.nextWave), up = between(1.6, 3.4), down = between(3, 6.5), size = between(0.045, 0.11);
        g.gain.cancelScheduledValues(t); g.gain.setTargetAtTime(size, t, up / 3); g.gain.setTargetAtTime(0.016, t + up, down / 3);
        f.frequency.cancelScheduledValues(t); f.frequency.setTargetAtTime(between(700, 1500), t, up / 3); f.frequency.setTargetAtTime(330, t + up, down / 3);
        this.nextWave = t + up + down * between(0.6, 1);
      }
      setTimeout(roll, Math.max(300, (this.nextWave - c.currentTime) * 1000 - 100));
    };
    roll();
  }
}
