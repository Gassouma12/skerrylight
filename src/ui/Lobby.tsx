import { useEffect, useReducer, useState } from 'react';
import { CONFIG, mapForPlayers } from '@engine';
import { COLOURS } from '../art/glyphs.ts';
import type { Room } from '../net/online.ts';
import { Act, Emblem, Sym } from './bits.tsx';

export const inviteLink = (code: string) => `${location.origin}${location.pathname}#/join/${code}`;

export function Lobby({ room, onHome }: { room: Room; onHome: (why?: string) => void }) {
  const [, redraw] = useReducer((n: number) => n + 1, 0);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState('');
  useEffect(() => room.onLobby(() => { if (room.gone !== null) onHome(room.gone); else redraw(); }), [room, onHome]);
  const { view, mySeat } = room, host = view.host_seat === mySeat, me = view.seats.find((s) => s.seat === mySeat);
  const run = async (req: Parameters<Room['lobby']>[0]) => { if (busy) return; setBusy(true); setNote(''); try { await room.lobby(req); } catch (e) { setNote((e as Error).message); } finally { setBusy(false); } };
  const copy = async (text: string, what: string) => { try { await navigator.clipboard.writeText(text); setNote(`${what} copied`); } catch { setNote(text); } };
  const link = inviteLink(view.code), n = view.seats.length;
  const unready = view.seats.filter((s) => !s.ready && !s.is_bot && s.seat !== mySeat).length;
  return (
    <main className="page lobby">
      <h1 className="wordmark small">Skerrylight</h1>
      <section className="slab invite">
        <div><small>Game code</small><output className="code" aria-label={`Game code ${[...view.code].join(' ')}`}>{view.code}</output></div>
        <div className="row">
          <button type="button" className="plain" onClick={() => void copy(view.code, 'Code')}><Sym n="copy" />Copy code</button>
          <button type="button" className="plain" onClick={() => void copy(link, 'Link')}><Sym n="copy" />Copy link</button>
          {'share' in navigator && <button type="button" className="plain" onClick={() => void navigator.share({ title: 'Skerrylight', text: `Join my game of Skerrylight. The code is ${view.code}.`, url: link }).catch(() => {})}><Sym n="share" />Share</button>}
        </div>
      </section>
      <section className="slab">
        <ul className="seats">
          {Array.from({ length: CONFIG.players.max }, (_, i) => {
            const s = view.seats[i];
            if (!s) return <li key={`e${i}`} className="empty"><span className="emblem blank" /><span>{i < CONFIG.players.min ? 'Waiting for a player' : 'Open seat'}</span></li>;
            const away = !s.is_bot && s.seen_ago > CONFIG.online.awaySeconds;
            return (
              <li key={s.seat} className={s.seat === mySeat ? 'me' : ''}>
                <Emblem colour={s.colour} size={38} />
                <span className="seat-name"><b>{s.nickname}</b><small>{COLOURS[s.colour]!.name}{s.seat === view.host_seat ? ', host' : ''}{s.seat === mySeat ? ', you' : ''}</small></span>
                <span className={`state ${away ? 'away' : s.ready || s.is_bot ? 'ready' : ''}`}>{s.is_bot ? <><Sym n="bot" />Bot</> : away ? 'Disconnected' : s.ready ? <><Sym n="check" />Ready</> : 'Not ready'}</span>
                {host && s.seat !== mySeat && <button type="button" className="icon" aria-label={`Remove ${s.nickname}`} disabled={busy} onClick={() => void run({ op: 'kick', seat: s.seat })}><Sym n="close" /></button>}
              </li>
            );
          })}
        </ul>
        {me && <fieldset className="swatches"><legend>Your colour</legend>{COLOURS.map((c, i) => { const taken = view.seats.some((s) => s.colour === i && s.seat !== mySeat); return <button key={c.name} type="button" aria-label={`${c.name}${taken ? ', taken' : ''}`} aria-pressed={me.colour === i} disabled={taken || busy} onClick={() => void run({ op: 'colour', colour: i })}><Emblem colour={i} size={34} /></button>; })}</fieldset>}
      </section>
      <p className="maphint">{n >= CONFIG.players.min ? `${n} players will land on ${mapForPlayers(n).name}.` : `${CONFIG.players.min - n} more to start. Friends or bots both count.`}</p>
      <div className="row main-row">
        <button type="button" className={me?.ready ? 'plain' : 'primary'} disabled={busy} onClick={() => void run({ op: 'ready', ready: !me?.ready })}>{me?.ready ? 'Not ready yet' : "I'm ready"}</button>
        {host && <Act className="plain" why={n >= CONFIG.players.max ? 'All six seats are taken.' : null} onClick={() => void run({ op: 'bot' })}><Sym n="bot" />Add a bot</Act>}
        {host ? <Act className="primary" why={n < CONFIG.players.min ? `You need at least ${CONFIG.players.min} players or bots.` : busy ? 'One moment.' : null} onClick={() => void run({ op: 'start' })}>Start game</Act> : <span className="quiet">The host starts the game.</span>}
      </div>
      {host && unready > 0 && n >= CONFIG.players.min && <p className="quiet">{unready === 1 ? '1 player is' : `${unready} players are`} not ready yet. You can start anyway.</p>}
      <p className="note" role="status">{note}</p>
      <button type="button" className="link" onClick={() => { void room.leave(); onHome(); }}>Leave this game</button>
    </main>
  );
}
