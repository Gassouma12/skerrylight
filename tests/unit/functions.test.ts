/** Edge Function logic against a scripted database: retries, refusals and what leaves the server. */
import assert from 'node:assert/strict';
import test from 'node:test';
import { handleLobby } from '../../supabase/functions/_shared/lobby.ts';
import { handlePlay } from '../../supabase/functions/_shared/play.ts';
import { createGame, seededRng } from '../../packages/engine/src/index.ts';

const GAME = '00000000-0000-4000-8000-000000000001';
function fake(over: Record<string, unknown> = {}, results: string[] = ['ok']) {
  const { state } = createGame({ seats: 3, seed: 'f', rng: seededRng('f') });
  const calls: { name: string; args: any }[] = [];
  const loaded = { status: 'playing', version: 7, me: state.pub.current, used: false, deadline_ms: null, now_ms: 1000, seats: [0, 1, 2].map((seat) => ({ seat, is_bot: false, seen_ago: 1 })), pub: state.pub, privs: state.priv, deck: state.deck, ...over };
  const rpc = async <T>(name: string, args: Record<string, unknown>) => { calls.push({ name, args }); return (name === 'load_game' ? structuredClone(loaded) : { result: results.shift() ?? 'ok', version: 8, deadline_ms: null, now_ms: 1000 }) as T; };
  return { who: { user: 'u', ip: '1', rpc }, calls, state };
}
const act = { op: 'act', game: GAME, base: 7, key: 'abcdefgh', action: { t: 'settlement', corner: 10 } };

test('a lost race is retried, and the reply carries only the caller\'s hand', async () => {
  const f = fake({}, ['conflict', 'ok']);
  const r = await handlePlay(act, f.who, seededRng('x')) as any;
  assert.equal(f.calls.filter((c) => c.name === 'commit_step').length, 2);
  assert.deepEqual(Object.keys(r).sort(), ['mine', 'step']);
  assert.equal('deck' in r.step.pub, false);
  assert.equal(f.calls[1]!.args.p_key, 'u:abcdefgh');
});
test('stale, late, used and malformed requests commit nothing', async () => {
  for (const [over, q, want] of [
    [{}, { ...act, base: 6 }, 'stale'], [{ status: 'over' }, act, 'over'], [{ me: null }, act, 'gone'],
    [{ deadline_ms: 500 }, { ...act, action: { t: 'window', orders: [], done: true } }, 'late'], [{}, { ...act, action: null }, 'input'], [{}, { ...act, game: 'x' }, 'input'],
  ] as const) {
    const f = fake(over);
    await assert.rejects(handlePlay(q, f.who), (e: any) => e.code === want, want);
    assert.equal(f.calls.some((c) => c.name === 'commit_step'), false);
  }
  const used = fake({ used: true });
  assert.deepEqual(await handlePlay(act, used.who), { version: 7 });
});
test('a tick moves nobody who is present', async () => {
  const f = fake();
  assert.deepEqual(await handlePlay({ op: 'tick', game: GAME, base: 7 }, f.who), { wait: true });
});
test('nicknames are cleaned before they reach the database', async () => {
  const f = fake();
  await handleLobby({ op: 'create', nickname: '  \u202eAda\u0000   Lovelace of the North ' }, f.who);
  assert.equal(f.calls[0]!.args.p_nickname, 'Ada Lovelace of ');
});
