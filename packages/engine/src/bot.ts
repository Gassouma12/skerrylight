/**
 * A steady, readable opponent. It sees exactly what a person in its seat would
 * see: the public state and its own hand.
 */
import { CONFIG } from './config.ts';
import {
  bankRate, citySpots, costOf, cornerFree, discardCount, piecesLeft, roadFits, roadSpots, settlementSpots,
  spanLength, totalPoints, victimsAt, whyNotBuild, whyNotPlay,
} from './rules.ts';
import { topologyOf } from './topology.ts';
import type { Action, BuildOrder, Hand, PrivateState, PublicState, Resource } from './types.ts';
import { RESOURCES, YIELDS, covers, emptyHand, handSize } from './types.ts';

/** Chances out of 36 for a token; also the number of pips carved on it. */
export const pips = (token: number): number => (token ? 6 - Math.abs(7 - token) : 0);

/** Seats the game is waiting for right now. */
export function pendingSeats(pub: PublicState): number[] {
  const ph = pub.phase;
  if (ph.k === 'over') return [];
  if (ph.k === 'discard') return ph.owed.flatMap((n, i) => (n > 0 ? [i] : []));
  if (ph.k === 'window') return ph.done.flatMap((d, i) => (d ? [] : [i]));
  const waiting = pub.offers.flatMap((o) => (o.from === pub.current ? o.replies.flatMap((r, i) => (r === 'waiting' ? [i] : [])) : []));
  return [...new Set([...waiting, pub.current])];
}

function income(pub: PublicState, seat: number): Hand {
  const h = emptyHand();
  pub.buildings.forEach((b, c) => {
    if (b?.p !== seat) return;
    for (const t of topologyOf(pub.mapId).corners[c]!.tiles) {
      const res = YIELDS[pub.terrain[t]!];
      if (res) h[res] += pips(pub.tokens[t]!) * (b.city ? 2 : 1);
    }
  });
  return h;
}

function cornerValue(pub: PublicState, corner: number, have: Hand): number {
  const c = topologyOf(pub.mapId).corners[corner]!;
  let v = 0;
  const seen = new Set<Resource>();
  for (const t of c.tiles) {
    const res = YIELDS[pub.terrain[t]!];
    if (!res) continue;
    v += pips(pub.tokens[t]!);
    if (!seen.has(res)) v += have[res] === 0 ? 3 : have[res] < 4 ? 1 : 0;
    seen.add(res);
  }
  if (c.trade) v += c.trade === 'general' ? 1.5 : have[c.trade] > 5 ? 3 : 0.5;
  return v;
}

/** Best corner to grow towards, and the first free edge on the way. */
function route(pub: PublicState, seat: number, have: Hand): { edge: number; score: number; steps: number } | null {
  const topo = topologyOf(pub.mapId);
  const first = new Map<number, number>();
  const dist = new Map<number, number>();
  const queue: number[] = [];
  for (const e of topo.edges) {
    if (!roadFits(pub, seat, e.id)) continue;
    for (const [from, to] of [[e.a, e.b], [e.b, e.a]] as const) {
      const starts = pub.buildings[from]?.p === seat
        || (!pub.buildings[from] && topo.corners[from]!.edges.some((x) => pub.roads[x] === seat));
      if (starts && !dist.has(to)) { dist.set(to, 1); first.set(to, e.id); queue.push(to); }
    }
  }
  let best: { edge: number; score: number; steps: number } | null = null;
  for (let c = queue.shift(); c !== undefined; c = queue.shift()) {
    const d = dist.get(c)!;
    if (cornerFree(pub, c)) {
      const score = cornerValue(pub, c, have) / (d + 1);
      if (!best || score > best.score) best = { edge: first.get(c)!, score, steps: d };
    }
    if (d >= 4 || (pub.buildings[c] && pub.buildings[c]!.p !== seat)) continue;
    for (const x of topo.corners[c]!.edges) {
      if (pub.roads[x] !== -1) continue;
      const e = topo.edges[x]!;
      const to = e.a === c ? e.b : e.a;
      if (!dist.has(to)) { dist.set(to, d + 1); first.set(to, first.get(c)!); queue.push(to); }
    }
  }
  return best;
}

