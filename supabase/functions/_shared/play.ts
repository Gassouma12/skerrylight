import { CONFIG, REFEREE, RuleError, applyAction, botAction, pendingSeats, secureRng } from './engine/index.ts';
import type { Action, GameState, PublicState, Rng, SeatAction } from './engine/index.ts';
import { Refusal } from './caller.ts';
import type { Caller } from './caller.ts';
import { gameId } from './lobby.ts';

export type PlayRequest = { op: string; game?: unknown; base?: unknown; key?: unknown; action?: unknown };
interface Loaded {
  status: 'lobby' | 'playing' | 'over'; version: number; me: number | null; used: boolean; deadline_ms: number | null; now_ms: number;
  seats: { seat: number; is_bot: boolean; seen_ago: number }[]; pub: PublicState; privs: GameState['priv']; deck: GameState['deck'];
}
interface Committed { result: 'ok' | 'duplicate' | 'conflict' | 'gone'; version: number; deadline_ms: number | null; now_ms: number }

/** Steps several players may take at the same moment. Everything else must be based on the latest position. */
const SHARED = new Set<Action['t']>(['discard', 'reply', 'counter', 'window']);
const TRIES = 6;

export async function handlePlay(q: PlayRequest, who: Caller, rng: Rng = secureRng()): Promise<unknown> {
  const game = gameId(q.game);
  const base = q.base;
  if (!Number.isInteger(base)) throw new Refusal('input', 'That request was not understood.', 400);
  if (q.op === 'tick') return tick(game, base as number, who, rng);
  if (q.op !== 'act' || typeof q.key !== 'string' || q.key.length < 8 || q.key.length > 64 || !q.action || typeof q.action !== 'object') throw new Refusal('input', 'That request was not understood.', 400);
  const action = q.action as Action;
  // The caller's id is part of the key, so nobody can use up somebody else's.
  const key = `${who.user}:${q.key}`;
  for (let i = 0; i < TRIES; i++) {
    const g = await load(game, who, key);
    if (g.used) return { version: g.version };
    if (g.status !== 'playing') throw new Refusal('over', g.status === 'over' ? 'The game is over.' : 'The game has not started.');
    if (g.version !== base && !SHARED.has(action.t)) throw new Refusal('stale', 'The table changed just before your move. Look again.');
    if (action.t === 'window' && g.deadline_ms !== null && g.now_ms > g.deadline_ms) throw new Refusal('late', 'Time is up.');
    const r = await commit(game, g, { seat: g.me!, action }, key, who, rng);
    if (r) return r;
  }
  throw new Refusal('busy', 'The table is busy. Try again.', 503);
}

/** Any client may ask; only the server's own clock and records decide whether something is due. */
async function tick(game: string, base: number, who: Caller, rng: Rng): Promise<unknown> {
  const key = `tick:${base}`;
  const g = await load(game, who, key);
  if (g.version !== base || g.used || g.status !== 'playing') return { version: g.version };
  const expired = g.deadline_ms !== null && g.now_ms >= g.deadline_ms;
  const run = (a: SeatAction) => commit(game, g, a, key, who, rng);
  if (g.pub.phase.k === 'window' && expired) return (await run({ seat: REFEREE, action: { t: 'closeWindow' } })) ?? { version: g.version };
  const auto = (seat: number) => isAuto(g, seat);
  for (const seat of pendingSeats(g.pub)) {
    if (!auto(seat)) continue;
    // A bot gives people a moment to answer its offer; an absent player's seat is not waited for.
    const patient = !expired && g.pub.offers.some((o) => o.from === seat && o.replies.some((r, i) => r === 'waiting' && !auto(i)));
    const action = botAction(g.pub, g.privs[seat]!, seat, patient);
    if (action) return (await run({ seat, action })) ?? { version: g.version };
  }
  return { wait: true };
}
const isAuto = (g: Loaded, seat: number) => { const s = g.seats[seat]!; return s.is_bot || s.seen_ago >= CONFIG.online.offlineSeconds; };

async function load(game: string, who: Caller, key: string): Promise<Loaded> {
  const g = await who.rpc<Loaded | null>('load_game', { p_game: game, p_user: who.user, p_key: key });
  if (!g || g.me === null) throw new Refusal('gone', 'You are not in this game any more.', 403);
  return g;
}

/** Applies one action and stores the result. Null means somebody else was faster. */
async function commit(game: string, g: Loaded, a: SeatAction, key: string, who: Caller, rng: Rng) {
  let out;
  try { out = applyAction({ pub: g.pub, priv: g.privs, deck: g.deck }, a, rng); }
  catch (err) { if (err instanceof RuleError) throw new Refusal(err.code, err.message, 422); throw err; }
  const { state, events, reveals } = out;
  const [mode, seconds] = deadline(g, state.pub);
  const r = await who.rpc<Committed>('commit_step', {
    p_game: game, p_base: g.version, p_key: key, p_seat: a.seat, p_public: state.pub, p_privates: state.priv, p_deck: state.deck,
    p_events: events, p_reveals: reveals, p_deadline: mode, p_seconds: seconds,
  });
  if (r.result === 'gone') throw new Refusal('gone', 'This game has been closed.');
  if (r.result === 'duplicate') return { version: r.version };
  if (r.result === 'conflict') return null;
  const me = g.me!;
  return {
    step: { version: r.version, pub: state.pub, events, deadline_ms: r.deadline_ms, now_ms: r.now_ms },
    mine: { version: r.version, priv: state.priv[me], reveals: reveals[me] },
  };
}

function deadline(g: Loaded, next: PublicState): ['keep' | 'set' | 'none', number] {
  if (next.phase.k === 'window') return g.pub.phase.k === 'window' ? ['keep', 0] : ['set', CONFIG.buildWindow.seconds];
  const mine = (p: PublicState) => p.offers.find((o) => o.from === p.current)?.id;
  const id = next.phase.k === 'main' && isAuto(g, next.current) ? mine(next) : undefined;
  if (id === undefined) return ['none', 0];
  return id === mine(g.pub) ? ['keep', 0] : ['set', CONFIG.online.botOfferSeconds];
}
