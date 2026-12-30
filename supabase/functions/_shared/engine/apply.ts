import { CONFIG } from './config.ts';
import type { Rng } from './rng.ts';
import {
  bankRate, citySpots, costOf, coveCount, discardCount, roadSpots, settlementSpots, spanLength,
  totalPoints, victimsAt, visiblePoints, whyNotBuild, whyNotPlay,
} from './rules.ts';
import { setupSeat } from './setup.ts';
import { topologyOf } from './topology.ts';
import type {
  Action, BuildOrder, Gain, GameEvent, GameState, Hand, Outcome, PublicState, Resource, Reveal, SeatAction, TideKind,
} from './types.ts';
import { REFEREE, RESOURCES, RuleError, YIELDS, covers, emptyHand, handSize } from './types.ts';

const fail = (code: string, message: string): never => { throw new RuleError(code, message); };
function need(ok: unknown, code: string, message: string): asserts ok { if (!ok) fail(code, message); }

class Turn {
  s: GameState;
  rng: Rng;
  events: GameEvent[] = [];
  reveals: Reveal[][];
  constructor(state: GameState, rng: Rng) {
    this.s = structuredClone(state);
    this.rng = rng;
    this.reveals = state.priv.map(() => []);
  }
  get pub(): PublicState { return this.s.pub; }

  emit(ev: GameEvent, secret?: { seats: number[]; patch: Record<string, unknown> }) {
    this.events.push(ev);
    for (const seat of secret?.seats ?? []) this.reveals[seat]!.push({ i: this.events.length - 1, patch: secret!.patch });
  }
  /** Moves cards between a player and the bank. Positive n pays the player. */
  bankMove(seat: number, res: Resource, n: number) {
    this.pub.bank[res] -= n;
    this.s.priv[seat]!.hand[res] += n;
    this.pub.players[seat]!.cards += n;
  }
  pay(seat: number, cost: Hand) { for (const r of RESOURCES) this.bankMove(seat, r, -cost[r]); }
  pass(from: number, to: number, res: Resource, n: number) {
    this.s.priv[from]!.hand[res] -= n;
    this.s.priv[to]!.hand[res] += n;
    this.pub.players[from]!.cards -= n;
    this.pub.players[to]!.cards += n;
  }

  // ---------------------------------------------------------------- setup
  setupPlace(seat: number, a: Action) {
    const ph = this.pub.phase;
    if (ph.k !== 'setup') return;
    if (ph.need === 'settlement') {
      need(a.t === 'settlement', 'phase', 'Place a Settlement first.');
      need(settlementSpots(this.pub, seat).includes(a.corner), 'spot', 'That corner is taken or too close to another building.');
      this.pub.buildings[a.corner] = { p: seat, city: false };
      this.emit({ e: 'built', p: seat, what: 'settlement', at: a.corner, free: true });
      if (ph.step >= this.pub.seats * (CONFIG.setupRounds - 1)) {
        const gains: Gain[] = [];
        for (const tile of topologyOf(this.pub.mapId).corners[a.corner]!.tiles) {
          const res = YIELDS[this.pub.terrain[tile]!];
          if (!res || this.pub.bank[res] < 1) continue;
          this.bankMove(seat, res, 1);
          gains.push({ p: seat, tile, res, n: 1 });
        }
        this.emit({ e: 'startGoods', p: seat, gains });
      }
      this.pub.phase = { ...ph, need: 'road', corner: a.corner };
      return;
    }
    need(a.t === 'road', 'phase', 'Now place a Road next to the Settlement.');
    need(roadSpots(this.pub, seat).includes(a.edge), 'spot', 'This Road must touch the Settlement you just placed.');
    this.placeRoad(seat, a.edge, true);
    const step = ph.step + 1;
    if (step < this.pub.seats * CONFIG.setupRounds) {
      this.pub.phase = { k: 'setup', step, need: 'settlement', corner: -1 };
      this.pub.current = setupSeat(this.pub.first, this.pub.seats, step);
    } else {
      this.beginTurn(this.pub.first);
    }
  }

