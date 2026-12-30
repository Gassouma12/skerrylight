/** Security, races and referee rules, against the real functions and database. Run with `npm run test:online`. */
import assert from 'node:assert/strict';
import test, { before } from 'node:test';
import { auditState, botAction, emptyHand, pendingSeats, RESOURCES } from '../../packages/engine/src/index.ts';
import type { Action, GameState } from '../../packages/engine/src/index.ts';

const URL_ = process.env.SUPABASE_URL ?? 'http://127.0.0.1:54321', KEY = process.env.SUPABASE_PUBLISHABLE_KEY ?? 'sb_publishable_offline';
let ipN = 0;
const sql = async (q: string) => { const r = await fetch(`${URL_}/offline/sql`, { method: 'POST', body: q }); const j = await r.json(); assert.ok(r.ok, JSON.stringify(j)); return j as any[]; };

class Player {
  token = ''; id = ''; nick: string; ip = `10.1.0.${++ipN}`;
  constructor(nick: string) { this.nick = nick; }
  async in() { const r: any = await this.post('/auth/v1/signup', {}); this.token = r.body.access_token; this.id = r.body.user.id; return this; }
  async post(path: string, body: unknown) { const r = await fetch(URL_ + path, { method: 'POST', headers: { apikey: KEY, Authorization: `Bearer ${this.token || KEY}`, 'content-type': 'application/json', 'x-test-ip': this.ip }, body: JSON.stringify(body) }); return { status: r.status, body: await r.json() as any }; }
  get = async (path: string, method = 'GET') => { const r = await fetch(URL_ + path, { method, headers: { apikey: KEY, Authorization: `Bearer ${this.token}` } }); return { status: r.status, body: await r.json() as any }; };
  lobby = (b: object) => this.post('/functions/v1/lobby', b);
  play = (b: object) => this.post('/functions/v1/play', b);
  snap = async (game: string) => (await this.post('/rest/v1/rpc/get_snapshot', { p_game: game })).body;
  act = (game: string, base: number, action: Action, key: string = crypto.randomUUID()) => this.play({ op: 'act', game, base, key, action });
  listen = (topic: string) => new Promise<{ ok: boolean; got: any[]; close: () => void }>((done) => {
    const ws = new WebSocket(`${URL_.replace('http', 'ws')}/realtime/v1`), got: any[] = [];
    ws.onopen = () => ws.send(JSON.stringify({ k: 'join', topic, private: true, token: this.token }));
    ws.onmessage = (e) => { const m = JSON.parse(String(e.data)); if (m.k === 'msg') got.push(m); else done({ ok: m.k === 'joined', got, close: () => ws.close() }); };
  });
}
const players = (...n: string[]) => Promise.all(n.map((x) => new Player(x).in()));
async function table(n: number, bots = 0) {
  const all = await players(...['Ada', 'Bo', 'Cy', 'Di', 'Eli', 'Fay'].slice(0, n));
  const made = await all[0]!.lobby({ op: 'create', nickname: all[0]!.nick });
  assert.equal(made.status, 200, JSON.stringify(made.body));
  const game: string = made.body.game, { code } = await all[0]!.snap(game);
  for (const p of all.slice(1)) assert.equal((await p.lobby({ op: 'join', code: code.toLowerCase(), nickname: p.nick })).status, 200);
  for (let i = 0; i < bots; i++) assert.equal((await all[0]!.lobby({ op: 'bot', game })).status, 200);
  return { all, game, code };
}
const truth = async (game: string): Promise<GameState> => { const [r] = await sql(`select (select state from game_public where game_id='${game}') pub, (select jsonb_agg(state order by seat) from game_private where game_id='${game}') priv, (select deck from game_secret where game_id='${game}') deck`); return r; };
const bySeat = async (all: Player[], game: string) => { const s: Player[] = []; for (const p of all) s[(await p.snap(game)).me] = p; return s; };

before(async () => { await sql('truncate public.rate_limits'); });

