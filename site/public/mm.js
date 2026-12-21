// Client condiviso delle pagine del sito: Supabase Auth + chiamate alle API MixMafia.
import { createClient } from 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm';

// Le API stanno nella Edge Function Supabase "api".
export const API = 'https://tvqrqhqhebqvltjiulwx.supabase.co/functions/v1/api';
export const cfg = await fetch(API + '/config').then((r) => r.json());
export const sb = createClient(cfg.supabaseUrl, cfg.supabaseAnonKey, { auth: { flowType: 'pkce', detectSessionInUrl: true, persistSession: true } });
// L'email per cambiare password si apre spesso su un altro dispositivo: qui serve un link che non dipende dal browser che l'ha chiesto.
export const askReset = (email, redirectTo) => createClient(cfg.supabaseUrl, cfg.supabaseAnonKey, { auth: { flowType: 'implicit', storageKey: 'mm-reset', persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } }).auth.resetPasswordForEmail(email, { redirectTo });
export const $ = (s) => document.querySelector(s);

export async function session() {
  const { data } = await sb.auth.getSession();
  return data.session;
}
export async function api(path, data) {
  const s = await session();
  const r = await fetch(API + '/' + path, {
    method: 'POST',
    headers: { 'content-type': 'application/json', ...(s ? { authorization: 'Bearer ' + s.access_token } : {}) },
    body: JSON.stringify(data || {}),
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw Object.assign(new Error(j.error || 'Errore ' + r.status), { status: r.status });
  return j;
}
export function msg(el, text, err) {
  el.textContent = text || '';
  el.classList.toggle('err', !!err);
}
