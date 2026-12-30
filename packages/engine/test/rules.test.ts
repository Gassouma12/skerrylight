import assert from 'node:assert/strict';
import test from 'node:test';
import {
  CONFIG, REFEREE, applyAction, auditState, bankRate, citySpots, createGame, piecesLeft, roadSpots, secureRng, seededRng,
  settlementSpots, setupSeat, topologyOf, totalPoints, whyNotBuild, whyNotPlay, YIELDS, RESOURCES,
} from '../src/index.ts';
import type { GameState } from '../src/index.ts';
import { act, blank, coast, deal, dice, fixed, giveTide, hand, pave, put, refresh, refuses, terrain } from './helpers.ts';

const topo = topologyOf('island');
const ring = coast();
const sound = (s: GameState) => assert.deepEqual(auditState(s), []);

// ------------------------------------------------------------------ setup
test('terrain pays the right resource', () => {
  assert.deepEqual(YIELDS, { forest: 'lumber', hills: 'brick', meadow: 'wool', fields: 'grain', mountains: 'ore', desert: null });
});

test('costs and pieces', () => {
  assert.deepEqual(CONFIG.costs.road, hand({ lumber: 1, brick: 1 }));
  assert.deepEqual(CONFIG.costs.settlement, hand({ lumber: 1, brick: 1, wool: 1, grain: 1 }));
  assert.deepEqual(CONFIG.costs.city, hand({ ore: 3, grain: 2 }));
  assert.deepEqual(CONFIG.costs.tide, hand({ ore: 1, wool: 1, grain: 1 }));
  assert.deepEqual(CONFIG.pieces, { road: 15, settlement: 5, city: 4 });
});

test('setup runs in snake order, a Settlement then an adjoining Road, twice', () => {
  for (const seats of [3, 4, 5, 6]) {
    let { state } = createGame({ seats, seed: `snake${seats}`, rng: seededRng(`snake${seats}`) });
    const order: number[] = [];
    while (state.pub.phase.k === 'setup') {
      const p = state.pub.current;
      order.push(p);
      refuses(state, p, { t: 'road', edge: 0 }, 'phase');
      refuses(state, (p + 1) % seats, { t: 'settlement', corner: 0 }, 'turn');
      const corner = settlementSpots(state.pub, p)[order.length * 3]!;
      state = act(state, p, { t: 'settlement', corner }).state;
      refuses(state, p, { t: 'settlement', corner: settlementSpots(state.pub, p)[0] ?? 0 }, 'phase');
      const far = state.pub.roads.findIndex((_, e) => !topologyOf(state.pub.mapId).corners[corner]!.edges.includes(e));
      refuses(state, p, { t: 'road', edge: far }, 'spot');
      state = act(state, p, { t: 'road', edge: roadSpots(state.pub, p)[0]! }).state;
      sound(state);
    }
    const f = state.pub.first;
    const forward = Array.from({ length: seats }, (_, i) => (f + i) % seats);
    assert.deepEqual(order, [...forward, ...forward.slice().reverse()]);
    assert.equal(state.pub.current, f, 'the first player takes the first turn');
    assert.equal(state.pub.phase.k, 'preroll');
  }
  assert.equal(setupSeat(2, 4, 4), 1);
});

test('the second Settlement pays one card per adjacent land tile, except deserts', () => {
  const start = createGame({ seats: 3, seed: 'goods', rng: seededRng('goods') }).state;
  const desert = start.pub.terrain.indexOf('desert');
  let s = start;
  const inland = topo.tiles[desert]!.corners.find((c) => topo.corners[c]!.tiles.length === 3)!;
  let n = 0;
  while (s.pub.phase.k === 'setup') {
    const p = s.pub.current;
    const spots = settlementSpots(s.pub, p).filter((c) => c !== inland && !topo.corners[inland]!.near.includes(c));
    const corner = ++n === 4 ? inland : spots[0]!;
    const before = s.pub.players[p]!.cards;
    s = act(s, p, { t: 'settlement', corner }).state;
    const land = topo.corners[corner]!.tiles.filter((t) => s.pub.terrain[t] !== 'desert').length;
    assert.equal(s.pub.players[p]!.cards - before, n > 3 ? land : 0);
    if (n === 4) assert.equal(land, 2);
    s = act(s, p, { t: 'road', edge: roadSpots(s.pub, p)[0]! }).state;
  }
});