  // ---------------------------------------------------------------- turn flow
  beginTurn(seat: number) {
    Object.assign(this.pub, { current: seat, turn: this.pub.turn + 1, phase: { k: 'preroll' }, dice: null, tidePlayed: false, offers: [], offersMade: 0 });
    this.emit({ e: 'turn', p: seat, turn: this.pub.turn });
  }
  endTurn(seat: number) {
    this.pub.offers = [];
    const cheapest = Math.min(...(['road', 'settlement', 'city', 'buyTide'] as const).map((t) => handSize(costOf(t))));
    if (this.pub.seats >= CONFIG.buildWindow.minPlayers) {
      // A player whose public card count can't pay for anything has nothing to decide.
      const done = this.pub.players.map((p, i) => i === seat || p.cards < cheapest);
      if (done.some((d) => !d)) {
        this.pub.phase = { k: 'window', done };
        this.emit({ e: 'window', after: seat });
        return;
      }
    }
    this.beginTurn((seat + 1) % this.pub.seats);
  }
  closeWindow() {
    const after = this.pub.current;
    for (let i = 1; i < this.pub.seats; i++) {
      const seat = (after + i) % this.pub.seats;
      const me = this.s.priv[seat]!;
      const orders = me.orders;
      me.orders = [];
      let missed = 0;
      for (const o of orders) {
        try { this.build(seat, o); } catch (err) {
          if (!(err instanceof RuleError)) throw err;
          missed++;
        }
      }
      if (missed) this.emit({ e: 'ordersMissed' }, { seats: [seat], patch: { n: missed } });
    }
    this.beginTurn((after + 1) % this.pub.seats);
  }

  roll(seat: number) {
    const d = () => this.rng.int(CONFIG.dice.sides) + 1;
    const dice: [number, number] = [d(), d()];
    const sum = dice[0] + dice[1];
    this.pub.dice = dice;
    if (this.pub.rolls) this.pub.rolls[sum]!++;
    this.emit({ e: 'roll', p: seat, dice });
    if (sum !== CONFIG.robberRoll) {
      this.produce(sum);
      this.pub.phase = { k: 'main' };
      return;
    }
    const owed = this.pub.players.map((p) => discardCount(p.cards));
    if (owed.some((n) => n > 0)) {
      this.pub.phase = { k: 'discard', owed };
      this.emit({ e: 'mustDiscard', owed });
    } else this.pub.phase = { k: 'robber', back: 'main' };
  }
  produce(sum: number) {
    const claims: Gain[] = [];
    for (const t of topologyOf(this.pub.mapId).tiles) {
      const res = YIELDS[this.pub.terrain[t.id]!];
      if (!res || this.pub.tokens[t.id] !== sum || this.pub.robber === t.id) continue;
      for (const c of t.corners) {
        const b = this.pub.buildings[c];
        if (b) claims.push({ p: b.p, tile: t.id, res, n: b.city ? CONFIG.yield.city : CONFIG.yield.settlement });
      }
    }
    const gains: Gain[] = [];
    const short: Resource[] = [];
    for (const res of RESOURCES) {
      const mine = claims.filter((g) => g.res === res);
      const total = mine.reduce((n, g) => n + g.n, 0);
      if (!total) continue;
      let left = this.pub.bank[res];
      if (total > left) {
        short.push(res);
        if (new Set(mine.map((g) => g.p)).size > 1) continue;
      }
      for (const g of mine) {
        const n = Math.min(g.n, left);
        if (!n) continue;
        left -= n;
        this.bankMove(g.p, res, n);
        gains.push({ ...g, n });
      }
    }
    this.emit({ e: 'produce', gains, short });
  }

