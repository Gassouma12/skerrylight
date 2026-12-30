import { createClient } from '@supabase/supabase-js';
import type { RealtimeChannel, SupabaseClient } from '@supabase/supabase-js';
import { CONFIG, pendingSeats, revealFor } from '@engine';
import type { Action, GameEvent } from '@engine';
import type { SeatInfo, Session, SessionMeta, SessionSignal, Step } from '../game/session.ts';
import { load, save } from '../ui/prefs.ts';
import { PROJECT_KEY, PROJECT_URL } from './project.ts';
import type { LobbyRequest, LobbyView, PlayReply, PlayRequest, PrivateStep, PublicStep, Pulse, Snapshot } from './protocol.ts';

export const onlineReady = !!PROJECT_URL && !!PROJECT_KEY;

let client: SupabaseClient | null = null;
const db = (): SupabaseClient => (client ??= createClient(PROJECT_URL, PROJECT_KEY, { auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: false } }));

/** Signs in anonymously once; the browser keeps the session, so a refresh is the same player. */
let signing: Promise<string> | null = null;
export function userId(): Promise<string> {
  return (signing ??= (async () => {
    const { data } = await db().auth.getSession();
    if (data.session) return data.session.user.id;
    const { data: made, error } = await db().auth.signInAnonymously();
    if (error || !made.user) throw new Error(error?.message ?? 'Could not sign in.');
    return made.user.id;
  })().catch((e: unknown) => { signing = null; throw e; }));
}

export class ServerError extends Error { code: string; constructor(code: string, message: string) { super(message); this.code = code; } }

async function call<T>(fn: 'lobby' | 'play', body: LobbyRequest | PlayRequest): Promise<T> {
  await userId();
  const { data, error } = await db().functions.invoke(fn, { body });
  if (!error) return data as T;
  const res = (error as { context?: unknown }).context;
  if (res instanceof Response) {
    const why = (await res.json().catch(() => null)) as { code?: string; message?: string } | null;
    throw new ServerError(why?.code ?? 'server', why?.message ?? 'The server had a problem. Try again.');
  }
  throw new ServerError('network', "Can't reach the server. Check your connection.");
}

export async function createRoom(nickname: string): Promise<Room> { return Room.open((await call<{ game: string }>('lobby', { op: 'create', nickname })).game); }
export async function joinRoom(code: string, nickname: string): Promise<Room> { return Room.open((await call<{ game: string }>('lobby', { op: 'join', code, nickname })).game); }
/** The game this browser was last in, if its seat still exists. */
export async function resumeRoom(code: string): Promise<Room | null> {
  const last = load<{ id: string; code: string } | null>('room', null);
  if (!last || last.code !== code) return null;
  try { return await Room.open(last.id); } catch { return null; }
}

/** One shared game, from lobby to rematch. Keeps itself in step with the server. */
export class Room implements Session {
  view: LobbyView;
  mySeat: number;
  start!: Step;
  log: GameEvent[] = [];
  meta!: SessionMeta;
  private uid: string;
  private known = 0;
  private skew = 0;
  private channels: RealtimeChannel[] = [];
  private pubs = new Map<number, PublicStep>();
  private privs = new Map<number, PrivateStep>();
  private subs = new Set<(s: SessionSignal) => void>();
  private lobbySubs = new Set<() => void>();
  private timers: ReturnType<typeof setInterval>[] = [];
  private gap: ReturnType<typeof setTimeout> | undefined;
  private idleSince = Infinity;
  private ticking = false;
  private quietUntil = 0;
  private closed = false;
  private syncing: Promise<void> | null = null;
  private again = false;
  private heard = Date.now();

  private constructor(snap: Snapshot, uid: string) { this.uid = uid; this.view = snap; this.mySeat = snap.me!; this.adopt(snap); }

  static async open(id: string): Promise<Room> {
    const uid = await userId();
    const snap = await Room.fetch(id);
    if (snap?.me == null) throw new ServerError('gone', 'You are not in this game any more.');
    const room = new Room(snap, uid);
    save('room', { id, code: snap.code });
    await room.connect();
    return room;
  }
  private static async fetch(id: string): Promise<Snapshot | null> {
    const { data, error } = await db().rpc('get_snapshot', { p_game: id });
    if (error) throw new ServerError('network', "Can't reach the server. Check your connection.");
    return data as Snapshot | null;
  }

