export type Ease = (t: number) => number;
export const ease = {
  out: (t: number) => 1 - (1 - t) ** 3,
  inOut: (t: number) => (t < 0.5 ? 4 * t ** 3 : 1 - (-2 * t + 2) ** 3 / 2),
  in: (t: number) => t * t,
  /** Falls, then a single small bounce. */
  drop: (t: number) => (t < 0.62 ? (t / 0.62) ** 2 : 1 - 0.13 * Math.sin(((t - 0.62) / 0.38) * Math.PI)),
};
interface Run { at: number; ms: number; ease: Ease; step: (v: number) => void; done: () => void }
/** Tweens driven by the board's ticker. */
export class Motion {
  private runs: Run[] = [];
  /** Above 1 while the event queue is catching up. */
  speed = 1;
  still = false;
  tick(ms: number): void {
    for (const r of this.runs.slice()) {
      r.at += ms * this.speed;
      const t = Math.min(1, r.at / r.ms);
      r.step(r.ease(t));
      if (t >= 1) { this.runs.splice(this.runs.indexOf(r), 1); r.done(); }
    }
  }
  run(ms: number, step: (v: number) => void, e: Ease = ease.out): Promise<void> {
    if (this.still) { step(1); return Promise.resolve(); }
    step(e(0));
    return new Promise((done) => this.runs.push({ at: 0, ms, ease: e, step, done }));
  }
  /** Ends everything at its final position. */
  flush(): void { for (const r of this.runs.splice(0)) { r.step(r.ease(1)); r.done(); } }
}
