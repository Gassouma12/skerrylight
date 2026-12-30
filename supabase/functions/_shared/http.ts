import { createClient } from 'npm:@supabase/supabase-js@2';
import { Refusal } from './caller.ts';
import type { Caller } from './caller.ts';

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const reply = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { ...CORS, 'Content-Type': 'application/json' } });

/** The project's secret key. Hosted functions get a JSON dictionary; the local CLI may set a single key. */
function secretKey(): string {
  const all = Deno.env.get('SUPABASE_SECRET_KEYS');
  const key = all ? (JSON.parse(all) as Record<string, string>).default : Deno.env.get('SUPABASE_SECRET_KEY');
  if (!key) throw new Error('No Supabase secret key is set for this function');
  return key;
}

/** Checks who is calling, runs the handler and turns errors into tidy answers. */
export function serve<T>(handle: (body: T, who: Caller) => Promise<unknown>): void {
  const admin = createClient(Deno.env.get('SUPABASE_URL')!, secretKey(), { auth: { persistSession: false, autoRefreshToken: false } });
  Deno.serve(async (req: Request) => {
    if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
    try {
      const token = req.headers.get('Authorization')?.replace(/^Bearer\s+/i, '') ?? '';
      const { data, error } = token ? await admin.auth.getClaims(token) : { data: null, error: null };
      const user = data?.claims.sub;
      if (error || !user || data.claims.role !== 'authenticated') throw new Refusal('auth', 'Your session has expired. Reload the page.', 401);
      const body = await req.json().catch(() => null) as T | null;
      if (!body || typeof body !== 'object') throw new Refusal('input', 'That request was not understood.', 400);
      const rpc = async <R>(name: string, args: Record<string, unknown>): Promise<R> => {
        const res = await admin.rpc(name, args);
        if (res.error) throw new Error(`${name}: ${res.error.message}`);
        return res.data as R;
      };
      const ip = (req.headers.get('x-forwarded-for') ?? '').split(',')[0]!.trim() || 'unknown';
      return reply(200, await handle(body, { user, ip, rpc }));
    } catch (err) {
      if (err instanceof Refusal) return reply(err.status, { code: err.code, message: err.message });
      console.error(err);
      return reply(500, { code: 'server', message: 'The server had a problem. Try again.' });
    }
  });
}
