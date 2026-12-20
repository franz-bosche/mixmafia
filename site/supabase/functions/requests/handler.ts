// @ts-nocheck  (logica condivisa con il test Node, tipi lasciati larghi)
// POST .../functions/v1/requests (Edge Function Supabase "requests")  — richieste del pubblico via QR.
//
// Lato DJ (app MixMafia):
//  {action:"open", title}                      token dispositivo "mmd_..." di un utente Pro: apre la serata.
//                                              Risposta: {code, url, dj_key}. dj_key resta solo nell'app.
//  {action:"list", dj_key, since?}             richieste della serata (con voti e stato)
//  {action:"mark", dj_key, id, status}         status: queued | played | rejected | new
//  {action:"pause", dj_key, paused}            sospende / riapre le nuove richieste
//  {action:"close", dj_key}                    chiude la serata
//
// Lato pubblico (pagina /r/CODICE sul telefono, nessun account):
//  {action:"info", code, client}               nome serata, stato, richieste in attesa (per votarle), le mie richieste
//  {action:"send", code, client, title, artist?, name?}   nuova richiesta (o +1 se il brano è già stato chiesto)
//  {action:"vote", code, client, id}           +1 a una richiesta in attesa
// Logica senza dipendenze: index.ts la collega a Supabase, test/requests-e2e.mjs la prova con un database finto.
// deps: db (client supabase-js), isPro(userId), site() → URL del sito, userFromDevice(req)
export function makeHandler(deps: any) {
const { db, isPro, site, userFromDevice } = deps;
const CORS = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization, content-type, apikey, x-client-info', 'Access-Control-Allow-Methods': 'POST, OPTIONS' };
const json = (d: unknown, status = 200) => new Response(JSON.stringify(d), { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store', ...CORS } });
const enc = new TextEncoder();
const sha256 = async (s: string) => [...new Uint8Array(await crypto.subtle.digest('SHA-256', enc.encode(s)))].map((b) => b.toString(16).padStart(2, '0')).join('');
const randomToken = (n = 24) => btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(n)))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const SESSION_HOURS = 12;          // una serata dura al massimo 12 ore
const MAX_PENDING_PER_CLIENT = 3;  // richieste in attesa per telefono
const MIN_GAP_SEC = 20;            // tra una richiesta e l'altra dallo stesso telefono
const MAX_PER_SESSION = 2000;
const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const STATUSES = new Set(['new', 'queued', 'played', 'rejected']);

const clean = (s: unknown, n: number) => String(s ?? '').replace(/[\u0000-\u001f\u007f<>]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, n);
const norm = (s: unknown) => clean(s, 200).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, ' ').trim();
const ip = (req: Request) => (req.headers.get('x-forwarded-for') || '').split(',')[0].trim() || 'x';
const clientHash = async (req: Request, client: unknown) => await sha256('mmreq|' + clean(client, 64) + '|' + ip(req));
function sessionCode() {
  const b = crypto.getRandomValues(new Uint8Array(6));
  return [...b].map((x) => CODE_ALPHABET[x % CODE_ALPHABET.length]).join('');
}
const live = (s: any) => s && !s.closed_at && new Date(s.expires_at) > new Date();
const pub = (r: any) => ({ id: r.id, title: r.title, artist: r.artist, votes: r.votes, status: r.status });

