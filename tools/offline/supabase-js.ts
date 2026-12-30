/** Test double for the few supabase-js calls this project makes. Talks to tools/offline/server.ts. */
export type SupabaseClient = any; export type RealtimeChannel = any;
const store = { get: (k: string) => { try { return globalThis.localStorage?.getItem(k) ?? null; } catch { return null; } }, set: (k: string, v: string) => { try { globalThis.localStorage?.setItem(k, v); } catch { /* server side */ } } };
class Channel {
  topic: string; hub: Hub; on_: { event: string; f: (m: any) => void }[] = []; state: ((s: string) => void) | null = null; isPrivate: boolean;
  constructor(hub: Hub, topic: string, o: any) { this.hub = hub; this.topic = topic; this.isPrivate = !!o?.config?.private; }
  on(_k: string, { event }: { event: string }, f: (m: any) => void) { this.on_.push({ event, f }); return this; }
  subscribe(f?: (s: string) => void) { this.state = f ?? null; this.hub.join(this); return this; }
  send(m: any) { this.hub.raw({ k: 'send', topic: this.topic, ...m }); return Promise.resolve('ok'); }
}
class Hub {
  ws: WebSocket | null = null; chans = new Map<string, Channel>(); url: string; token: () => string;
  constructor(url: string, token: () => string) { this.url = url; this.token = token; }
  raw(m: any) { if (this.ws?.readyState === 1) this.ws.send(JSON.stringify(m)); }
  open() {
    if (this.ws) return;
    const ws = (this.ws = new WebSocket(this.url.replace(/^http/, 'ws') + '/realtime/v1'));
    ws.onopen = () => { for (const c of this.chans.values()) this.raw({ k: 'join', topic: c.topic, private: c.isPrivate, token: this.token() }); };
    ws.onmessage = (e) => { const m = JSON.parse(e.data as string), c = this.chans.get(m.topic); if (!c) return; if (m.k === 'joined') c.state?.('SUBSCRIBED'); else if (m.k === 'denied') c.state?.('CHANNEL_ERROR'); else for (const h of c.on_) if (h.event === m.event || h.event === '*') h.f({ type: 'broadcast', event: m.event, payload: m.payload }); };
    ws.onclose = () => { this.ws = null; if (this.chans.size) { for (const c of this.chans.values()) c.state?.('CLOSED'); setTimeout(() => this.open(), 400); } };
  }
  join(c: Channel) { this.chans.set(c.topic, c); if (this.ws?.readyState === 1) this.raw({ k: 'join', topic: c.topic, private: c.isPrivate, token: this.token() }); else this.open(); }
  leave(c: Channel) { this.chans.delete(c.topic); this.raw({ k: 'leave', topic: c.topic }); if (!this.chans.size) { this.ws?.close(); } }
}
export function createClient(url: string, key: string, o: any = {}): SupabaseClient {
  const slot = 'sb-offline-auth-token';
  let session: any = o.auth?.persistSession ? JSON.parse(store.get(slot) ?? 'null') : null;
  const token = () => session?.access_token ?? key;
  const post = (path: string, body: unknown) => fetch(url + path, { method: 'POST', headers: { 'content-type': 'application/json', apikey: key, Authorization: `Bearer ${token()}` }, body: JSON.stringify(body) });
  const hub = new Hub(url, token);
  return {
    auth: {
      getSession: async () => ({ data: { session } }),
      signInAnonymously: async () => { const s = await (await post('/auth/v1/signup', {})).json(); session = s; store.set(slot, JSON.stringify(s)); return { data: { user: s.user, session: s }, error: null }; },
      getClaims: async (t: string) => { const r = await fetch(url + '/auth/v1/claims', { headers: { Authorization: `Bearer ${t}`, apikey: key } }); return r.ok ? { data: { claims: await r.json() }, error: null } : { data: null, error: new Error('bad token') }; },
    },
    rpc: async (name: string, args: unknown) => { try { const r = await post(`/rest/v1/rpc/${name}`, args), j = await r.json(); return r.ok ? { data: j, error: null } : { data: null, error: j }; } catch (e) { return { data: null, error: e }; } },
    functions: { invoke: async (fn: string, { body }: { body: unknown }) => { let r: Response; try { r = await post(`/functions/v1/${fn}`, body); } catch (e) { return { data: null, error: e }; } return r.ok ? { data: await r.json(), error: null } : { data: null, error: Object.assign(new Error('Edge Function returned a non-2xx status code'), { context: r }) }; } },
    realtime: { setAuth: async () => {} },
    channel: (topic: string, opt: any) => new Channel(hub, topic, opt),
    removeChannel: async (c: Channel) => hub.leave(c),
  };
}
