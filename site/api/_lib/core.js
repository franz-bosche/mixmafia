// Funzioni condivise dalle API di MixMafia (Vercel Functions, runtime Node).
import Stripe from 'stripe';
import { createClient } from '@supabase/supabase-js';
import crypto from 'node:crypto';

export const TRIAL_DAYS = 30;
export const LICENSE_TTL = 7 * 24 * 3600;      // l'app resta Pro offline al massimo 7 giorni
export const MAX_DESKTOP_DEVICES = 3;
const PRO_STATUSES = new Set(['trialing', 'active', 'past_due']);

export function env(k) {
  const v = process.env[k];
  if (!v) throw new Error('Variabile mancante: ' + k);
  return v;
}
export const SITE = () => (process.env.SITE_URL || 'http://localhost:3000').replace(/\/$/, '');

let _stripe, _db;
export const stripe = () => (_stripe ||= new Stripe(env('STRIPE_SECRET_KEY')));
export const db = () => (_db ||= createClient(env('SUPABASE_URL'), env('SUPABASE_SERVICE_ROLE_KEY'), { auth: { persistSession: false, autoRefreshToken: false } }));

// --- HTTP -------------------------------------------------------------------
// CORS aperto: l'app desktop chiama da file:// e l'autenticazione passa solo dal token Bearer.
const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, content-type',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
};
export const json = (data, status = 200) =>
  new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store', ...CORS } });
export const preflight = () => new Response(null, { status: 204, headers: CORS });
export const bearer = (req) => {
  const h = req.headers.get('authorization') || '';
  return h.startsWith('Bearer ') ? h.slice(7).trim() : null;
};
export async function body(req) {
  try { return await req.json(); } catch { return {}; }
}
export function handle(fn) {
  return async (req) => {
    try { return await fn(req); }
    catch (e) { console.error(e); return json({ error: 'Errore del server' }, 500); }
  };
}

// --- Crypto -----------------------------------------------------------------
export const sha256 = (s) => crypto.createHash('sha256').update(s).digest('hex');
export const randomToken = (n = 32) => crypto.randomBytes(n).toString('base64url');
const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';     // niente 0/O, 1/I
export function userCode() {
  const b = crypto.randomBytes(8);
  const s = [...b].map((x) => CODE_ALPHABET[x % CODE_ALPHABET.length]).join('');
  return s.slice(0, 4) + '-' + s.slice(4);
}

// Licenza: payload JSON in base64url + firma ECDSA P-256 (formato IEEE P1363, lo stesso di WebCrypto).
export function signLicense(payload, pem = env('LICENSE_PRIVATE_KEY')) {
  const b = Buffer.from(JSON.stringify(payload)).toString('base64url');
  const key = crypto.createPrivateKey(pem.replace(/\\n/g, '\n'));
  const sig = crypto.sign('sha256', Buffer.from(b), { key, dsaEncoding: 'ieee-p1363' }).toString('base64url');
  return b + '.' + sig;
}

// --- Utenti -----------------------------------------------------------------
// Sito e pagina account: token di sessione Supabase.
export async function userFromSession(req) {
  const t = bearer(req);
  if (!t || t.startsWith('mmd_')) return null;
  const { data, error } = await db().auth.getUser(t);
  return error || !data?.user ? null : data.user;
}
// App desktop e web player: token dispositivo "mmd_..." (salvato solo come hash).
export async function userFromDevice(req) {
  const t = bearer(req);
  if (!t || !t.startsWith('mmd_')) return null;
  const { data } = await db().from('mm_devices').select('id,user_id,revoked_at').eq('token_hash', sha256(t)).maybeSingle();
  if (!data || data.revoked_at) return null;
  await db().from('mm_devices').update({ last_seen_at: new Date().toISOString() }).eq('id', data.id);
  return { id: data.user_id, deviceId: data.id };
}

export async function getProfile(userId) {
  const { data } = await db().from('mm_profiles').select('*').eq('id', userId).maybeSingle();
  if (data) return data;
  const { data: created, error } = await db().from('mm_profiles').upsert({ id: userId }).select('*').single();
  if (error) throw error;
  return created;
}

