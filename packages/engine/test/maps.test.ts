import assert from 'node:assert/strict';
import test from 'node:test';
import { CONFIG, allMaps, createGame, getMap, layBoard, mapErrors, mapForPlayers, registerMap, seededRng, topologyOf, TERRAINS } from '../src/index.ts';

const RECIPES = {
  island: { land: 19, corners: 54, edges: 72, bank: 19, deck: 25, terrain: [4, 3, 4, 4, 3, 1], tokens: 18, harbours: [5, 4], rows: [3, 4, 5, 4, 3] },
  'great-island': { land: 30, corners: 80, edges: 109, bank: 24, deck: 34, terrain: [6, 5, 6, 6, 5, 2], tokens: 28, harbours: [5, 6], rows: [3, 4, 5, 6, 5, 4, 3] },
};

for (const [id, want] of Object.entries(RECIPES)) {
  test(`${id} matches its recipe`, () => {
    const m = getMap(id);
    const topo = topologyOf(id);
    assert.deepEqual([topo.tiles.length, topo.corners.length, topo.edges.length], [want.land, want.corners, want.edges]);
    assert.deepEqual(TERRAINS.map((t) => m.terrain[t]), want.terrain);
    assert.equal(m.bank, want.bank);
    assert.equal(Object.values(CONFIG.tide.decks[m.deck]).reduce((a, b) => a + b), want.deck);
    assert.equal(m.tokens.length, want.tokens);
    const rows = new Map<number, number>();
    for (const [, r] of m.tiles) rows.set(r, (rows.get(r) ?? 0) + 1);
    assert.deepEqual([...rows.entries()].sort((a, b) => a[0] - b[0]).map((x) => x[1]), want.rows);
    const general = m.harbours.filter((h) => h.trade === 'general').length;
    assert.deepEqual([m.harbours.length - general, general], want.harbours);
    assert.equal(new Set(m.harbours.filter((h) => h.trade !== 'general').map((h) => h.trade)).size, 5);
    const touched = topo.harbours.flatMap((h) => [topo.edges[h.edge]!.a, topo.edges[h.edge]!.b]);
    assert.equal(new Set(touched).size, touched.length, 'harbours never share a corner');
    assert.ok(topo.harbours.every((h) => topo.edges[h.edge]!.tiles.length === 1), 'harbours are on the coast');
  });

  test(`${id}: 300 seeded boards follow the layout rules`, () => {
    const topo = topologyOf(id);
    const robberSpots = new Set<string>();
    for (let i = 0; i < 300; i++) {
      const b = layBoard(id, `s${i}`);
      assert.deepEqual(b, layBoard(id, `s${i}`), 'the same seed gives the same board');
      assert.deepEqual(b.tokens.filter(Boolean).sort((x, y) => x - y), getMap(id).tokens.slice().sort((x, y) => x - y));
      b.terrain.forEach((t, n) => assert.equal(t === 'desert', b.tokens[n] === 0));
      assert.equal(b.terrain[b.robber], 'desert');
      for (const t of topo.tiles) if ([6, 8].includes(b.tokens[t.id]!)) assert.ok(t.near.every((n) => ![6, 8].includes(b.tokens[n]!)));
      const deserts = b.terrain.flatMap((t, n) => (t === 'desert' ? [n] : []));
      robberSpots.add(`${deserts.indexOf(b.robber)}`);
    }
    assert.equal(robberSpots.size, getMap(id).terrain.desert, 'every desert can hold the Robber');
  });
}

test('token counts per number', () => {
  const count = (id: string) => [2, 3, 4, 5, 6, 8, 9, 10, 11, 12].map((n) => getMap(id).tokens.filter((t) => t === n).length);
  assert.deepEqual(count('island'), [1, 2, 2, 2, 2, 2, 2, 2, 2, 1]);
  assert.deepEqual(count('great-island'), [2, 3, 3, 3, 3, 3, 3, 3, 3, 2]);
});

test('the map follows the player count', () => {
  assert.deepEqual([3, 4, 5, 6].map((n) => mapForPlayers(n).id), ['island', 'island', 'great-island', 'great-island']);
  assert.throws(() => mapForPlayers(2));
  assert.throws(() => mapForPlayers(7));
});

test('the schema and map checks reject broken maps', () => {
  const good = structuredClone(getMap('island')) as any;
  const broken: [string, (m: any) => void, RegExp][] = [
    ['missing bank', (m) => delete m.bank, /bank is missing/],
    ['unknown field', (m) => (m.extra = 1), /extra is not allowed/],
    ['token 7', (m) => (m.tokens[0] = 7), /must be one of/],
    ['no desert', (m) => { m.terrain.desert = 0; }, /at least 1/],
    ['duplicate tile', (m) => (m.tiles[1] = m.tiles[0]), /share a position/],
    ['too few tokens', (m) => m.tokens.pop(), /one token per tile/],
    ['inland harbour', (m) => (m.harbours[0] = { q: 0, r: 0, side: 0, trade: 'ore' }), /not on the coast/],
    ['crowded harbours', (m) => m.harbours.push({ ...m.harbours[0] }), /shares a corner/],
  ];
  assert.deepEqual(mapErrors(good), []);
  for (const [name, spoil, want] of broken) {
    const m = structuredClone(good);
    spoil(m);
    assert.match(mapErrors(m).join('; '), want, name);
  }
});

test('a new map plays without engine changes', () => {
  registerMap({
    id: 'test-islet', name: 'Islet', players: { min: 3, max: 3 }, deck: 'standard', bank: 19,
    tiles: [[0, 0], [1, 0], [0, 1], [-1, 1], [-1, 0], [0, -1], [1, -1]],
    terrain: { forest: 2, hills: 1, meadow: 1, fields: 1, mountains: 1, desert: 1 }, tokens: [6, 5, 9, 4, 10, 3],
    harbours: [{ q: 1, r: 0, side: 1, trade: 'general' }],
  });
  assert.equal(createGame({ seats: 3, seed: 'x', rng: seededRng('x'), mapId: 'test-islet' }).state.pub.terrain.length, 7);
  assert.equal(allMaps().length, 3);
});