  // ---------------------------------------------------------------- building
  /** Used on a normal turn and when window orders resolve. */
  build(seat: number, o: BuildOrder) {
    const me = this.s.priv[seat]!;
    const why = whyNotBuild(this.pub, me, seat, o.t);
    need(!why, 'build', why ?? '');
    if (o.t === 'buyTide') {
      this.pay(seat, costOf(o.t));
      const kind = this.s.deck.pop()!;
      this.pub.deckCount = this.s.deck.length;
      me.tides.push({ kind, turn: this.pub.turn });
      this.pub.players[seat]!.tides++;
      this.emit({ e: 'tideBought', p: seat }, { seats: [seat], patch: { kind } });
      return;
    }
    if (o.t === 'road') {
      need(roadSpots(this.pub, seat).includes(o.edge), 'spot', "Roads must join your own network and can't pass a rival's building.");
      this.pay(seat, costOf(o.t));
      this.placeRoad(seat, o.edge, false);
      return;
    }
    const city = o.t === 'city';
    need((city ? citySpots : settlementSpots)(this.pub, seat).includes(o.corner), 'spot',
      city ? 'Cities replace one of your own Settlements.' : 'Settlements need your Road and must not sit next to another building.');
    this.pay(seat, costOf(o.t));
    this.pub.buildings[o.corner] = { p: seat, city };
    this.emit({ e: 'built', p: seat, what: o.t, at: o.corner, free: false });
    if (!city) this.updateSpan();
  }
  placeRoad(seat: number, edge: number, free: boolean) {
    this.pub.roads[edge] = seat;
    this.emit({ e: 'built', p: seat, what: 'road', at: edge, free });
    this.updateSpan();
  }
  updateSpan() {
    const pub = this.pub;
    const lens = pub.players.map((p, i) => (p.span = spanLength(pub, i)));
    const top = Math.max(...lens);
    const from = pub.spanHolder;
    let to: number | null = null;
    if (top >= CONFIG.titles.spanMin) {
      const leaders = lens.flatMap((n, i) => (n === top ? [i] : []));
      if (from !== null && leaders.includes(from)) to = from;
      else if (leaders.length === 1) to = leaders[0]!;
    }
    if (to === from) return;
    pub.spanHolder = to;
    this.emit({ e: 'title', which: 'span', p: to, from });
  }

  // ---------------------------------------------------------------- robber and cards
  robber(seat: number, tile: number, victim: number | null) {
    const ph = this.pub.phase;
    if (ph.k !== 'robber') return;
    need(Number.isInteger(tile) && tile >= 0 && tile < this.pub.terrain.length, 'spot', 'Choose a land tile.');
    need(tile !== this.pub.robber, 'spot', 'The Robber has to move to a different tile.');
    const options = victimsAt(this.pub, seat, tile);
    need(options.length ? victim !== null && options.includes(victim) : victim === null, 'victim',
      options.length ? 'Choose a player on that tile to take a card from.' : 'Nobody on that tile holds a card.');
    const from = this.pub.robber;
    this.pub.robber = tile;
    this.emit({ e: 'robber', p: seat, tile, from });
    if (victim !== null) {
      const hand = this.s.priv[victim]!.hand;
      let pick = this.rng.int(handSize(hand));
      const res = RESOURCES.find((r) => (pick -= hand[r]) < 0)!;
      this.pass(victim, seat, res, 1);
      this.emit({ e: 'steal', p: seat, from: victim }, { seats: [seat, victim], patch: { res } });
    }
    this.pub.phase = { k: ph.back };
  }
  playTide(seat: number, kind: TideKind) {
    const me = this.s.priv[seat]!;
    const why = whyNotPlay(this.pub, me, seat, kind);
    need(!why, 'tide', why ?? '');
    me.tides.splice(me.tides.findIndex((c) => c.kind === kind && c.turn < this.pub.turn), 1);
    this.pub.players[seat]!.tides--;
    this.pub.spent[kind]++;
    this.pub.tidePlayed = true;
    this.emit({ e: 'tidePlayed', p: seat, kind });
  }
  updateKeeper(seat: number) {
    const n = this.pub.players[seat]!.watch;
    const from = this.pub.keeper;
    if (from === seat || n < CONFIG.titles.keeperMin || (from !== null && n <= this.pub.players[from]!.watch)) return;
    this.pub.keeper = seat;
    this.emit({ e: 'title', which: 'keeper', p: seat, from });
  }

