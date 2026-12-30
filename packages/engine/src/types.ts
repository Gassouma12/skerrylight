export const RESOURCES = ['lumber', 'brick', 'wool', 'grain', 'ore'] as const;
export type Resource = (typeof RESOURCES)[number];
export type Hand = Record<Resource, number>;

export const TERRAINS = ['forest', 'hills', 'meadow', 'fields', 'mountains', 'desert'] as const;
export type Terrain = (typeof TERRAINS)[number];
export const YIELDS: Record<Terrain, Resource | null> = {
  forest: 'lumber', hills: 'brick', meadow: 'wool', fields: 'grain', mountains: 'ore', desert: null,
};

export const TIDE_KINDS = ['watch', 'spring', 'salvage', 'toll', 'cove'] as const;
export type TideKind = (typeof TIDE_KINDS)[number];
export interface TideCard { kind: TideKind; turn: number }

export interface Building { p: number; city: boolean }

export interface Offer {
  id: number;
  /** Seat that made the offer. If it is not the current player, it is a counter-offer to them. */
  from: number;
  /** What `from` hands over, and what `from` wants back. */
  give: Hand;
  want: Hand;
  /** Answers per seat, only used on the current player's open offers. */
  replies: ('waiting' | 'yes' | 'no' | null)[];
}

export type Phase =
  | { k: 'setup'; step: number; need: 'settlement' | 'road'; corner: number }
  | { k: 'preroll' }
  | { k: 'discard'; owed: number[] }
  | { k: 'robber'; back: 'preroll' | 'main' }
  | { k: 'freeRoads'; left: number; back: 'preroll' | 'main' }
  | { k: 'main' }
  | { k: 'window'; done: boolean[] }
  | { k: 'over'; winner: number };

export interface PlayerPublic {
  cards: number;
  tides: number;
  watch: number;
  /** Points everyone can see. Hidden Coves are added only when the game ends. */
  points: number;
  span: number;
}

export interface PublicState {
  mapId: string;
  seed: string;
  seats: number;
  first: number;
  terrain: Terrain[];
  /** 0 on deserts. */
  tokens: number[];
  robber: number;
  /** Indexed by corner id. */
  buildings: (Building | null)[];
  /** Indexed by edge id: seat or -1. */
  roads: number[];
  bank: Hand;
  deckCount: number;
  spent: Record<TideKind, number>;
  players: PlayerPublic[];
  turn: number;
  current: number;
  phase: Phase;
  dice: [number, number] | null;
  /** How often each total has been rolled, indexed by the total (0 to 12). Games begun before this was counted lack it. */
  rolls?: number[];
  tidePlayed: boolean;
  offers: Offer[];
  nextOffer: number;
  offersMade: number;
  spanHolder: number | null;
  keeper: number | null;
  /** Filled in when the game ends. */
  coves: number[] | null;
}

export type BuildOrder =
  | { t: 'road'; edge: number }
  | { t: 'settlement'; corner: number }
  | { t: 'city'; corner: number }
  | { t: 'buyTide' };

export interface PrivateState {
  hand: Hand;
  tides: TideCard[];
  /** Orders queued for the building window. Kept private until they resolve. */
  orders: BuildOrder[];
}

/** The server's full view. Browsers only ever hold `pub` and their own `priv`. */
export interface GameState {
  pub: PublicState;
  priv: PrivateState[];
  deck: TideKind[];
}

export type Action =
  | BuildOrder
  | { t: 'roll' }
  | { t: 'endTurn' }
  | { t: 'discard'; cards: Hand }
  | { t: 'robber'; tile: number; victim: number | null }
  | { t: 'playWatch' }
  | { t: 'playSpring' }
  | { t: 'playSalvage'; take: Hand }
  | { t: 'playToll'; res: Resource }
  | { t: 'bankTrade'; give: Resource; get: Resource }
  | { t: 'offer'; give: Hand; want: Hand }
  | { t: 'reply'; id: number; yes: boolean }
  | { t: 'counter'; give: Hand; want: Hand }
  | { t: 'seal'; id: number; with: number }
  | { t: 'withdraw'; id: number }
  | { t: 'window'; orders: BuildOrder[]; done: boolean }
  /** Sent by the referee (server or hot-seat host) when the window's deadline passes. */
  | { t: 'closeWindow' };

export interface SeatAction { seat: number; action: Action }
export const REFEREE = -1;

export type GameEvent =
  | { e: 'start'; first: number }
  | { e: 'built'; p: number; what: 'road' | 'settlement' | 'city'; at: number; free: boolean }
  | { e: 'startGoods'; p: number; gains: Gain[] }
  | { e: 'roll'; p: number; dice: [number, number] }
  | { e: 'produce'; gains: Gain[]; short: Resource[] }
  | { e: 'mustDiscard'; owed: number[] }
  | { e: 'discard'; p: number; cards: Hand }
  | { e: 'robber'; p: number; tile: number; from: number }
  | { e: 'steal'; p: number; from: number; res?: Resource }
  | { e: 'tideBought'; p: number; kind?: TideKind }
  | { e: 'tidePlayed'; p: number; kind: TideKind }
  | { e: 'salvage'; p: number; take: Hand }
  | { e: 'toll'; p: number; res: Resource; taken: { p: number; n: number }[] }
  | { e: 'bankTrade'; p: number; give: Resource; n: number; get: Resource }
  | { e: 'offer'; p: number; id: number; give: Hand; want: Hand; counter: boolean }
  | { e: 'reply'; p: number; id: number; yes: boolean }
  | { e: 'withdrawn'; p: number; id: number }
  | { e: 'traded'; p: number; q: number; give: Hand; want: Hand }
  | { e: 'title'; which: 'span' | 'keeper'; p: number | null; from: number | null }
  | { e: 'turn'; p: number; turn: number }
  | { e: 'window'; after: number }
  | { e: 'ordersMissed'; n?: number }
  | { e: 'over'; p: number; points: number; coves: number[] };

export interface Gain { p: number; tile: number; res: Resource; n: number }

/** Extra fields for one public event that only this seat may see. */
export interface Reveal { i: number; patch: Record<string, unknown> }

export interface Outcome {
  state: GameState;
  events: GameEvent[];
  /** reveals[seat] completes the public events for that seat. */
  reveals: Reveal[][];
}

export class RuleError extends Error {
  code: string;
  constructor(code: string, message: string) {
    super(message);
    this.name = 'RuleError';
    this.code = code;
  }
}

export const emptyHand = (): Hand => ({ lumber: 0, brick: 0, wool: 0, grain: 0, ore: 0 });
export const handSize = (h: Hand): number => RESOURCES.reduce((n, r) => n + h[r], 0);
export const covers = (h: Hand, cost: Hand): boolean => RESOURCES.every((r) => h[r] >= cost[r]);
