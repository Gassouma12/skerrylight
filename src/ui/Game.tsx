import { useCallback, useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react';
import type { CSSProperties } from 'react';
import { CONFIG, RESOURCES, botAction, coveCount, discardCount, emptyHand, handSize, resourceName, whyNotBuild, whyNotPlay } from '@engine';
import type { Hand, Resource, TideKind } from '@engine';
import { tideUrl } from '../art/assets.ts';
import { COLOURS, RESOURCE_TINT, TIDE_GLYPH } from '../art/glyphs.ts';
import { BoardView } from '../board/board.ts';
import type { Session } from '../game/session.ts';
import { Table } from '../game/table.ts';
import type { TableState } from '../game/table.ts';
import { TIDE_TEXT } from '../game/words.ts';
import { Act, Dialog, Emblem, GlyphIcon, Picker, ResIcon, ResourcePic, Sym } from './bits.tsx';
import { Rules } from './Rules.tsx';
import { MuteButton, SoundControls } from './Settings.tsx';
import { Offers, TradeDialog } from './Trade.tsx';
import { Coach } from './Coach.tsx';
import { DiceStats } from './DiceStats.tsx';
import { load, save } from './prefs.ts';

export const EMOTES: Record<string, string> = { hail: 'Ahoy!', nice: 'Well played', ouch: 'Ouch!', hurry: 'Your move', deal: 'Deal?', thanks: 'Thanks' };

export function Game({ session, onExit, coach }: { session: Session; onExit: (to: 'lobby' | 'home', why?: string) => void; coach?: boolean }) {
  const host = useRef<HTMLDivElement>(null);
  const [table, setTable] = useState<Table | null>(null);
  const [share, setShare] = useState(0);
  const [failed, setFailed] = useState<string | null>(null);
  const exit = useRef(onExit);
  exit.current = onExit;
  useEffect(() => {
    let dead = false;
    const t = new Table(session);
    t.onExit = (to, why) => exit.current(to, why);
    BoardView.create(host.current!, session.start.pub, session.meta.seats.map((s) => s.colour), (n) => !dead && setShare(n)).then((b) => {
      if (dead) { b.destroy(); return; }
      t.attach(b);
      setTable(t);
      // For end-to-end tests. It exposes nothing this browser does not already hold.
      if (location.search.includes('debug')) Object.assign(window, { skerry: t, botFor: botAction });
    }, (err: unknown) => !dead && setFailed(String(err instanceof Error ? err.message : err)));
    const key = (e: KeyboardEvent) => t.key(e);
    addEventListener('keydown', key);
    return () => { dead = true; removeEventListener('keydown', key); t.destroy(); setTable(null); };
  }, [session]);
  return (
    <div className="game">
      <div className="board" ref={host} />
      {!table && <Loading share={share} failed={failed} />}
      {table && <Hud table={table} coach={!!coach} />}
    </div>
  );
}

function Loading({ share, failed }: { share: number; failed: string | null }) {
  const say = share < 0.3 ? 'Raising the island' : share < 0.7 ? 'Planting pines and penning sheep' : 'Lighting the lamps';
  return (
    <div className="loading" role="status">
      <h1 className="wordmark">Skerrylight</h1>
      {failed ? <><p>The board could not be drawn. This game needs WebGL, which this browser may have switched off.</p><p><small>{failed}</small></p><a className="primary" href="#/" onClick={() => location.reload()}>Back to start</a></>
        : <><div className="bar" role="progressbar" aria-valuenow={Math.round(share * 100)} aria-valuemin={0} aria-valuemax={100}><i style={{ width: `${share * 100}%` }} /></div><p>{say}</p></>}
    </div>
  );
}

/** What this player should do now, in one line. */
function prompt(t: Table, s: TableState): { now: string; hint?: string; mine: boolean } {
  const { pub } = s, me = t.seat, ph = pub.phase, who = t.name(pub.current), mine = pub.current === me;
  if (ph.k === 'over') return { now: `${t.name(ph.winner)} ${t.name(ph.winner) === 'You' ? 'win' : 'wins'}`, mine: false };
  if (ph.k === 'discard') {
    if (me >= 0 && ph.owed[me]) return { now: `Discard ${ph.owed[me]} cards`, mine: true };
    return { now: `Waiting for ${ph.owed.flatMap((n, i) => (n ? [t.name(i)] : [])).join(' and ')} to discard`, mine: false };
  }
  if (ph.k === 'window') {
    if (me >= 0 && !ph.done[me]) return { now: s.tool ? place(s.tool) : 'Build or buy before the next turn', hint: 'No trading now. Your plans stay secret until time is up.', mine: true };
    return { now: 'Others are building', mine: false };
  }
  if (!mine) {
    const doing = { setup: 'is settling in', preroll: 'is about to roll', robber: 'is moving the Robber', freeRoads: 'is laying Roads', main: 'is trading and building' }[ph.k];
    return { now: who === 'You' ? '' : `${who} ${doing}`, mine: false };
  }
  switch (ph.k) {
    case 'setup': return ph.need === 'settlement'
      ? { now: ph.step < pub.seats ? 'Place your first Settlement' : 'Place your second Settlement', hint: ph.step < pub.seats ? 'More dots under a number mean it comes up more often.' : 'This one pays a card from each tile it touches.', mine }
      : { now: 'Place a Road beside it', mine };
    case 'preroll': return { now: 'Roll the dice', hint: 'You may play a Mystery card first.', mine };
    case 'robber': return s.victims ? { now: 'Choose who to take a card from', mine } : { now: 'Move the Robber', hint: 'Choose a tile to block.', mine };
    case 'freeRoads': return { now: ph.left > 1 ? `Lay ${ph.left} free Roads` : 'Lay a free Road', mine };
    default: return s.tool ? { now: place(s.tool), hint: 'Choose a lit spot, or press the button again to cancel.', mine } : { now: 'Trade, build or end your turn', mine };
  }
}
const place = (t: string) => (t === 'city' ? 'Choose a Settlement to upgrade' : t === 'road' ? 'Choose an edge for your Road' : 'Choose a corner for your Settlement');

function Hud({ table, coach }: { table: Table; coach: boolean }) {
  const s = useSyncExternalStore(table.subscribe, table.snapshot);
  const [panel, setPanel] = useState<null | 'menu' | 'rules' | 'log' | 'trade' | 'emote'>(null);
  const [draft, setDraft] = useState<{ give: Hand; want: Hand } | undefined>();
  const [card, setCard] = useState<TideKind | null>(null);
  const [hideEnd, setHideEnd] = useState(false);
  const [stats, setStats] = useState(() => load('dicestats', false));
  const toggleStats = () => setStats((v) => { save('dicestats', !v); return !v; });
  const { pub, priv, meta } = s, me = table.seat, ph = pub.phase;
  const plan = table.planned();
  const top = useRef<HTMLElement>(null), aside = useRef<HTMLElement>(null), dock = useRef<HTMLElement>(null);

  const measure = useCallback(() => {
    const W = innerWidth, H = innerHeight, d = dock.current?.getBoundingClientRect(), a = aside.current?.getBoundingClientRect(), t = top.current?.getBoundingClientRect();
    if (!d || !a || !t) return;
    const i = { top: t.bottom, right: 0, bottom: 0, left: 0 };
    if (d.height > H * 0.8) i.right = W - d.left; else i.bottom = H - d.top;
    if (a.width > W * 0.6) i.top = a.bottom; else if (a.left < W / 2) i.left = a.right; else i.right = Math.max(i.right, W - a.left);
    // On a narrow screen the lesson card sits above the dock and must not hide lit corners.
    const c = document.querySelector('.coach')?.getBoundingClientRect();
    if (c && c.width > W * 0.8) i.bottom = H - c.top;
    table.board?.setInsets(i);
  }, [table]);
  useLayoutEffect(() => {
    measure();
    const ro = new ResizeObserver(measure);
    for (const r of [top, aside, dock]) if (r.current) ro.observe(r.current);
    addEventListener('resize', measure);
    return () => { ro.disconnect(); removeEventListener('resize', measure); };
  }, [measure]);
  useEffect(() => { if (panel === 'trade' && (ph.k !== 'main' || !priv)) setPanel(null); }, [ph.k, panel, priv]);
  useEffect(() => { if (ph.k !== 'over') setHideEnd(false); }, [ph.k]);

  const p = prompt(table, s);
  const inWindow = ph.k === 'window' && me >= 0 && !ph.done[me];
  const waiting = s.busy || s.sending;
  const why = (t: 'road' | 'settlement' | 'city' | 'buyTide') => (!plan.priv ? 'Pass the device first.' : whyNotBuild(plan.pub, plan.priv, me, t)) ?? null;
  const build = (t: 'road' | 'settlement' | 'city', label: string) => (
    <Act className={`build ${s.tool === t ? 'on' : ''}`} label={`${label}, costs ${RESOURCES.filter((r) => CONFIG.costs[t][r]).map((r) => `${CONFIG.costs[t][r]} ${resourceName(r)}`).join(', ')}`} why={s.tool === t ? null : why(t)} onClick={() => table.choose(t)}>
      <PieceIcon t={t} colour={meta.seats[me]?.colour ?? 0} /><span className="build-name">{label}</span><Cost h={CONFIG.costs[t]} hand={plan.priv?.hand} />
    </Act>
  );
  return (
    <>
      <header className="topbar" ref={top}>
        <button type="button" className="icon" aria-label="Menu" onClick={() => setPanel('menu')}><Sym n="menu" /></button>
        <div className={`status ${p.mine ? 'mine' : ''}`} aria-live="polite" style={{ '--who': COLOURS[meta.seats[ph.k === 'window' || ph.k === 'discard' ? Math.max(me, 0) : pub.current]!.colour]!.hex } as CSSProperties}>
          <Emblem colour={meta.seats[pub.current]!.colour} size={26} />
          <span><b>{p.now}</b>{p.hint && <small>{p.hint}</small>}</span>
          {ph.k === 'window' && meta.deadline && <Countdown until={meta.deadline} />}
          {!meta.connected && <em>Reconnecting</em>}
        </div>
        <button type="button" className="icon" aria-label="Game log" onClick={() => setPanel(panel === 'log' ? null : 'log')}><Sym n="log" /></button>
        <button type="button" className="icon" aria-label="Dice statistics" aria-expanded={stats} title="How often each number came up" onClick={toggleStats}><Sym n="stats" /></button>
        <button type="button" className="icon hide-small" aria-label="Rules" onClick={() => setPanel('rules')}><Sym n="book" /></button>
        <span className="hide-small"><MuteButton /></span>
      </header>
      {stats && <DiceStats rolls={pub.rolls} last={pub.dice && !s.dice?.rolling ? pub.dice[0] + pub.dice[1] : null} onClose={toggleStats} />}

      <aside className={`players n${pub.seats}`} ref={aside} aria-label="Players">
        {meta.seats.map((seat, i) => {
          const q = pub.players[i]!, on = pub.current === i && ph.k !== 'over', c = COLOURS[seat.colour]!;
          const hidden = i === me && priv ? coveCount(priv) : pub.coves?.[i] ?? 0;
          return (
            <section key={i} data-seat={i} className={`player ${on ? 'on' : ''} ${i === me ? 'me' : ''}`} style={{ '--who': c.hex, '--glow': c.light } as CSSProperties} aria-label={`${seat.name}, ${q.points} points${on ? ', playing now' : ''}`}>
              <Emblem colour={seat.colour} />
              <div className="who"><b>{seat.name}</b>
                <span className="stats">
                  <span title="Resource cards"><Sym n="cards" />{q.cards}{q.cards > CONFIG.handLimit && <i className="risk" title={`Over ${CONFIG.handLimit} cards: a 7 costs half`}>!</i>}</span>
                  <span title="Mystery cards"><Sym n="tide" />{q.tides}</span>
                  <span title="Knights played" className={pub.keeper === i ? 'held' : ''}><Sym n="watch" />{q.watch}</span>
                  <span title="Longest run of Roads" className={pub.spanHolder === i ? 'held' : ''}><Sym n="span" />{q.span}</span>
                </span>
              </div>
              <div className="points" title={hidden ? `${q.points} visible and ${hidden} from Victory Point cards` : `${q.points} points`}>{q.points + hidden * CONFIG.points.hiddenCove}<small>/{CONFIG.targetPoints}</small></div>
              {seat.status !== 'here' && <span className={`tag ${seat.status}`}>{seat.status === 'bot' ? (seat.bot ? 'Bot' : 'Bot playing') : 'Away'}</span>}
              {on && <span className="turn-mark" aria-hidden="true" />}
              {s.emotes.filter((e) => e.seat === i).map((e) => <span key={e.id} className="bubble">{EMOTES[e.emote] ?? ''}</span>)}
            </section>
          );
        })}
      </aside>

      <section className="dock" ref={dock} aria-label="Your cards and actions">
        {priv && <div className="hand">
          {RESOURCES.map((r) => <LandCard key={r} r={r} n={plan.priv?.hand[r] ?? 0} />)}
          <div className="tidecards">
            {priv.tides.length === 0 && <span className="none">No Mystery cards</span>}
            {(['watch', 'spring', 'salvage', 'toll', 'cove'] as const).map((k) => { const n = priv.tides.filter((t) => t.kind === k).length; return n > 0 && (
              <button key={k} type="button" className={`tidecard ${whyNotPlay(pub, priv, me, k) ? '' : 'ready'}`} style={{ backgroundImage: `url(${tideUrl(k)})` }} onClick={() => setCard(k)} aria-label={`${TIDE_TEXT[k].name}, ${n}`}>{n > 1 && <b>{n}</b>}<GlyphIcon g={TIDE_GLYPH[k]} /></button>); })}
          </div>
        </div>}
        <div className="actions">
          {build('road', 'Road')}{build('settlement', 'Settlement')}{build('city', 'City')}
          <Act className="build" label="Mystery card, costs 1 Ore, 1 Wool, 1 Grain" why={why('buyTide')} onClick={() => table.build({ t: 'buyTide' })}><span className="piece deck"><Sym n="tide" /></span><span className="build-name">Mystery</span><Cost h={CONFIG.costs.tide} hand={plan.priv?.hand} /></Act>
          <Act className="build trade" why={!priv ? 'Pass the device first.' : ph.k === 'window' ? "You can't trade in the building window." : ph.k !== 'main' ? (pub.current === me && ph.k === 'preroll' ? 'Roll the dice first.' : 'Trading opens after the roll.') : handSize(priv.hand) === 0 ? 'You have no cards to trade.' : null} onClick={() => { setDraft(undefined); setPanel('trade'); }}><span className="piece"><Sym n="trade" /></span><span className="build-name">Trade</span></Act>
          <div className="go" data-bank>
            {inWindow ? <>
              {s.orders.length > 0 && <button type="button" className="plain" onClick={() => table.undoOrder()}><Sym n="undo" />Undo</button>}
              <button type="button" className="primary big" disabled={s.sending} onClick={() => void table.act({ t: 'window', orders: s.orders, done: true })}>Done</button>
            </> : pub.current === me && ph.k === 'preroll'
              ? <button type="button" className="primary big" disabled={waiting} onClick={() => void table.act({ t: 'roll' })}>Roll dice</button>
              : <Act className="primary big" why={pub.current !== me || me < 0 ? 'Wait for your turn.' : ph.k !== 'main' ? 'Finish the current step first.' : waiting ? 'One moment.' : null} onClick={() => void table.act({ t: 'endTurn' })}>End turn</Act>}
          </div>
        </div>
      </section>

      {me >= 0 && !s.busy && <Offers table={table} s={s} onCounter={(give, want) => { setDraft({ give, want }); setPanel('trade'); }} />}
      {s.dice && <Dice key={s.dice.id} d={s.dice} />}
      {s.banner && <div key={s.banner.id} className="banner" role="status" style={{ '--who': COLOURS[s.banner.colour]!.hex } as CSSProperties}><b>{s.banner.text}</b>{s.banner.sub && <span>{s.banner.sub}</span>}</div>}
      {s.toast && <div key={s.toast.id} className="toast" role="alert">{s.toast.text}</div>}
      {s.reveal && <div key={s.reveal.id} className="reveal" aria-live="polite"><TideFace k={s.reveal.kind} /><p>{s.reveal.mine ? 'You drew this card' : `${table.name(s.reveal.seat)} ${table.name(s.reveal.seat) === 'You' ? 'play' : 'plays'} it now`}</p></div>}
      {s.confirm !== null && <Confirm table={table} s={s} />}
      {s.victims && <Dialog title="Take a card from" onClose={() => table.cancel()}><div className="victims">{s.victims.seats.map((v) => <button key={v} type="button" onClick={() => void table.act({ t: 'robber', tile: s.victims!.tile, victim: v })}><Emblem colour={meta.seats[v]!.colour} /><b>{meta.seats[v]!.name}</b><small>{pub.players[v]!.cards} cards</small></button>)}</div></Dialog>}
      {ph.k === 'discard' && me >= 0 && priv && !s.busy && ph.owed[me]! > 0 && <Discard key={pub.turn} table={table} s={s} />}
      {card && priv && <TideDialog k={card} table={table} s={s} onClose={() => setCard(null)} />}
      {panel === 'trade' && priv && <TradeDialog key={JSON.stringify(draft)} table={table} s={s} start={draft} onClose={() => setPanel(null)} />}
      {panel === 'log' && <Log s={s} onClose={() => setPanel(null)} />}
      {panel === 'rules' && <Dialog wide title="Rules" onClose={() => setPanel(null)}><Rules /></Dialog>}
      {panel === 'menu' && <Dialog title="Menu" onClose={() => setPanel(null)}>
        <SoundControls />
        {meta.online && <><h3>Say something</h3><div className="emotes">{Object.entries(EMOTES).map(([id, text]) => <button key={id} type="button" className="plain" onClick={() => { table.session.emote(id); setPanel(null); }}>{text}</button>)}</div></>}
        <div className="stack">
          <button type="button" className="plain" onClick={() => { table.board?.fit(); setPanel(null); }}><Sym n="target" />Centre the board</button>
          <button type="button" className="plain" onClick={() => setPanel('rules')}><Sym n="book" />Rules</button>
          <Leave online={meta.online} onLeave={() => void table.session.leave()} />
        </div>
      </Dialog>}
      {meta.passTo !== null && !s.busy && ph.k !== 'over' && <div className="curtain"><Emblem colour={meta.seats[meta.passTo]!.colour} size={84} /><h2>Pass the device to {meta.seats[meta.passTo]!.name}</h2><button type="button" className="primary big" autoFocus onClick={() => table.session.takeDevice()}>I'm {meta.seats[meta.passTo]!.name}</button></div>}
      {ph.k === 'over' && !s.busy && !hideEnd && <End table={table} s={s} onHide={() => setHideEnd(true)} />}
      {ph.k === 'over' && hideEnd && <button type="button" className="primary results" onClick={() => setHideEnd(false)}>Show results</button>}
      {coach && <Coach s={s} onLayout={measure} />}
    </>
  );
}

function Leave({ online, onLeave }: { online: boolean; onLeave: () => void }) {
  const [sure, setSure] = useState(false);
  if (!sure) return <button type="button" className="plain" onClick={() => setSure(true)}><Sym n="home" />Leave game</button>;
  return <div className="sure"><p>{online ? 'A bot takes your seat for good. Close the page instead if you want to come back.' : 'This game will be lost.'}</p><button type="button" className="danger" onClick={onLeave}>Leave</button><button type="button" className="plain" onClick={() => setSure(false)}>Stay</button></div>;
}

function Cost({ h, hand }: { h: Hand; hand: Hand | undefined }) {
  return <span className="cost">{RESOURCES.flatMap((r) => Array.from({ length: h[r] }, (_, i) => <i key={r + i} className={hand && hand[r] > i ? 'have' : ''}><ResIcon r={r} /></i>))}</span>;
}
function PieceIcon({ t, colour }: { t: 'road' | 'settlement' | 'city'; colour: number }) {
  const c = COLOURS[colour]!;
  return (
    <svg className="piece" viewBox="0 0 32 32" aria-hidden="true">
      {t === 'road' && <g transform="rotate(-28 16 16)"><rect x="2" y="11.5" width="28" height="9" rx="1.5" fill={c.dark} /><rect x="3" y="12.5" width="26" height="6" fill={c.hex} />{[8, 13, 18, 23].map((x) => <rect key={x} x={x} y="12.5" width="1" height="6" fill={c.dark} opacity=".6" />)}</g>}
      {t === 'settlement' && <><path d="M5 15h22v11H5z" fill="#6d553e" /><path d="M2.5 16L9 6h14l6.5 10z" fill={c.hex} stroke={c.dark} /><path d="M9 6h14l2 3H7z" fill={c.light} opacity=".6" />{[8, 14.5, 21].map((x) => <rect key={x} x={x} y="18.5" width="3.5" height="4.5" fill="#ffd98a" />)}</>}
      {t === 'city' && <><path d="M2 17h28v11H2z" fill="#857b6c" /><path d="M11 9h10v19H11z" fill="#a69b89" /><path d="M9 10l7-8 7 8z" fill={c.hex} stroke={c.dark} /><path d="M1 18l5-5 5 5zM21 18l5-5 5 5z" fill={c.hex} stroke={c.dark} />{[[14.5, 13], [14.5, 20], [4.5, 21], [24.5, 21]].map(([x, y]) => <rect key={`${x}${y}`} x={x} y={y} width="3" height="4" fill="#ffd98a" />)}</>}
    </svg>
  );
}
function LandCard({ r, n }: { r: Resource; n: number }) {
  const last = useRef(n);
  const [bump, setBump] = useState(0);
  useEffect(() => { if (n > last.current) setBump((b) => b + 1); last.current = n; }, [n]);
  return (
    <div data-hand={r} className={`landcard ${n ? '' : 'empty'}`} style={{ '--tint': RESOURCE_TINT[r] } as CSSProperties} aria-label={`${n} ${resourceName(r)}`}>
      {n > 2 && <i className="under two" />}{n > 1 && <i className="under" />}
      <div key={bump} className={`face ${bump ? 'bump' : ''}`} ><ResourcePic r={r} /><b>{n}</b><small>{resourceName(r)}</small></div>
    </div>
  );
}
function TideFace({ k }: { k: TideKind }) {
  return <div className="tideface"><div className="tideart" style={{ backgroundImage: `url(${tideUrl(k)})` }} /><div className="tidelabel"><span className="tideicon"><GlyphIcon g={TIDE_GLYPH[k]} /></span><b>{TIDE_TEXT[k].name}</b><p>{TIDE_TEXT[k].does}</p></div></div>;
}
function TideDialog({ k, table, s, onClose }: { k: TideKind; table: Table; s: TableState; onClose: () => void }) {
  const [take, setTake] = useState<Hand>(emptyHand);
  const [res, setRes] = useState<Resource | null>(null);
  const { pub, priv } = s, n = Math.min(CONFIG.tide.salvageTake, handSize(pub.bank));
  const block = whyNotPlay(pub, priv!, table.seat, k);
  const why = block ?? (k === 'salvage' && handSize(take) !== n ? `Choose ${n} resources.` : k === 'toll' && !res ? 'Name a resource.' : null);
  const play = () => { onClose(); void table.act(k === 'watch' ? { t: 'playWatch' } : k === 'spring' ? { t: 'playSpring' } : k === 'salvage' ? { t: 'playSalvage', take } : { t: 'playToll', res: res! }); };
  return (
    <Dialog title={TIDE_TEXT[k].name} onClose={onClose}>
      <div className="tideopen"><TideFace k={k} /><div>
        {k === 'salvage' && !block && <Picker value={take} max={pub.bank} total={n} onChange={setTake} />}
        {k === 'toll' && !block && <div className="choices">{RESOURCES.map((r) => <button key={r} type="button" aria-pressed={res === r} onClick={() => setRes(r)}><ResIcon r={r} /><small>{resourceName(r)}</small></button>)}</div>}
        {block && <p>{block}</p>}
        {k !== 'cove' && <Act className="primary" why={why} onClick={play}>Play card</Act>}
      </div></div>
    </Dialog>
  );
}
function Discard({ table, s }: { table: Table; s: TableState }) {
  const [v, setV] = useState<Hand>(emptyHand);
  const hand = s.priv!.hand, need = discardCount(handSize(hand)), left = need - handSize(v);
  return (
    <Dialog title={`Discard ${need} cards`} foot={<Act className="primary" why={left ? `Choose ${left} more.` : null} onClick={() => void table.act({ t: 'discard', cards: v })}>Discard</Act>}>
      <p>A 7 was rolled and you hold {handSize(hand)}, more than {CONFIG.handLimit}.</p>
      <Picker value={v} max={hand} total={need} onChange={setV} />
    </Dialog>
  );
}
function Confirm({ table, s }: { table: Table; s: TableState }) {
  const kind = s.pub.phase.k === 'robber' ? 'tile' : (s.pub.phase.k === 'setup' ? s.pub.phase.need === 'road' : s.pub.phase.k === 'freeRoads' || s.tool === 'road') ? 'edge' : 'corner';
  const at = table.board?.screenOf(kind, s.confirm!);
  if (!at) return null;
  return <div className="confirm" style={{ left: Math.min(innerWidth - 70, Math.max(70, at.x)), top: Math.max(120, at.y) }}><button type="button" className="no" aria-label="Cancel" onClick={() => table.cancel()}><Sym n="close" /></button><button type="button" className="yes" aria-label="Place here" onClick={() => table.commit(s.confirm!)}><Sym n="check" /></button></div>;
}
function Countdown({ until }: { until: number }) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 250); return () => clearInterval(t); }, []);
  const left = Math.max(0, Math.ceil((until - now) / 1000));
  return <span className="count" aria-label={`${left} seconds left`}>{left}</span>;
}
const PIPS: Record<number, [number, number][]> = { 1: [[1, 1]], 2: [[0, 0], [2, 2]], 3: [[0, 0], [1, 1], [2, 2]], 4: [[0, 0], [0, 2], [2, 0], [2, 2]], 5: [[0, 0], [0, 2], [1, 1], [2, 0], [2, 2]], 6: [[0, 0], [0, 1], [0, 2], [2, 0], [2, 1], [2, 2]] };
const TURN: Record<number, string> = { 1: 'rotateX(0deg) rotateY(0deg)', 2: 'rotateX(-90deg)', 3: 'rotateY(-90deg)', 4: 'rotateY(90deg)', 5: 'rotateX(90deg)', 6: 'rotateY(180deg)' };
function Dice({ d }: { d: NonNullable<TableState['dice']> }) {
  return (
    <div className={`dice ${d.rolling ? 'rolling' : ''}`} role="img" aria-label={`Rolled ${d.values[0]} and ${d.values[1]}`}>
      {d.values.map((v, i) => <div key={i} className={`die d${i}`}><div className="cube" style={{ '--end': TURN[v] } as CSSProperties}>{[1, 2, 3, 4, 5, 6].map((f) => <div key={f} className={`side s${f}`}>{PIPS[f]!.map(([x, y]) => <i key={`${x}${y}`} style={{ left: `${22 + x * 28}%`, top: `${22 + y * 28}%` }} />)}</div>)}</div></div>)}
      {!d.rolling && <b className={d.values[0] + d.values[1] === CONFIG.robberRoll ? 'seven' : ''}>{d.values[0] + d.values[1]}</b>}
    </div>
  );
}
function Log({ s, onClose }: { s: TableState; onClose: () => void }) {
  const end = useRef<HTMLLIElement>(null);
  useEffect(() => end.current?.scrollIntoView({ block: 'end' }), [s.log.length]);
  return <Dialog side title="Game log" onClose={onClose}><ol className="log">{s.log.map((l) => <li key={l.id}>{l.seat !== null && <Emblem colour={s.meta.seats[l.seat]?.colour ?? 0} size={18} />}<span>{l.text}</span></li>)}<li ref={end} /></ol></Dialog>;
}
function End({ table, s, onHide }: { table: Table; s: TableState; onHide: () => void }) {
  const { pub, meta } = s, coves = pub.coves ?? [];
  const score = (i: number) => pub.players[i]!.points + (coves[i] ?? 0) * CONFIG.points.hiddenCove;
  const winner = pub.phase.k === 'over' ? pub.phase.winner : 0;
  const order = meta.seats.map((_, i) => i).sort((a, b) => (a === winner ? -1 : b === winner ? 1 : score(b) - score(a)));
  return (
    <Dialog title={table.name(winner) === 'You' ? 'You light the skerry' : `${meta.seats[winner]!.name} lights the skerry`} onClose={onHide}>
      <div className="sparks" aria-hidden="true">{Array.from({ length: 16 }, (_, i) => <i key={i} style={{ '--i': i } as CSSProperties} />)}</div>
      <table className="scores"><thead><tr><th>Player</th><th title="Settlements and Cities">Built</th><th>Titles</th><th title="Victory Point cards">Cards</th><th>Total</th></tr></thead><tbody>
        {order.map((i) => { const titles = (Number(pub.spanHolder === i) + Number(pub.keeper === i)) * CONFIG.points.title; return <tr key={i} className={i === winner ? 'won' : ''}><td><Emblem colour={meta.seats[i]!.colour} size={24} />{meta.seats[i]!.name}</td><td>{pub.players[i]!.points - titles}</td><td>{titles}</td><td>{coves[i] ?? 0}</td><td><b>{score(i)}</b></td></tr>; })}
      </tbody></table>
      <div className="row"><button type="button" className="primary" onClick={() => void table.session.rematch().catch((e: Error) => table.say(e.message))}>Rematch</button><button type="button" className="plain" onClick={onHide}>Look at the board</button><button type="button" className="plain" onClick={() => void table.session.leave()}>Leave</button></div>
    </Dialog>
  );
}
