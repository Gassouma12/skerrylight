import { CONFIG, REFEREE, applyAction, botAction, createGame, pendingSeats, revealFor, secureRng, secureSeed } from '@engine';
import type { Action, GameEvent, GameState, Resource, Rng, SeatAction } from '@engine';
import type { SeatInfo, Session, SessionMeta, SessionSignal, Step } from './session.ts';

export interface LocalOptions { players: { name: string; colour: number; bot: boolean }[]; seed?: string; rng?: Rng; script?: Script; onRematch: () => void; onLeave: () => void }

/** The tutorial's stage directions. */
export interface Script { first: number; /** Sum of the next rolls, worked out from the position. */ dice: ((s: GameState) => number)[]; /** Cards from the bank after the first roll. */ gift: Resource[] }

/** A game on one device, against bots or passed around the table. This page is the referee. */
export class LocalSession implements Session {
  readonly start: Step;
  readonly log: GameEvent[];
  meta: SessionMeta;
  protected state: GameState;
  protected rng: Rng;
  private version = 1;
  private opts: LocalOptions;
  private humans: number[];
  private subs = new Set<(s: SessionSignal) => void>();
  private timer: ReturnType<typeof setTimeout> | undefined;
  private windowTimer: ReturnType<typeof setTimeout> | undefined;

  constructor(opts: LocalOptions) {
    this.opts = opts;
    this.rng = opts.rng ?? secureRng();
    const { state, events } = createGame({ seats: opts.players.length, seed: opts.seed ?? secureSeed(), rng: this.rng });
    this.state = state;
    if (opts.script) { state.pub.first = state.pub.current = opts.script.first; events[0] = { e: 'start', first: opts.script.first }; }
    this.log = events;
    this.humans = opts.players.flatMap((p, i) => (p.bot ? [] : [i]));
    const seats: SeatInfo[] = opts.players.map((p) => ({ ...p, status: p.bot ? 'bot' : 'here' }));
    this.meta = { seats, viewer: this.humans.length === 1 ? this.humans[0]! : -1, passTo: null, deadline: null, online: false, connected: true, host: true };
    this.seatDevice();
    this.start = this.step([]);
  }
  subscribe(f: (s: SessionSignal) => void) { this.subs.add(f); return () => { this.subs.delete(f); }; }
  protected send(s: SessionSignal): void { this.subs.forEach((f) => f(s)); }
  private step(events: GameEvent[]): Step {
    const v = this.meta.viewer;
    return { version: this.version, pub: this.state.pub, priv: v >= 0 ? this.state.priv[v]! : null, events };
  }
  /** Decides whose hand may be on screen. */
  private seatDevice(): void {
    if (this.humans.length < 2) return;
    const next = pendingSeats(this.state.pub).find((s) => this.humans.includes(s));
    if (next === undefined || next === this.meta.viewer) { this.meta = { ...this.meta, passTo: null }; return; }
    this.meta = { ...this.meta, viewer: -1, passTo: next };
  }
  takeDevice(): void {
    if (this.meta.passTo === null) return;
    this.meta = { ...this.meta, viewer: this.meta.passTo, passTo: null };
    this.send({ k: 'reset', step: this.step([]), log: null });
  }
  async act(action: Action): Promise<void> {
    if (this.meta.viewer < 0) throw new Error('Pass the device first.');
    this.apply({ seat: this.meta.viewer, action });
  }
  protected apply(a: SeatAction): void {
    const viewer = this.meta.viewer;
    const script = this.opts.script;
    let rng = this.rng;
    const planned = a.action.t === 'roll' ? script?.dice.shift()?.(this.state) : undefined;
    if (planned) { const d = Math.max(1, planned - 6), faces = [d - 1, planned - d - 1]; rng = { int: (n) => faces.shift() ?? this.rng.int(n) }; }
    const out = applyAction(this.state, a, rng);
    this.state = out.state;
    if (planned && a.seat === script!.first) {
      for (const r of script!.gift.splice(0)) { out.state.pub.bank[r]--; out.state.priv[a.seat]!.hand[r]++; out.state.pub.players[a.seat]!.cards++; }
    }
    this.version++;
    const events = viewer >= 0 ? revealFor(out.events, out.reveals[viewer]!) : out.events;
    this.watchWindow();
    this.seatDevice();
    this.send({ k: 'step', step: this.step(events) });
    this.send({ k: 'meta' });
  }
  /** Around one device the window waits for each player; alone against bots the usual clock runs. */
  private watchWindow(): void {
    const open = this.state.pub.phase.k === 'window' && this.humans.length === 1;
    if (open && this.meta.deadline === null) {
      const ms = CONFIG.buildWindow.seconds * 1000;
      this.meta = { ...this.meta, deadline: Date.now() + ms };
      this.windowTimer = setTimeout(() => { if (this.state.pub.phase.k === 'window') this.apply({ seat: REFEREE, action: { t: 'closeWindow' } }); }, ms);
    } else if (!open && this.meta.deadline !== null) {
      clearTimeout(this.windowTimer);
      this.meta = { ...this.meta, deadline: null };
    }
  }
  settled(): void {
    clearTimeout(this.timer);
    this.timer = setTimeout(() => this.botStep(), 380);
  }
  private botStep(): void {
    const { pub, priv } = this.state;
    for (const s of pendingSeats(pub)) {
      if (!this.opts.players[s]!.bot) continue;
      const humanAsked = pub.offers.some((o) => o.from === s && o.replies.some((r, i) => r === 'waiting' && this.humans.includes(i)));
      const action = botAction(pub, priv[s]!, s, humanAsked);
      if (action) { this.apply({ seat: s, action }); return; }
    }
  }
  emote(id: string): void { this.send({ k: 'emote', seat: Math.max(0, this.meta.viewer), id }); }
  async rematch(): Promise<void> { this.stop(); this.opts.onRematch(); }
  async leave(): Promise<void> { this.stop(); this.opts.onLeave(); }
  private stop(): void { clearTimeout(this.timer); clearTimeout(this.windowTimer); this.subs.clear(); }
}
