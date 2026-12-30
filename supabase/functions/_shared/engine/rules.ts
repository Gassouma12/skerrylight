/**
 * Read-only questions about a position. Everything here works from the public
 * state plus one seat's own hand, so the browser and the server share it.
 */
import { CONFIG } from './config.ts';
import { topologyOf } from './topology.ts';
import type { BuildOrder, Hand, PrivateState, PublicState, Resource } from './types.ts';
import { RESOURCES, covers, handSize } from './types.ts';

export type Piece = 'road' | 'settlement' | 'city';

export function piecesLeft(pub: PublicState, seat: number, piece: Piece): number {
  const used = piece === 'road'
    ? pub.roads.filter((p) => p === seat).length
    : pub.buildings.filter((b) => b?.p === seat && b.city === (piece === 'city')).length;
  return CONFIG.pieces[piece] - used;
}

/** Can `seat` carry a road through this corner? */
const open = (pub: PublicState, corner: number, seat: number) => {
  const b = pub.buildings[corner];
  return !b || b.p === seat;
};

export function roadFits(pub: PublicState, seat: number, edge: number): boolean {
  if (pub.roads[edge] !== -1) return false;
  const topo = topologyOf(pub.mapId);
  const e = topo.edges[edge];
  if (!e) return false;
  return [e.a, e.b].some((c) => pub.buildings[c]?.p === seat
    || (open(pub, c, seat) && topo.corners[c]!.edges.some((x) => pub.roads[x] === seat)));
}

export function cornerFree(pub: PublicState, corner: number): boolean {
  const c = topologyOf(pub.mapId).corners[corner];
  return !!c && !pub.buildings[corner] && c.near.every((n) => !pub.buildings[n]);
}

export function settlementFits(pub: PublicState, seat: number, corner: number): boolean {
  return cornerFree(pub, corner) && topologyOf(pub.mapId).corners[corner]!.edges.some((e) => pub.roads[e] === seat);
}

const ids = (n: number, ok: (i: number) => boolean) => Array.from({ length: n }, (_, i) => i).filter(ok);

export function roadSpots(pub: PublicState, seat: number): number[] {
  if (pub.phase.k === 'setup') {
    if (pub.phase.need !== 'road') return [];
    return topologyOf(pub.mapId).corners[pub.phase.corner]!.edges.filter((e) => pub.roads[e] === -1);
  }
  if (piecesLeft(pub, seat, 'road') <= 0) return [];
  return ids(pub.roads.length, (e) => roadFits(pub, seat, e));
}
export function settlementSpots(pub: PublicState, seat: number): number[] {
  if (pub.phase.k === 'setup') return pub.phase.need === 'settlement' ? ids(pub.buildings.length, (c) => cornerFree(pub, c)) : [];
  if (piecesLeft(pub, seat, 'settlement') <= 0) return [];
  return ids(pub.buildings.length, (c) => settlementFits(pub, seat, c));
}
export function citySpots(pub: PublicState, seat: number): number[] {
  if (pub.phase.k === 'setup' || piecesLeft(pub, seat, 'city') <= 0) return [];
  return ids(pub.buildings.length, (c) => pub.buildings[c]?.p === seat && !pub.buildings[c]!.city);
}

export function bankRate(pub: PublicState, seat: number, res: Resource): number {
  let rate: number = CONFIG.trade.bank;
  for (const c of topologyOf(pub.mapId).corners) {
    if (!c.trade || pub.buildings[c.id]?.p !== seat) continue;
    if (c.trade === res) rate = Math.min(rate, CONFIG.trade.matching);
    else if (c.trade === 'general') rate = Math.min(rate, CONFIG.trade.general);
  }
  return rate;
}

/** Seats the Robber could steal from on this tile. */
export function victimsAt(pub: PublicState, thief: number, tile: number): number[] {
  const seats = new Set<number>();
  for (const c of topologyOf(pub.mapId).tiles[tile]!.corners) {
    const b = pub.buildings[c];
    if (b && b.p !== thief && pub.players[b.p]!.cards > 0) seats.add(b.p);
  }
  return [...seats].sort((a, b) => a - b);
}

