/**
 * Runs one game on screen. Committed steps arrive from a session and are shown
 * strictly one after another; the interface always reads the position shown.
 */
import { citySpots, previewOrders, roadSpots, settlementSpots, victimsAt } from '@engine';
import type { Action, BuildOrder, GameEvent, PrivateState, PublicState, Resource } from '@engine';
import { sound } from '../audio/audio.ts';
import type { BoardView, Targets } from '../board/board.ts';
import { reducedMotion } from '../ui/prefs.ts';
import { fly, spotOf } from './flights.ts';
import type { Session, SessionMeta, Step } from './session.ts';
import { describe } from './words.ts';

export type Tool = 'road' | 'settlement' | 'city';
export interface LogLine { id: number; text: string; seat: number | null }
export interface Banner { id: number; text: string; sub?: string; colour: number }
export interface TableState {
  pub: PublicState;
  priv: PrivateState | null;
  meta: SessionMeta;
  log: LogLine[];
  /** True while steps are still being shown. */
  busy: boolean;
  /** True while an action travels to the referee. */
  sending: boolean;
  tool: Tool | null;
  /** A touched spot waiting for its tick or cross. */
  confirm: number | null;
  /** Players to choose from after placing the Robber. */
  victims: { tile: number; seats: number[] } | null;
  orders: BuildOrder[];
  dice: { id: number; values: [number, number]; rolling: boolean } | null;
  banner: Banner | null;
  reveal: { id: number; kind: 'watch' | 'spring' | 'salvage' | 'toll' | 'cove'; seat: number; mine: boolean } | null;
  toast: { id: number; text: string } | null;
  emotes: { id: number; seat: number; emote: string }[];
  /** Bumps when the camera moves, so overlays can follow the board. */
  view: number;
}

const wait = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));
let ids = 1;

export class Table {
  readonly session: Session;
  board: BoardView | null = null;
  state: TableState;
  private queue: Step[] = [];
  private running = false;
  private subs = new Set<() => void>();
  private off: () => void;
  private closed = false;
  /** Leaves the game screen: back to the lobby, or home with a message. */
  onExit: (to: 'lobby' | 'home', why?: string) => void = () => {};

  constructor(session: Session) {
    this.session = session;
    this.state = {
      pub: session.start.pub, priv: session.start.priv, meta: session.meta, log: [], busy: false, sending: false, tool: null, confirm: null,
      victims: null, orders: session.start.priv?.orders ?? [], dice: session.start.pub.dice ? { id: 0, values: session.start.pub.dice, rolling: false } : null,
      banner: null, reveal: null, toast: null, emotes: [], view: 0,
    };
    this.state.log = this.lines(session.log);
    this.off = session.subscribe((s) => {
      if (s.k === 'step') { this.queue.push(s.step); void this.drain(); }
      else if (s.k === 'meta') this.set({ meta: session.meta });
      else if (s.k === 'reset') { this.queue = [{ ...s.step, events: [] }]; if (s.log) this.set({ log: this.lines(s.log) }); void this.drain(); }
      else if (s.k === 'emote') this.emoted(s.seat, s.id);
      else if (s.k === 'lobby') this.onExit('lobby');
      else this.onExit('home', s.why);
    });
    document.addEventListener('visibilitychange', this.hush);
  }
  private hush = () => { if (document.hidden) this.board?.motion.flush(); };
  subscribe = (f: () => void) => { this.subs.add(f); return () => { this.subs.delete(f); }; };
  snapshot = () => this.state;
  private set(p: Partial<TableState>): void {
    this.state = { ...this.state, ...p };
    this.aim();
    this.subs.forEach((f) => f());
  }
  attach(board: BoardView): void {
    this.board = board;
    board.onPick = (id, sure) => this.pick(id, sure);
    board.onCamera = () => { if (this.state.confirm !== null || this.state.victims) this.set({ view: this.state.view + 1 }); };
    board.sync(this.state.pub);
    this.aim();
    this.session.settled();
  }
  destroy(): void { this.closed = true; this.off(); document.removeEventListener('visibilitychange', this.hush); this.board?.destroy(); this.board = null; this.subs.clear(); }