  // ---------------------------------------------------------------- trading
  checkTrade(give: Hand, want: Hand) {
    need(isHand(give) && isHand(want), 'trade', 'That offer is not valid.');
    need(handSize(give) > 0 && handSize(want) > 0, 'trade', 'Both sides of a trade must give something.');
    need(RESOURCES.every((r) => !give[r] || !want[r]), 'trade', "The same resource can't be on both sides.");
  }
  swap(giver: number, taker: number, give: Hand, want: Hand) {
    need(covers(this.s.priv[giver]!.hand, give) && covers(this.s.priv[taker]!.hand, want), 'trade', 'One side no longer holds those cards.');
    for (const r of RESOURCES) {
      if (give[r]) this.pass(giver, taker, r, give[r]);
      if (want[r]) this.pass(taker, giver, r, want[r]);
    }
    this.emit({ e: 'traded', p: giver, q: taker, give, want });
    this.pub.offers = [];
  }

  // ---------------------------------------------------------------- scoring
  finish() {
    const pub = this.pub;
    pub.players.forEach((p, i) => (p.points = visiblePoints(pub, i)));
    if (pub.phase.k === 'setup' || pub.phase.k === 'window' || pub.phase.k === 'over') return;
    const p = pub.current;
    const points = totalPoints(pub, this.s.priv[p]!, p);
    if (points < CONFIG.targetPoints) return;
    const coves = this.s.priv.map(coveCount);
    pub.phase = { k: 'over', winner: p };
    pub.coves = coves;
    pub.offers = [];
    this.emit({ e: 'over', p, points, coves });
  }
}

function isHand(h: unknown): h is Hand {
  return typeof h === 'object' && h !== null && Object.keys(h).length === RESOURCES.length
    && RESOURCES.every((r) => Number.isInteger((h as Hand)[r]) && (h as Hand)[r] >= 0);
}
const tidy = (h: Hand): Hand => { const o = emptyHand(); for (const r of RESOURCES) o[r] = h[r]; return o; };

/**
 * The only way a game changes. Pure: the input state is never modified, and all
 * chance comes from `rng`. Throws RuleError when the action is not allowed.
 */
