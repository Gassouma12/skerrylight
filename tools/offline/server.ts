/**
 * Runs the real Edge Function code against a real Postgres, behind a small
 * imitation of Supabase's gateway. For tests on machines without Docker.
 *   tools/offline/db.sh /tmp/skerry-db 54329 && bun tools/offline/server.ts
 */
import { SQL, plugin } from 'bun';
import { createHmac } from 'node:crypto';
import path from 'node:path';

const PORT = Number(process.env.PORT ?? 54321), DB = Number(process.env.DB_PORT ?? 54329);
export const PUBLISHABLE = 'sb_publishable_offline', SECRET = 'sb_secret_offline';
const sql = new SQL({ url: `postgres://postgres@127.0.0.1:${DB}/postgres`, max: 20 });

const b64 = (s: string) => Buffer.from(s).toString('base64url');
const mac = (s: string) => createHmac('sha256', 'offline').update(s).digest('base64url');
const sign = (c: object) => { const h = `${b64('{"alg":"HS256"}')}.${b64(JSON.stringify(c))}`; return `${h}.${mac(h)}`; };
function claims(req: { token: string }): any | null { const [h, p, s] = req.token.split('.'); return p && mac(`${h}.${p}`) === s ? JSON.parse(Buffer.from(p, 'base64url').toString()) : null; }
const roleOf = (key: string | null, token: string): { role: string; claims: any } | null => {
  if (key === SECRET) return { role: 'service_role', claims: {} };
  if (key !== PUBLISHABLE) return null;
  if (token === PUBLISHABLE || !token) return { role: 'anon', claims: {} };
  const c = claims({ token }); return c ? { role: 'authenticated', claims: c } : null;
};
const as = <T>(who: { role: string; claims: any }, f: (tx: any) => Promise<T>): Promise<T> => sql.begin(async (tx: any) => {
  await tx.unsafe(`select set_config('request.jwt.claims', $1, true)`, [JSON.stringify(who.claims)]);
  await tx.unsafe(`set local role ${who.role}`);
  return f(tx);
});

// The functions think they run on Deno and import supabase-js from npm.
const handlers: ((r: Request) => Promise<Response>)[] = [];
(globalThis as any).Deno = { serve: (h: any) => handlers.push(h), env: { get: (k: string) => ({ SUPABASE_URL: `http://127.0.0.1:${PORT}`, SUPABASE_SECRET_KEYS: JSON.stringify({ default: SECRET }) } as any)[k] } };
plugin({ name: 'npm', setup(b) { b.onResolve({ filter: /^npm:@supabase\/supabase-js/ }, () => ({ path: path.join(import.meta.dir, 'supabase-js.ts') })); b.module('npm:@supabase/supabase-js@2', async () => ({ exports: await import('./supabase-js.ts'), loader: 'object' })); } });
await import('../../supabase/functions/lobby/index.ts');
await import('../../supabase/functions/play/index.ts');
const fns: Record<string, (r: Request) => Promise<Response>> = { lobby: handlers[0]!, play: handlers[1]! };

const types = new Map<string, Map<string, string>>();
for (const r of await sql.unsafe(`select p.proname, a.name, format_type(a.t, null) as type from pg_proc p, unnest(p.proargnames, p.proargtypes::oid[]) a(name, t) where p.pronamespace = 'public'::regnamespace`)) {
  if (!types.has(r.proname)) types.set(r.proname, new Map()); types.get(r.proname)!.set(r.name, r.type);
}
const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': '*' };
const json = (v: unknown, status = 200) => new Response(JSON.stringify(v ?? null), { status, headers: { ...cors, 'content-type': 'application/json' } });
type Peer = { topics: Set<string> };
const peers = new Set<any>();
let slow = 0;

