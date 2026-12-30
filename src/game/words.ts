import { RESOURCES, resourceName } from '@engine';
import type { GameEvent, Hand, TideKind } from '@engine';

/** The kinds keep their original keys (watch, spring, salvage, toll, cove) in the rules and in saved games; players only see these names. */
export const TIDE_TEXT: Record<TideKind, { name: string; does: string }> = {
  watch: { name: 'Knight', does: 'Move the Robber and take a random card from a player there. Nobody discards.' },
  spring: { name: 'Road Building', does: 'Lay 2 Roads for free.' },
  salvage: { name: 'Year of Plenty', does: 'Take any 2 resources from the bank.' },
  toll: { name: 'Monopoly', does: 'Name a resource. Every opponent hands you all of it they hold.' },
  cove: { name: 'Victory Point', does: 'Worth 1 point. Stays secret until the game ends.' },
};
export const cards = (h: Hand): string => {
  const parts = RESOURCES.filter((r) => h[r]).map((r) => `${h[r]} ${resourceName(r)}`);
  return parts.length > 1 ? `${parts.slice(0, -1).join(', ')} and ${parts.at(-1)}` : parts[0] ?? 'nothing';
};
const PIECE = { road: 'a Road', settlement: 'a Settlement', city: 'a City' } as const;

/** One log line, or null for events that speak for themselves. */
export function describe(ev: GameEvent, name: (seat: number) => string): string | null {
  switch (ev.e) {
    case 'start': return `${name(ev.first)} places first.`;
    case 'built': return `${name(ev.p)} built ${PIECE[ev.what]}.`;
    case 'startGoods': { const h = tally(ev.gains); return `${name(ev.p)} starts with ${cards(h)}.`; }
    case 'roll': return `${name(ev.p)} rolled ${ev.dice[0] + ev.dice[1]}.`;
    case 'produce': {
      const seats = [...new Set(ev.gains.map((g) => g.p))];
      const lines = seats.map((p) => `${name(p)}: ${cards(tally(ev.gains.filter((g) => g.p === p)))}.`);
      if (ev.short.length) lines.push(`The bank ran short of ${ev.short.map(resourceName).join(' and ')}.`);
      return lines.join(' ') || 'Nobody collects anything.';
    }
    case 'discard': return `${name(ev.p)} discarded ${cards(ev.cards)}.`;
    case 'robber': return `${name(ev.p)} moved the Robber.`;
    case 'steal': return `${name(ev.p)} took ${ev.res ? `1 ${resourceName(ev.res)}` : 'a card'} from ${name(ev.from)}.`;
    case 'tideBought': return ev.kind ? `${name(ev.p)} drew ${TIDE_TEXT[ev.kind].name}.` : `${name(ev.p)} bought a Mystery card.`;
    case 'tidePlayed': return `${name(ev.p)} played ${TIDE_TEXT[ev.kind].name}.`;
    case 'salvage': return `${name(ev.p)} took ${cards(ev.take)} from the bank.`;
    case 'toll': { const n = ev.taken.reduce((a, t) => a + t.n, 0); return `${name(ev.p)} collected ${n} ${resourceName(ev.res)} from the others.`; }
    case 'bankTrade': return `${name(ev.p)} traded ${ev.n} ${resourceName(ev.give)} for 1 ${resourceName(ev.get)} with the bank.`;
    case 'offer': return `${name(ev.p)} offers ${cards(ev.give)} for ${cards(ev.want)}.`;
    case 'traded': return `${name(ev.p)} gave ${name(ev.q)} ${cards(ev.give)} for ${cards(ev.want)}.`;
    case 'title': {
      const what = ev.which === 'span' ? 'Longest Span' : 'Keeper of the Watch';
      return ev.p === null ? `Nobody holds ${what} now.` : `${name(ev.p)} ${ev.from === null ? 'claims' : 'takes over'} ${what}.`;
    }
    case 'window': return 'The other players may build.';
    case 'ordersMissed': return ev.n ? 'Someone built first, so part of your plan no longer fitted. Those cards stay in your hand.' : null;
    case 'over': return `${name(ev.p)} wins with ${ev.points} points.`;
    default: return null;
  }
}
export function tally(gains: { res: keyof Hand; n: number }[]): Hand {
  const h: Hand = { lumber: 0, brick: 0, wool: 0, grain: 0, ore: 0 };
  for (const g of gains) h[g.res] += g.n;
  return h;
}