  // ---------------------------------------------------------------- staying in step
  private adopt(s: Snapshot): void {
    this.view = { id: s.id, code: s.code, status: s.status, host_seat: s.host_seat, version: s.version, seats: s.seats };
    this.mySeat = s.me!;
    this.skew = s.now_ms - Date.now();
    this.heard = Date.now();
    if (s.pub && s.priv) {
      this.known = s.version;
      this.log = s.log;
      this.start = { version: s.version, pub: s.pub, priv: s.priv, events: [] };
      for (const m of [this.pubs, this.privs]) for (const v of m.keys()) if (v <= s.version) m.delete(v);
    }
    this.refreshMeta(s.deadline_ms);
  }
  private refreshMeta(deadline?: number | null): void {
    const seats: SeatInfo[] = this.view.seats.map((r) => ({
      name: r.nickname, colour: r.colour, bot: r.is_bot,
      status: r.is_bot || r.seen_ago > CONFIG.online.offlineSeconds ? 'bot' : r.seen_ago > CONFIG.online.awaySeconds ? 'away' : 'here',
    }));
    this.meta = {
      seats, viewer: this.view.seats.findIndex((r) => r.seat === this.mySeat), passTo: null, online: true,
      deadline: deadline === undefined ? this.meta?.deadline ?? null : deadline === null ? null : deadline - this.skew,
      connected: Date.now() - this.heard < 40_000 && navigator.onLine, host: this.view.host_seat === this.mySeat,
    };
  }
  private async connect(): Promise<void> {
    const c = db();
    await c.realtime.setAuth();
    const join = (topic: string, on: (ch: RealtimeChannel) => void) => new Promise<void>((ok) => {
      const ch = c.channel(topic, { config: { private: true } });
      on(ch);
      let first = true;
      ch.subscribe((status) => {
        // After a dropped connection something may have been missed.
        if (status === 'SUBSCRIBED') { if (!first) void this.resync(); first = false; }
        ok();
      });
      this.channels.push(ch);
      setTimeout(ok, 5000);
    });
    await Promise.all([
      join(`game:${this.view.id}`, (ch) => {
        ch.on('broadcast', { event: 'step' }, ({ payload }) => this.receive(payload as PublicStep, null));
        ch.on('broadcast', { event: 'lobby' }, ({ payload }) => this.lobbyChanged(payload as LobbyView));
        ch.on('broadcast', { event: 'emote' }, ({ payload }) => { const p = payload as { seat: number; emote: string }; this.send({ k: 'emote', seat: this.view.seats.findIndex((s) => s.seat === p.seat), id: p.emote }); });
      }),
      join(`player:${this.view.id}:${this.uid}`, (ch) => { ch.on('broadcast', { event: 'step' }, ({ payload }) => this.receive(null, payload as PrivateStep)); }),
    ]);
    // Anything committed between the snapshot and the subscription.
    await this.resync();
    this.timers.push(setInterval(() => void this.beat(), CONFIG.online.heartbeatSeconds * 1000), setInterval(() => void this.nudge(), 700));
    document.addEventListener('visibilitychange', this.awake);
    addEventListener('online', this.awake);
    void this.beat();
  }
  private awake = () => { if (!document.hidden) { void this.beat(); void this.resync(); } };

  private receive(pub: PublicStep | null, priv: PrivateStep | null): void {
    this.heard = Date.now();
    if (pub && pub.version > this.known) this.pubs.set(pub.version, pub);
    if (priv && priv.version > this.known) this.privs.set(priv.version, priv);
    for (let next = this.known + 1; ; next++) {
      const a = this.pubs.get(next), b = this.privs.get(next);
      if (!a || !b) break;
      this.pubs.delete(next); this.privs.delete(next);
      this.known = next;
      this.skew = a.now_ms - Date.now();
      this.view.version = next;
      if (a.pub.phase.k === 'over') this.view.status = 'over';
      this.refreshMeta(a.deadline_ms);
      this.start = { version: next, pub: a.pub, priv: b.priv, events: revealFor(a.events, b.reveals) };
      this.log = [...this.log, ...this.start.events].slice(-160);
      this.idleSince = Infinity;
      this.send({ k: 'step', step: this.start });
    }
    clearTimeout(this.gap);
    // Half a step, or a hole in the numbering: give it a moment, then ask for everything.
    if (this.pubs.size || this.privs.size) this.gap = setTimeout(() => void this.resync(true), 1500);
  }
  private resync(force = false): Promise<void> {
    // A change that lands while a snapshot is on its way needs another look.
    if (this.syncing) this.again = true;
    return (this.syncing ??= (async () => {
      try {
        const s = await Room.fetch(this.view.id);
        if (this.closed) return;
        if (s?.me == null) { this.end('You were removed from this game.'); return; }
        const was = this.view.status, before = this.known;
        if (s.version < before && s.status === was) return;
        this.adopt(s);
        if (s.status === 'lobby' && was !== 'lobby') this.send({ k: 'lobby' });
        else if (s.status !== 'lobby' && was !== 'lobby' && (force || s.version > before)) this.send({ k: 'reset', step: this.start, log: s.log });
        this.send({ k: 'meta' });
        this.lobbySubs.forEach((f) => f());
      } catch { this.refreshMeta(); this.send({ k: 'meta' }); }
    })().finally(() => { this.syncing = null; if (this.again && !this.closed) { this.again = false; void this.resync(force); } }));
  }
  private lobbyChanged(v: LobbyView): void {
    this.heard = Date.now();
    // Seats renumber when somebody leaves a lobby, so ask which one is ours.
    if (v.status !== 'playing' || v.status !== this.view.status) { void this.resync(); return; }
    this.view = { ...v, version: this.view.version };
    this.refreshMeta();
    this.send({ k: 'meta' });
    this.lobbySubs.forEach((f) => f());
  }
  private async beat(): Promise<void> {
    const { data, error } = await db().rpc('heartbeat', { p_game: this.view.id });
    if (this.closed) return;
    if (error) { this.refreshMeta(); this.send({ k: 'meta' }); return; }
    const p = data as Pulse | null;
    if (p?.me == null) { this.end('You were removed from this game.'); return; }
    this.heard = Date.now();
    this.mySeat = p.me;
    this.view = { ...this.view, host_seat: p.host_seat, seats: this.view.seats.map((s) => ({ ...s, seen_ago: p.seats.find((x) => x.seat === s.seat)?.seen_ago ?? s.seen_ago })) };
    this.refreshMeta();
    this.send({ k: 'meta' });
    this.lobbySubs.forEach((f) => f());
    if (p.version > this.known + 1 || (p.version > this.known && !this.pubs.size) || p.status !== this.view.status) void this.resync();
  }
  private end(why: string): void { if (this.closed) return; this.gone = why; save('room', null); this.close(); this.send({ k: 'gone', why }); this.lobbySubs.forEach((f) => f()); }
  /** Set once this browser no longer has a seat. */
  gone: string | null = null;

