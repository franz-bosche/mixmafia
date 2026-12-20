// POST /api/billing {action: "subscribe" | "portal"}  (Bearer: sessione Supabase)
// subscribe: se esiste un abbonamento in prova o in pausa si va al portale Stripe (aggiungi carta / riattiva),
//            altrimenti si apre Stripe Checkout per Pro 12 €/mese (senza nuova prova).
// portal:    portale clienti Stripe (carta, fatture, disdetta).
import { handle, json, preflight, body, userFromSession, getProfile, ensureCustomer, stripe, env, SITE } from './_lib/core.js';

export const OPTIONS = preflight;
export const POST = handle(async (req) => {
  const user = await userFromSession(req);
  if (!user) return json({ error: 'Accesso richiesto' }, 401);
  const { action } = await body(req);
  const profile = await getProfile(user.id);
  const customer = await ensureCustomer(user, profile);
  const back = SITE() + '/account?ok=1';

  const reusable = ['trialing', 'paused', 'active', 'past_due', 'unpaid'].includes(profile.sub_status);
  if (action === 'portal' || reusable) {
    const s = await stripe().billingPortal.sessions.create({ customer, return_url: back });
    return json({ url: s.url });
  }
  if (action !== 'subscribe') return json({ error: 'Azione non valida' }, 400);

  const s = await stripe().checkout.sessions.create({
    mode: 'subscription',
    customer,
    line_items: [{ price: env('STRIPE_PRICE_ID'), quantity: 1 }],
    subscription_data: { metadata: { user_id: user.id } },
    allow_promotion_codes: true,
    success_url: back,
    cancel_url: SITE() + '/account',
    locale: 'it',
  });
  return json({ url: s.url });
});