// ------------------------------------------------------------------ production
test('a matching tile pays 1 per Settlement and 2 per City; others get nothing', () => {
  const s = blank();
  s.pub.phase = { k: 'preroll' };
  s.pub.tokens = s.pub.tokens.map(() => 0);
  terrain(s, 9, 'fields', 5);
  s.pub.robber = 0;
  const c = topo.tiles[9]!.corners;
  put(s, 0, c[0]!); put(s, 1, c[2]!, true);
  const out = act(s, 0, { t: 'roll' }, dice(5));
  assert.equal(out.state.priv[0]!.hand.grain, 1);
  assert.equal(out.state.priv[1]!.hand.grain, 2);
  assert.equal(out.state.pub.players[2]!.cards, 0, 'an empty roll has no compensation');
  assert.equal(out.state.pub.phase.k, 'main');
});

test('the Robber blocks its tile for Settlements and Cities, and only that tile', () => {
  const s = blank();
  s.pub.phase = { k: 'preroll' };
  s.pub.tokens = s.pub.tokens.map(() => 0);
  terrain(s, 9, 'fields', 5); terrain(s, 0, 'forest', 5);
  s.pub.robber = 9;
  put(s, 0, topo.tiles[9]!.corners[0]!); put(s, 1, topo.tiles[9]!.corners[2]!, true); put(s, 2, topo.tiles[0]!.corners[0]!);
  const out = act(s, 0, { t: 'roll' }, dice(5)).state;
  assert.deepEqual(out.pub.players.map((p) => p.cards), [0, 0, 1]);
});

function shortage(left: number, twoPlayers: boolean) {
  const s = blank();
  s.pub.phase = { k: 'preroll' };
  s.pub.tokens = s.pub.tokens.map(() => 0);
  terrain(s, 9, 'mountains', 9); terrain(s, 0, 'forest', 9);
  s.pub.robber = 3;
  const c = topo.tiles[9]!.corners;
  put(s, 0, c[0]!, true); put(s, twoPlayers ? 1 : 0, c[2]!); put(s, 2, topo.tiles[0]!.corners[0]!);
  deal(s, 2, { ore: s.pub.bank.ore - left });
  return act(s, 0, { t: 'roll' }, dice(9));
}
test('bank shortage: nobody is paid when several players are owed', () => {
  const { state, events } = shortage(2, true);
  assert.deepEqual([state.priv[0]!.hand.ore, state.priv[1]!.hand.ore, state.pub.bank.ore], [0, 0, 2]);
  assert.equal(state.priv[2]!.hand.lumber, 1, 'other resources still pay');
  assert.deepEqual(events.find((e) => e.e === 'produce')!.short, ['ore']);
});
test('bank shortage: a single player owed gets what is left', () => {
  const { state } = shortage(2, false);
  assert.deepEqual([state.priv[0]!.hand.ore, state.pub.bank.ore], [2, 0]);
  assert.equal(shortage(0, false).state.priv[0]!.hand.ore, 0);
});
test('an exactly sufficient bank pays everyone', () => {
  const { state } = shortage(3, true);
  assert.deepEqual([state.priv[0]!.hand.ore, state.priv[1]!.hand.ore, state.pub.bank.ore], [2, 1, 0]);
});

// ------------------------------------------------------------------ placement
test('Roads join the network and stop at a rival building', () => {
  const s = blank();
  const [c0, c1, c2, c3] = ring.corners as [number, number, number, number];
  const [e0, e1, e2] = ring.edges as [number, number, number];
  put(s, 0, c0); pave(s, 0, e0);
  deal(s, 0, { lumber: 5, brick: 5 });
  refuses(s, 0, { t: 'road', edge: e2 }, 'spot');
  refuses(s, 0, { t: 'road', edge: e0 }, 'spot');
  assert.ok(roadSpots(s.pub, 0).includes(e1));
  put(s, 1, c1);
  assert.ok(!roadSpots(s.pub, 0).includes(e1), 'a rival Settlement closes the corner');
  s.pub.buildings[c1] = { p: 1, city: true };
  assert.ok(!roadSpots(s.pub, 0).includes(e1), 'so does a City');
  s.pub.buildings[c1] = { p: 0, city: false };
  const next = act(s, 0, { t: 'road', edge: e1 }).state;
  assert.equal(next.pub.roads[e1], 0);
  assert.equal(next.priv[0]!.hand.lumber, 4);
  assert.ok(c2 !== c3);
});

test('Settlements need your Road and two edges of distance', () => {
  const s = blank();
  const [c0, c1, c2] = ring.corners as [number, number, number];
  put(s, 0, c0); pave(s, 0, ring.edges[0]!);
  deal(s, 0, { lumber: 3, brick: 3, wool: 3, grain: 3 });
  refuses(s, 0, { t: 'settlement', corner: c1 }); // next to c0
  refuses(s, 0, { t: 'settlement', corner: c2 }); // no road yet
  pave(s, 0, ring.edges[1]!);
  assert.deepEqual(settlementSpots(s.pub, 0).includes(c2), true);
  put(s, 1, ring.corners[3]!);
  assert.equal(settlementSpots(s.pub, 0).includes(c2), false, "a rival's building also keeps its distance");
  s.pub.buildings[ring.corners[3]!] = null;
  refresh(s);
  assert.equal(act(s, 0, { t: 'settlement', corner: c2 }).state.pub.players[0]!.points, 2);
});

