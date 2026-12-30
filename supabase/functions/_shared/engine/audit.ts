import { CONFIG } from './config.ts';
import { getMap } from './map.ts';
import { piecesLeft, spanLength, visiblePoints } from './rules.ts';
import { topologyOf } from './topology.ts';
import type { GameState } from './types.ts';
import { RESOURCES, TIDE_KINDS, handSize } from './types.ts';

/** Every way a state could be corrupt. An empty list means it is sound. */
export function auditState({ pub, priv, deck }: GameState): string[] {
  const bad: string[] = [];
  const map = getMap(pub.mapId);
  const topo = topologyOf(pub.mapId);
  const check = (ok: boolean, msg: string) => { if (!ok) bad.push(msg); };

  for (const r of RESOURCES) {
    const total = pub.bank[r] + priv.reduce((n, p) => n + p.hand[r], 0);
    check(total === map.bank, `${r}: ${total} cards exist instead of ${map.bank}`);
    check(pub.bank[r] >= 0 && priv.every((p) => p.hand[r] >= 0), `${r} went negative`);
  }
  for (const k of TIDE_KINDS) {
    const total = deck.filter((x) => x === k).length + pub.spent[k] + priv.reduce((n, p) => n + p.tides.filter((t) => t.kind === k).length, 0);
    check(total === CONFIG.tide.decks[map.deck][k], `${k}: ${total} Mystery cards exist`);
  }
  check(pub.deckCount === deck.length, 'deckCount is wrong');
  priv.forEach((p, i) => {
    const q = pub.players[i]!;
    check(q.cards === handSize(p.hand), `seat ${i}: public card count is wrong`);
    check(q.tides === p.tides.length, `seat ${i}: public Mystery count is wrong`);
    check(q.span === spanLength(pub, i), `seat ${i}: span is stale`);
    check(q.points === visiblePoints(pub, i), `seat ${i}: points are stale`);
    for (const piece of ['road', 'settlement', 'city'] as const) check(piecesLeft(pub, i, piece) >= 0, `seat ${i}: too many ${piece} pieces`);
  });
  pub.buildings.forEach((b, c) => {
    if (b) check(topo.corners[c]!.near.every((n) => !pub.buildings[n]), `corner ${c} is next to another building`);
  });
  pub.roads.forEach((p, e) => {
    if (p === -1) return;
    const { a, b } = topo.edges[e]!;
    const linked = [a, b].some((c) => pub.buildings[c]?.p === p || topo.corners[c]!.edges.some((x) => x !== e && pub.roads[x] === p));
    check(linked, `road ${e} is not connected`);
  });
  const lens = pub.players.map((p) => p.span);
  if (pub.spanHolder !== null) {
    check(lens[pub.spanHolder]! >= CONFIG.titles.spanMin && lens[pub.spanHolder] === Math.max(...lens), 'Longest Span is held wrongly');
  }
  if (pub.keeper !== null) {
    const w = pub.players.map((p) => p.watch);
    check(w[pub.keeper]! >= CONFIG.titles.keeperMin && w[pub.keeper] === Math.max(...w), 'Keeper of the Watch is held wrongly');
  }
  check(pub.robber >= 0 && pub.robber < topo.tiles.length, 'the Robber is off the island');
  const hot = (n: number) => n === 6 || n === 8;
  check(!topo.tiles.some((t) => hot(pub.tokens[t.id]!) && t.near.some((n) => hot(pub.tokens[n]!))), 'a 6 or 8 touches another');
  return bad;
}
