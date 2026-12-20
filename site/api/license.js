// POST /api/license  (Bearer: token dispositivo "mmd_..." oppure sessione Supabase)
// Restituisce lo stato del piano e una licenza firmata che l'app verifica anche offline.
import { handle, json, preflight, userFromDevice, userFromSession, getProfile, planFromProfile, signLicense, LICENSE_TTL } from './_lib/core.js';

export const OPTIONS = preflight;
async function license(req) {
  const user = (await userFromDevice(req)) || (await userFromSession(req));
  if (!user) return json({ error: 'Dispositivo non collegato' }, 401);
  const info = planFromProfile(await getProfile(user.id));
  const now = Math.floor(Date.now() / 1000);
  const payload = { v: 1, sub: user.id, plan: info.plan, status: info.status, trial: info.trial, until: info.until, iat: now, exp: now + LICENSE_TTL };
  return json({ ...info, email: user.email || undefined, license: signLicense(payload) });
}
export const POST = handle(license);
export const GET = handle(license);