test('lobby: codes, colours, readiness, host-only controls, kicking and host transfer', async () => {
  const { all, game, code } = await table(6);
  const [a, b, c, d] = all as [Player, Player, Player, Player];
  assert.match(code, /^[ACDEFGHJKMNPQRTWXY34679]{6}$/);
  const v = await b.snap(game);
  assert.deepEqual(v.seats.map((s: any) => [s.nickname, s.colour]), [['Ada', 0], ['Bo', 1], ['Cy', 2], ['Di', 3], ['Eli', 4], ['Fay', 5]]);
  assert.equal('user_id' in v.seats[0], false);
  const [late] = await players('Late') as [Player];
  assert.equal((await late.lobby({ op: 'join', code, nickname: 'Late' })).body.code, 'full');
  assert.equal(await late.snap(game).then((s: any) => s?.seats ?? null), null, 'outsiders see nothing');
  assert.equal((await b.lobby({ op: 'kick', game, seat: 0 })).body.code, 'host');
  assert.equal((await b.lobby({ op: 'start', game })).body.code, 'host');
  assert.equal((await b.lobby({ op: 'colour', game, colour: 0 })).body.code, 'colour');
  assert.equal((await b.lobby({ op: 'ready', game, ready: true })).status, 200);
  assert.equal((await a.lobby({ op: 'kick', game, seat: 2 })).status, 200);
  assert.equal((await c.snap(game))?.me ?? null, null, 'a removed player loses access');
  assert.equal((await d.snap(game)).me, 2, 'seats close up');
  assert.equal((await b.lobby({ op: 'colour', game, colour: 2 })).status, 200);
  await a.lobby({ op: 'leave', game });
  const w = await b.snap(game);
  assert.deepEqual([w.me, w.host_seat, w.seats[0].ready], [0, 0, true]);
  assert.equal((await b.lobby({ op: 'start', game })).status, 200);
  assert.equal((await b.lobby({ op: 'start', game })).body.code, 'started');
  assert.equal((await late.lobby({ op: 'join', code, nickname: 'Late' })).body.code, 'started');
});

test('starting needs three seats, and bots count', async () => {
  const { all, game } = await table(1, 1);
  assert.equal((await all[0]!.lobby({ op: 'start', game })).body.code, 'few');
  await all[0]!.lobby({ op: 'bot', game });
  assert.equal((await all[0]!.lobby({ op: 'start', game })).status, 200);
});

test('looking up codes is rate limited per player', async () => {
  const [p] = await players('Guess') as [Player];
  const seen = [];
  for (let i = 0; i < 12; i++) seen.push((await p.lobby({ op: 'join', code: 'AAAAAA', nickname: 'Guess' })).body.code);
  assert.deepEqual(seen, [...Array(10).fill('unknown'), 'slow', 'slow']);
  assert.deepEqual((await p.get('/rest/v1/games')).body, [], 'the table cannot be searched directly');
});

test('nobody can read another hand, the deck, or change anything', async () => {
  const { all, game } = await table(3);
  await all[0]!.lobby({ op: 'start', game });
  const seat = await bySeat(all, game), [a, b] = seat as [Player, Player];
  const [out] = await players('Outsider') as [Player];
  const mine = await a.get('/rest/v1/game_private');
  assert.equal(mine.body.length, 1);
  assert.equal(mine.body[0].seat, 0);
  assert.deepEqual((await out.get('/rest/v1/game_private')).body, []);
  assert.deepEqual((await out.get('/rest/v1/game_public')).body, []);
  for (const t of ['game_secret', 'rate_limits']) assert.equal((await a.get(`/rest/v1/${t}`)).status, 403, t);
  assert.equal((await a.get('/rest/v1/seats?select=user_id')).status, 403, 'user ids stay private');
  assert.equal((await a.get('/rest/v1/game_actions?select=seat,idem_key')).status, 403);
  for (const t of ['games', 'game_public', 'game_private', 'seats']) assert.equal((await a.get(`/rest/v1/${t}`, 'PATCH')).status, 403, `write to ${t}`);
  const pub = (await a.snap(game)).pub;
  for (const f of ['commit_step', 'load_game', 'start_game', 'lobby_join', 'allow']) assert.equal((await a.post(`/rest/v1/rpc/${f}`, f === 'load_game' ? { p_game: game, p_user: a.id, p_key: 'x' } : {})).status, 403, f);
  assert.equal(JSON.stringify(pub).includes('"hand"'), false);
  assert.equal((await b.listen(`player:${game}:${a.id}`)).ok, false, "another player's private channel");
  assert.equal((await out.listen(`game:${game}`)).ok, false, 'an outsider on the table channel');
  assert.equal((await a.listen(`game:${game}`)).ok, true);
  assert.equal((await a.listen(`player:${game}:${a.id}`)).ok, true);
  // No valid session, no answer.
  const forged = new Player('X'); forged.token = `${a.token.slice(0, -4)}AAAA`;
  assert.equal((await forged.act(game, 1, { t: 'roll' })).status, 401);
  assert.equal((await out.act(game, 1, { t: 'roll' })).body.code, 'gone');
});