test('Cities replace your own Settlement, which goes back to your supply', () => {
  const s = blank();
  put(s, 0, 0); put(s, 1, 20);
  deal(s, 0, { ore: 3, grain: 2 });
  assert.deepEqual(citySpots(s.pub, 0), [0]);
  refuses(s, 0, { t: 'city', corner: 20 }, 'spot');
  const out = act(s, 0, { t: 'city', corner: 0 }).state;
  assert.equal(piecesLeft(out.pub, 0, 'settlement'), 5);
  assert.equal(piecesLeft(out.pub, 0, 'city'), 3);
  assert.equal(out.pub.players[0]!.points, 2);
  refuses(deal(out, 0, { ore: 3, grain: 2 }), 0, { t: 'city', corner: 0 }, 'build');
});

test('piece limits hold', () => {
  const s = blank();
  deal(s, 0, { lumber: 3, brick: 3, wool: 3, grain: 5, ore: 5 });
  pave(s, 0, ...ring.edges.slice(0, 15));
  assert.match(whyNotBuild(s.pub, s.priv[0]!, 0, 'road')!, /All your Roads/);
  for (const i of [0, 2, 4, 6, 8]) put(s, 0, ring.corners[i]!);
  assert.match(whyNotBuild(s.pub, s.priv[0]!, 0, 'settlement')!, /All your Settlements/);
  for (const i of [0, 2, 4, 6]) put(s, 0, ring.corners[i]!, true);
  assert.match(whyNotBuild(s.pub, s.priv[0]!, 0, 'city')!, /All your Cities/);
});

test('building needs a roll, your turn and the full price', () => {
  const s = blank();
  put(s, 0, ring.corners[0]!);
  assert.match(whyNotBuild(s.pub, s.priv[0]!, 0, 'road')!, /1 Lumber and 1 Brick/);
  deal(s, 0, { lumber: 1, brick: 1 }); deal(s, 1, { lumber: 1, brick: 1 });
  refuses(s, 1, { t: 'road', edge: ring.edges[0]! }, 'turn');
  s.pub.phase = { k: 'preroll' };
  refuses(s, 0, { t: 'road', edge: ring.edges[0]! }, 'build');
});

// ------------------------------------------------------------------ robber
test('a 7 makes hands above 7 discard half, rounded down, before the Robber moves', () => {
  const s = blank();
  s.pub.phase = { k: 'preroll' };
  deal(s, 0, { lumber: 9 }); deal(s, 1, { brick: 7 }); deal(s, 2, { wool: 8, grain: 3 });
  let out = act(s, 0, { t: 'roll' }, dice(7)).state;
  assert.deepEqual(out.pub.phase, { k: 'discard', owed: [4, 0, 5] });
  refuses(out, 0, { t: 'robber', tile: 0, victim: null });
  refuses(out, 1, { t: 'discard', cards: hand({ brick: 3 }) }, 'phase');
  refuses(out, 0, { t: 'discard', cards: hand({ lumber: 3 }) }, 'discard');
  refuses(out, 0, { t: 'discard', cards: hand({ ore: 4 }) }, 'discard');
  refuses(out, 0, { t: 'discard', cards: { ...hand({ lumber: 5 }), ore: -1 } }, 'discard');
  out = act(out, 2, { t: 'discard', cards: hand({ wool: 5 }) }).state; // any order
  refuses(out, 2, { t: 'discard', cards: hand({ wool: 1 }) }, 'phase');
  out = act(out, 0, { t: 'discard', cards: hand({ lumber: 4 }) }).state;
  assert.equal(out.pub.phase.k, 'robber');
  assert.deepEqual(out.pub.players.map((p) => p.cards), [5, 7, 6]);
  assert.equal(act(blank(), 0, { t: 'endTurn' }).state.pub.phase.k, 'preroll');
});

