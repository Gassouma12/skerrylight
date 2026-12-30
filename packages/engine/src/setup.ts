import { CONFIG } from './config.ts';
import { getMap, mapForPlayers } from './map.ts';
import { seededRng, shuffle } from './rng.ts';
import type { Rng } from './rng.ts';
import { topologyOf } from './topology.ts';
import type { GameEvent, GameState, Terrain, TideKind } from './types.ts';
import { RESOURCES, TERRAINS, TIDE_KINDS, emptyHand } from './types.ts';

/** Shuffles terrain, tokens and the Robber's start from the seed. */
export function layBoard(mapId: string, seed: string): { terrain: Terrain[]; tokens: number[]; robber: number } {
  const map = getMap(mapId);
  const topo = topologyOf(mapId);
  const rng = seededRng(`${seed}/board`);
  const terrain = shuffle(TERRAINS.flatMap((t) => Array<Terrain>(map.terrain[t]).fill(t)), rng);
  const land = terrain.flatMap((t, i) => (t === 'desert' ? [] : [i]));
  const hot = (n: number) => n === 6 || n === 8;
  for (let tries = 0; tries < 100_000; tries++) {
    const bag = shuffle(map.tokens, rng);
    const tokens = terrain.map(() => 0);
    land.forEach((tile, i) => (tokens[tile] = bag[i]!));
    if (topo.tiles.some((t) => hot(tokens[t.id]!) && t.near.some((n) => hot(tokens[n]!)))) continue;
    const deserts = terrain.flatMap((t, i) => (t === 'desert' ? [i] : []));
    return { terrain, tokens, robber: deserts[rng.int(deserts.length)]! };
  }
  throw new Error(`Map ${mapId} has no layout that keeps 6s and 8s apart`);
}

export interface NewGame {
  seats: number;
  /** Public: it fixes the board and its artwork. */
  seed: string;
  /** Private: it decides the deck order and who starts. Must be secure on the server. */
  rng: Rng;
  mapId?: string;
}

export function createGame({ seats, seed, rng, mapId }: NewGame): { state: GameState; events: GameEvent[] } {
  const map = mapId ? getMap(mapId) : mapForPlayers(seats);
  if (seats < map.players.min || seats > map.players.max) throw new Error(`${map.name} needs ${map.players.min} to ${map.players.max} players`);
  const topo = topologyOf(map.id);
  const recipe = CONFIG.tide.decks[map.deck];
  const deck = shuffle(TIDE_KINDS.flatMap((k) => Array<TideKind>(recipe[k]).fill(k)), rng);
  const first = rng.int(seats);
  const bank = emptyHand();
  for (const r of RESOURCES) bank[r] = map.bank;
  return {
    state: {
      pub: {
        mapId: map.id, seed, seats, first,
        ...layBoard(map.id, seed),
        buildings: topo.corners.map(() => null),
        roads: topo.edges.map(() => -1),
        bank,
        deckCount: deck.length,
        spent: { watch: 0, spring: 0, salvage: 0, toll: 0, cove: 0 },
        players: Array.from({ length: seats }, () => ({ cards: 0, tides: 0, watch: 0, points: 0, span: 0 })),
        turn: 0, current: first,
        phase: { k: 'setup', step: 0, need: 'settlement', corner: -1 },
        dice: null, rolls: Array<number>(CONFIG.dice.count * CONFIG.dice.sides + 1).fill(0), tidePlayed: false,
        offers: [], nextOffer: 1, offersMade: 0,
        spanHolder: null, keeper: null, coves: null,
      },
      priv: Array.from({ length: seats }, () => ({ hand: emptyHand(), tides: [], orders: [] })),
      deck,
    },
    events: [{ e: 'start', first }],
  };
}

/** Seat that places at a given setup step: forwards, then backwards. */
export function setupSeat(first: number, seats: number, step: number): number {
  const round = Math.floor(step / seats);
  const i = step % seats;
  return (first + (round % 2 === 0 ? i : seats - 1 - i)) % seats;
}
