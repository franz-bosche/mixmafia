// ======================= Cuffia: preascolto dei deck e uscite audio =======================
// Il deck si ascolta prima del fader (con gain, EQ e filtro). Brano in cuffia e master passano dallo stesso limitatore,
// così in cuffia restano allineati fra loro. Tre modi: seconda uscita, canali 3-4 della stessa scheda, cavo a Y (master a sinistra, cuffia a destra).
const Phones = {
  K: 'mmPhones', s: { mode: 'off', dev: '', main: '', mix: 0.3, vol: 0.7 }, cue: { A: false, B: false }, n: null, devs: [], extra: [],
  init() {
    try { const v = JSON.parse(localStorage.getItem(this.K) || '{}'); for (const k of ['mode', 'dev', 'main']) if (typeof v[k] === 'string') this.s[k] = v[k]; for (const k of ['mix', 'vol']) if (v[k] >= 0 && v[k] <= 1) this.s[k] = +v[k]; } catch (e) { }
    if (!['off', 'dev', 'ch34', 'split'].includes(this.s.mode)) this.s.mode = 'off';
    const c = audio(), G = (v) => { const g = c.createGain(); g.gain.value = v; return g; };
    const n = this.n = { A: G(0), B: G(0), cue: G(1), mas: G(0), lim: c.createDynamicsCompressor(), out: G(0) };
    n.lim.threshold.value = -4; n.lim.knee.value = 0; n.lim.ratio.value = 20; n.lim.attack.value = 0.002; n.lim.release.value = 0.12;
    for (const id of ['A', 'B']) { decks[id].ch.autoLP.connect(n[id]); n[id].connect(n.cue); }
    master.connect(n.mas); n.cue.connect(n.lim); n.mas.connect(n.lim); n.lim.connect(n.out);
    const row = this.row = document.createElement('div'); row.className = 'phones';
    row.innerHTML = `<span class="mlbl">Cuffia</span>${['A', 'B'].map(d => `<button data-pfl="${d}" aria-pressed="false" title="Ascolta il deck ${d} in cuffia, anche con il volume chiuso">${this.IC}${d}</button>`).join('')}
      <label title="Cosa senti in cuffia: tutto a sinistra solo il deck scelto, a destra solo il master"><span>Mix</span><input type="range" data-ph="mix" min="0" max="1" step="0.01" aria-label="Cuffia: deck o master"></label>
      <label title="Volume della cuffia"><span>Vol</span><input type="range" data-ph="vol" min="0" max="1" step="0.01" aria-label="Volume della cuffia"></label>`;
    $('#mixer').append(row);
    row.addEventListener('click', (e) => { const b = e.target.closest('[data-pfl]'); if (b) this.toggle(b.dataset.pfl); });
    row.addEventListener('input', (e) => { const k = e.target.dataset.ph; if (k) { this.s[k] = +e.target.value; this.levels(); this.save(); } });
    row.querySelector('[data-ph=mix]').ondblclick = () => { this.s.mix = 0.3; this.levels(); this.save(); };
    const ov = $('#settings');
    ov.addEventListener('change', (e) => { const k = e.target.dataset.phs; if (k) { this.s[k] = e.target.value; this.save(); this.route(true).then(() => Settings.render()); } });
    ov.addEventListener('click', (e) => { const b = e.target.closest('[data-pha]'); if (!b) return; if (b.dataset.pha === 'find') this.find(true).then(() => Settings.render()); else this.test(b.dataset.pha === 'phones'); });
    if (navigator.mediaDevices && navigator.mediaDevices.addEventListener) navigator.mediaDevices.addEventListener('devicechange', () => this.find().then(() => { if (this.s.mode !== 'off') this.route(); Settings.render(); }));
    this.levels(); this.find().then(() => this.route());
  },
  IC: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 15v-3a8 8 0 0 1 16 0v3"/><rect x="3" y="14" width="4.5" height="6" rx="1.6"/><rect x="16.5" y="14" width="4.5" height="6" rx="1.6"/></svg>',
  save() { try { localStorage.setItem(this.K, JSON.stringify(this.s)); } catch (e) { } },
  toggle(id, v) {
    if (this.s.mode === 'off') { toast('Prima scegli dove colleghi la cuffia'); Settings.open('audio'); return; }
    this.cue[id] = v == null ? !this.cue[id] : v; this.levels();
  },
  levels() {
    const n = this.n, t = ctx.currentTime, set = (p, v) => p.setTargetAtTime(v, t, 0.012), on = this.s.mode !== 'off';
    for (const id of ['A', 'B']) { set(n[id].gain, this.cue[id] ? 1 : 0); const b = this.row.querySelector(`[data-pfl=${id}]`); b.classList.toggle('on', on && this.cue[id]); b.setAttribute('aria-pressed', on && this.cue[id]); }
    set(n.cue.gain, Math.cos(this.s.mix * Math.PI / 2)); set(n.mas.gain, Math.sin(this.s.mix * Math.PI / 2)); set(n.out.gain, this.s.vol * this.s.vol);
    for (const k of ['mix', 'vol']) this.row.querySelector(`[data-ph=${k}]`).value = this.s[k]; this.row.classList.toggle('off', !on);
  },
  // i nomi delle uscite il browser li dà solo dopo il permesso audio: si chiede quando si preme "Trova", e il microfono si chiude subito
  async find(ask) {
    const md = navigator.mediaDevices; if (!md || !md.enumerateDevices) return;
    try {
      if (ask) { const s = await md.getUserMedia({ audio: true }); s.getTracks().forEach(t => t.stop()); }
    } catch (e) { toast('Senza il permesso audio il browser non mostra le uscite. Il cavo a Y funziona lo stesso', 5000); }
    try { this.devs = (await md.enumerateDevices()).filter(d => d.kind === 'audiooutput' && d.deviceId && d.deviceId !== 'communications'); } catch (e) { }
  },
  // stacca tutto e ricollega secondo il modo scelto. outBus resta collegato al registratore: il mix registrato non cambia mai
  route(user) { return this._r = (this._r || Promise.resolve()).then(() => this.wire(user)).catch(e => console.warn(e)); },
  async wire(user) {
    const c = ctx, n = this.n, D = c.destination, s = this.s;
    try { if (c.setSinkId && (c.sinkId || '') !== s.main) await c.setSinkId(s.main); } catch (e) { if (user) toast('Uscita del master non disponibile: uso quella del computer'); s.main = ''; try { await c.setSinkId(''); } catch (x) { } }
    let el = null, st = null;
    if (s.mode === 'dev') {
      st = c.createMediaStreamDestination(); el = new Audio(); el.srcObject = st.stream;
      try { if (!s.dev || !el.setSinkId) throw new Error('nessuna uscita'); await el.setSinkId(s.dev); } catch (e) { el = null; if (user) toast(s.dev ? 'Uscita della cuffia non disponibile' : 'Scegli l\'uscita della cuffia'); }
    }
    if (s.mode === 'ch34' && D.maxChannelCount < 4) { if (user) toast('Questa scheda audio ha solo due canali: scegli un altro modo', 5000); s.mode = 'off'; this.save(); }
    try { outBus.disconnect(D); } catch (e) { } if (this.direct) try { outBus.disconnect(this.direct); } catch (e) { }
    n.out.disconnect(); for (const x of this.extra) x.disconnect(); this.extra = []; this.direct = null; if (this.el) { this.el.pause(); this.el.srcObject = null; } this.el = null;
    const wide = s.mode === 'ch34'; try { D.channelCount = wide ? 4 : Math.min(2, D.maxChannelCount || 2); D.channelInterpretation = wide ? 'discrete' : 'speakers'; } catch (e) { }
    if (s.mode === 'ch34') {
      const m = c.createChannelMerger(4), a = c.createChannelSplitter(2), b = c.createChannelSplitter(2); outBus.connect(a); n.out.connect(b);
      a.connect(m, 0, 0); a.connect(m, 1, 1); b.connect(m, 0, 2); b.connect(m, 1, 3); m.connect(D); this.direct = a; this.extra = [a, b, m];
    } else if (s.mode === 'split') {
      const mono = () => { const g = c.createGain(); g.channelCount = 1; g.channelCountMode = 'explicit'; return g; }, a = mono(), b = mono(), m = c.createChannelMerger(2);
      outBus.connect(a); n.out.connect(b); a.connect(m, 0, 0); b.connect(m, 0, 1); m.connect(D); this.direct = a; this.extra = [a, b, m];
    } else { outBus.connect(D); if (el) { n.out.connect(st); this.el = el; this.extra = [st]; el.play().catch(() => { const go = () => { if (this.el === el) el.play().catch(() => { }); }; document.addEventListener('pointerdown', go, { once: true }); }); } }
    this.levels();
  },
  test(ph) { // un colpetto, per capire da dove esce
    resumeAudio(); const o = ctx.createOscillator(), g = ctx.createGain(), t = ctx.currentTime + 0.05; o.frequency.value = ph ? 880 : 440; g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.25, t + 0.01); g.gain.exponentialRampToValueAtTime(0.001, t + 0.5);
    o.connect(g); g.connect(ph ? this.n.out : outBus); o.start(t); o.stop(t + 0.6); o.onended = () => g.disconnect();
  },
  html() {
    const s = this.s, opt = (cur, first) => `<option value="">${first}</option>` + this.devs.filter(d => d.deviceId !== 'default').map(d => `<option value="${escapeHtml(d.deviceId)}" ${d.deviceId === cur ? 'selected' : ''}>${escapeHtml(d.label || 'Uscita senza nome')}</option>`).join('') + (cur && !this.devs.some(d => d.deviceId === cur) ? `<option value="${escapeHtml(cur)}" selected>Uscita non collegata</option>` : '');
    const mode = `<select data-phs="mode">${[['off', 'Spenta'], ['dev', 'Un\'altra uscita del computer'], ['ch34', 'Canali 3-4 della console o scheda audio'], ['split', 'Cavo a Y: master a sinistra, cuffia a destra']].map(([v, l]) => `<option value="${v}" ${v === s.mode ? 'selected' : ''}>${l}</option>`).join('')}</select>`;
    return `<h3>Audio e cuffia</h3><div class="st-hint">In cuffia senti il prossimo brano prima del pubblico. La registrazione resta sempre quella del master.</div>` +
      Settings.row('Cuffia', mode, s.mode === 'split' ? 'Il master esce in mono dal canale sinistro' : s.mode === 'dev' ? 'Può arrivare con un leggero ritardo rispetto alle casse, ma deck e master in cuffia sono allineati fra loro. Evita il Bluetooth' : 'Con un controller DJ di solito sono i canali 3-4') +
      (s.mode === 'dev' ? Settings.row('Uscita cuffia', `<select data-phs="dev">${opt(s.dev, 'Scegli…')}</select>`) : '') +
      (ctx.setSinkId ? Settings.row('Uscita master', `<select data-phs="main">${opt(s.main, 'Quella del computer')}</select>`) : '') +
      Settings.row('Prova', `<button data-pha="find">Trova le uscite</button><button data-pha="master">Suono master</button><button data-pha="phones" ${s.mode === 'off' ? 'disabled' : ''}>Suono cuffia</button>`, 'Per vedere i nomi delle uscite il browser chiede il permesso del microfono: non viene registrato niente');
  }
};
queueMicrotask(() => { Phones.init(); if (window.__dj) window.__dj.Phones = Phones; });