test('the Robber must move to another tile and takes one random card from one player there', () => {
  const s = blank();
  s.pub.phase = { k: 'robber', back: 'main' };
  const tile = 9, c = topo.tiles[tile]!.corners;
  s.pub.robber = 0;
  put(s, 0, c[0]!); put(s, 1, c[2]!); put(s, 2, c[4]!);
  deal(s, 0, { ore: 1 }); deal(s, 1, { wool: 1, grain: 2 });
  refuses(s, 0, { t: 'robber', tile: 0, victim: null }, 'spot');
  refuses(s, 0, { t: 'robber', tile: 99, victim: null }, 'spot');
  refuses(s, 0, { t: 'robber', tile, victim: null }, 'victim');
  refuses(s, 0, { t: 'robber', tile, victim: 0 }, 'victim');
  refuses(s, 0, { t: 'robber', tile, victim: 2 }, 'victim'); // holds nothing
  const out = act(s, 0, { t: 'robber', tile, victim: 1 }, fixed(2));
  assert.equal(out.state.pub.robber, tile);
  assert.equal(out.state.priv[0]!.hand.grain, 1);
  assert.equal(out.state.pub.players[1]!.cards, 2);
  const steal = out.events.find((e) => e.e === 'steal')!;
  assert.equal(steal.res, undefined, 'the table does not learn what was taken');
  assert.deepEqual(out.reveals.map((r) => r.length), [1, 1, 0]);
  assert.equal(out.reveals[0]![0]!.patch.res, 'grain');
  const quiet = act(s, 0, { t: 'robber', tile: topo.tiles.findIndex((t) => t.id !== 0 && t.corners.every((x) => !s.pub.buildings[x])), victim: null });
  assert.equal(quiet.state.pub.phase.k, 'main');
});

// ------------------------------------------------------------------ trading
test('bank rates: 4:1, general harbour 3:1, matching harbour 2:1', () => {
  const s = blank();
  const h = (trade: string) => topo.corners.find((c) => c.trade === trade)!.id;
  assert.equal(bankRate(s.pub, 0, 'ore'), 4);
  put(s, 0, h('general'));
  assert.equal(bankRate(s.pub, 0, 'ore'), 3);
  put(s, 0, h('ore'));
  assert.deepEqual(RESOURCES.map((r) => bankRate(s.pub, 0, r)), [3, 3, 3, 3, 2]);
  assert.equal(bankRate(s.pub, 1, 'ore'), 4, "a rival's harbour does not help you");
  deal(s, 0, { ore: 2, wool: 2 });
  refuses(s, 0, { t: 'bankTrade', give: 'wool', get: 'brick' }, 'trade');
  const out = act(s, 0, { t: 'bankTrade', give: 'ore', get: 'brick' }).state;
  assert.deepEqual(out.priv[0]!.hand, hand({ wool: 2, brick: 1 }));
  deal(s, 1, { brick: 19 });
  refuses(s, 0, { t: 'bankTrade', give: 'ore', get: 'brick' }, 'trade');
});

test('open offer: others accept or decline, the active player picks a partner', () => {
  let s = blank(4);
  deal(s, 0, { wool: 2 }); deal(s, 1, { ore: 1 }); deal(s, 2, { ore: 1 });
  refuses(s, 1, { t: 'offer', give: hand({ ore: 1 }), want: hand({ wool: 1 }) }, 'turn');
  refuses(s, 0, { t: 'offer', give: hand({ brick: 1 }), want: hand({ ore: 1 }) }, 'trade');
  refuses(s, 0, { t: 'offer', give: hand({ wool: 1 }), want: hand() }, 'trade');
  refuses(s, 0, { t: 'offer', give: hand({ wool: 2 }), want: hand({ wool: 1 }) }, 'trade');
  s = act(s, 0, { t: 'offer', give: hand({ wool: 2 }), want: hand({ ore: 1 }) }).state;
  const { id } = s.pub.offers[0]!;
  refuses(s, 3, { t: 'reply', id, yes: true }, 'trade'); // has no ore
  refuses(s, 0, { t: 'seal', id, with: 1 }, 'trade');
  s = act(s, 1, { t: 'reply', id, yes: false }).state;
  s = act(s, 2, { t: 'reply', id, yes: true }).state;
  refuses(s, 0, { t: 'seal', id, with: 1 }, 'trade');
  refuses(s, 2, { t: 'seal', id, with: 0 }, 'turn');
  s = act(s, 0, { t: 'seal', id, with: 2 }).state;
  assert.deepEqual([s.priv[0]!.hand, s.priv[2]!.hand], [hand({ ore: 1 }), hand({ wool: 2 })]);
  assert.equal(s.pub.offers.length, 0);
  sound(s);
});

