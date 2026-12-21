import { $, session, api, msg } from '/mm.js';

const esc = (t) => String(t ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const day = (t) => (t ? new Date(typeof t === 'number' ? t * 1000 : t).toLocaleDateString('it-IT', { day: 'numeric', month: 'short', year: 'numeric' }) : '');

function planLabel(u) {
  if (u.status === 'invite') return `Pro · buono ${u.inviteUntil ? (u.inviteDays ? u.inviteDays + ' gg, ' : '') + 'fino al ' + day(u.inviteUntil) : 'senza scadenza'}${u.inviteSince ? ' (dal ' + day(u.inviteSince) + ')' : ''}${u.hasSubscription ? ' · abbonamento sospeso' : ''}`;
  if (u.plan === 'pro') return (u.trial ? 'Pro · prova fino al ' : 'Pro · paga, rinnovo ') + day(u.until) + (u.invite ? ' (+ invito)' : '');
  return u.status === 'paused' ? 'Free (prova finita)' : 'Free';
}

// il menu mostra sempre la scelta attuale (non torna a "Regala Pro…")
function inviteSelect(u) {
  const cur = !u.invite ? '' : !u.inviteUntil ? 'forever' : String(u.inviteDays || '');
  const opts = [['', 'Nessun buono'], ['forever', 'Senza scadenza'], ['30', '30 giorni'], ['90', '3 mesi'], ['365', '1 anno']];
  if (cur && !opts.some(([v]) => v === cur)) opts.push([cur, cur + ' giorni']);
  return `<select data-u="${esc(u.id)}" data-cur="${esc(cur)}">${opts.map(([v, t]) => `<option value="${v}"${v === cur ? ' selected' : ''}>${t}</option>`).join('')}</select>`;
}
function render(d) {
  $('#users').innerHTML = `<div class="tr th"><span>Account</span><span>Piano</span><span>Postazioni</span><span>Buono Pro</span></div>` +
    d.users.map((u) => `<div class="tr">
      <span>${esc(u.email)}${u.note ? `<br><span class="small">${esc(u.note)}</span>` : ''}<br><span class="small">iscritto ${esc(day(u.created))}${u.confirmed ? '' : ' · email non confermata'}</span></span>
      <span>${esc(planLabel(u))}</span>
      <span>${u.devices}${u.lastSeen ? `<br><span class="small">visto ${esc(day(u.lastSeen))}</span>` : ''}</span>
      <span>${inviteSelect(u)}</span></div>`).join('');
  $('#codes').innerHTML = d.codes.length ? `<div class="tr th"><span>Codice</span><span>Per chi</span><span>Durata</span><span>Stato</span></div>` +
    d.codes.map((c) => `<div class="tr">
      <span class="mono">MM-····-····-${esc(c.hint)}<br><span class="small">${esc(day(c.created_at))}</span></span>
      <span>${esc(c.note || '')}</span>
      <span>${c.days ? c.days + ' giorni' : 'Senza scadenza'}</span>
      <span>${c.revoked_at ? 'Annullato' : c.redeemed_by ? 'Usato da ' + esc(c.redeemedEmail || 'account eliminato') + '<br><span class="small">' + esc(day(c.redeemed_at)) + '</span>' : `Libero <button class="btn ghost sm" data-rev="${esc(c.id)}">Annulla</button>`}</span></div>`).join('')
    : '<p class="small">Ancora nessun codice.</p>';
}

async function run(data, okText) {
  try { const d = await api('admin', data); if (d.users) render(d); if (okText) msg($('#m'), okText); return d; }
  catch (e) { msg($('#m'), e.message, true); }
}

$('#mk').onsubmit = async (e) => {
  e.preventDefault();
  const btn = e.submitter; btn.disabled = true;
  const r = await run({ action: 'create', count: +$('#count').value || 1, days: $('#dur').value ? +$('#dur').value : null, note: $('#note').value.trim() });
  btn.disabled = false;
  if (!r?.codes) return;
  $('#newCodes').innerHTML = `<div class="new-codes">${r.codes.map((c) => `<div class="nc"><span class="mono">${esc(c)}</span><button class="btn ghost sm" data-copy="${esc(c)}">Copia</button></div>`).join('')}
    <p class="small">Mandali subito: dopo aver lasciato questa pagina non li vedrai più per intero.</p></div>`;
  run({ action: 'list' });
};
document.addEventListener('click', async (e) => {
  const cp = e.target.closest('[data-copy]');
  if (cp) { await navigator.clipboard.writeText(cp.dataset.copy).catch(() => {}); cp.textContent = 'Copiato'; return; }
  const rv = e.target.closest('[data-rev]');
  if (rv) {
    if (!rv.dataset.sure) { rv.dataset.sure = 1; rv.textContent = 'Sicuro?'; return; }
    rv.disabled = true; run({ action: 'revoke-code', id: rv.dataset.rev }, 'Codice annullato.');
  }
});
document.addEventListener('change', (e) => {
  const s = e.target.closest('select[data-u]');
  if (!s || s.value === s.dataset.cur) return;
  const v = s.value || 'off';
  run(v === 'off' ? { action: 'set-invite', userId: s.dataset.u, mode: 'off' }
    : v === 'forever' ? { action: 'set-invite', userId: s.dataset.u, mode: 'forever' }
    : { action: 'set-invite', userId: s.dataset.u, mode: 'days', days: +v }, v === 'off' ? 'Buono tolto. Le app collegate se ne accorgono alla prossima connessione.' : 'Buono aggiornato. Le app collegate se ne accorgono alla prossima connessione.');
});

(async () => {
  if (!(await session())) { location.href = '/account?next=' + encodeURIComponent('/admin'); return; }
  const d = await run({ action: 'list' });
  if (!d) { $('#gate').textContent = 'Questa pagina è solo per l\'amministratore.'; return; }
  $('#gate').remove(); $('#panel').classList.remove('hidden');
})();