test('private details travel only on private channels', async () => {
  const { all, game } = await table(3);
  await all[0]!.lobby({ op: 'start', game });
  const seat = await bySeat(all, game);
  // Hand everyone a known position: seat 0 to play, rich enough to buy a card, next to nobody.
  const s = await truth(game);
  for (const r of RESOURCES) { s.priv[0]!.hand[r]++; s.pub.bank[r]--; }
  s.pub.players[0]!.cards = 5; Object.assign(s.pub, { phase: { k: 'main' }, current: 0, turn: 3 });
  await sql(`update game_public set state='${JSON.stringify(s.pub)}' where game_id='${game}'; `);
  await sql(`update game_private set state='${JSON.stringify(s.priv[0])}' where game_id='${game}' and seat=0`);
  const table_ = await seat[1]!.listen(`game:${game}`), own = await seat[0]!.listen(`player:${game}:${seat[0]!.id}`), other = await seat[1]!.listen(`player:${game}:${seat[1]!.id}`);
  const { version } = await seat[0]!.snap(game);
  const bought = await seat[0]!.act(game, version, { t: 'buyTide' });
  assert.equal(bought.status, 200, JSON.stringify(bought.body));
  await new Promise((r) => setTimeout(r, 250));
  const kind = bought.body.mine.reveals[0].patch.kind;
  assert.ok(kind);
  assert.equal(own.got[0].payload.reveals[0].patch.kind, kind);
  assert.equal(table_.got.length, 1);
  assert.deepEqual(table_.got[0].payload.events, [{ e: 'tideBought', p: 0 }]);
  assert.equal(JSON.stringify(table_.got).includes('"kind"'), false);
  assert.deepEqual(other.got[0].payload.reveals, []);
  assert.equal((await seat[1]!.snap(game)).priv.tides.length, 0);
});

test('double clicks, retries and simultaneous moves commit exactly once', async () => {
  const { all, game } = await table(3);
  await all[0]!.lobby({ op: 'start', game });
  const seat = await bySeat(all, game), s0 = await seat[0]!.snap(game), p = seat[s0.pub.current]!;
  const place = (corner: number, key?: string) => p.act(game, s0.version, { t: 'settlement', corner }, key);
  const many = await Promise.all([place(10), place(10), place(20), place(30), place(40)]);
  assert.equal(many.filter((r) => r.status === 200).length, 1, 'one click wins');
  assert.ok(many.filter((r) => r.status !== 200).every((r) => ['stale', 'phase'].includes(r.body.code)));
  let t = await truth(game);
  assert.equal(t.pub.buildings.filter(Boolean).length, 1);
  const s1 = await p.snap(game), edge = botAction(s1.pub, s1.priv, s1.me)!, key = crypto.randomUUID();
  const again = await Promise.all([p.act(game, s1.version, edge, key), p.act(game, s1.version, edge, key), p.act(game, s1.version, edge, key)]);
  assert.ok(again.every((r) => r.status === 200), 'retries with the same key are harmless');
  assert.equal((await p.snap(game)).version, s1.version + 1);

  // Three players discard at the same instant, all based on the same version.
  t = await truth(game);
  const hands = [8, 9, 10];
  t.priv.forEach((h, i) => { for (const r of RESOURCES) { t.pub.bank[r] += h.hand[r]; h.hand[r] = 0; } const r = RESOURCES[i]!; h.hand[r] = hands[i]!; t.pub.bank[r] -= hands[i]!; t.pub.players[i]!.cards = hands[i]!; });
  t.pub.phase = { k: 'discard', owed: [4, 4, 5] }; t.pub.current = 0; t.pub.turn = 1;
  await sql(`update game_public set state='${JSON.stringify(t.pub)}' where game_id='${game}'`);
  for (const i of [0, 1, 2]) await sql(`update game_private set state='${JSON.stringify(t.priv[i])}' where game_id='${game}' and seat=${i}`);
  const { version } = await seat[0]!.snap(game);
  const rs = await Promise.all(seat.map((q, i) => q.act(game, version, { t: 'discard', cards: { ...emptyHand(), [RESOURCES[i]!]: [4, 4, 5][i]! } })));
  assert.deepEqual(rs.map((r) => r.status), [200, 200, 200], JSON.stringify(rs.map((r) => r.body.message)));
  const after = await truth(game);
  assert.deepEqual(after.pub.players.map((x) => x.cards), [4, 5, 5]);
  assert.equal(after.pub.phase.k, 'robber');
  const [{ n }] = await sql(`select count(*)::int n from game_actions where game_id='${game}'`) as [{ n: number }];
  assert.equal(n, version + 3);
});