test('counter-offers always have the active player on one side', () => {
  let s = blank(4);
  deal(s, 0, { wool: 1 }); deal(s, 1, { ore: 2 });
  s = act(s, 1, { t: 'counter', give: hand({ ore: 2 }), want: hand({ wool: 1 }) }).state;
  const { id } = s.pub.offers[0]!;
  refuses(s, 2, { t: 'reply', id, yes: true }, 'trade');
  refuses(s, 2, { t: 'seal', id, with: 1 }, 'turn');
  refuses(s, 0, { t: 'counter', give: hand({ wool: 1 }), want: hand({ ore: 1 }) }, 'trade');
  const done = act(s, 0, { t: 'seal', id, with: 1 }).state;
  assert.deepEqual(done.priv[0]!.hand, hand({ ore: 2 }));
  // Cards that have gone in the meantime stop the deal.
  s.priv[1]!.hand.ore = 0; s.pub.bank.ore += 2; s.pub.players[1]!.cards = 0;
  refuses(s, 0, { t: 'seal', id, with: 1 }, 'trade');
  assert.equal(act(s, 0, { t: 'endTurn' }).state.pub.offers.length, 0, 'offers lapse with the turn');
});

test('every roll is counted under its total, and older saved games without counts still play', () => {
  const s = blank();
  s.pub.phase = { k: 'preroll' };
  const after = act(s, 0, { t: 'roll' }, dice(9)).state;
  assert.equal(after.pub.rolls![9], 1);
  assert.equal(after.pub.rolls!.reduce((a, b) => a + b), 1);
  const old = blank();
  old.pub.phase = { k: 'preroll' }; delete old.pub.rolls;
  assert.equal(act(old, 0, { t: 'roll' }, dice(9)).state.pub.rolls, undefined);
});

// ------------------------------------------------------------------ mystery cards
test('Mystery cards: bought face down, playable from the next turn, one per turn, also before rolling', () => {
  let s = blank();
  deal(s, 0, { ore: 1, wool: 1, grain: 1 });
  s.deck.splice(s.deck.lastIndexOf('watch'), 1); s.deck.push('watch');
  const out = act(s, 0, { t: 'buyTide' });
  assert.equal(out.events[0]!.e, 'tideBought');
  assert.equal('kind' in out.events[0]!, false);
  assert.deepEqual(out.reveals.map((r) => r.length), [1, 0, 0]);
  s = out.state;
  refuses(s, 0, { t: 'playWatch' }, 'tide');
  assert.match(whyNotPlay(s.pub, s.priv[0]!, 0, 'watch')!, /bought this card this turn/);
  s.pub.turn += 3; s.pub.phase = { k: 'preroll' };
  giveTide(s, 0, 'watch'); giveTide(s, 0, 'salvage');
  s = act(s, 0, { t: 'playWatch' }).state;
  s = act(s, 0, { t: 'robber', tile: s.pub.robber === 0 ? 1 : 0, victim: null }).state;
  assert.equal(s.pub.phase.k, 'preroll', 'back to the roll');
  refuses(s, 0, { t: 'playSalvage', take: hand({ ore: 2 }) }, 'tide');
  s = act(s, 0, { t: 'roll' }, dice(4)).state;
  refuses(s, 0, { t: 'playWatch' }, 'tide');
});

test('a Knight moves the Robber without any discards', () => {
  const s = blank();
  deal(s, 1, { ore: 12 });
  giveTide(s, 0, 'watch');
  const out = act(s, 0, { t: 'playWatch' }).state;
  assert.deepEqual(out.pub.phase, { k: 'robber', back: 'main' });
  assert.equal(out.pub.players[1]!.cards, 12);
});

test('Road Building places 2 free Roads, or fewer when none fit', () => {
  const s = blank();
  put(s, 0, ring.corners[0]!); giveTide(s, 0, 'spring');
  let out = act(s, 0, { t: 'playSpring' }).state;
  refuses(out, 0, { t: 'endTurn' }, 'phase');
  out = act(out, 0, { t: 'road', edge: ring.edges[0]! }).state;
  out = act(out, 0, { t: 'road', edge: ring.edges[1]! }).state;
  assert.equal(out.pub.phase.k, 'main');
  assert.equal(out.pub.players[0]!.cards, 0);
  const last = blank();
  giveTide(last, 0, 'spring');
  pave(last, 0, ...ring.edges.slice(0, 14));
  const one = act(act(last, 0, { t: 'playSpring' }).state, 0, { t: 'road', edge: ring.edges[14]! }).state;
  assert.equal(one.pub.phase.k, 'main', 'the supply of 15 is empty');
  giveTide(one, 0, 'spring'); one.pub.tidePlayed = false;
  refuses(one, 0, { t: 'playSpring' }, 'tide');
});

test('Year of Plenty takes any 2 cards the bank has', () => {
  const s = blank();
  giveTide(s, 0, 'salvage');
  deal(s, 1, { ore: 18 });
  refuses(s, 0, { t: 'playSalvage', take: hand({ ore: 2 }) }, 'tide');
  refuses(s, 0, { t: 'playSalvage', take: hand({ wool: 3 }) }, 'tide');
  assert.deepEqual(act(s, 0, { t: 'playSalvage', take: hand({ ore: 1, wool: 1 }) }).state.priv[0]!.hand, hand({ ore: 1, wool: 1 }));
});

