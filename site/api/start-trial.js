// POST /api/start-trial  (Bearer: sessione Supabase)
// Avvia la prova Pro di 30 giorni subito dopo l'iscrizione, senza chiedere la carta.
// Se a fine prova non c'è un metodo di pagamento l'abbonamento va in pausa e l'utente torna Free.
import { handle, json, preflight, userFromSession, getProfile, ensureCustomer, stripe, env, syncSubscription, planFromProfile, TRIAL_DAYS, db } from './_lib/core.js';

export const OPTIONS = preflight;
export const POST = handle(async (req) => {
  const user = await userFromSession(req);
  if (!user) return json({ error: 'Accesso richiesto' }, 401);
  if (!user.email_confirmed_at) return json({ error: 'Conferma prima la tua email' }, 403);

  const profile = await getProfile(user.id);
  if (profile.trial_used || profile.sub_id) return json(planFromProfile(profile));   // una sola prova per account

  const customer = await ensureCustomer(user, profile);
  const sub = await stripe().subscriptions.create({
    customer,
    items: [{ price: env('STRIPE_PRICE_ID') }],
    trial_period_days: TRIAL_DAYS,
    trial_settings: { end_behavior: { missing_payment_method: 'pause' } },
    payment_settings: { save_default_payment_method: 'on_subscription' },
    metadata: { user_id: user.id },
  }, { idempotencyKey: 'trial-' + user.id });

  await db().from('mm_profiles').update({ trial_used: true }).eq('id', user.id);
  await syncSubscription(sub);
  return json(planFromProfile(await getProfile(user.id)));
});
