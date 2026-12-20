// POST /api/device  — collega l'app desktop (o il web player) all'account.
//  {action:"start", name}        app: crea un codice (es. K7QX-M2PA) e un device_code segreto
//  {action:"approve", user_code} sito, utente loggato: conferma il codice
//  {action:"poll", device_code}  app: quando il codice è confermato riceve il token dispositivo
//  {action:"web"}                sito, utente loggato: token per il web player sullo stesso dominio
import { handle, json, preflight, body, userFromSession, db, sha256, randomToken, userCode, issueDeviceToken, SITE } from './_lib/core.js';

const CODE_TTL_MIN = 15;
export const OPTIONS = preflight;
export const POST = handle(async (req) => {
  const b = await body(req);

  if (b.action === 'start') {
    const device_code = randomToken(32);
    for (let i = 0; i < 5; i++) {
      const code = userCode();
      const { error } = await db().from('mm_device_codes').insert({
        user_code: code, device_code_hash: sha256(device_code), name: String(b.name || 'MixMafia').slice(0, 80),
        expires_at: new Date(Date.now() + CODE_TTL_MIN * 60e3).toISOString(),
      });
      if (!error) return json({ user_code: code, device_code, verify_url: SITE() + '/collega?code=' + code, interval: 3, expires_in: CODE_TTL_MIN * 60 });
    }
    return json({ error: 'Riprova' }, 500);
  }

  if (b.action === 'poll') {
    if (!b.device_code) return json({ error: 'device_code mancante' }, 400);
    const { data: row } = await db().from('mm_device_codes').select('*').eq('device_code_hash', sha256(b.device_code)).maybeSingle();
    if (!row || new Date(row.expires_at) < new Date()) return json({ error: 'Codice scaduto' }, 410);
    if (!row.user_id) return json({ pending: true });
    await db().from('mm_device_codes').delete().eq('user_code', row.user_code);   // usabile una sola volta
    return json({ device_token: await issueDeviceToken(row.user_id, row.name, 'desktop') });
  }

  const user = await userFromSession(req);
  if (!user) return json({ error: 'Accesso richiesto' }, 401);

  if (b.action === 'approve') {
    const code = String(b.user_code || '').toUpperCase().trim();
    const { data: row } = await db().from('mm_device_codes').select('user_code,expires_at,user_id').eq('user_code', code).maybeSingle();
    if (!row || new Date(row.expires_at) < new Date()) return json({ error: 'Codice non valido o scaduto' }, 404);
    if (row.user_id && row.user_id !== user.id) return json({ error: 'Codice già usato' }, 409);
    await db().from('mm_device_codes').update({ user_id: user.id }).eq('user_code', code);
    return json({ ok: true });
  }

  if (b.action === 'web') return json({ device_token: await issueDeviceToken(user.id, 'Web player', 'web') });

  return json({ error: 'Azione non valida' }, 400);
});