test('cheating is refused by the server', async () => {
  const { all, game } = await table(3);
  await all[0]!.lobby({ op: 'start', game });
  const seat = await bySeat(all, game), s = await seat[0]!.snap(game), idle = seat[(s.pub.current + 1) % 3]!, p = seat[s.pub.current]!;
  assert.equal((await idle.act(game, s.version, { t: 'settlement', corner: 5 })).status, 422);
  assert.equal((await p.act(game, s.version, { t: 'roll' })).status, 422);
  assert.equal((await p.act(game, s.version, { t: 'closeWindow' })).status, 422);
  assert.equal((await p.play({ op: 'act', game, base: s.version, key: 'short', action: { t: 'roll' } })).status, 400);
  assert.equal((await p.play({ op: 'act', game: "x' or 1=1", base: 1, key: crypto.randomUUID(), action: { t: 'roll' } })).status, 400);
  assert.equal((await p.lobby({ op: 'create', nickname: '\u202e  ' })).status, 400);
});

test('a bot takes over only after 60 seconds away, and gives the seat back', async () => {
  const { all, game } = await table(3);
  await all[0]!.lobby({ op: 'start', game });
  const seat = await bySeat(all, game), s = await seat[0]!.snap(game), cur = s.pub.current, other = seat[(cur + 1) % 3]!;
  const tick = async () => (await other.play({ op: 'tick', game, base: (await other.snap(game)).version })).body;
  await sql(`update seats set last_seen = now() - interval '55 seconds' where game_id='${game}' and seat=${cur}`);
  assert.deepEqual(await tick(), { wait: true }, 'not yet');
  await sql(`update seats set last_seen = now() - interval '61 seconds' where game_id='${game}' and seat=${cur}`);
  assert.equal((await tick()).step.events[0].p, cur, 'the bot places for them');
  await seat[cur]!.post('/rest/v1/rpc/heartbeat', { p_game: game });
  assert.deepEqual(await tick(), { wait: true }, 'back in their seat');
  // A silent host hands over when anybody else checks in.
  const host = (await other.snap(game)).host_seat;
  await sql(`update seats set last_seen = now() - interval '61 seconds' where game_id='${game}' and seat=${host}`);
  const beat = (await seat[(host + 1) % 3]!.post('/rest/v1/rpc/heartbeat', { p_game: game })).body;
  assert.notEqual(beat.host_seat, host);
});

