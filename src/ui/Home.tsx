import { useState } from 'react';
import { CONFIG } from '@engine';
import { COLOURS } from '../art/glyphs.ts';
import { onlineReady } from '../net/online.ts';
import { Backdrop } from './Backdrop.tsx';
import { Act, Emblem, Sym } from './bits.tsx';
import { load, save } from './prefs.ts';
import { SoundControls } from './Settings.tsx';

export const cleanCode = (s: string) => s.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, CONFIG.online.codeLength);
export const cleanName = (s: string) => s.replace(/\s+/g, ' ').trim().slice(0, CONFIG.online.nicknameMax);

export function Home({ code: linked, why, busy, onCreate, onJoin }: { code: string; why: string; busy: boolean; onCreate: (nick: string) => void; onJoin: (code: string, nick: string) => void }) {
  const [nick, setNick] = useState(() => load('nick', ''));
  const [code, setCode] = useState(linked);
  const name = cleanName(nick);
  const keep = () => save('nick', name);
  const offline = onlineReady ? null : 'Online play needs a Supabase project. See the README.';
  return (
    <main className="page home">
      <Backdrop />
      <div className="hero">
        <h1 className="wordmark">Skerrylight</h1>
        <p>An island at dusk, room for three to six rivals, and only so much good land.</p>
      </div>
      <section className="slab play">
        <label className="field">Your nickname<input value={nick} maxLength={CONFIG.online.nicknameMax} autoComplete="nickname" placeholder="What friends call you" onChange={(e) => setNick(e.target.value)} onBlur={keep} /></label>
        <form className="join" onSubmit={(e) => { e.preventDefault(); if (!offline && name && code.length === CONFIG.online.codeLength && !busy) { keep(); onJoin(code, name); } }}>
          <label className="field">Game code<input value={code} className="codebox" autoCapitalize="characters" autoComplete="off" spellCheck={false} placeholder="ABC234" onChange={(e) => setCode(cleanCode(e.target.value))} /></label>
          <Act className={linked ? 'primary' : 'plain'} why={offline ?? (!name ? 'Type a nickname first.' : code.length < CONFIG.online.codeLength ? `The code has ${CONFIG.online.codeLength} characters.` : busy ? 'One moment.' : null)} onClick={() => { keep(); onJoin(code, name); }}>Join game</Act>
        </form>
        <Act className={linked ? 'plain wide' : 'primary wide'} why={offline ?? (!name ? 'Type a nickname first.' : busy ? 'One moment.' : null)} onClick={() => { keep(); onCreate(name); }}>{busy ? 'One moment' : 'Create a game'}</Act>
        {why && <p className="note" role="alert">{why}</p>}
        {offline && <p className="quiet">{offline}</p>}
      </section>
      <nav className="also">
        <a href="#/tutorial"><Sym n="target" />Learn in five minutes</a>
        <a href="#/local"><Sym n="bot" />Play on this device</a>
        <a href="#/rules"><Sym n="book" />Rules</a>
      </nav>
      <details className="quiet"><summary>Sound</summary><SoundControls /></details>
    </main>
  );
}

export interface LocalPlayer { name: string; colour: number; bot: boolean }
const BOTS = ['Wren', 'Osk', 'Tarn', 'Fenna', 'Holt', 'Skua'];
export function LocalSetup({ onStart }: { onStart: (p: LocalPlayer[]) => void }) {
  const [players, setPlayers] = useState<LocalPlayer[]>(() => load<LocalPlayer[] | null>('local', null) ?? [{ name: load('nick', '') || 'You', colour: 0, bot: false }, { name: BOTS[1]!, colour: 1, bot: true }, { name: BOTS[2]!, colour: 3, bot: true }]);
  const edit = (i: number, p: Partial<LocalPlayer>) => setPlayers(players.map((x, j) => (j === i ? { ...x, ...p } : x)));
  const cycle = (i: number) => { let c = players[i]!.colour; do c = (c + 1) % COLOURS.length; while (players.some((p, j) => j !== i && p.colour === c)); edit(i, { colour: c }); };
  const humans = players.filter((p) => !p.bot).length;
  return (
    <main className="page">
      <h1 className="wordmark small">Skerrylight</h1>
      <section className="slab">
        <h2>Play on this device</h2>
        <p className="quiet">Play alone against bots, or pass the device around. Hands stay hidden between turns.</p>
        <ul className="seats edit">{players.map((p, i) => (
          <li key={i}>
            <button type="button" className="emblem-button" aria-label={`Change colour, now ${COLOURS[p.colour]!.name}`} onClick={() => cycle(i)}><Emblem colour={p.colour} size={38} /></button>
            <input aria-label={`Name of player ${i + 1}`} value={p.name} maxLength={CONFIG.online.nicknameMax} onChange={(e) => edit(i, { name: e.target.value })} />
            <button type="button" className="plain small" aria-pressed={p.bot} onClick={() => edit(i, { bot: !p.bot })}>{p.bot ? <><Sym n="bot" />Bot</> : 'Person'}</button>
            <button type="button" className="icon" aria-label={`Remove ${p.name}`} disabled={players.length <= CONFIG.players.min} onClick={() => setPlayers(players.filter((_, j) => j !== i))}><Sym n="close" /></button>
          </li>))}</ul>
        <div className="row">
          <button type="button" className="plain" disabled={players.length >= CONFIG.players.max} onClick={() => setPlayers([...players, { name: BOTS.find((b) => !players.some((p) => p.name === b))!, colour: COLOURS.findIndex((_, c) => !players.some((p) => p.colour === c)), bot: true }])}><Sym n="plus" />Add player</button>
          <Act className="primary" why={humans ? null : 'At least one player must be a person.'} onClick={() => { const clean = players.map((p, i) => ({ ...p, name: cleanName(p.name) || `Player ${i + 1}` })); save('local', clean); onStart(clean); }}>Start game</Act>
        </div>
      </section>
      <a className="link" href="#/">Back</a>
    </main>
  );
}