export function applyAction(state: GameState, { seat, action: a }: SeatAction, rng: Rng): Outcome {
  const t = new Turn(state, rng);
  const pub = t.pub;
  const ph = pub.phase;
  const result = (): Outcome => { t.finish(); return { state: t.s, events: t.events, reveals: t.reveals }; };

  need(ph.k !== 'over', 'over', 'The game is over.');
  if (a.t === 'closeWindow') {
    need(seat === REFEREE && ph.k === 'window', 'phase', 'There is no building window to close.');
    t.closeWindow();
    return result();
  }
  need(Number.isInteger(seat) && seat >= 0 && seat < pub.seats, 'seat', 'Unknown seat.');
  const me = t.s.priv[seat]!;

  // Steps that players other than the current one may take.
  if (a.t === 'discard') {
    need(ph.k === 'discard' && ph.owed[seat]! > 0, 'phase', 'You have nothing to discard.');
    need(isHand(a.cards) && covers(me.hand, a.cards) && handSize(a.cards) === ph.owed[seat], 'discard', `Choose exactly ${ph.owed[seat]} cards.`);
    t.pay(seat, a.cards);
    t.emit({ e: 'discard', p: seat, cards: tidy(a.cards) });
    ph.owed[seat] = 0;
    if (ph.owed.every((n) => n === 0)) pub.phase = { k: 'robber', back: 'main' };
    return result();
  }
  if (a.t === 'window') {
    need(ph.k === 'window' && seat !== pub.current, 'phase', 'There is no building window for you now.');
    need(!ph.done[seat], 'phase', 'You have already finished building.');
    need(Array.isArray(a.orders) && a.orders.length <= CONFIG.buildWindow.maxOrders, 'build', 'Too many orders.');
    // Try the orders on a scratch copy, so a player hears about a mistake at once.
    const trial = new Turn(t.s, { int: () => 0 });
    const orders = a.orders.map(cleanOrder);
    for (const o of orders) trial.build(seat, o);
    me.orders = orders;
    if (a.done) {
      ph.done[seat] = true;
      if (ph.done.every(Boolean)) t.closeWindow();
    }
    return result();
  }
  if (a.t === 'reply') {
    const o = pub.offers.find((x) => x.id === a.id);
    need(ph.k === 'main' && o && o.from === pub.current && seat !== o.from, 'trade', 'That offer has gone.');
    need(!a.yes || covers(me.hand, o.want), 'trade', "You don't hold those cards.");
    o.replies[seat] = a.yes ? 'yes' : 'no';
    t.emit({ e: 'reply', p: seat, id: o.id, yes: !!a.yes });
    return result();
  }
  if (a.t === 'counter') {
    need(ph.k === 'main' && seat !== pub.current, 'trade', 'You can suggest a trade while another player is trading.');
    t.checkTrade(a.give, a.want);
    need(covers(me.hand, a.give), 'trade', "You don't hold those cards.");
    pub.offers = pub.offers.filter((o) => o.from !== seat);
    const id = pub.nextOffer++;
    pub.offers.push({ id, from: seat, give: tidy(a.give), want: tidy(a.want), replies: [] });
    t.emit({ e: 'offer', p: seat, id, give: tidy(a.give), want: tidy(a.want), counter: true });
    return result();
  }
  if (a.t === 'withdraw') {
    const o = pub.offers.find((x) => x.id === a.id);
    need(o && (o.from === seat || pub.current === seat), 'trade', 'That offer has gone.');
    pub.offers = pub.offers.filter((x) => x !== o);
    t.emit({ e: 'withdrawn', p: seat, id: o.id });
    return result();
  }

  need(pub.current === seat, 'turn', 'Wait for your turn.');
  if (ph.k === 'setup') { t.setupPlace(seat, a); return result(); }
  if (ph.k === 'discard') fail('phase', 'Waiting for players to discard.');
  if (ph.k === 'window') fail('phase', 'The other players are building.');
  if (ph.k === 'robber') {
    need(a.t === 'robber', 'phase', 'Move the Robber first.');
    t.robber(seat, a.tile, a.victim);
    return result();
  }
  if (ph.k === 'freeRoads') {
    need(a.t === 'road', 'phase', 'Place your free Roads first.');
    need(roadSpots(pub, seat).includes(a.edge), 'spot', "Roads must join your own network and can't pass a rival's building.");
    t.placeRoad(seat, a.edge, true);
    const left = ph.left - 1;
    pub.phase = left > 0 && roadSpots(pub, seat).length ? { ...ph, left } : { k: ph.back };
    return result();
  }

  const back = ph.k as 'preroll' | 'main';
  switch (a.t) {
    case 'roll':
      need(ph.k === 'preroll', 'phase', 'You have already rolled.');
      t.roll(seat);
      break;
    case 'endTurn':
      need(ph.k === 'main', 'phase', 'Roll the dice first.');
      t.endTurn(seat);
      break;
    case 'road': case 'settlement': case 'city': case 'buyTide':
      t.build(seat, a);
      break;
    case 'playWatch':
      t.playTide(seat, 'watch');
      pub.players[seat]!.watch++;
      t.updateKeeper(seat);
      pub.phase = { k: 'robber', back };
      break;
    case 'playSpring':
      t.playTide(seat, 'spring');
      pub.phase = { k: 'freeRoads', left: CONFIG.tide.springRoads, back };
      break;
    case 'playSalvage': {
      const n = Math.min(CONFIG.tide.salvageTake, handSize(pub.bank));
      need(isHand(a.take) && handSize(a.take) === n && covers(pub.bank, a.take), 'tide', `Choose ${n} resources the bank still has.`);
      t.playTide(seat, 'salvage');
      for (const r of RESOURCES) t.bankMove(seat, r, a.take[r]);
      t.emit({ e: 'salvage', p: seat, take: tidy(a.take) });
      break;
    }
    case 'playToll': {
      need(RESOURCES.includes(a.res), 'tide', 'Choose a resource.');
      t.playTide(seat, 'toll');
      const taken = t.s.priv.flatMap((p, i) => (i !== seat && p.hand[a.res] > 0 ? [{ p: i, n: p.hand[a.res] }] : []));
      for (const x of taken) t.pass(x.p, seat, a.res, x.n);
      t.emit({ e: 'toll', p: seat, res: a.res, taken });
      break;
    }
    case 'bankTrade': {
      need(ph.k === 'main', 'phase', 'Roll the dice first.');
      need(RESOURCES.includes(a.give) && RESOURCES.includes(a.get) && a.give !== a.get, 'trade', 'Choose two different resources.');
      const n = bankRate(pub, seat, a.give);
      need(me.hand[a.give] >= n, 'trade', `You need ${n} of that resource for this rate.`);
      need(pub.bank[a.get] > 0, 'trade', 'The bank has none of that left.');
      t.bankMove(seat, a.give, -n);
      t.bankMove(seat, a.get, 1);
      t.emit({ e: 'bankTrade', p: seat, give: a.give, n, get: a.get });
      break;
    }
    case 'offer': {
      need(ph.k === 'main', 'phase', 'Roll the dice first.');
      t.checkTrade(a.give, a.want);
      need(covers(me.hand, a.give), 'trade', "You don't hold those cards.");
      need(pub.offers.filter((o) => o.from === seat).length < CONFIG.trade.maxOpenOffers, 'trade', 'Withdraw an offer before making another.');
      const id = pub.nextOffer++;
      pub.offersMade++;
      pub.offers.push({ id, from: seat, give: tidy(a.give), want: tidy(a.want), replies: pub.players.map((_, i) => (i === seat ? null : 'waiting')) });
      t.emit({ e: 'offer', p: seat, id, give: tidy(a.give), want: tidy(a.want), counter: false });
      break;
    }
    case 'seal': {
      need(ph.k === 'main', 'phase', 'Roll the dice first.');
      const o = pub.offers.find((x) => x.id === a.id);
      need(o, 'trade', 'That offer has gone.');
      if (o.from === seat) {
        need(o.replies[a.with] === 'yes', 'trade', 'That player has not accepted.');
        t.swap(seat, a.with, o.give, o.want);
      } else {
        need(covers(me.hand, o.want), 'trade', "You don't hold those cards.");
        t.swap(o.from, seat, o.give, o.want);
      }
      break;
    }
    default:
      fail('phase', "You can't do that now.");
  }
  return result();
}

