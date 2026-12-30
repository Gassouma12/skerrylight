import { useEffect, useLayoutEffect, useState } from 'react';
import { topologyOf } from '@engine';
import type { GameState } from '@engine';
import type { Script } from '../game/local.ts';
import type { TableState } from '../game/table.ts';

/** A roll that is sure to pay the learner. */
export const lessonScript = (): Script => ({
  first: 0,
  gift: ['lumber', 'brick'],
  dice: [(s: GameState) => {
    const topo = topologyOf(s.pub.mapId);
    const mine = s.pub.buildings.flatMap((b, c) => (b?.p === 0 ? topo.corners[c]!.tiles : [])).filter((t) => t !== s.pub.robber).map((t) => s.pub.tokens[t]!).filter(Boolean);
    return mine[0] ?? 8;
  }],
});

interface Lesson { title: string; text: string; done?: (s: TableState) => boolean }
const roads = (s: TableState) => s.pub.roads.filter((p) => p === 0).length;
const homes = (s: TableState) => s.pub.buildings.filter((b) => b?.p === 0).length;
const LESSONS: Lesson[] = [
  { title: 'Welcome ashore', text: 'You need 10 points. A Settlement is worth 1 and a City 2. This lesson plays the first round with you.' },
  { title: 'Find a good corner', text: 'Settlements stand where tiles meet, and collect from each of them. More dots under a number mean it is rolled more often. Pick a lit corner with plenty of dots and different kinds of land.', done: (s) => homes(s) >= 1 },
  { title: 'Lay a Road', text: 'A Road goes beside your Settlement and points to where you will build next.', done: (s) => roads(s) >= 1 },
  { title: 'Your second start', text: 'The others place theirs, then the order runs backwards. Your second Settlement pays one card from every tile it touches.', done: (s) => homes(s) >= 2 },
  { title: 'And its Road', text: 'Place the Road that goes with it.', done: (s) => roads(s) >= 2 },
  { title: 'Roll', text: 'Your turn starts with the dice. Every tile showing the total pays its neighbours, on anybody\'s turn.', done: (s) => s.pub.turn >= 1 && s.pub.phase.k === 'main' },
  { title: 'Build a Road', text: 'The tile paid you, and we slipped you 1 Lumber and 1 Brick, the price of a Road. Press Road, then choose a lit edge.', done: (s) => roads(s) >= 3 },
  { title: 'Trade', text: 'Short of something? Press Trade to make an offer to the table, or swap 4 matching cards with the bank. Harbours give better rates. Buttons you can\'t use yet tell you why when you press them.' },
  { title: 'End your turn', text: 'When you are done, press End turn. If a 7 comes up, the Robber blocks a tile and big hands lose half their cards.', done: (s) => s.pub.turn >= 2 },
  { title: 'You know the ropes', text: 'Grow Settlements into Cities, collect Mystery cards and claim the titles. Finish this game against the bots, or leave through the menu and invite your friends.' },
];

export function Coach({ s, onLayout }: { s: TableState; onLayout: () => void }) {
  const [at, setAt] = useState(0);
  const [open, setOpen] = useState(true);
  const lesson = LESSONS[at];
  useEffect(() => { if (lesson?.done?.(s)) setAt((n) => n + 1); }, [s, lesson]);
  useLayoutEffect(onLayout, [at, open, onLayout]);
  if (!lesson || !open || s.pub.phase.k === 'over') return null;
  const last = at === LESSONS.length - 1;
  return (
    <div className="coach" role="note" aria-live="polite">
      <small>{at + 1} of {LESSONS.length}</small>
      <b>{lesson.title}</b><p>{lesson.text}</p>
      <div className="row">{!lesson.done && <button type="button" className="primary small" onClick={() => (last ? setOpen(false) : setAt(at + 1))}>{last ? 'Play on' : 'Next'}</button>}{!last && <button type="button" className="plain small" onClick={() => setOpen(false)}>Skip lesson</button>}</div>
    </div>
  );
}
