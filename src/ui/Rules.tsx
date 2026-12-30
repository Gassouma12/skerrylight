import { CONFIG, RESOURCES, TERRAINS, YIELDS, allMaps, resourceName } from '@engine';
import { TIDE_TEXT } from '../game/words.ts';
import { TIDE_GLYPH } from '../art/glyphs.ts';
import { GlyphIcon, ResIcon } from './bits.tsx';

const LAND = { forest: 'Pine forest', hills: 'Clay hills', meadow: 'Meadow', fields: 'Grain fields', mountains: 'Mountains', desert: 'Desert' } as const;
const C = CONFIG;

export function Rules() {
  const price = (k: keyof typeof C.costs) => <span className="cardlist">{RESOURCES.filter((r) => C.costs[k][r]).map((r) => <span key={r}><b>{C.costs[k][r]}</b><ResIcon r={r} /></span>)}</span>;
  return (
    <article className="rules">
      <p className="lead">You have landed on an unclaimed northern island. Lay roads, raise settlements and grow them into cities. The first player to reach <b>{C.targetPoints} points on their own turn</b> wins.</p>
      <h3>The land pays</h3>
      <p>Every tile except the desert carries a number. When the two dice add up to it, each Settlement on its corners collects {C.yield.settlement} card and each City collects {C.yield.city}. The dots under a number show how often it comes up.</p>
      <ul className="lands">{TERRAINS.map((t) => { const r = YIELDS[t]; return <li key={t}>{r ? <ResIcon r={r} /> : <span className="res" />}<b>{LAND[t]}</b> {r ? resourceName(r) : 'nothing'}</li>; })}</ul>
      <p>If the bank can't pay everybody who is owed a resource, nobody gets that resource. If only one player is owed, they take what is left.</p>
      <h3>What things cost</h3>
      <table><tbody>
        <tr><th>Road</th><td>{price('road')}</td><td>No points, but it opens the way. You have {C.pieces.road}.</td></tr>
        <tr><th>Settlement</th><td>{price('settlement')}</td><td>{C.points.settlement} point. You have {C.pieces.settlement}.</td></tr>
        <tr><th>City</th><td>{price('city')}</td><td>{C.points.city} points. Replaces one of your Settlements. You have {C.pieces.city}.</td></tr>
        <tr><th>Mystery card</th><td>{price('tide')}</td><td>A surprise from the deck.</td></tr>
      </tbody></table>
      <h3>Setting up</h3>
      <p>Going round the table and then back again, everyone places a Settlement with one Road beside it, twice. Your second Settlement pays one card for each land tile it touches.</p>
      <h3>Your turn</h3>
      <ol><li>Roll the dice. Everyone may collect.</li><li>Trade and build, in any order and as often as you can afford.</li><li>End your turn.</li></ol>
      <p>Roads grow from your own network and stop at a rival's building. Settlements need one of your Roads and must be at least two edges away from every other building.</p>
      <h3>The Robber</h3>
      <p>On a {C.robberRoll}, anyone holding more than {C.handLimit} cards gives half back to the bank, rounded down. Then the roller moves the Robber to another tile and takes one random card from a player with a building there. While he stays, that tile pays nobody.</p>
      <h3>Trading</h3>
      <p>On your turn you can make an open offer. The others accept, decline or suggest something else, and you choose who to deal with. The bank swaps {C.trade.bank} cards of one kind for 1 of another. A building on a general harbour improves that to {C.trade.general}, and a harbour showing a resource gives {C.trade.matching} for that resource.</p>
      <h3>Mystery cards</h3>
      <p>Play one per turn, even before rolling, but never on the turn you bought it.</p>
      <ul className="tides">{(Object.keys(TIDE_TEXT) as (keyof typeof TIDE_TEXT)[]).map((k) => <li key={k}><GlyphIcon g={TIDE_GLYPH[k]} /><div><b>{TIDE_TEXT[k].name}</b> <small>{C.tide.decks.standard[k]} cards, {C.tide.decks.large[k]} on the larger island</small><br />{TIDE_TEXT[k].does}</div></li>)}</ul>
      <h3>Titles</h3>
      <p><b>Longest Span</b> goes to the longest unbroken run of at least {C.titles.spanMin} Roads, and <b>Keeper of the Watch</b> to whoever has played the most Knight cards, at least {C.titles.keeperMin}. Each is worth {C.points.title} points. Matching the holder is not enough; you have to beat them. If a rival's Settlement cuts the holder's run and others tie for longest, nobody holds the title.</p>
      <h3>Five or six players</h3>
      <p>You play on {allMaps().find((m) => m.players.max >= 5)?.name ?? 'the larger island'}. After each turn the others get {C.buildWindow.seconds} seconds to build or buy cards, without trading. Plans stay secret until time is up and are then carried out in seat order. If someone ahead of you takes your spot, you keep your cards.</p>
    </article>
  );
}
