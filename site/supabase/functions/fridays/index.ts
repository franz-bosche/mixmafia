// Edge Function Supabase "fridays" (verify_jwt = false: dati pubblici, uguali per tutti).
// La logica sta in handler.ts; qui solo il database e le chiamate a ListenBrainz, una alla volta e con una pausa.
import { createClient } from 'npm:@supabase/supabase-js@2.120.1';
import { makeHandler } from './handler.ts';

const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false, autoRefreshToken: false } });
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
async function get(path: string, body?: unknown) {
  await wait(400);
  const r = await fetch('https://api.listenbrainz.org/1/' + path, { signal: AbortSignal.timeout(30000), ...(body ? { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) } : {}) });
  if (!r.ok || !/json/.test(r.headers.get('content-type') || '')) throw new Error('ListenBrainz ' + r.status);
  return r.json();
}
Deno.serve(makeHandler({
  get, now: () => Date.now(),
  load: async (friday: string) => { const { data, error } = await db.from('mm_kits').select('at,items').eq('friday', friday).maybeSingle(); if (error) throw error; return data && { at: Date.parse(data.at), items: data.items }; },
  store: async (friday: string, items: unknown) => { const { error } = await db.from('mm_kits').upsert({ friday, items, at: new Date().toISOString() }); if (error) throw error; },
}));