  // ---------------------------------------------------------------- bots and deadlines
  settled(): void { this.idleSince = Date.now(); }
  /** Asks the referee to move a bot or close a window. The server decides whether it is due. */
  private async nudge(): Promise<void> {
    const now = Date.now(), pub = this.start?.pub;
    if (this.ticking || this.closed || document.hidden || !pub || this.view.status !== 'playing' || now < this.quietUntil) return;
    const { deadline, seats, viewer } = this.meta;
    const expired = deadline !== null && now > deadline + 250;
    const bots = pendingSeats(pub).filter((s) => seats[s]?.status === 'bot');
    if (!expired && !bots.length) return;
    // One client is enough; the others only step in if it stays silent.
    const rank = seats.map((s, i) => ({ s, i })).filter(({ s }) => s.status === 'here').findIndex(({ i }) => i === viewer);
    if (now - this.idleSince < 350 + Math.max(0, rank) * 1600) return;
    this.ticking = true;
    try {
      const r = await call<PlayReply>('play', { op: 'tick', game: this.view.id, base: this.known });
      if ('step' in r) this.receive(r.step, r.mine);
      else if ('wait' in r) this.quietUntil = Date.now() + 1200;
      else if (r.version > this.known) void this.resync();
    } catch { this.quietUntil = Date.now() + 2500; }
    finally { this.ticking = false; }
  }

  // ---------------------------------------------------------------- session
  subscribe(f: (s: SessionSignal) => void) { this.subs.add(f); return () => { this.subs.delete(f); }; }
  private send(s: SessionSignal): void { this.subs.forEach((f) => f(s)); }
  onLobby(f: () => void) { this.lobbySubs.add(f); return () => { this.lobbySubs.delete(f); }; }
  async act(action: Action): Promise<void> {
    // The same key on every retry, so a lost reply can't make the move twice.
    const req: PlayRequest = { op: 'act', game: this.view.id, base: this.known, key: crypto.randomUUID(), action };
    for (let tries = 0; ; tries++) {
      try {
        const r = await call<PlayReply>('play', req);
        if ('step' in r) this.receive(r.step, r.mine);
        else void this.resync();
        return;
      } catch (e) {
        if (e instanceof ServerError && e.code === 'stale') void this.resync();
        if (!(e instanceof ServerError) || e.code !== 'network' || tries >= 2) throw e;
        await new Promise((r) => setTimeout(r, 600 * (tries + 1)));
      }
    }
  }
  takeDevice(): void {}
  emote(id: string): void { void db().rpc('send_emote', { p_game: this.view.id, p_emote: id }); }
  async lobby(req: { op: 'kick'; seat: number } | { op: 'bot' } | { op: 'colour'; colour: number } | { op: 'ready'; ready: boolean } | { op: 'start' } | { op: 'rematch' }): Promise<void> {
    await call('lobby', { ...req, game: this.view.id } as LobbyRequest);
    if (req.op === 'start' || req.op === 'rematch') await this.resync();
  }
  async rematch(): Promise<void> { await this.lobby({ op: 'rematch' }); }
  async leave(): Promise<void> {
    await call('lobby', { op: 'leave', game: this.view.id }).catch(() => {});
    save('room', null);
    this.send({ k: 'gone', why: '' });
    this.close();
  }
  close(): void {
    if (this.closed) return;
    this.closed = true;
    this.timers.forEach(clearInterval);
    clearTimeout(this.gap);
    document.removeEventListener('visibilitychange', this.awake);
    removeEventListener('online', this.awake);
    this.channels.forEach((ch) => void db().removeChannel(ch));
  }
}