/** A road that lengthens the bot's span, when the title is within reach. */
function spanRoad(pub: PublicState, seat: number): number | null {
  if (pub.spanHolder === seat) return null;
  const mine = pub.players[seat]!.span;
  const target = Math.max(CONFIG.titles.spanMin, pub.spanHolder === null ? 0 : pub.players[pub.spanHolder]!.span + 1);
  if (target - mine > Math.min(3, piecesLeft(pub, seat, 'road'))) return null;
  for (const edge of roadSpots(pub, seat)) {
    const roads = pub.roads.slice();
    roads[edge] = seat;
    if (spanLength({ ...pub, roads }, seat) > mine) return edge;
  }
  return null;
}

interface Goal { order: BuildOrder; score: number }
const missing = (hand: Hand, cost: Hand) => RESOURCES.reduce((n, r) => n + Math.max(0, cost[r] - hand[r]), 0);

function goals(pub: PublicState, priv: PrivateState, seat: number): Goal[] {
  const have = income(pub, seat);
  const out: Goal[] = [];
  const add = (order: BuildOrder, worth: number) => out.push({ order, score: worth / (1 + 0.55 * missing(priv.hand, costOf(order.t))) });
  const cities = citySpots(pub, seat);
  if (cities.length) {
    const best = cities.map((c) => ({ c, v: cornerValue(pub, c, have) })).sort((a, b) => b.v - a.v)[0]!;
    add({ t: 'city', corner: best.c }, 8 + best.v / 4);
  }
  const spots = settlementSpots(pub, seat);
  if (spots.length) {
    const best = spots.map((c) => ({ c, v: cornerValue(pub, c, have) })).sort((a, b) => b.v - a.v)[0]!;
    add({ t: 'settlement', corner: best.c }, 9 + best.v / 4);
  }
  if (roadSpots(pub, seat).length) {
    const span = spanRoad(pub, seat);
    const way = piecesLeft(pub, seat, 'settlement') > 0 && !spots.length ? route(pub, seat, have) : null;
    if (way) add({ t: 'road', edge: way.edge }, 5.5 + way.score / 3);
    if (span !== null) add({ t: 'road', edge: span }, 4.5 + (pub.players[seat]!.points >= 6 ? 4 : 0));
  }
  if (pub.deckCount > 0) add({ t: 'buyTide' }, 4);
  return out.sort((a, b) => b.score - a.score);
}

const spare = (hand: Hand, cost: Hand): Hand => {
  const h = emptyHand();
  for (const r of RESOURCES) h[r] = Math.max(0, hand[r] - cost[r]);
  return h;
};
const mostOf = (h: Hand): Resource => RESOURCES.reduce((a, b) => (h[b] > h[a] ? b : a));

function threat(pub: PublicState, seat: number): number {
  const p = pub.players[seat]!;
  return p.points + p.tides * 0.4 + p.cards * 0.15;
}

function robberMove(pub: PublicState, seat: number): Action {
  let best: { tile: number; v: number } | null = null;
  for (const t of topologyOf(pub.mapId).tiles) {
    if (t.id === pub.robber) continue;
    let v = 0;
    for (const c of t.corners) {
      const b = pub.buildings[c];
      if (!b) continue;
      const w = pips(pub.tokens[t.id]!) * (b.city ? 2 : 1);
      v += b.p === seat ? -w * 2 : w * (1 + threat(pub, b.p) / 6);
    }
    if (victimsAt(pub, seat, t.id).length) v += 2;
    if (!best || v > best.v) best = { tile: t.id, v };
  }
  const victims = victimsAt(pub, seat, best!.tile).sort((a, b) => threat(pub, b) - threat(pub, a));
  return { t: 'robber', tile: best!.tile, victim: victims[0] ?? null };
}