  // ---------------------------------------------------------------- reading
  get seat(): number { return this.state.meta.viewer; }
  name = (seat: number): string => (seat === this.seat && this.state.meta.online ? 'You' : this.state.meta.seats[seat]?.name ?? '?');
  /** The position with this player's queued window orders already applied. */
  planned(): { pub: PublicState; priv: PrivateState | null } {
    const { pub, priv, orders } = this.state;
    if (!priv || !orders.length || pub.phase.k !== 'window') return { pub, priv };
    try { return previewOrders(pub, priv, this.seat, orders); } catch { return { pub, priv }; }
  }
  private lines(events: GameEvent[]): LogLine[] {
    return events.flatMap((e) => { const text = describe(e, this.nameForLog); return text ? [{ id: ids++, text, seat: 'p' in e && typeof e.p === 'number' ? e.p : null }] : []; });
  }
  private nameForLog = (seat: number) => this.session.meta.seats[seat]?.name ?? '?';

  /** Which spots light up now. */
  private targets(): Targets | null {
    const { busy, sending, victims, tool, meta } = this.state;
    const { pub, priv } = this.planned();
    const me = this.seat;
    if (busy || sending || victims || me < 0 || !priv) return null;
    const colour = meta.seats[me]!.colour, ph = pub.phase;
    if (ph.k === 'window') { if (ph.done[me] || !tool) return null; }
    else if (pub.current !== me) return null;
    if (ph.k === 'robber') return { kind: 'tile', ids: pub.terrain.map((_, i) => i).filter((i) => i !== pub.robber), piece: 'robber', colour };
    const what = ph.k === 'setup' ? ph.need : ph.k === 'freeRoads' ? 'road' : ph.k === 'main' || ph.k === 'window' ? tool : null;
    if (what === 'road') return { kind: 'edge', ids: roadSpots(pub, me), piece: 'road', colour };
    if (what) return { kind: 'corner', ids: (what === 'city' ? citySpots : settlementSpots)(pub, me), piece: what, colour };
    return null;
  }
  private aim(): void {
    if (!this.board) return;
    this.board.setTargets(this.targets());
    const colour = this.state.meta.seats[this.seat]?.colour ?? 0;
    this.board.setQueued(this.state.pub.phase.k === 'window' ? this.state.orders.flatMap((o) => (o.t === 'buyTide' ? [] : [{ t: o.t, at: o.t === 'road' ? o.edge : o.corner }])) : [], colour);
  }

