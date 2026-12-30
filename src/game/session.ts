import type { Action, GameEvent, PrivateState, PublicState } from '@engine';

export interface SeatInfo { name: string; colour: number; bot: boolean; status: 'here' | 'away' | 'bot' }
/** One committed change: the events that led to it and the position afterwards. */
export interface Step { version: number; pub: PublicState; priv: PrivateState | null; events: GameEvent[] }
export interface SessionMeta {
  seats: SeatInfo[];
  /** Seat whose hand is shown, or -1 while the device changes hands. */
  viewer: number;
  /** Hot-seat only: who should take the device next. */
  passTo: number | null;
  /** End of the building window, in local clock milliseconds. */
  deadline: number | null;
  online: boolean;
  connected: boolean;
  host: boolean;
}
export type SessionSignal =
  | { k: 'step'; step: Step }
  | { k: 'meta' }
  /** The view changed without anything happening in the game. */
  | { k: 'reset'; step: Step; log: GameEvent[] | null }
  | { k: 'emote'; seat: number; id: string }
  | { k: 'lobby' }
  | { k: 'gone'; why: string };

export interface Session {
  readonly meta: SessionMeta;
  readonly start: Step;
  readonly log: GameEvent[];
  act(action: Action): Promise<void>;
  subscribe(f: (s: SessionSignal) => void): () => void;
  /** Called whenever the table has finished showing everything. */
  settled(): void;
  takeDevice(): void;
  emote(id: string): void;
  rematch(): Promise<void>;
  leave(): Promise<void>;
}