function discard(pub: PublicState, priv: PrivateState, seat: number): Action {
  const cards = emptyHand();
  const left = { ...priv.hand };
  const keep = goals(pub, priv, seat)[0];
  const cost = keep ? costOf(keep.order.t) : emptyHand();
  for (let n = discardCount(handSize(priv.hand)); n > 0; n--) {
    const extra = spare(left, cost);
    const r = handSize(extra) ? mostOf(extra) : mostOf(left);
    cards[r]++;
    left[r]--;
  }
  return { t: 'discard', cards };
}

function answer(pub: PublicState, priv: PrivateState, seat: number, id: number): Action {
  const o = pub.offers.find((x) => x.id === id)!;
  const no: Action = { t: 'reply', id, yes: false };
  if (!covers(priv.hand, o.want) || pub.players[o.from]!.points >= CONFIG.targetPoints - 2) return no;
  const goal = goals(pub, priv, seat)[0];
  if (!goal) return no;
  const cost = costOf(goal.order.t);
  const after = { ...priv.hand };
  for (const r of RESOURCES) after[r] += o.give[r] - o.want[r];
  const gain = missing(priv.hand, cost) - missing(after, cost);
  const cards = handSize(o.give) - handSize(o.want);
  return { t: 'reply', id, yes: gain > 0 ? cards >= -1 : gain === 0 && cards > 0 };
}

function windowOrders(pub: PublicState, priv: PrivateState, seat: number): Action {
  const top = goals(pub, priv, seat)[0];
  const ok = top && !whyNotBuild(pub, priv, seat, top.order.t);
  return { t: 'window', orders: ok ? [top.order] : [], done: true };
}

/**
 * What the bot does next, or null when it is waiting for people to answer its
 * offer. `patient: false` means the waiting time is over.
 */