  // ---------------------------------------------------------------- acting
  choose(tool: Tool | null): void { sound.play('click'); this.set({ tool: this.state.tool === tool ? null : tool, confirm: null }); }
  private pick(id: number, sure: boolean): void {
    if (id < 0) { this.set({ confirm: null }); return; }
    if (!sure && this.state.confirm !== id) { this.set({ confirm: id }); return; }
    this.commit(id);
  }
  /** Arrow keys walk through the lit spots, Enter takes one. */
  key(e: KeyboardEvent): void {
    const t = this.targets();
    if (!t?.ids.length || (e.target as HTMLElement).closest?.('button, input, a, [role=dialog]')) return;
    const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key];
    if (step) { e.preventDefault(); this.cursor = (this.cursor + step + t.ids.length) % t.ids.length; this.board?.preview(t.ids[this.cursor]!); }
    else if (e.key === 'Enter' && t.ids[this.cursor] !== undefined) { e.preventDefault(); this.commit(t.ids[this.cursor]!); this.cursor = -1; }
    else if (e.key === 'Escape') this.cancel();
  }
  private cursor = -1;
  cancel(): void { this.board?.preview(null); this.set({ confirm: null, victims: null, tool: null }); }
  commit(id: number): void {
    const t = this.targets();
    if (!t || !t.ids.includes(id)) return;
    this.board?.preview(null);
    this.set({ confirm: null });
    if (t.piece === 'robber') {
      const seats = victimsAt(this.state.pub, this.seat, id);
      if (seats.length > 1) this.set({ victims: { tile: id, seats } });
      else void this.act({ t: 'robber', tile: id, victim: seats[0] ?? null });
      return;
    }
    this.build(t.piece === 'road' ? { t: 'road', edge: id } : { t: t.piece, corner: id });
  }
  build(o: BuildOrder): void {
    if (this.state.pub.phase.k === 'window') {
      const before = this.state.orders;
      this.set({ orders: [...before, o], tool: null });
      sound.play('click');
      void this.act({ t: 'window', orders: this.state.orders, done: false }, true).then((ok) => { if (!ok && !this.closed) this.set({ orders: before }); });
      return;
    }
    void this.act(o);
  }
  undoOrder(): void { this.set({ orders: this.state.orders.slice(0, -1) }); void this.act({ t: 'window', orders: this.state.orders, done: false }, true); }
  async act(action: Action, quiet = false): Promise<boolean> {
    if (this.state.sending && !quiet) return false;
    if (!quiet) this.set({ sending: true, victims: null, tool: null });
    try { await this.session.act(action); return true; }
    catch (err) { this.say(err instanceof Error ? err.message : 'That did not work. Try again.'); return false; }
    finally { if (!quiet && !this.closed) this.set({ sending: false }); }
  }
  say(text: string): void {
    const id = ids++;
    sound.play('nope');
    this.set({ toast: { id, text } });
    setTimeout(() => { if (this.state.toast?.id === id && !this.closed) this.set({ toast: null }); }, 4200);
  }
  private emoted(seat: number, emote: string): void {
    const id = ids++;
    sound.play('emote');
    this.set({ emotes: [...this.state.emotes.slice(-5), { id, seat, emote }] });
    setTimeout(() => { if (!this.closed) this.set({ emotes: this.state.emotes.filter((e) => e.id !== id) }); }, 2600);
  }

  // ---------------------------------------------------------------- showing
  private async drain(): Promise<void> {
    if (this.running) return;
    this.running = true;
    this.set({ busy: true, confirm: null });
    while (this.queue.length && !this.closed) {
      const step = this.queue.shift()!;
      // Catch up quickly after a long absence instead of replaying everything slowly.
      if (this.board) this.board.motion.speed = this.queue.length > 6 ? 8 : this.queue.length > 2 ? 2.2 : 1;
      for (const ev of step.events) {
        if (this.closed) return;
        this.note(ev);
        if (!document.hidden && this.board) await this.show(ev, step);
      }
      const windowOver = step.pub.phase.k !== 'window';
      this.board?.sync(step.pub);
      this.set({ pub: step.pub, priv: step.priv, meta: this.session.meta, ...(windowOver && this.state.orders.length ? { orders: [] } : {}) });
    }
    this.running = false;
    if (this.closed) return;
    this.set({ busy: false });
    if (this.queue.length) void this.drain(); else this.session.settled();
  }
  private note(ev: GameEvent): void {
    const add = this.lines([ev]);
    if (add.length) this.set({ log: [...this.state.log, ...add].slice(-160) });
  }
  private pause(ms: number): Promise<void> { return wait(ms / (this.board?.motion.speed ?? 1)); }
  private flash(text: string, colour: number, sub?: string): void {
    const id = ids++;
    this.set({ banner: { id, text, colour, ...(sub ? { sub } : {}) } });
    setTimeout(() => { if (this.state.banner?.id === id && !this.closed) this.set({ banner: null }); }, 1700);
  }
  private async show(ev: GameEvent, step: Step): Promise<void> {
    const board = this.board!, calm = reducedMotion(), speed = board.motion.speed;
    const seats = this.session.meta.seats, colour = (p: number) => seats[p]?.colour ?? 0;
    const me = this.session.meta.viewer;
    const panel = (p: number, res?: Resource) => spotOf(p === me && res ? `[data-hand="${res}"]` : `[data-seat="${p}"]`) ?? spotOf(`[data-seat="${p}"]`);
    const bank = () => spotOf('[data-bank]');
    const send = (res: Resource, n: number, from: { x: number; y: number } | null, to: { x: number; y: number } | null, delay = 0) =>
      from && to && !calm ? fly(res, n, from, to, delay / speed, 460 / speed) : Promise.resolve();
    switch (ev.e) {
      case 'built': sound.play(ev.what); await board.animate(ev); break;
      case 'roll': {
        const id = ids++;
        sound.play('dice');
        this.set({ dice: { id, values: ev.dice, rolling: !calm } });
        if (!calm) await this.pause(680);
        this.set({ dice: { id, values: ev.dice, rolling: false } });
        await this.pause(calm ? 150 : 220);
        break;
      }
      case 'startGoods': case 'produce': {
        if (!ev.gains.length) break;
        const flights = ev.gains.map((g, i) => send(g.res, g.n, board.screenOf('tile', g.tile), panel(g.p, g.res), i * 50));
        if (ev.e === 'produce') void board.pulse([...new Set(ev.gains.map((g) => g.tile))]);
        [...new Set(ev.gains.map((g) => g.res))].forEach((r, i) => setTimeout(() => sound.play(r), (300 + i * 95) / speed));
        await Promise.all(flights);
        break;
      }
      case 'mustDiscard': this.flash('The Robber stirs', 3, 'Hands over 7 cards lose half'); await this.pause(500); break;
      case 'discard': await Promise.all(Object.entries(ev.cards).filter(([, n]) => n).map(([r, n], i) => send(r as Resource, n, panel(ev.p, r as Resource), bank(), i * 40))); break;
      case 'robber': sound.play('robber'); await board.animate(ev); break;
      case 'steal': sound.play('steal'); await send(ev.res ?? 'ore', 1, panel(ev.from, ev.res), panel(ev.p, ev.res)); break;
      case 'tideBought': sound.play('card'); if (ev.kind) { this.set({ reveal: { id: ids++, kind: ev.kind, seat: ev.p, mine: true } }); await this.pause(1250); this.set({ reveal: null }); } else await this.pause(260); break;
      case 'tidePlayed': sound.play('card'); this.set({ reveal: { id: ids++, kind: ev.kind, seat: ev.p, mine: false } }); await this.pause(1250); this.set({ reveal: null }); break;
      case 'salvage': await Promise.all(Object.entries(ev.take).filter(([, n]) => n).map(([r, n], i) => { sound.play(r as Resource); return send(r as Resource, n, bank(), panel(ev.p, r as Resource), i * 60); })); break;
      case 'toll': sound.play(ev.res); await Promise.all(ev.taken.map((t, i) => send(ev.res, t.n, panel(t.p, ev.res), panel(ev.p, ev.res), i * 60))); break;
      case 'bankTrade': sound.play('trade'); await Promise.all([send(ev.give, ev.n, panel(ev.p, ev.give), bank()), send(ev.get, 1, bank(), panel(ev.p, ev.get), 140)]); break;
      case 'offer': sound.play('offer'); break;
      case 'traded': {
        sound.play('trade');
        const legs = (from: number, to: number, h: Record<Resource, number>) => (Object.entries(h) as [Resource, number][]).filter(([, n]) => n).map(([r, n], i) => send(r, n, panel(from, r), panel(to, r), i * 40));
        await Promise.all([...legs(ev.p, ev.q, ev.give), ...legs(ev.q, ev.p, ev.want)]);
        break;
      }
      case 'title':
        sound.play('title');
        this.flash(ev.which === 'span' ? 'Longest Span' : 'Keeper of the Watch', ev.p === null ? 2 : colour(ev.p), ev.p === null ? 'Nobody holds the title now' : `${this.nameForLog(ev.p)} gains 2 points`);
        await this.pause(700);
        break;
      case 'turn':
        this.set({ dice: null, pub: step.pub });
        if (ev.p === me) sound.play('turn');
        this.flash(ev.p === me ? 'Your turn' : `${this.nameForLog(ev.p)}'s turn`, colour(ev.p));
        await this.pause(ev.p === me ? 350 : 250);
        break;
      case 'over': sound.play(ev.p === me || !this.session.meta.online && !seats[ev.p]?.bot ? 'victory' : 'defeat'); await this.pause(300); break;
    }
  }
}