/** Longest unbroken run of one player's roads. Each road counts once; rivals' buildings cut the run. */
export function spanLength(pub: PublicState, seat: number): number {
  const topo = topologyOf(pub.mapId);
  const used = new Set<number>();
  const walk = (corner: number): number => {
    let best = 0;
    for (const e of topo.corners[corner]!.edges) {
      if (pub.roads[e] !== seat || used.has(e)) continue;
      used.add(e);
      const edge = topo.edges[e]!;
      const next = edge.a === corner ? edge.b : edge.a;
      best = Math.max(best, 1 + (open(pub, next, seat) ? walk(next) : 0));
      used.delete(e);
    }
    return best;
  };
  const ends = new Set<number>();
  pub.roads.forEach((p, e) => {
    if (p === seat) ends.add(topo.edges[e]!.a).add(topo.edges[e]!.b);
  });
  return Math.max(0, ...[...ends].map(walk));
}

export function visiblePoints(pub: PublicState, seat: number): number {
  let n = 0;
  for (const b of pub.buildings) if (b?.p === seat) n += b.city ? CONFIG.points.city : CONFIG.points.settlement;
  if (pub.spanHolder === seat) n += CONFIG.points.title;
  if (pub.keeper === seat) n += CONFIG.points.title;
  return n;
}
export const coveCount = (priv: PrivateState): number => priv.tides.filter((t) => t.kind === 'cove').length;
export const totalPoints = (pub: PublicState, priv: PrivateState, seat: number): number =>
  visiblePoints(pub, seat) + coveCount(priv) * CONFIG.points.hiddenCove;

export const discardCount = (cards: number): number => (cards > CONFIG.handLimit ? Math.floor(cards / 2) : 0);

export function costOf(t: BuildOrder['t']): Hand {
  return t === 'buyTide' ? CONFIG.costs.tide : CONFIG.costs[t];
}

const NAMES: Record<Resource, string> = { lumber: 'Lumber', brick: 'Brick', wool: 'Wool', grain: 'Grain', ore: 'Ore' };
export const resourceName = (r: Resource): string => NAMES[r];

/** Null when allowed, otherwise a sentence a player can act on. */
export function whyNotBuild(pub: PublicState, priv: PrivateState, seat: number, t: BuildOrder['t']): string | null {
  const phase = pub.phase.k;
  if (phase === 'window') {
    if (pub.current === seat) return 'Your turn just ended. This window is for the other players.';
  } else {
    if (phase === 'over') return 'The game is over.';
    if (pub.current !== seat) return 'Wait for your turn.';
    if (phase === 'preroll') return 'Roll the dice first.';
    if (phase !== 'main') return 'Finish the current step first.';
  }
  const cost = costOf(t);
  if (!covers(priv.hand, cost)) {
    const missing = RESOURCES.filter((r) => cost[r] > priv.hand[r]).map((r) => `${cost[r] - priv.hand[r]} ${NAMES[r]}`);
    return `You still need ${missing.join(' and ')}.`;
  }
  if (t === 'buyTide') return pub.deckCount > 0 ? null : 'The Mystery deck is empty.';
  if (piecesLeft(pub, seat, t) <= 0) {
    if (t === 'road') return 'All your Roads are on the board.';
    if (t === 'city') return 'All your Cities are on the board.';
    return 'All your Settlements are on the board. Upgrade one to a City to free a piece.';
  }
  if (t === 'road') return roadSpots(pub, seat).length ? null : 'Your network has no free edge to grow along.';
  if (t === 'city') return citySpots(pub, seat).length ? null : 'You need a Settlement to upgrade.';
  return settlementSpots(pub, seat).length ? null
    : 'No legal corner yet. Settlements need your Road and two edges between them and any other building.';
}

export function whyNotPlay(pub: PublicState, priv: PrivateState, seat: number, kind: PrivateState['tides'][number]['kind']): string | null {
  if (kind === 'cove') return 'A Victory Point stays secret and counts by itself.';
  if (pub.phase.k === 'over') return 'The game is over.';
  if (pub.current !== seat) return 'You can play Mystery cards on your own turn.';
  if (pub.phase.k !== 'preroll' && pub.phase.k !== 'main') return 'Finish the current step first.';
  if (pub.tidePlayed) return 'You have already played a Mystery card this turn.';
  const mine = priv.tides.filter((c) => c.kind === kind);
  if (!mine.length) return 'You do not hold this card.';
  if (!mine.some((c) => c.turn < pub.turn)) return 'You bought this card this turn. Play it from your next turn on.';
  if (kind === 'spring' && !roadSpots(pub, seat).length) return 'You have nowhere to place a Road.';
  if (kind === 'salvage' && handSize(pub.bank) === 0) return 'The bank is empty.';
  return null;
}