export function botAction(pub: PublicState, priv: PrivateState, seat: number, patient = false): Action | null {
  const ph = pub.phase;
  const have = income(pub, seat);
  if (ph.k === 'over') return null;
  if (ph.k === 'discard') return ph.owed[seat]! > 0 ? discard(pub, priv, seat) : null;
  if (ph.k === 'window') return ph.done[seat] ? null : windowOrders(pub, priv, seat);
  if (pub.current !== seat) {
    const o = pub.offers.find((x) => x.from === pub.current && x.replies[seat] === 'waiting');
    return o ? answer(pub, priv, seat, o.id) : null;
  }
  if (ph.k === 'setup') {
    const topo = topologyOf(pub.mapId);
    if (ph.need === 'settlement') {
      const best = settlementSpots(pub, seat).map((c) => ({ c, v: cornerValue(pub, c, have) })).sort((a, b) => b.v - a.v)[0]!;
      return { t: 'settlement', corner: best.c };
    }
    const reach = (e: number) => {
      const edge = topo.edges[e]!;
      const far = edge.a === ph.corner ? edge.b : edge.a;
      return Math.max(0, ...topo.corners[far]!.near.filter((c) => c !== ph.corner && cornerFree(pub, c)).map((c) => cornerValue(pub, c, have)));
    };
    return { t: 'road', edge: roadSpots(pub, seat).map((e) => ({ e, v: reach(e) })).sort((a, b) => b.v - a.v)[0]!.e };
  }
  if (ph.k === 'robber') return robberMove(pub, seat);
  if (ph.k === 'freeRoads') return { t: 'road', edge: spanRoad(pub, seat) ?? route(pub, seat, have)?.edge ?? roadSpots(pub, seat)[0]! };

  const playable = (k: 'watch' | 'spring' | 'salvage' | 'toll') => !whyNotPlay(pub, priv, seat, k);
  const blocked = topologyOf(pub.mapId).tiles[pub.robber]!.corners.some((c) => pub.buildings[c]?.p === seat) && pips(pub.tokens[pub.robber]!) > 0;
  if (playable('watch') && (blocked || ph.k === 'main')) return { t: 'playWatch' };
  if (ph.k === 'preroll') return { t: 'roll' };

  // Main phase. First settle anything open at the trading table.
  const mine = pub.offers.find((o) => o.from === seat);
  if (mine) {
    const yes = mine.replies.flatMap((r, i) => (r === 'yes' ? [i] : [])).sort((a, b) => threat(pub, a) - threat(pub, b));
    if (yes.length && covers(priv.hand, mine.give)) return { t: 'seal', id: mine.id, with: yes[0]! };
    if (patient && mine.replies.includes('waiting')) return null;
    return { t: 'withdraw', id: mine.id };
  }
  const list = goals(pub, priv, seat);
  // A build that wins now beats every plan.
  if (totalPoints(pub, priv, seat) >= CONFIG.targetPoints - 1) {
    const win = list.find((g) => (g.order.t === 'city' || g.order.t === 'settlement') && !whyNotBuild(pub, priv, seat, g.order.t));
    if (win) return win.order;
  }
  const goal = list[0];
  if (!goal) return { t: 'endTurn' };
  const cost = costOf(goal.order.t);
  if (covers(priv.hand, cost)) return goal.order;

  const counter = pub.offers.find((o) => o.from !== seat && covers(priv.hand, o.want));
  if (counter) {
    const after = { ...priv.hand };
    for (const r of RESOURCES) after[r] += counter.give[r] - counter.want[r];
    if (missing(after, cost) < missing(priv.hand, cost) && pub.players[counter.from]!.points < CONFIG.targetPoints - 2) {
      return { t: 'seal', id: counter.id, with: counter.from };
    }
    return { t: 'withdraw', id: counter.id };
  }

  const lack = RESOURCES.filter((r) => priv.hand[r] < cost[r]);
  const gap = missing(priv.hand, cost);
  if (playable('salvage') && gap <= CONFIG.tide.salvageTake && handSize(pub.bank) >= CONFIG.tide.salvageTake) {
    const take = emptyHand();
    for (const r of lack) take[r] = Math.min(cost[r] - priv.hand[r], pub.bank[r]);
    for (const r of RESOURCES) while (handSize(take) < CONFIG.tide.salvageTake && take[r] < pub.bank[r]) take[r]++;
    return { t: 'playSalvage', take };
  }
  if (playable('spring') && (spanRoad(pub, seat) !== null || route(pub, seat, have))) return { t: 'playSpring' };
  if (playable('toll') && lack.length) {
    const outside = (r: Resource) => perResource(pub) - pub.bank[r] - priv.hand[r];
    return { t: 'playToll', res: lack.slice().sort((a, b) => outside(b) - outside(a))[0]! };
  }
  const extra = spare(priv.hand, cost);
  for (const give of RESOURCES.slice().sort((a, b) => extra[b] - extra[a])) {
    if (extra[give] < bankRate(pub, seat, give)) continue;
    const get = lack.find((r) => pub.bank[r] > 0);
    if (get) return { t: 'bankTrade', give, get };
  }
  // One friendly offer per turn, only when it would complete the plan.
  if (pub.offersMade === 0 && gap === 1 && handSize(extra) > 0 && pub.players.some((p, i) => i !== seat && p.cards > 0)) {
    const give = emptyHand();
    const want = emptyHand();
    give[mostOf(extra)] = 1;
    want[lack[0]!] = 1;
    return { t: 'offer', give, want };
  }
  // Don't sit on a hand the Robber would halve.
  if (handSize(priv.hand) > CONFIG.handLimit) {
    const any = list.find((g) => !whyNotBuild(pub, priv, seat, g.order.t));
    if (any) return any.order;
  }
  return { t: 'endTurn' };
}

/** Cards of one resource in the whole game, from public counts: bank stock at the start. */
function perResource(pub: PublicState): number {
  const total = handSize(pub.bank) + pub.players.reduce((n, p) => n + p.cards, 0);
  return total / RESOURCES.length;
}
