import { useState } from 'react';
import { RESOURCES, bankRate, covers, emptyHand, handSize, resourceName } from '@engine';
import type { Hand, Resource } from '@engine';
import type { Table, TableState } from '../game/table.ts';
import { Act, CardList, Dialog, Emblem, Picker, ResIcon } from './bits.tsx';

const LOTS: Hand = { lumber: 9, brick: 9, wool: 9, grain: 9, ore: 9 };

export function TradeDialog({ table, s, start, onClose }: { table: Table; s: TableState; start?: { give: Hand; want: Hand } | undefined; onClose: () => void }) {
  const me = table.seat, { pub } = s, hand = s.priv!.hand, active = pub.current === me;
  const [tab, setTab] = useState<'players' | 'bank'>('players');
  const [give, setGive] = useState<Hand>(() => { const g = start?.give ?? emptyHand(); return { ...g }; });
  const [want, setWant] = useState<Hand>(() => start?.want ?? emptyHand());
  const [bankGive, setBankGive] = useState<Resource | null>(null);
  const [bankGet, setBankGet] = useState<Resource | null>(null);
  const rate = bankGive ? bankRate(pub, me, bankGive) : 0;
  const clash = RESOURCES.some((r) => give[r] && want[r]);
  const why = !handSize(give) ? 'Choose what you give.' : !handSize(want) ? 'Choose what you want back.' : clash ? "The same resource can't be on both sides." : !covers(hand, give) ? "You don't hold those cards." : null;
  const whyBank = !bankGive ? 'Choose what you give.' : hand[bankGive] < rate ? `You need ${rate} ${resourceName(bankGive)}.` : !bankGet ? 'Choose what you want back.' : pub.bank[bankGet] === 0 ? `The bank has no ${resourceName(bankGet)} left.` : null;
  return (
    <Dialog side title={active ? 'Trade' : `Suggest a trade to ${table.name(pub.current)}`} onClose={onClose} foot={tab === 'players' || !active ? <>
      {(handSize(give) > 0 || handSize(want) > 0) && <div className="deal"><span>{handSize(give) ? <CardList h={give} /> : 'nothing yet'}</span><b>for</b><span>{handSize(want) ? <CardList h={want} /> : 'nothing yet'}</span></div>}
      <Act className="primary" why={why} onClick={() => { void table.act({ t: active ? 'offer' : 'counter', give, want }).then((ok) => ok && onClose()); }}>{active ? 'Offer to everyone' : 'Send counter-offer'}</Act>
    </> : <Act className="primary" why={whyBank} onClick={() => { void table.act({ t: 'bankTrade', give: bankGive!, get: bankGet! }); }}>{bankGive && bankGet ? `Trade ${rate} ${resourceName(bankGive)} for 1 ${resourceName(bankGet)}` : 'Trade'}</Act>}>
      {active && <div className="tabs" role="tablist">
        <button type="button" role="tab" aria-selected={tab === 'players'} onClick={() => setTab('players')}>With players</button>
        <button type="button" role="tab" aria-selected={tab === 'bank'} onClick={() => setTab('bank')}>With the bank</button>
      </div>}
      {tab === 'players' || !active ? <>
        <h3>You give</h3><Picker value={give} max={hand} onChange={setGive} />
        <h3>You want</h3><Picker value={want} max={LOTS} onChange={setWant} />
      </> : <>
        <h3>You give</h3>
        <div className="choices">{RESOURCES.map((r) => <button key={r} type="button" aria-pressed={bankGive === r} disabled={hand[r] === 0} onClick={() => { setBankGive(r); if (bankGet === r) setBankGet(null); }}><ResIcon r={r} /><b>{bankRate(pub, me, r)}</b><small>you hold {hand[r]}</small></button>)}</div>
        <h3>You get</h3>
        <div className="choices">{RESOURCES.map((r) => <button key={r} type="button" aria-pressed={bankGet === r} disabled={r === bankGive || pub.bank[r] === 0} onClick={() => setBankGet(r)}><ResIcon r={r} /><b>1</b><small>bank has {pub.bank[r]}</small></button>)}</div>
      </>}
    </Dialog>
  );
}

/** Open offers, shown to everyone at the table. */
export function Offers({ table, s, onCounter }: { table: Table; s: TableState; onCounter: (give: Hand, want: Hand) => void }) {
  const me = table.seat, { pub } = s, active = pub.current === me;
  if (!pub.offers.length || pub.phase.k !== 'main') return null;
  return (
    <div className="offers" aria-live="polite">
      {pub.offers.map((o) => {
        const mine = o.from === me, counter = o.from !== pub.current, reply = me >= 0 ? o.replies[me] : null;
        const can = !!s.priv && covers(s.priv.hand, o.want);
        return (
          <div key={o.id} className="offer">
            <div className="offer-line"><Emblem colour={s.meta.seats[o.from]!.colour} size={24} /><span>{mine ? 'You give' : `${table.name(o.from)} gives`}</span><CardList h={o.give} /><span>for</span><CardList h={o.want} /></div>
            {!counter && <div className="replies">{o.replies.map((r, i) => r && (
              mine && r === 'yes'
                ? <button key={i} type="button" className="primary small" onClick={() => void table.act({ t: 'seal', id: o.id, with: i })}>Trade with {table.name(i)}</button>
                : <span key={i} className={`reply said-${r}`}><Emblem colour={s.meta.seats[i]!.colour} size={18} />{r === 'waiting' ? 'thinking' : r === 'yes' ? 'accepts' : 'declines'}</span>
            ))}</div>}
            <div className="offer-actions">
              {mine && <button type="button" className="plain small" onClick={() => void table.act({ t: 'withdraw', id: o.id })}>Withdraw</button>}
              {!mine && counter && active && <>
                <Act className="primary small" why={can ? null : "You don't hold what they want."} onClick={() => void table.act({ t: 'seal', id: o.id, with: o.from })}>Accept</Act>
                <button type="button" className="plain small" onClick={() => void table.act({ t: 'withdraw', id: o.id })}>Decline</button>
              </>}
              {!mine && !counter && me >= 0 && <>
                {reply !== 'yes' && <Act className="primary small" why={can ? null : "You don't hold what they want."} onClick={() => void table.act({ t: 'reply', id: o.id, yes: true })}>Accept</Act>}
                {reply !== 'no' && <button type="button" className="plain small" onClick={() => void table.act({ t: 'reply', id: o.id, yes: false })}>Decline</button>}
                <button type="button" className="plain small" onClick={() => onCounter(o.want, o.give)}>Counter</button>
              </>}
            </div>
          </div>
        );
      })}
    </div>
  );
}
