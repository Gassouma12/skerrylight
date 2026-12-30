import { useCallback, useEffect, useMemo, useState } from 'react';
import { LocalSession } from '../game/local.ts';
import type { Session } from '../game/session.ts';
import { createRoom, joinRoom, onlineReady, resumeRoom } from '../net/online.ts';
import type { Room } from '../net/online.ts';
import { lessonScript } from './Coach.tsx';
import { Game } from './Game.tsx';
import { Home, LocalSetup, cleanCode } from './Home.tsx';
import type { LocalPlayer } from './Home.tsx';
import { Lobby } from './Lobby.tsx';
import { load } from './prefs.ts';
import { Rules } from './Rules.tsx';

const read = () => location.hash.replace(/^#\/?/, '').split('/');
const go = (path: string) => { location.hash = `#/${path}`; };

export function App() {
  const [route, setRoute] = useState(read);
  useEffect(() => { const f = () => setRoute(read()); addEventListener('hashchange', f); return () => removeEventListener('hashchange', f); }, []);
  const page = route[0] ?? '';
  if (page === 'rules') return <main className="page"><h1 className="wordmark small">Skerrylight</h1><section className="slab"><h2>Rules</h2><Rules /></section><a className="link" href="#/">Back</a></main>;
  if (page === 'tutorial') return <Local key="tutorial" lesson />;
  if (page === 'local') return <Local key="local" />;
  return <Online code={page === 'join' ? cleanCode(route[1] ?? '') : ''} />;
}

function Local({ lesson }: { lesson?: boolean }) {
  const [game, setGame] = useState<{ players: LocalPlayer[]; n: number } | null>(lesson ? { players: [{ name: load('nick', '') || 'You', colour: 0, bot: false }, { name: 'Osk', colour: 1, bot: true }, { name: 'Tarn', colour: 3, bot: true }], n: 0 } : null);
  const session = useMemo<Session | null>(() => game && new LocalSession({
    players: game.players, onRematch: () => setGame({ players: game.players, n: game.n + 1 }), onLeave: () => go(''),
    ...(lesson && game.n === 0 ? { script: lessonScript(), seed: 'first-landing' } : {}),
  }), [game, lesson]);
  if (!session) return <LocalSetup onStart={(players) => setGame({ players, n: 0 })} />;
  return <Game key={game!.n} session={session} coach={!!lesson && game!.n === 0} onExit={() => go('')} />;
}

function Online({ code }: { code: string }) {
  const [room, setRoom] = useState<Room | null>(null);
  const [, redraw] = useState(0);
  const [busy, setBusy] = useState(false);
  const [why, setWhy] = useState('');
  const [checked, setChecked] = useState(!onlineReady || !code);
  const home = useCallback((message?: string) => { setRoom(null); setWhy(message ?? ''); go(''); }, []);
  const enter = useCallback((r: Room) => { setRoom(r); setWhy(''); go(`join/${r.view.code}`); }, []);
  useEffect(() => { if (!room) return; const off = room.onLobby(() => redraw((n) => n + 1)); return () => { off(); }; }, [room]);
  // A refresh, or the same link opened again, leads straight back to the seat.
  useEffect(() => {
    if (checked) return;
    let live = true;
    resumeRoom(code).then((r) => { if (!live) { r?.close(); return; } if (r) enter(r); setChecked(true); }, () => live && setChecked(true));
    return () => { live = false; };
  }, [checked, code, enter]);
  const attempt = async (f: () => Promise<Room>) => { setBusy(true); setWhy(''); try { enter(await f()); } catch (e) { setWhy(e instanceof Error ? e.message : 'That did not work. Try again.'); } finally { setBusy(false); } };
  if (!checked) return <main className="page"><h1 className="wordmark">Skerrylight</h1><p role="status">Finding your seat</p></main>;
  if (!room) return <Home key={code} code={code} why={why} busy={busy} onCreate={(n) => void attempt(() => createRoom(n))} onJoin={(c, n) => void attempt(() => joinRoom(c, n))} />;
  if (room.view.status === 'lobby' || !room.start) return <Lobby room={room} onHome={home} />;
  return <Game key={`${room.view.id}:${room.start.pub.seed}`} session={room} onExit={(to, message) => (to === 'lobby' ? redraw((n) => n + 1) : home(message))} />;
}
