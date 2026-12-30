/**
 * Every rules number lives here. Board layouts (tile counts, tokens, harbours,
 * bank size) live in maps/*.json because they belong to a map, not to the rules.
 */
import type { Hand, TideKind } from './types.ts';

const cost = (h: Partial<Hand>): Hand => ({ lumber: 0, brick: 0, wool: 0, grain: 0, ore: 0, ...h });

export type DeckName = 'standard' | 'large';

export const CONFIG = {
  targetPoints: 10,
  handLimit: 7,
  players: { min: 3, max: 6 },
  dice: { count: 2, sides: 6 },
  robberRoll: 7,
  pieces: { road: 15, settlement: 5, city: 4 },
  points: { settlement: 1, city: 2, hiddenCove: 1, title: 2 },
  yield: { settlement: 1, city: 2 },
  setupRounds: 2,
  costs: {
    road: cost({ lumber: 1, brick: 1 }),
    settlement: cost({ lumber: 1, brick: 1, wool: 1, grain: 1 }),
    city: cost({ ore: 3, grain: 2 }),
    tide: cost({ ore: 1, wool: 1, grain: 1 }),
  },
  trade: { bank: 4, general: 3, matching: 2, maxOpenOffers: 3 },
  titles: { spanMin: 5, keeperMin: 3 },
  tide: {
    perTurn: 1,
    springRoads: 2,
    salvageTake: 2,
    decks: {
      standard: { watch: 14, spring: 2, salvage: 2, toll: 2, cove: 5 },
      large: { watch: 20, spring: 3, salvage: 3, toll: 3, cove: 5 },
    } satisfies Record<DeckName, Record<TideKind, number>>,
  },
  /** After each turn, with this many players or more, the others may build. */
  buildWindow: { minPlayers: 5, seconds: 15, maxOrders: 12 },
  online: {
    heartbeatSeconds: 15,
    awaySeconds: 35,
    offlineSeconds: 60,
    /** How long a bot waits for people to answer its trade offer. */
    botOfferSeconds: 12,
    codeLength: 6,
    /** No 0/O, 1/I/L, 2/Z, 5/S, 8/B, U/V. */
    codeAlphabet: 'ACDEFGHJKMNPQRTWXY34679',
    nicknameMax: 16,
  },
} as const;