test('Monopoly collects every card of one resource from every opponent', () => {
  const s = blank(4);
  giveTide(s, 0, 'toll');
  deal(s, 0, { grain: 1 }); deal(s, 1, { grain: 3, ore: 1 }); deal(s, 3, { grain: 2 });
  const out = act(s, 0, { t: 'playToll', res: 'grain' }).state;
  assert.deepEqual(out.priv.map((p) => p.hand.grain), [6, 0, 0, 0]);
  assert.equal(out.priv[1]!.hand.ore, 1);
  sound(out);
});

test('a Victory Point counts in secret and cannot be played', () => {
  const s = blank();
  giveTide(s, 0, 'cove');
  assert.equal(s.pub.players[0]!.points, 0);
  assert.equal(totalPoints(s.pub, s.priv[0]!, 0), 1);
  assert.match(whyNotPlay(s.pub, s.priv[0]!, 0, 'cove')!, /secret/);
});

test('an empty Mystery deck sells nothing', () => {
  const s = blank();
  s.deck = []; s.pub.deckCount = 0;
  deal(s, 0, { ore: 1, wool: 1, grain: 1 });
  refuses(s, 0, { t: 'buyTide' }, 'build');
});

// ------------------------------------------------------------------ titles
/** Gives `seat` a run of `n` coastal roads starting at `from`. */
const run = (s: GameState, seat: number, from: number, n: number) => pave(s, seat, ...ring.edges.slice(from, from + n));
const grow = (s: GameState, seat: number, edge: number) => {
  s.pub.current = seat; s.pub.phase = { k: 'main' };
  return act(deal(s, seat, { lumber: 1, brick: 1 }), seat, { t: 'road', edge }).state;
};

test('Longest Span needs 5 connected Roads and a longer run to change hands', () => {
  let s = blank();
  run(s, 0, 0, 3); run(s, 1, 10, 4);
  s = grow(s, 0, ring.edges[3]!);
  assert.equal(s.pub.spanHolder, null, '4 Roads are not enough');
  s = grow(s, 0, ring.edges[4]!);
  assert.equal(s.pub.spanHolder, 0);
  assert.equal(s.pub.players[0]!.points, 2);
  s = grow(s, 1, ring.edges[14]!);
  assert.equal(s.pub.spanHolder, 0, 'a tie leaves the title with its holder');
  s = grow(s, 1, ring.edges[15]!);
  assert.equal(s.pub.spanHolder, 1);
});

test('forks and loops: each Road counts once', () => {
  const s = blank();
  const t = topo.tiles[9]!;
  pave(s, 0, ...t.edges);
  assert.equal(s.pub.players[0]!.span, 6, 'a closed ring');
  const spur = topo.corners[t.corners[0]!]!.edges.find((e) => !t.edges.includes(e))!;
  pave(s, 0, spur);
  assert.equal(s.pub.players[0]!.span, 7, 'a ring with a spur');
  const spur2 = topo.corners[t.corners[3]!]!.edges.find((e) => !t.edges.includes(e))!;
  pave(s, 0, spur2);
  assert.equal(s.pub.players[0]!.span, 7, 'two spurs opposite each other only allow one way round plus one');
});

/** Seat 2 settles corner i of the coast during its own turn. */
function cut(s: GameState, i: number) {
  const corner = ring.corners[i]!;
  const inner = topo.corners[corner]!.edges.find((e) => !ring.edges.includes(e));
  assert.ok(inner !== undefined, 'test needs a corner with an inland edge');
  pave(s, 2, inner);
  s.pub.current = 2;
  deal(s, 2, { lumber: 1, brick: 1, wool: 1, grain: 1 });
  return act(s, 2, { t: 'settlement', corner });
}
const forked = (i: number) => topo.corners[ring.corners[i]!]!.edges.length === 3;

