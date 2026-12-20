import { sb, cfg, $, session, api, msg } from '/mm.js';

const params = new URLSearchParams(location.search);
let signup = params.has('signup');
const next = params.get('next');       // es. /collega?code=...

function authMode() {
  $('#authTitle').textContent = signup ? 'Crea il tuo account' : 'Accedi';
  $('#authSub').textContent = signup ? 'Prova Pro gratis per 30 giorni, senza carta.' : 'Bentornato.';
  $('#authBtn').textContent = signup ? 'Crea account' : 'Accedi';
  $('#pw').autocomplete = signup ? 'new-password' : 'current-password';
  $('#switch').textContent = signup ? 'Hai già un account? Accedi' : 'Non hai un account? Iscriviti e prova Pro 30 giorni';
}
$('#switch').onclick = (e) => { e.preventDefault(); signup = !signup; authMode(); };
const redirectTo = location.origin + '/account' + (next ? '?next=' + encodeURIComponent(next) : '');

$('#authForm').onsubmit = async (e) => {
  e.preventDefault();
  const email = $('#email').value.trim(), password = $('#pw').value;
  $('#authBtn').disabled = true; msg($('#authMsg'), '');
  try {
    if (signup) {
      const { data, error } = await sb.auth.signUp({ email, password, options: { emailRedirectTo: redirectTo } });
      if (error) throw error;
      if (!data.session) return msg($('#authMsg'), 'Ti abbiamo mandato un link a ' + email + '. Aprilo per confermare l\'email e attivare la prova.');
    } else {
      const { error } = await sb.auth.signInWithPassword({ email, password });
      if (error) throw error;
    }
    await show();
  } catch (err) {
    msg($('#authMsg'), /invalid login/i.test(err.message) ? 'Email o password non corretti.' : err.message, true);
  } finally { $('#authBtn').disabled = false; }
};
$('#google').onclick = () => sb.auth.signInWithOAuth({ provider: 'google', options: { redirectTo } });
$('#forgot').onclick = async (e) => {
  e.preventDefault();
  const email = $('#email').value.trim();
  if (!email) return msg($('#authMsg'), 'Scrivi prima la tua email.', true);
  await sb.auth.resetPasswordForEmail(email, { redirectTo: location.origin + '/account' });
  msg($('#authMsg'), 'Se l\'email è registrata riceverai un link per scegliere una nuova password.');
};
$('#logout').onclick = async () => { await sb.auth.signOut(); localStorage.removeItem('mm_device'); location.href = '/'; };

const fmt = (t) => new Date(t * 1000).toLocaleDateString('it-IT', { day: 'numeric', month: 'long', year: 'numeric' });
const daysLeft = (t) => Math.max(0, Math.ceil((t * 1000 - Date.now()) / 864e5));

function renderPlan(p) {
  const pro = p.plan === 'pro';
  $('#planBadge').textContent = pro ? (p.trial ? 'Pro · prova' : 'Pro') : 'Free';
  $('#planBadge').className = 'badge' + (pro ? ' pro' : '');
  const btn = $('#billBtn'); btn.classList.remove('hidden'); btn.className = 'btn grad';
  let text = '', note = '';
  if (p.trial) {
    text = `Prova gratuita: ancora ${daysLeft(p.until)} giorni (fino al ${fmt(p.until)}). Automix, mashup e registrazione sono attivi.`;
    if (p.hasPaymentMethod) { btn.textContent = 'Gestisci abbonamento'; btn.dataset.a = 'portal'; btn.className = 'btn ghost'; note = `Dal ${fmt(p.until)} paghi 12 € al mese. Disdici quando vuoi.`; }
    else { btn.textContent = 'Aggiungi una carta per continuare dopo la prova'; btn.dataset.a = 'subscribe'; note = 'Senza carta, a fine prova MixMafia torna Free: niente automix e mashup.'; }
  } else if (pro) {
    text = p.cancelAtPeriodEnd ? `Pro attivo fino al ${fmt(p.until)}, poi torni a Free.` : `Pro attivo. Prossimo rinnovo il ${fmt(p.until)}: 12 €.`;
    if (p.status === 'past_due') text = 'Il pagamento non è andato a buon fine: aggiorna la carta per non perdere Pro.';
    btn.textContent = 'Gestisci abbonamento'; btn.dataset.a = 'portal'; btn.className = 'btn ghost';
  } else {
    text = p.trialUsed ? 'La prova è finita: ora usi MixMafia Free (due deck, libreria, analisi BPM e tonalità).' : 'Stai usando MixMafia Free.';
    btn.textContent = p.status === 'paused' ? 'Rinnova Pro · 12 €/mese' : 'Passa a Pro · 12 €/mese'; btn.dataset.a = 'subscribe';
    note = 'Pro sblocca automix, mashup e registrazione del mix.';
  }
  $('#planText').textContent = text; $('#billNote').textContent = note;
}

$('#billBtn').onclick = async () => {
  $('#billBtn').disabled = true;
  try { location.href = (await api('billing', { action: $('#billBtn').dataset.a })).url; }
  catch (e) { msg($('#meMsg'), e.message, true); $('#billBtn').disabled = false; }
};
$('#openWeb').onclick = async () => {
  try {
    const { device_token } = await api('device', { action: 'web' });
    localStorage.setItem('mm_device', device_token);
    location.href = '/player/';
  } catch (e) { msg($('#meMsg'), e.message, true); }
};

async function show() {
  const s = await session();
  if (!s) { $('#auth').classList.remove('hidden'); $('#me').classList.add('hidden'); authMode(); return; }
  if (next && next.startsWith('/')) { location.href = next; return; }
  $('#auth').classList.add('hidden'); $('#me').classList.remove('hidden'); $('#logout').classList.remove('hidden');
  $('#who').textContent = 'Accesso come ' + s.user.email;
  if (cfg.downloadWin) $('#dlWin').href = cfg.downloadWin; else { $('#dlWin').removeAttribute('href'); $('#dlWin').textContent = 'Versione Windows in arrivo'; $('#dlWin').classList.add('ghost'); }
  try {
    let p = await api('license');
    if (p.status === 'none' && !p.trialUsed) p = await api('start-trial');   // la prova parte alla prima apertura dell'account
    renderPlan(p);
    if (params.has('ok')) msg($('#meMsg'), 'Fatto. Se hai appena pagato, lo stato si aggiorna entro qualche secondo.');
  } catch (e) { msg($('#meMsg'), e.message, true); }
}
sb.auth.onAuthStateChange((ev) => { if (ev === 'SIGNED_IN') show(); });
show();