export async function ensureCustomer(user, profile) {
  if (profile.stripe_customer_id) return profile.stripe_customer_id;
  const c = await stripe().customers.create(
    { email: user.email, metadata: { user_id: user.id } },
    { idempotencyKey: 'customer-' + user.id },
  );
  await db().from('mm_profiles').update({ stripe_customer_id: c.id, updated_at: new Date().toISOString() }).eq('id', user.id);
  profile.stripe_customer_id = c.id;
  return c.id;
}

// Crea un token dispositivo per l'utente. Per i desktop tiene al massimo MAX_DESKTOP_DEVICES attivi.
export async function issueDeviceToken(userId, name, kind = 'desktop') {
  const token = 'mmd_' + randomToken(32);
  if (kind === 'web') {
    await db().from('mm_devices').update({ revoked_at: new Date().toISOString() }).eq('user_id', userId).eq('kind', 'web').is('revoked_at', null);
  } else {
    const { data: active } = await db().from('mm_devices').select('id,created_at').eq('user_id', userId).eq('kind', 'desktop').is('revoked_at', null).order('created_at', { ascending: true });
    const extra = (active?.length || 0) - (MAX_DESKTOP_DEVICES - 1);
    if (extra > 0) {
      const ids = active.slice(0, extra).map((d) => d.id);
      await db().from('mm_devices').update({ revoked_at: new Date().toISOString() }).in('id', ids);
    }
  }
  const { error } = await db().from('mm_devices').insert({ user_id: userId, token_hash: sha256(token), name: (name || '').slice(0, 80), kind });
  if (error) throw error;
  return token;
}

// --- Piano ------------------------------------------------------------------
export function planFromProfile(p) {
  const status = p?.sub_status || 'none';
  return {
    plan: PRO_STATUSES.has(status) ? 'pro' : 'free',
    status,
    trial: status === 'trialing',
    until: p?.period_end ? Math.floor(new Date(p.period_end).getTime() / 1000) : null,
    trialUsed: !!p?.trial_used,
    cancelAtPeriodEnd: !!p?.cancel_at_period_end,
    hasPaymentMethod: !!p?.has_payment_method,
  };
}

function periodEnd(sub) {
  if (sub.status === 'trialing' && sub.trial_end) return sub.trial_end;
  return sub.items?.data?.[0]?.current_period_end ?? sub.current_period_end ?? null;
}

// Copia lo stato di un abbonamento Stripe nel profilo dell'utente.
export async function syncSubscription(sub) {
  const customerId = typeof sub.customer === 'string' ? sub.customer : sub.customer?.id;
  const end = periodEnd(sub);
  const row = {
    sub_id: sub.id,
    sub_status: sub.status,
    period_end: end ? new Date(end * 1000).toISOString() : null,
    cancel_at_period_end: !!sub.cancel_at_period_end,
    has_payment_method: !!(sub.default_payment_method || sub.default_source),
    updated_at: new Date().toISOString(),
  };
  if (sub.trial_end) row.trial_used = true;
  const userId = sub.metadata?.user_id;
  const { data: prof } = await (userId
    ? db().from('mm_profiles').select('id,sub_id,sub_status,has_payment_method').eq('id', userId)
    : db().from('mm_profiles').select('id,sub_id,sub_status,has_payment_method').eq('stripe_customer_id', customerId)).maybeSingle();
  if (!prof) return;
  // un evento in ritardo di un vecchio abbonamento non deve sovrascrivere quello nuovo ancora valido
  if (prof.sub_id && prof.sub_id !== sub.id && PRO_STATUSES.has(prof.sub_status) && !PRO_STATUSES.has(sub.status)) return;
  if (prof.has_payment_method) row.has_payment_method = true;
  const { error } = await db().from('mm_profiles').update(row).eq('id', prof.id);
  if (error) throw error;
}

// Il portale clienti salva la carta sul cliente, non sull'abbonamento.
export async function syncCustomer(customer) {
  const has = !!(customer.invoice_settings?.default_payment_method || customer.default_source);
  await db().from('mm_profiles').update({ has_payment_method: has, updated_at: new Date().toISOString() }).eq('stripe_customer_id', customer.id);
}