test('a rival Settlement cuts a span', () => {
  const at = [2, 3, 4].find(forked)!;
  const s = blank();
  run(s, 0, 0, 6); s.pub.spanHolder = 0; refresh(s);
  const { state, events } = cut(s, at);
  assert.equal(state.pub.players[0]!.span, Math.max(at, 6 - at));
  assert.equal(state.pub.spanHolder, null, 'nobody else reaches 5');
  assert.deepEqual(events.at(-1), { e: 'title', which: 'span', p: null, from: 0 });
});
test('cut span: a single next-longest player takes the title', () => {
  const at = [2, 3, 4].find(forked)!;
  const s = blank();
  run(s, 0, 0, 6); run(s, 1, 12, 5); s.pub.spanHolder = 0; refresh(s);
  assert.equal(cut(s, at).state.pub.spanHolder, 1);
});
test('cut span: several others tie, so nobody holds it', () => {
  const at = [2, 3, 4].find(forked)!;
  const s = blank(4);
  run(s, 0, 0, 6); run(s, 1, 10, 5); run(s, 3, 18, 5); s.pub.spanHolder = 0; refresh(s);
  const out = cut(s, at).state;
  assert.equal(out.pub.spanHolder, null);
  const later = grow(out, 3, ring.edges[23]!);
  assert.equal(later.pub.spanHolder, 3, 'the first to break the tie takes it');
});
test('cut span: a holder who still ties for longest keeps it', () => {
  const at = [5, 6].find(forked)!;
  const s = blank();
  run(s, 0, 0, 7 + (at - 5)); run(s, 1, 14, at); s.pub.spanHolder = 0; refresh(s);
  const out = cut(s, at).state;
  assert.equal(out.pub.players[0]!.span, out.pub.players[1]!.span);
  assert.equal(out.pub.spanHolder, 0);
});
test('your own building does not cut your span', () => {
  const s = blank();
  run(s, 0, 0, 5); put(s, 0, ring.corners[2]!, true);
  assert.equal(s.pub.players[0]!.span, 5);
});

test('Keeper of the Watch: 3 Knights, and a tie never moves it', () => {
  let s = blank();
  const play = (seat: number) => {
    giveTide(s, seat, 'watch');
    Object.assign(s.pub, { current: seat, tidePlayed: false, phase: { k: 'main' } });
    s = act(s, seat, { t: 'playWatch' }).state;
  };
  play(0); play(0);
  assert.equal(s.pub.keeper, null);
  play(0);
  assert.equal(s.pub.keeper, 0);
  assert.equal(s.pub.players[0]!.points, 2);
  play(1); play(1); play(1);
  assert.equal(s.pub.keeper, 0, 'tied at 3');
  play(1);
  assert.equal(s.pub.keeper, 1);
  assert.equal(s.pub.players[0]!.points, 0);
});

// ------------------------------------------------------------------ building window
test('the building window opens for 5 and 6 players only', () => {
  for (const seats of [3, 4, 5, 6]) {
    const s = blank(seats);
    for (let i = 0; i < seats; i++) deal(s, i, { lumber: 1, brick: 1 });
    assert.equal(act(s, 0, { t: 'endTurn' }).state.pub.phase.k, seats >= 5 ? 'window' : 'preroll');
  }
  assert.equal(act(blank(5), 0, { t: 'endTurn' }).state.pub.phase.k, 'preroll', 'nobody can afford anything');
});

function windowGame() {
  const s = blank(5);
  const loop = coast('great-island');
  put(s, 1, loop.corners[0]!); put(s, 2, loop.corners[2]!);
  for (const i of [0, 1, 2]) deal(s, i, { lumber: 1, brick: 1 });
  return { s: act(s, 0, { t: 'endTurn' }).state, loop };
}
test('window orders stay private and resolve in seat order', () => {
  const { s, loop } = windowGame();
  assert.deepEqual(s.pub.phase, { k: 'window', done: [true, false, false, true, true] });
  // Both want an edge next to the corner between them; seat 2 answers first but seat 1 resolves first.
  const edge = loop.edges[0]!;
  refuses(s, 2, { t: 'window', orders: [{ t: 'road', edge }], done: true }, 'spot');
  const shared = windowGame().s;
  put(shared, 2, loop.corners[0]!); shared.pub.buildings[loop.corners[0]!] = { p: 1, city: false };
  shared.pub.roads[loop.edges[1]!] = 2; refresh(shared);
  let out = act(shared, 2, { t: 'window', orders: [{ t: 'road', edge }], done: true });
  assert.equal(out.events.length, 0, 'nothing is announced before it resolves');
  assert.equal(out.state.pub.roads[edge], -1);
  out = act(out.state, 1, { t: 'window', orders: [{ t: 'road', edge }], done: true });
  assert.equal(out.state.pub.roads[edge], 1);
  assert.equal(out.state.priv[2]!.hand.lumber, 1, 'a missed order costs nothing');
  assert.deepEqual(out.reveals[2]!.map((r) => r.patch), [{ n: 1 }]);
  assert.deepEqual([out.state.pub.current, out.state.pub.phase.k], [1, 'preroll']);
});
test('no trading, no playing cards and no acting for the player whose turn ended', () => {
  const { s } = windowGame();
  refuses(s, 1, { t: 'bankTrade', give: 'lumber', get: 'ore' });
  refuses(s, 1, { t: 'counter', give: hand({ lumber: 1 }), want: hand({ ore: 1 }) }, 'trade');
  refuses(s, 0, { t: 'window', orders: [], done: true }, 'phase');
  refuses(s, 0, { t: 'roll' }, 'phase');
  refuses(s, 1, { t: 'window', orders: [{ t: 'buyTide' }], done: true }, 'build');
  refuses(s, 1, { t: 'closeWindow' }, 'phase');
});
test('when time runs out, submitted orders count and the next turn starts', () => {
  const { s, loop } = windowGame();
  const queued = act(s, 1, { t: 'window', orders: [{ t: 'road', edge: loop.edges[0]! }], done: false }).state;
  const out = act(queued, REFEREE, { t: 'closeWindow' }).state;
  assert.equal(out.pub.roads[loop.edges[0]!], 1);
  assert.equal(out.pub.phase.k, 'preroll');
  assert.deepEqual(out.priv.map((p) => p.orders.length), [0, 0, 0, 0, 0]);
  refuses(out, REFEREE, { t: 'closeWindow' }, 'phase');
});

