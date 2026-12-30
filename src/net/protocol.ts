/** Messages shared by the browser and the Edge Functions. Types only. */
import type { Action, GameEvent, PrivateState, PublicState, Reveal } from '@engine';

export interface SeatRow { seat: number; nickname: string; colour: number; ready: boolean; is_bot: boolean; /** Seconds since this player was last heard from. */ seen_ago: number }
export interface LobbyView { id: string; code: string; status: 'lobby' | 'playing' | 'over'; host_seat: number | null; version: number; seats: SeatRow[] }
export interface PublicStep { version: number; pub: PublicState; events: GameEvent[]; deadline_ms: number | null; now_ms: number }
export interface PrivateStep { version: number; priv: PrivateState; reveals: Reveal[] }
export interface Snapshot extends LobbyView {
  me: number | null; pub: PublicState | null; priv: PrivateState | null; log: GameEvent[]; deadline_ms: number | null; now_ms: number;
}
export interface Pulse { status: LobbyView['status']; host_seat: number | null; version: number; me: number | null; seats: { seat: number; seen_ago: number }[] }

export type LobbyRequest =
  | { op: 'create'; nickname: string }
  | { op: 'join'; code: string; nickname: string }
  | { op: 'leave'; game: string }
  | { op: 'kick'; game: string; seat: number }
  | { op: 'bot'; game: string }
  | { op: 'colour'; game: string; colour: number }
  | { op: 'ready'; game: string; ready: boolean }
  | { op: 'start'; game: string }
  | { op: 'rematch'; game: string };
export type PlayRequest =
  | { op: 'act'; game: string; base: number; key: string; action: Action }
  | { op: 'tick'; game: string; base: number };
export type PlayReply = { step: PublicStep; mine: PrivateStep | null } | { wait: true } | { version: number };
