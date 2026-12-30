import { CONFIG, createGame, secureRng, secureSeed } from './engine/index.ts';
import { Refusal } from './caller.ts';
import type { Caller } from './caller.ts';

export type LobbyRequest = { op: string; nickname?: unknown; code?: unknown; game?: unknown; seat?: unknown; colour?: unknown; ready?: unknown };
type Result = { error?: string; game?: string; version?: number };

const WORDS: Record<string, string> = {
  slow: 'Too many tries. Wait a minute and try again.', unknown: 'No game has that code. Check it with your friend.', started: 'That game has already started.',
  full: 'All six seats are taken.', gone: 'You are not in this game any more.', host: 'Only the host can do that.', colour: 'Somebody already has that colour.',
  seat: 'That seat is empty.', busy: 'The game is still running.', conflict: 'Somebody just joined or left. Try again.', op: 'That request was not understood.',
};
const checked = (r: Result): Result => { if (r.error) throw new Refusal(r.error, WORDS[r.error] ?? 'That did not work. Try again.', r.error === 'slow' ? 429 : 409); return r; };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
export function gameId(v: unknown): string {
  if (typeof v !== 'string' || !UUID.test(v)) throw new Refusal('input', 'That request was not understood.', 400);
  return v;
}
function nickname(v: unknown): string {
  // Control and direction characters could disguise a name or break the layout.
  const name = typeof v === 'string' ? [...v.replace(/[\p{C}\p{Zl}\p{Zp}]/gu, '').replace(/\s+/g, ' ').trim()].slice(0, CONFIG.online.nicknameMax).join('') : '';
  if (!name) throw new Refusal('input', 'Type a nickname first.', 400);
  return name;
}
function newCode(): string {
  const rng = secureRng(), a = CONFIG.online.codeAlphabet;
  return Array.from({ length: CONFIG.online.codeLength }, () => a[rng.int(a.length)]).join('');
}
const BOTS = ['Wren', 'Osk', 'Tarn', 'Fenna', 'Holt', 'Skua', 'Brine', 'Marl', 'Gorse', 'Linnet'];

export async function handleLobby(q: LobbyRequest, { user, ip, rpc }: Caller): Promise<unknown> {
  if (q.op === 'create') {
    const name = nickname(q.nickname);
    for (let i = 0; i < 5; i++) {
      const r = await rpc<Result>('lobby_create', { p_user: user, p_ip: ip, p_nickname: name, p_code: newCode() });
      if (r.error !== 'code') return checked(r);
    }
    throw new Refusal('server', 'Could not find a free code. Try again.', 503);
  }
  if (q.op === 'join') {
    const code = typeof q.code === 'string' ? q.code.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 12) : '';
    return checked(await rpc<Result>('lobby_join', { p_user: user, p_ip: ip, p_nickname: nickname(q.nickname), p_code: code }));
  }
  const game = gameId(q.game);
  if (q.op === 'start') {
    const view = await rpc<{ seats: { nickname: string }[] } | null>('lobby_view', { p_game: game });
    const n = view?.seats.length ?? 0;
    if (n < CONFIG.players.min) throw new Refusal('few', `You need at least ${CONFIG.players.min} players or bots.`);
    const { state, events } = createGame({ seats: n, seed: secureSeed(), rng: secureRng() });
    return checked(await rpc<Result>('start_game', { p_user: user, p_game: game, p_seats: n, p_map: state.pub.mapId, p_public: state.pub, p_privates: state.priv, p_deck: state.deck, p_events: events }));
  }
  const arg = q.op === 'kick' ? q.seat : q.op === 'colour' ? q.colour : q.op === 'ready' ? (q.ready ? 1 : 0) : 0;
  if (!Number.isInteger(arg) || !['leave', 'kick', 'bot', 'colour', 'ready', 'rematch'].includes(q.op)) throw new Refusal('input', 'That request was not understood.', 400);
  let name = '';
  if (q.op === 'bot') {
    const taken = (await rpc<{ seats: { nickname: string }[] } | null>('lobby_view', { p_game: game }))?.seats.map((s) => s.nickname) ?? [];
    name = BOTS.find((b) => !taken.includes(b)) ?? 'Bot';
  }
  return checked(await rpc<Result>('lobby_edit', { p_user: user, p_game: game, p_op: q.op, p_arg: arg, p_name: name }));
}
