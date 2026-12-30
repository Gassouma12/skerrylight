import { applyAction, createGame, emptyHand, seededRng, topologyOf, visiblePoints, spanLength, handSize, RESOURCES, RuleError } from '../src/index.ts';
import type { Action, GameState, Hand, Rng, Terrain, TideKind } from '../src/index.ts';

export const hand = (h: Partial<Hand> = {}): Hand => ({ ...emptyHand(), ...h });
/** Returns the listed values in turn, then zeros. */
export const fixed = (...values: number[]): Rng => ({ int: () => values.shift() ?? 0 });
/** Dice that add up to `sum`. */
export const dice = (sum: number, ...rest: number[]): Rng => {
  const a = Math.min(6, sum - 1);
  return fixed(a - 1, sum - a - 1, ...rest);
};

/** A game in seat 0's main phase with an empty board and empty hands. */
export function blank(seats = 3): GameState {
  const { state } = createGame({ seats, seed: 'unit', rng: seededRng('unit') });
  Object.assign(state.pub, { phase: { k: 'main' }, current: 0, first: 0, turn: 5, dice: [1, 1] });
  return state;
}
/** Moves cards from the bank to a player, keeping totals intact. */
export function deal(s: GameState, seat: number, h: Partial<Hand>): GameState {
  for (const r of RESOURCES) {
    s.pub.bank[r] -= h[r] ?? 0;
    s.priv[seat]!.hand[r] += h[r] ?? 0;
  }
  s.pub.players[seat]!.cards = handSize(s.priv[seat]!.hand);
  return s;
}
export function giveTide(s: GameState, seat: number, kind: TideKind, turn = 0): void {
  s.deck.splice(s.deck.indexOf(kind), 1);
  s.pub.deckCount--;
  s.priv[seat]!.tides.push({ kind, turn });
  s.pub.players[seat]!.tides++;
}
export function put(s: GameState, seat: number, corner: number, city = false): void { s.pub.buildings[corner] = { p: seat, city }; refresh(s); }
export function pave(s: GameState, seat: number, ...edges: number[]): void { for (const e of edges) s.pub.roads[e] = seat; refresh(s); }
export function refresh(s: GameState): void {
  s.pub.players.forEach((p, i) => { p.points = visiblePoints(s.pub, i); p.span = spanLength(s.pub, i); });
}
/** Sets terrain and token of a tile without shuffling the rest. */
export function terrain(s: GameState, tile: number, t: Terrain, token: number): void { s.pub.terrain[tile] = t; s.pub.tokens[tile] = token; }

export const act = (s: GameState, seat: number, action: Action, rng: Rng = fixed()) => applyAction(s, { seat, action }, rng);
export function refuses(s: GameState, seat: number, action: Action, code?: string): void {
  const before = JSON.stringify(s);
  try { act(s, seat, action); } catch (err) {
    if (!(err instanceof RuleError)) throw err;
    if (code && err.code !== code) throw new Error(`refused with "${err.code}: ${err.message}", expected "${code}"`);
    if (JSON.stringify(s) !== before) throw new Error('a refused action changed the state');
    return;
  }
  throw new Error(`${JSON.stringify(action)} should have been refused`);
}

/** Corners around the outer coast in order; consecutive ones share an edge. */
export function coast(mapId = 'island'): { corners: number[]; edges: number[] } {
  const topo = topologyOf(mapId);
  const outer = topo.edges.filter((e) => e.tiles.length === 1);
  const corners = [outer[0]!.a];
  const edges: number[] = [];
  let at = outer[0]!.a, last = -1;
  do {
    const e = outer.find((x) => x.id !== last && (x.a === at || x.b === at))!;
    edges.push(e.id);
    last = e.id;
    at = e.a === at ? e.b : e.a;
    corners.push(at);
  } while (at !== corners[0]);
  corners.pop();
  return { corners, edges };
}
