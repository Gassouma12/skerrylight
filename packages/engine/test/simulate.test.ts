import assert from 'node:assert/strict';
import test from 'node:test';
import { REFEREE, applyAction, auditState, botAction, createGame, pendingSeats, seededRng, totalPoints, CONFIG } from '../src/index.ts';

const GAMES = Number(process.env.SIM_GAMES ?? 500);
const MAX_ACTIONS = 20_000;

function play(seats: number, seed: string) {
  const rng = seededRng(seed);
  let { state } = createGame({ seats, seed, rng });
  let actions = 0;
  while (state.pub.phase.k !== 'over') {
    assert.ok(++actions < MAX_ACTIONS, `${seed} did not end`);
    // Pick any seat the game waits for, so simultaneous steps happen in varied order.
    const waiting = pendingSeats(state.pub).filter((s) => botAction(state.pub, state.priv[s]!, s));
    const seat = waiting[rng.int(waiting.length)]!;
    // Now and then a building window runs out of time.
    const timeout = state.pub.phase.k === 'window' && rng.int(5) === 0;
    const act = timeout ? { seat: REFEREE, action: { t: 'closeWindow' as const } }
      : { seat, action: botAction(state.pub, state.priv[seat]!, seat)! };
    state = applyAction(state, act, rng).state;
    assert.deepEqual(auditState(state), [], `${seed} after action ${actions}: ${JSON.stringify(act)}`);
  }
  const w = state.pub.phase.winner;
  assert.equal(w, state.pub.current, 'the winner must be the player whose turn it is');
  assert.ok(totalPoints(state.pub, state.priv[w]!, w) >= CONFIG.targetPoints);
  return { actions, turns: state.pub.turn };
}

for (const [name, sizes] of [['The Island', [3, 4]], ['The Great Island', [5, 6]]] as const) {
  test(`${GAMES} bot games on ${name} stay legal and end`, () => {
    const turns: number[] = [];
    for (let i = 0; i < GAMES; i++) turns.push(play(sizes[i % 2]!, `${name}-${i}`).turns);
    turns.sort((a, b) => a - b);
    console.log(`  ${name}: median ${turns[GAMES >> 1]} turns, longest ${turns.at(-1)}`);
  });
}
