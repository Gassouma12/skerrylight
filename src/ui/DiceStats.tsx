import { CONFIG } from '@engine';
import { Sym } from './bits.tsx';

const LOW = CONFIG.dice.count, HIGH = CONFIG.dice.count * CONFIG.dice.sides;
const TOTALS = Array.from({ length: HIGH - LOW + 1 }, (_, i) => LOW + i);
/** Chance of a total with two dice. */
const chance = (n: number) => (CONFIG.dice.sides - Math.abs(CONFIG.robberRoll - n)) / CONFIG.dice.sides ** 2;

/** How often each number has come up, next to what two fair dice would give. */
export function DiceStats({ rolls, last, onClose }: { rolls: number[] | undefined; last: number | null; onClose: () => void }) {
  const count = (n: number) => rolls?.[n] ?? 0, total = TOTALS.reduce((sum, n) => sum + count(n), 0);
  const top = Math.max(1, ...TOTALS.map(count), total * chance(CONFIG.robberRoll));
  return (
    <section className="dicestats" aria-label="Dice statistics">
      <header><b>Dice so far</b><small>{total} {total === 1 ? 'roll' : 'rolls'}</small><button type="button" className="icon" aria-label="Hide dice statistics" onClick={onClose}><Sym n="close" /></button></header>
      {rolls ? <ol>{TOTALS.map((n) => (
        <li key={n} className={`${n === CONFIG.robberRoll ? 'seven' : ''} ${n === last ? 'last' : ''}`} aria-label={`${n}: ${count(n)} ${count(n) === 1 ? 'time' : 'times'}`}>
          <b>{count(n)}</b><span className="col"><i style={{ height: `${(count(n) / top) * 100}%` }} />{total > 0 && <em style={{ bottom: `${((total * chance(n)) / top) * 100}%` }} />}</span><span className="num">{n}</span>
        </li>))}</ol> : <p>This game began before rolls were counted. The next one will show them.</p>}
      {rolls && <p><em /> what fair dice would give on average</p>}
    </section>
  );
}
