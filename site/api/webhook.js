// POST /api/webhook  (chiamato da Stripe)
// Tiene allineato mm_profiles con lo stato dell'abbonamento.
import { handle, json, stripe, env, syncSubscription, syncCustomer } from './_lib/core.js';

export const POST = handle(async (req) => {
  const raw = await req.text();
  let event;
  try {
    event = stripe().webhooks.constructEvent(raw, req.headers.get('stripe-signature') || '', env('STRIPE_WEBHOOK_SECRET'));
  } catch (e) {
    return json({ error: 'Firma non valida' }, 400);
  }
  const o = event.data.object;
  switch (event.type) {
    case 'customer.subscription.created':
    case 'customer.subscription.updated':
    case 'customer.subscription.deleted':
    case 'customer.subscription.paused':
    case 'customer.subscription.resumed':
    case 'customer.subscription.trial_will_end':
      // rilegge l'abbonamento: gli eventi possono arrivare fuori ordine
      await syncSubscription(await stripe().subscriptions.retrieve(o.id));
      break;
    case 'checkout.session.completed':
      if (o.subscription) await syncSubscription(await stripe().subscriptions.retrieve(o.subscription));
      break;
    case 'customer.updated':
      await syncCustomer(o);
      break;
  }
  return json({ received: true });
});
