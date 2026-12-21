import { sb, cfg, $, session, api, msg } from '/mm.js';

const params = new URLSearchParams(location.search);
let signup = params.has('signup');
const next = params.get('next');       // es. /collega?code=...

function authMode() {
  $('#authTitle').textContent = signup ? 'Entra in MixMafia' : 'Bentornato';
  $('#authSub').textContent = signup ? 'Crea l\'account in un minuto e prova Pro gratis per 30 giorni.' : 'Accedi per riprendere da dove avevi lasciato.';
  $('#authBtn').textContent = signup ? 'Crea account e inizia la prova' : 'Accedi';
  $('#googleTxt').textContent = signup ? 'Iscriviti con Google' : 'Continua con Google';
  $('#pw').autocomplete = signup ? 'new-password' : 'current-password';
  $('#forgot').classList.toggle('hidden', signup);
  $('#authPerks').classList.toggle('hidden', !signup);
  $('#switch').textContent = signup ? 'Hai già un account? Accedi' : 'Non hai un account? Iscriviti gratis';
  document.querySelectorAll('.auth-tabs [data-mode]').forEach((b) => b.setAttribute('aria-selected', String((b.dataset.mode === 'signup') === signup)));
  $('.auth-tabs').dataset.on = signup ? 'signup' : 'login';
  msg($('#authMsg'), '');
}
$('#switch').onclick = (e) => { e.preventDefault(); signup = !signup; authMode(); };
document.querySelectorAll('.auth-tabs [data-mode]').forEach((b) => { b.onclick = () => { signup = b.dataset.mode === 'signup'; authMode(); }; });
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
$('#google').onclick = async () => {
  const { error } = await sb.auth.signInWithOAuth({ provider: 'google', options: { redirectTo } });
  if (error) msg($('#authMsg'), /provider is not enabled|Unsupported provider/i.test(error.message) ? 'L\'accesso con Google sarà attivo a breve. Per ora usa l\'email.' : error.message, true);
};
$('#forgot').onclick = async (e) => {
  e.preventDefault();
  const email = $('#email').value.trim();
  if (!email) return msg($('#authMsg'), 'Scrivi prima la tua email.', true);
  await sb.auth.resetPasswordForEmail(email, { redirectTo: location.origin + '/account' });
  msg($('#authMsg'), 'Se l\'email è registrata riceverai un link per scegliere una nuova password.');
};
$('#logout').onclick = async () => { await sb.auth.signOut(); localStorage.removeItem('mm_device'); localStorage.removeItem('mm_acc_name'); localStorage.removeItem('mm_acc_avatar'); location.href = '/'; };

const fmt = (t) => new Date(t * 1000).toLocaleDateString('it-IT', { day: 'numeric', month: 'long', year: 'numeric' });
// "senza scadenza" oppure "per 3 mesi, fino al 21 marzo 2027"
function inviteLen(p) {
  if (!p.inviteUntil) return 'senza scadenza';
  const d = p.inviteDays, dur = !d ? '' : d % 365 === 0 ? (d / 365 === 1 ? '1 anno' : d / 365 + ' anni') : d % 30 === 0 && d >= 60 ? d / 30 + ' mesi' : d === 30 ? '1 mese' : d + ' giorni';
  return (dur ? 'per ' + dur + ', ' : '') + 'fino al ' + fmt(p.inviteUntil);
}
const daysLeft = (t) => Math.max(0, Math.ceil((t * 1000 - Date.now()) / 864e5));