function cleanOrder(o: BuildOrder): BuildOrder {
  if (o?.t === 'buyTide') return { t: 'buyTide' };
  if (o?.t === 'road') return { t: 'road', edge: o.edge };
  if (o?.t === 'settlement' || o?.t === 'city') return { t: o.t, corner: o.corner };
  return fail('build', 'Unknown order.');
}

/** What a seat's queued window orders would look like, computed from its own view only. */
export function previewOrders(pub: PublicState, priv: GameState['priv'][number], seat: number, orders: BuildOrder[]): { pub: PublicState; priv: GameState['priv'][number] } {
  const blank = () => ({ hand: emptyHand(), tides: [], orders: [] });
  const t = new Turn({ pub, priv: pub.players.map((_, i) => (i === seat ? priv : blank())), deck: Array<TideKind>(pub.deckCount).fill('cove') }, { int: () => 0 });
  for (const o of orders) t.build(seat, o);
  t.s.priv[seat]!.tides = priv.tides;
  return { pub: t.pub, priv: t.s.priv[seat]! };
}

/** Fills in the details only this seat may see. */
export function revealFor(events: GameEvent[], reveals: Reveal[]): GameEvent[] {
  const out = events.map((e) => ({ ...e }));
  for (const r of reveals) Object.assign(out[r.i]!, r.patch);
  return out;
}