Bun.serve<Peer, any>({
  port: PORT, hostname: '127.0.0.1',
  async fetch(req, server) {
    const u = new URL(req.url), key = req.headers.get('apikey'), token = (req.headers.get('authorization') ?? '').replace('Bearer ', '');
    if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
    if (u.pathname === '/realtime/v1') return server.upgrade(req, { data: { topics: new Set() } }) ? undefined : new Response('no', { status: 400 });
    try {
      if (u.pathname === '/offline/sql') return json(await sql.unsafe(await req.text())); // test control
      if (u.pathname === '/offline/slow') { slow = Number(await req.text()); return json(slow); }
      if (u.pathname === '/offline/drop') { for (const p of peers) p.close(); return json(1); }
      if (u.pathname === '/auth/v1/signup') { const [r] = await sql.unsafe('insert into auth.users default values returning id'); return json({ access_token: sign({ sub: r.id, role: 'authenticated', is_anonymous: true }), user: { id: r.id } }); }
      if (u.pathname === '/auth/v1/claims') { const c = claims({ token }); return c ? json(c) : json({}, 401); }
      if (u.pathname.startsWith('/functions/v1/')) { if (slow) await Bun.sleep(slow); const h = new Headers(req.headers); h.set('x-forwarded-for', req.headers.get('x-test-ip') ?? '10.0.0.1'); return await fns[u.pathname.split('/')[3]!]!(new Request(req.url, { method: 'POST', headers: h, body: await req.text() })); }
      const who = roleOf(key, token === key ? '' : token);
      if (!who) return json({ message: 'Invalid API key' }, 401);
      if (u.pathname.startsWith('/rest/v1/rpc/')) {
        const name = u.pathname.split('/')[4]!, args = (await req.json()) as Record<string, unknown>, t = types.get(name);
        if (!t) return json({ message: 'no such function' }, 404);
        const ks = Object.keys(args);
        const list = ks.map((k, i) => `"${k.replace(/\W/g, '')}" => $${i + 1}::text::${t.get(k)}`).join(', ');
        const vals = ks.map((k) => (args[k] === null ? null : t.get(k) === 'jsonb' ? JSON.stringify(args[k]) : String(args[k])));
        const [row] = await as(who, (tx) => tx.unsafe(`select public.${name.replace(/\W/g, '')}(${list}) as r`, vals));
        return json(row.r);
      }
      const table = /^\/rest\/v1\/(\w+)$/.exec(u.pathname)?.[1];
      if (table && req.method === 'GET') return json(await as(who, (tx) => tx.unsafe(`select ${(u.searchParams.get('select') ?? '*').replace(/[^\w,*]/g, '')} from public.${table}`)));
      if (table && req.method === 'PATCH') return json(await as(who, (tx) => tx.unsafe(`update public.${table} set version = 0 returning 1`)));
      return json({ message: 'not found' }, 404);
    } catch (e: any) { return json({ message: String(e?.message ?? e), code: e?.errno }, 403); }
  },
  websocket: {
    open(ws) { peers.add(ws); }, close(ws) { peers.delete(ws); },
    async message(ws, raw) {
      const m = JSON.parse(String(raw));
      if (m.k === 'leave') { ws.data.topics.delete(m.topic); return; }
      if (m.k !== 'join') return; // there is no insert policy, so nobody may broadcast
      const c = claims({ token: m.token });
      // As the real service does: write a probe message, see whether the policy shows it, roll back.
      let ok = false;
      if (c && m.private) await sql.begin(async (tx: any) => {
        await tx.unsafe(`select set_config('request.jwt.claims', $1, true), set_config('realtime.topic', $2, true)`, [JSON.stringify(c), m.topic]);
        await tx.unsafe(`insert into realtime.messages (topic, extension, sent) values ($1, 'broadcast', true)`, [m.topic]);
        await tx.unsafe('set local role authenticated');
        ok = (await tx.unsafe(`select 1 from realtime.messages where topic = $1 limit 1`, [m.topic])).length > 0;
        throw new Error('rollback');
      }).catch(() => {});
      if (ok) ws.data.topics.add(m.topic);
      ws.send(JSON.stringify({ k: ok ? 'joined' : 'denied', topic: m.topic }));
    },
  },
});
(async () => { for (;;) {
  const rows = await sql.unsafe(`with s as (update realtime.messages set sent = true where not sent returning n, topic, event, payload) select * from s order by n`).catch(() => []);
  for (const r of rows) for (const p of peers) if (p.data.topics.has(r.topic)) p.send(JSON.stringify({ k: 'msg', topic: r.topic, event: r.event, payload: r.payload }));
  await Bun.sleep(15);
} })();
console.log(`offline Supabase on ${PORT}`);