function renderPlan(p) {
  lastPlan = p;
  const pro = p.plan === 'pro';
  $('#planBadge').textContent = pro ? (p.trial ? 'Pro · prova' : 'Pro') : 'Free';
  $('#planBadge').className = 'badge' + (pro ? ' pro' : '');
  const btn = $('#billBtn'); btn.classList.remove('hidden'); btn.className = 'btn grad';
  let text = '', note = '';
  if (p.status === 'invite') {
    $('#planBadge').textContent = 'Pro · buono';
    text = `Buono attivo: MixMafia Pro ${inviteLen(p)}.`;
    note = p.hasSubscription ? 'Finché il buono è attivo il tuo abbonamento è sospeso: nessun addebito.' : '';
    btn.textContent = 'Gestisci abbonamento'; btn.dataset.a = 'portal'; btn.className = 'btn ghost';
  } else if (p.trial) {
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
  try {
    if ($('#billBtn').dataset.a === 'subscribe') await payModal();
    else await manageModal();
  } catch (e) { msg($('#meMsg'), e.message, true); }
  $('#billBtn').disabled = false;
};

// --- finestre MixMafia (pagamento e gestione abbonamento) ---
// Si aprono subito in alto, col logo visibile; il contenuto lungo scorre (mouse, tastiera, touch).
let stripeJs;
function loadStripe() {
  return (stripeJs ||= new Promise((ok, ko) => {
    const s = document.createElement('script'); s.src = 'https://js.stripe.com/v3/';
    s.onload = ok; s.onerror = () => { stripeJs = null; ko(new Error('Non riesco a caricare i pagamenti, riprova.')); };
    document.head.append(s);
  }));
}
let lastPlan = null;
const esc = (t) => String(t ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
function sheet(title, body) {
  const ov = document.createElement('div'); ov.className = 'pay-ov';
  ov.innerHTML = `<div class="pay card" role="dialog" aria-modal="true" aria-label="${esc(title)}" tabindex="-1">
    <div class="pay-head"><img src="/logo.svg" alt=""><span class="sp"></span><span class="name">MixMafia</span><button class="pay-x" data-x aria-label="Chiudi">×</button></div>
    ${body}<div class="msg" data-m></div></div>`;
  document.body.append(ov); document.body.classList.add('noscroll');
  const box = ov.querySelector('.pay');
  ov.scrollTop = 0; box.focus({ preventScroll: true });
  requestAnimationFrame(() => ov.classList.add('in'));
  const close = () => { ov.remove(); document.body.classList.remove('noscroll'); };
  ov.querySelectorAll('[data-x]').forEach((x) => x.addEventListener('click', close));
  ov.addEventListener('click', (e) => { if (e.target === ov) close(); });
  ov.addEventListener('keydown', (e) => { if (e.key === 'Escape') close(); });
  return { ov, close, m: ov.querySelector('[data-m]'), $: (q) => ov.querySelector(q) };
}
const appearance = { theme: 'night', variables: { colorPrimary: '#a78bfa', colorBackground: '#0e1118', colorText: '#eef0f6', colorDanger: '#ff6b81', borderRadius: '12px', fontFamily: '-apple-system, Segoe UI, Inter, Roboto, sans-serif' } };

// mode 'subscribe' = attiva/rinnova Pro, 'card' = cambia solo la carta
async function payModal(mode = 'subscribe', onDone) {
  const p = lastPlan || {};
  const when = p.trial && p.until ? new Date(p.until * 1000).toLocaleDateString('it-IT', { day: 'numeric', month: 'long' }) : null;
  const card = mode === 'card';
  // la finestra compare subito; Stripe si carica mentre la guardi
  const setup = api('setup-intent'); loadStripe().catch(() => {});
  const w = sheet(card ? 'Cambia carta' : 'MixMafia Pro', card
    ? `<h2>Cambia carta</h2><p class="small">La nuova carta verrà usata dai prossimi rinnovi.</p>`
    : `<h2>MixMafia Pro</h2><div class="price">12 € <small>al mese</small></div>
       <p class="small">${when ? 'Nessun addebito oggi: il primo pagamento è il ' + when + ', alla fine della prova.' : 'Addebito di 12 € oggi, poi ogni mese. Disdici quando vuoi.'}</p>`);
  w.$('.msg').insertAdjacentHTML('beforebegin', `<div class="pe-wrap"><div class="pe-load"><span></span><span></span><span></span></div><div id="pe"></div></div>
    <div class="row"><button class="btn ghost" data-x>Annulla</button><button class="btn grad" data-ok disabled>${card ? 'Salva carta' : when ? 'Conferma' : 'Abbonati · 12 €'}</button></div>
    <p class="small pay-foot">Pagamenti sicuri con Stripe. MixMafia non vede il numero della carta.</p>`);
  w.ov.querySelectorAll('[data-x]').forEach((x) => x.addEventListener('click', w.close));
  let stripe, elements;
  try {
    const { clientSecret, publishableKey } = await setup;
    if (!publishableKey) throw new Error('I pagamenti non sono ancora attivi.');
    await loadStripe();
    stripe = window.Stripe(publishableKey);
    elements = stripe.elements({ clientSecret, appearance, locale: 'it' });
    const pe = elements.create('payment', { layout: 'tabs' });
    pe.on('ready', () => { w.$('.pe-load').remove(); w.$('#pe').classList.add('in'); w.$('[data-ok]').disabled = false; });
    pe.mount(w.$('#pe'));
  } catch (e) { w.$('.pe-load')?.remove(); msg(w.m, e.message, true); return; }
  const ok = w.$('[data-ok]');
  ok.onclick = async () => {
    ok.disabled = true; ok.classList.add('busy'); msg(w.m, '');
    const { error, setupIntent } = await stripe.confirmSetup({ elements, redirect: 'if_required', confirmParams: { return_url: location.origin + '/account' } });
    if (error) { msg(w.m, error.message || 'Carta non valida', true); ok.disabled = false; ok.classList.remove('busy'); return; }
    try {
      const plan = await api('activate', { setupIntent: setupIntent.id, mode });
      renderPlan(plan); w.close();
      msg($('#meMsg'), card ? 'Carta aggiornata.' : plan.trial ? 'Carta salvata: Pro continua anche dopo la prova.' : 'Benvenuto in MixMafia Pro!');
      onDone?.();
    } catch (e) { msg(w.m, e.message, true); ok.disabled = false; ok.classList.remove('busy'); }
  };
}

async function manageModal() {
  const w = sheet('Il tuo abbonamento', `<h2>Il tuo abbonamento</h2><div data-body><div class="pe-load"><span></span><span></span><span></span></div></div>`);
  const money = (c, cur) => (c / 100).toLocaleString('it-IT', { style: 'currency', currency: (cur || 'eur').toUpperCase() });
  const day = (t) => new Date(t * 1000).toLocaleDateString('it-IT', { day: 'numeric', month: 'long', year: 'numeric' });
  async function load() {
    let d;
    try { d = await api('subscription', { action: 'info' }); } catch (e) { w.$('[data-body]').innerHTML = ''; return msg(w.m, e.message, true); }
    const p = d.plan; renderPlan(p);
    const state = p.status === 'invite'
      ? `Buono attivo${p.inviteSince ? ' dal ' + day(p.inviteSince) : ''}: MixMafia Pro ${inviteLen(p)}.` + (p.hasSubscription ? ' Intanto il rinnovo dell\'abbonamento è sospeso: niente addebiti finché dura il buono.' + (p.inviteUntil ? ' Riprende dopo il ' + day(p.inviteUntil) + ', solo se hai una carta salvata.' : '') : '')
      : p.trial ? `Prova gratuita fino al ${day(p.until)}, poi 12 € al mese.`
      : p.cancelAtPeriodEnd ? `Disdetto: Pro resta attivo fino al ${day(p.until)}, poi torni a Free.`
      : p.status === 'past_due' ? 'L\'ultimo pagamento non è andato a buon fine: cambia la carta per non perdere Pro.'
      : p.plan === 'pro' ? `Pro attivo. Prossimo rinnovo il ${day(p.until)}: 12 €.` : 'Abbonamento non attivo.';
    const c = d.card;
    const brand = c ? (c.brand || '').replace(/^./, (x) => x.toUpperCase()) : '';
    w.$('[data-body]').innerHTML = `
      <p class="small">${esc(state)}</p>
      <div class="mg-sec"><div class="mg-row"><div><div class="mg-k">Metodo di pagamento</div>
        <div>${c ? esc(brand) + (c.last4 ? ' •••• ' + esc(c.last4) : '') + (c.exp ? ' <span class="small">scade ' + esc(c.exp) + '</span>' : '') : '<span class="small">Nessuna carta</span>'}</div></div>
        <button class="btn ghost sm" data-card>${c ? 'Cambia' : 'Aggiungi'}</button></div></div>
      <div class="mg-sec"><div class="mg-k">Ricevute</div>
        ${d.invoices.length ? d.invoices.map((i) => `<div class="mg-row inv"><span>${esc(new Date(i.date * 1000).toLocaleDateString('it-IT', { day: 'numeric', month: 'short', year: 'numeric' }))}</span><span>${esc(money(i.amount, i.currency))}</span>
          <span class="small">${i.status === 'paid' ? 'Pagata' : i.status === 'open' ? 'Da pagare' : esc(i.status)}</span>
          ${i.pdf ? `<a class="small" href="${esc(i.pdf)}" target="_blank" rel="noopener">PDF</a>` : '<span></span>'}</div>`).join('')
          : '<p class="small">Nessuna ricevuta: la prima arriva col primo pagamento.</p>'}</div>
      <div class="mg-sec">${p.cancelAtPeriodEnd
        ? '<button class="btn grad" data-resume>Riattiva l\'abbonamento</button>'
        : p.plan === 'pro' && p.hasSubscription && p.status !== 'invite' ? '<button class="btn ghost danger" data-cancel>Disdici abbonamento</button>' : ''}</div>
      <p class="small pay-foot"><a href="#" data-portal>Altre opzioni (dati di fatturazione, partita IVA)</a></p>`;
    w.$('[data-card]').onclick = () => { w.close(); payModal(c ? 'card' : 'subscribe', () => manageModal()); };
    const cancel = w.$('[data-cancel]');
    if (cancel) cancel.onclick = async () => {
      if (!cancel.dataset.sure) {   // conferma con un secondo clic, senza finestre del browser
        cancel.dataset.sure = 1; cancel.textContent = `Sì, disdici (Pro resta fino al ${day(p.until)})`; return;
      }
      cancel.disabled = true;
      try { renderPlan((await api('subscription', { action: 'cancel' })).plan); await load(); } catch (e) { msg(w.m, e.message, true); cancel.disabled = false; }
    };
    const resume = w.$('[data-resume]');
    if (resume) resume.onclick = async () => {
      resume.disabled = true;
      try { renderPlan((await api('subscription', { action: 'resume' })).plan); await load(); msg(w.m, 'Abbonamento riattivato.'); } catch (e) { msg(w.m, e.message, true); resume.disabled = false; }
    };
    w.$('[data-portal]').onclick = async (e) => {
      e.preventDefault();
      try { location.href = (await api('billing', { action: 'portal' })).url; } catch (er) { msg(w.m, er.message, true); }
    };
  }
  await load();
}
// --- profilo DJ: la foto si ritaglia quadrata e si riduce a 128 px qui nel browser ---
let djAvatar;          // undefined = non cambiata, null = tolta, stringa = nuova
function showDj(p) {
  if (p.name !== undefined) $('#djName').value = p.name || '';
  const a = djAvatar !== undefined ? djAvatar : p.avatar;
  $('#djAv').src = a || ''; $('#djAv').classList.toggle('hidden', !a); $('#djAvPh').classList.toggle('hidden', !!a); $('#djDel').classList.toggle('hidden', !a);
}
function shrink(file) {
  return new Promise((ok, ko) => {
    const img = new Image(); const url = URL.createObjectURL(file);
    img.onload = () => {
      const c = document.createElement('canvas'); c.width = c.height = 128;
      const side = Math.min(img.width, img.height);
      c.getContext('2d').drawImage(img, (img.width - side) / 2, (img.height - side) / 2, side, side, 0, 0, 128, 128);
      URL.revokeObjectURL(url); ok(c.toDataURL('image/jpeg', 0.85));
    };
    img.onerror = () => ko(new Error('Immagine non leggibile'));
    img.src = url;
  });
}
$('#djFile').onchange = async () => {
  const f = $('#djFile').files[0]; if (!f) return;
  try { djAvatar = await shrink(f); showDj({}); } catch (e) { msg($('#meMsg'), e.message, true); }
};
$('#djDel').onclick = () => { djAvatar = null; showDj({}); };
$('#djForm').onsubmit = async (e) => {
  e.preventDefault();
  const b = $('#djForm button[type=submit]'); b.disabled = true;
  try {
    const p = await api('profile', { name: $('#djName').value, ...(djAvatar !== undefined ? { avatar: djAvatar } : {}) });
    djAvatar = undefined; showDj(p); msg($('#meMsg'), 'Profilo DJ salvato.');
  } catch (err) { msg($('#meMsg'), err.message, true); }
  b.disabled = false;
};
$('#codeForm').onsubmit = async (e) => {
  e.preventDefault();
  const code = $('#codeIn').value.trim();
  if (!code) return;
  const b = $('#codeForm button'); b.disabled = true;
  try {
    const p = await api('redeem', { code });
    renderPlan(p); $('#codeIn').value = '';
    msg($('#meMsg'), 'Buono attivato: MixMafia Pro ' + inviteLen(p) + '.');
  } catch (err) { msg($('#meMsg'), err.message, true); }
  b.disabled = false;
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
  if (next && next.startsWith('/') && !next.startsWith('//')) { location.href = next; return; }
  $('#auth').classList.add('hidden'); $('#me').classList.remove('hidden'); $('#logout').classList.remove('hidden');
  $('#who').textContent = 'Accesso come ' + s.user.email;
  if (cfg.downloadWin) $('#dlWin').href = cfg.downloadWin; else { $('#dlWin').removeAttribute('href'); $('#dlWin').textContent = 'Versione Windows in arrivo'; $('#dlWin').classList.add('ghost'); }
  try {
    let p = await api('license');
    if (p.status === 'none' && !p.trialUsed) p = await api('start-trial');   // la prova parte alla prima apertura dell'account
    if (params.get('setup_intent') && params.get('redirect_status') === 'succeeded') {   // ritorno da una verifica della banca
      p = await api('activate', { setupIntent: params.get('setup_intent') });
      history.replaceState(null, '', '/account');
    }
    renderPlan(p); showDj(p);
    if (p.admin) $('#adminLink').classList.remove('hidden');
    setTimeout(() => loadStripe().catch(() => {}), 300);   // pronto prima del clic
    if (params.has('pay') && (p.plan !== 'pro' || (p.trial && !p.hasPaymentMethod))) payModal().catch((e) => msg($('#meMsg'), e.message, true));
    if (params.has('ok')) msg($('#meMsg'), 'Fatto. Se hai appena pagato, lo stato si aggiorna entro qualche secondo.');
  } catch (e) { msg($('#meMsg'), e.message, true); }
}
sb.auth.onAuthStateChange((ev) => { if (ev === 'SIGNED_IN') show(); });
show();