test('the building window closes on the server clock, not on request', async () => {
  const { all, game } = await table(5);
  await all[0]!.lobby({ op: 'start', game });
  const seat = await bySeat(all, game), t = await truth(game);
  t.priv.forEach((h, i) => { h.hand.lumber++; h.hand.brick++; t.pub.bank.lumber--; t.pub.bank.brick--; t.pub.players[i]!.cards = 2; });
  Object.assign(t.pub, { phase: { k: 'main' }, current: 0, turn: 2 });
  await sql(`update game_public set state='${JSON.stringify(t.pub)}' where game_id='${game}'`);
  for (const i of [0, 1, 2, 3, 4]) await sql(`update game_private set state='${JSON.stringify(t.priv[i])}' where game_id='${game}' and seat=${i}`);
  const { version } = await seat[0]!.snap(game);
  const end = (await seat[0]!.act(game, version, { t: 'endTurn' })).body;
  assert.equal(end.step.pub.phase.k, 'window');
  assert.ok(Math.abs(end.step.deadline_ms - end.step.now_ms - 15_000) < 500);
  assert.deepEqual((await seat[2]!.play({ op: 'tick', game, base: end.step.version })).body, { wait: true });
  // Orders sent at the same time all count.
  const rs = await Promise.all([1, 2].map((i) => seat[i]!.act(game, end.step.version, { t: 'window', orders: [], done: true })));
  assert.deepEqual(rs.map((r) => r.status), [200, 200]);
  await sql(`update games set deadline = now() - interval '1 second' where id='${game}'`);
  const v = (await seat[2]!.snap(game)).version;
  assert.equal((await seat[3]!.act(game, v, { t: 'window', orders: [], done: true })).body.code, 'late');
  const closes = await Promise.all([1, 2, 3].map((i) => seat[i]!.play({ op: 'tick', game, base: v })));
  assert.equal(closes.filter((r) => r.body.step).length, 1, 'three requests, one closing');
  assert.equal((await truth(game)).pub.current, 1);
});

test('a full 3-player game over HTTP, with every state audited, then a rematch', { timeout: 240_000 }, async () => {
  const { all, game, code } = await table(3);
  await all[0]!.lobby({ op: 'start', game });
  const seat = await bySeat(all, game);
  const ears = await Promise.all(seat.map((p) => p.listen(`game:${game}`)));
  let steps = 0;
  for (;;) {
    const views = await Promise.all(seat.map((p) => p.snap(game)));
    if (views[0].status === 'over') break;
    const v = Math.max(...views.map((x) => x.version));
    // Everyone who may move does so at once, exactly as separate browsers would.
    const moves = pendingSeats(views[0].pub).flatMap((i) => { const a = botAction(views[i].pub, views[i].priv, i); return a ? [seat[i]!.act(game, v, a)] : []; });
    const rs = await Promise.all(moves);
    assert.ok(rs.some((r) => r.status === 200), JSON.stringify(rs));
    if (++steps % 10 === 0) assert.deepEqual(auditState(await truth(game)), []);
    assert.ok(steps < 3000);
  }
  const end = await truth(game);
  assert.deepEqual(auditState(end), []);
  await new Promise((r) => setTimeout(r, 300));
  const versions = ears[1]!.got.filter((m) => m.event === 'step').map((m) => m.payload.version);
  assert.deepEqual(versions, versions.map((_, i) => versions[0] + i), 'every version is announced once and in order');
  console.log(`  ${steps} rounds of requests, ${versions.length} steps, ${end.pub.turn} turns`);
  assert.equal((await seat[1]!.act(game, 0, { t: 'roll' })).body.code, 'over');
  assert.equal((await seat[1]!.lobby({ op: 'rematch', game })).status, 200);
  const l = await seat[2]!.snap(game);
  assert.deepEqual([l.status, l.code, l.pub, l.seats.length], ['lobby', code, null, 3]);
  assert.equal((await seat[l.host_seat]!.lobby({ op: 'start', game })).status, 200);
  assert.equal((await seat[0]!.snap(game)).pub.turn, 0);
});

test('when everyone has left, the game is deleted', async () => {
  const { all, game } = await table(2, 1);
  await all[0]!.lobby({ op: 'start', game });
  await all[0]!.lobby({ op: 'leave', game });
  const v = await all[1]!.snap(game);
  assert.equal(v.seats.filter((s: any) => s.is_bot).length, 2);
  await all[1]!.lobby({ op: 'leave', game });
  assert.equal((await sql(`select 1 from games where id='${game}'`)).length, 0);
});