async function byKey(k: unknown) {
  if (!k) return null;
  const { data } = await db.from('mm_req_sessions').select('*').eq('dj_key_hash', await sha256(String(k))).maybeSingle();
  return data;
}
async function byCode(c: unknown) {
  const code = String(c || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (!code) return null;
  const { data } = await db.from('mm_req_sessions').select('*').eq('code', code).maybeSingle();
  return data;
}


async function route(req: Request, b: any): Promise<Response> {

  // ---------------- DJ ----------------
  if (b.action === 'open') {
    const user = await userFromDevice(req);
    if (!user) return json({ error: 'Collega l\'app al tuo account MixMafia' }, 401);
    if (!(await isPro(user.id))) return json({ error: 'Le richieste del pubblico sono incluse nel piano Pro' }, 402);
    const now = new Date().toISOString();
    await db.from('mm_req_sessions').update({ closed_at: now }).eq('user_id', user.id).is('closed_at', null);
    const dj_key = 'mrk_' + randomToken(24);
    for (let i = 0; i < 6; i++) {
      const code = sessionCode();
      const { error } = await db.from('mm_req_sessions').insert({
        code, user_id: user.id, title: clean(b.title, 60) || 'Richieste al DJ', dj_key_hash: await sha256(dj_key),
        expires_at: new Date(Date.now() + SESSION_HOURS * 3600e3).toISOString(),
      });
      if (!error) return json({ code, dj_key, url: (await site()) + '/r/' + code, expires_in: SESSION_HOURS * 3600 });
    }
    return json({ error: 'Riprova' }, 500);
  }

  if (['list', 'mark', 'pause', 'close'].includes(b.action)) {
    const s = await byKey(b.dj_key);
    if (!s) return json({ error: 'Serata non trovata' }, 404);
    if (b.action === 'close') {
      await db.from('mm_req_sessions').update({ closed_at: new Date().toISOString() }).eq('id', s.id);
      return json({ ok: true });
    }
    if (!live(s)) return json({ error: 'Serata chiusa', closed: true }, 410);
    if (b.action === 'pause') {
      await db.from('mm_req_sessions').update({ paused: !!b.paused }).eq('id', s.id);
      return json({ ok: true, paused: !!b.paused });
    }
    if (b.action === 'mark') {
      if (!STATUSES.has(b.status)) return json({ error: 'Stato non valido' }, 400);
      const { error } = await db.from('mm_requests').update({ status: b.status, updated_at: new Date().toISOString() }).eq('id', b.id).eq('session_id', s.id);
      if (error) throw error;
      return json({ ok: true });
    }
    const { data, error } = await db.from('mm_requests').select('id,title,artist,name,votes,status,created_at,updated_at')
      .eq('session_id', s.id).order('created_at', { ascending: true }).limit(MAX_PER_SESSION);
    if (error) throw error;
    return json({ code: s.code, title: s.title, paused: !!s.paused, url: (await site()) + '/r/' + s.code, requests: data });
  }

  // ---------------- Pubblico ----------------
  const s = await byCode(b.code);
  if (!s) return json({ error: 'Codice serata non valido' }, 404);
  if (!live(s)) return json({ error: 'La serata è finita, grazie!', closed: true }, 410);
  const ch = await clientHash(req, b.client);

  if (b.action === 'info') {
    const { data: rows } = await db.from('mm_requests').select('id,title,artist,votes,status,client_hash')
      .eq('session_id', s.id).in('status', ['new', 'queued', 'played']).order('votes', { ascending: false }).limit(200);
    const { data: myVotes } = await db.from('mm_req_votes').select('request_id').eq('client_hash', ch);
    const voted = new Set((myVotes || []).map((v) => v.request_id));
    return json({
      title: s.title, paused: !!s.paused,
      open: (rows || []).filter((r) => r.status === 'new').slice(0, 30).map((r) => ({ ...pub(r), voted: voted.has(r.id) })),
      mine: (rows || []).filter((r) => r.client_hash === ch).map((r) => pub(r)),
    });
  }

  if (s.paused) return json({ error: 'Il DJ al momento non accetta richieste' }, 423);

  if (b.action === 'vote') {
    const { data: r } = await db.from('mm_requests').select('id,votes,status').eq('id', b.id).eq('session_id', s.id).maybeSingle();
    if (!r || r.status !== 'new') return json({ error: 'Richiesta non più disponibile' }, 404);
    const { error } = await db.from('mm_req_votes').insert({ request_id: r.id, client_hash: ch });
    if (error) return json({ ok: true, already: true });
    await db.rpc('mm_req_vote', { rid: r.id });
    return json({ ok: true });
  }

  if (b.action === 'send') {
    const title = clean(b.title, 120), artist = clean(b.artist, 80), name = clean(b.name, 30);
    if (title.length < 2) return json({ error: 'Scrivi il titolo del brano' }, 400);
    const { data: mine } = await db.from('mm_requests').select('id,status,created_at').eq('session_id', s.id).eq('client_hash', ch).order('created_at', { ascending: false }).limit(20);
    const pending = (mine || []).filter((r) => r.status === 'new').length;
    if (pending >= MAX_PENDING_PER_CLIENT) return json({ error: `Hai già ${pending} richieste in attesa: aspetta che il DJ le veda` }, 429);
    if (mine?.[0] && Date.now() - new Date(mine[0].created_at).getTime() < MIN_GAP_SEC * 1000) return json({ error: 'Aspetta qualche secondo prima della prossima richiesta' }, 429);
    const { count } = await db.from('mm_requests').select('id', { count: 'exact', head: true }).eq('session_id', s.id);
    if ((count || 0) >= MAX_PER_SESSION) return json({ error: 'Troppe richieste per questa serata' }, 429);

    // stesso brano già chiesto da altri e ancora in attesa: diventa un +1
    // (stesso titolo; artista uguale, mancante o quasi uguale: "daddy yanke" = "Daddy Yankee")
    const key = norm(title) + '|' + norm(artist);
    const { data: waiting } = await db.from('mm_requests').select('id,norm_key').eq('session_id', s.id).eq('status', 'new').limit(500);
    const same = (waiting || []).find((r) => {
      const [t, a] = r.norm_key.split('|');
      if (t !== norm(title)) return false;
      const b2 = norm(artist);
      return !a || !b2 || a === b2 || a.slice(0, 5) === b2.slice(0, 5);
    });
    if (same) {
      const { error } = await db.from('mm_req_votes').insert({ request_id: same.id, client_hash: ch });
      if (!error) await db.rpc('mm_req_vote', { rid: same.id });
      return json({ ok: true, id: same.id, merged: true });
    }
    const { data: row, error } = await db.from('mm_requests').insert({
      session_id: s.id, title, artist, name, norm_key: key, client_hash: ch,
    }).select('id').single();
    if (error) throw error;
    await db.from('mm_req_votes').insert({ request_id: row.id, client_hash: ch });
    return json({ ok: true, id: row.id });
  }

  return json({ error: 'Azione non valida' }, 400);
}

return async (req: Request) => {
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS });
  if (req.method !== 'POST') return json({ error: 'Usa POST' }, 405);
  try { return await route(req, await req.json().catch(() => ({}))); }
  catch (e) { console.error(e); return json({ error: 'Errore del server' }, 500); }
};
}