// ------------------------------------------------------------------ winning
const nine = (s: GameState, seat: number) => {
  for (const i of [0, 2, 4, 6]) put(s, seat, ring.corners[i]!, true);
  giveTide(s, seat, 'cove');
};
test('the 10th point wins at once on your own turn, Hidden Coves included', () => {
  const s = blank();
  nine(s, 0);
  put(s, 0, ring.corners[8]!); s.pub.buildings[ring.corners[8]!] = null; refresh(s);
  pave(s, 0, ring.edges[8]!);
  deal(s, 0, { lumber: 1, brick: 1, wool: 1, grain: 1 });
  const { state, events } = act(s, 0, { t: 'settlement', corner: ring.corners[8]! });
  assert.deepEqual(state.pub.phase, { k: 'over', winner: 0 });
  assert.deepEqual(state.pub.coves, [1, 0, 0]);
  assert.deepEqual(events.at(-1), { e: 'over', p: 0, points: 10, coves: [1, 0, 0] });
  refuses(state, 0, { t: 'endTurn' }, 'over');
});
test('reaching 10 on someone else\'s turn only wins when your turn begins', () => {
  const s = blank();
  nine(s, 1); giveTide(s, 1, 'cove');
  assert.equal(totalPoints(s.pub, s.priv[1]!, 1), 10);
  deal(s, 0, { lumber: 4 });
  const mid = act(s, 0, { t: 'bankTrade', give: 'lumber', get: 'ore' }).state;
  assert.equal(mid.pub.phase.k, 'main');
  assert.deepEqual(act(mid, 0, { t: 'endTurn' }).state.pub.phase, { k: 'over', winner: 1 });
});

// ------------------------------------------------------------------ engine guarantees
test('applyAction is pure and deterministic', () => {
  const { state } = createGame({ seats: 4, seed: 'pure', rng: seededRng('pure') });
  const before = JSON.stringify(state);
  const a = { seat: state.pub.first, action: { t: 'settlement' as const, corner: 10 } };
  assert.deepEqual(applyAction(state, a, seededRng('1')), applyAction(state, a, seededRng('1')));
  assert.equal(JSON.stringify(state), before);
});
test('malformed input is refused, never applied', () => {
  const s = blank();
  put(s, 0, 0); deal(s, 0, { lumber: 4, brick: 4, wool: 4, grain: 4, ore: 4 }); giveTide(s, 0, 'toll'); giveTide(s, 0, 'salvage');
  const junk: any[] = [
    { t: 'road' }, { t: 'road', edge: -1 }, { t: 'road', edge: '0' }, { t: 'settlement', corner: 1e9 }, { t: 'city', corner: null },
    { t: 'offer', give: { lumber: 1 }, want: { ore: 1 } }, { t: 'offer', give: hand({ lumber: 0.5 }), want: hand({ ore: 1 }) },
    { t: 'offer', give: hand({ lumber: 1 }), want: { ...hand(), ore: 1, gold: 5 } }, { t: 'bankTrade', give: 'gold', get: 'ore' },
    { t: 'playToll', res: 'constructor' }, { t: 'playSalvage', take: null }, { t: 'cheat' }, {}, { t: 'reply', id: 9, yes: true },
  ];
  for (const a of junk) refuses(s, 0, a);
  refuses(s, 7, { t: 'roll' }); refuses(s, -1, { t: 'roll' });
});
test('secure dice are uniform enough', () => {
  const rng = secureRng();
  const n = Array(6).fill(0);
  for (let i = 0; i < 60_000; i++) n[rng.int(6)]++;
  assert.ok(n.every((x) => Math.abs(x - 10_000) < 600), String(n));
});
