// ======================= Modalità B2B (jam tra due DJ con MixMafia) =======================
// Uno apre la stanza (è il master: tiene il tempo e la coda), l'altro entra col codice e chi ospita lo fa entrare.
// Dopo l'aggancio dal server i due PC si parlano diretti (WebRTC): ognuno suona dal suo PC nel suo canale del mixer,
// vede i deck del socio come C e D, SYNC si aggancia al brano in onda del socio, coda jam condivisa e riordinabile.
const B2B = (() => {
  const ALPH = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const K = { sess: 'mm_b2b' };
  const COL = { C: '#b08cff', D: '#4fd1c5' };
  let C = null, S = null;           // S = { code, role:'host'|'guest' }
  let partner = null;               // { id, name, photo }
  let pend = [];                    // richieste di ingresso (solo host)
  let link = 'offline', status = '', jam = [], jamSeq = 1, remote = { A: null, B: null, at: 0 }, waves = {};
  let knocked = null, timer = null, pingT = null, lastSent = 0, sig = '', bar = null, sugg = null, sentWave = {};
  const now = () => MMLink.now();
  const linked = () => !!(C && partner);
  const fmtCode = (c) => c.slice(0, 4) + '-' + c.slice(4);
  const cleanCode = (s) => String(s || '').toUpperCase().replace(/[^A-Z0-9]/g, '').replace(/O/g, '0').replace(/I/g, '1').split('').filter((c) => ALPH.includes(c)).join('').slice(0, 8);
  function newCode() { const b = new Uint8Array(8); crypto.getRandomValues(b); return Array.from(b, (x) => ALPH[x & 31]).join(''); }
  const me = () => { const p = Profile.get(); return { name: p.name || 'DJ', photo: p.photo || '' }; };
  const norm = (s) => String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/\(.*?\)|\[.*?\]/g, ' ').replace(/feat\.?|ft\.?/g, ' ').replace(/[^a-z0-9]+/g, ' ').trim();

  // ---------- tempo: ora "udibile" di un istante del contesto audio, in ms epoch ----------
  function epochOf(ct) {
    if (ctx.getOutputTimestamp) { const ts = ctx.getOutputTimestamp(); if (ts.performanceTime) return performance.timeOrigin + ts.performanceTime + (ct - ts.contextTime) * 1000; }
    return now() + (ct - ctx.currentTime + (ctx.outputLatency || ctx.baseLatency || 0)) * 1000;
  }

  // ---------- stanza ----------
  function open(role, code) {
    close(true);
    S = { code, role }; knocked = null; sessionStorage.setItem(K.sess, JSON.stringify(S));
    status = role === 'host' ? '' : 'Busso alla stanza…';
    C = MMLink.join({
      topic: 'mmb-' + code, role: role === 'host' ? 'host' : 'guest', meta: { dev: 'pc', name: me().name },
      onPeers: (l) => {
        if (!S || !C) return;
        const host = l.find((p) => p.role === 'host');
        if (S.role === 'guest') {
          if (!host) { if (partner) { toast(partner.name + ' ha chiuso la stanza'); partner = null; } status = 'Aspetto che la stanza sia aperta…'; }
          else if ((!partner || partner.id !== host.id) && knocked !== host.id) { partner = null; knocked = host.id; status = 'Aspetto che ti faccia entrare…'; C.send('knock', me(), host.id); }
        } else if (partner && !l.some((p) => p.id === partner.id)) { toast(partner.name + ' è uscito dalla jam'); partner = null; remote = { A: null, B: null, at: 0 }; }
        pend = pend.filter((p) => l.some((x) => x.id === p.id));
        paint();
      },
      onLink: (s) => { link = s; paint(); },
      onMsg,
    });
    clearInterval(timer); timer = setInterval(tick, 100);
    clearInterval(pingT); pingT = setInterval(() => partner && C.ping(partner.id), 1500);
    paint();
  }
  function close(silent) {
    if (C) { if (partner) C.send('bye', {}, partner.id); C.close(); }
    C = null; partner = null; pend = []; remote = { A: null, B: null, at: 0 }; waves = {}; sentWave = {};
    clearInterval(timer); clearInterval(pingT); timer = pingT = null;
    if (!silent) { S = null; sessionStorage.removeItem(K.sess); jam = []; }
    for (const d of [decks.A, decks.B]) if (d._b2b) { d._b2b = null; d.syncOn = false; updateDeckUI(d); }
    paint();
  }
  function onMsg(ev, p, from) {
    if (!S || !C) return;
    // chi ospita: accetta solo "knock" da chi non è ancora dentro
    if (S.role === 'host' && (!partner || partner.id !== from)) {
      if (ev === 'knock') {
        if (partner) { C.send('nope', { why: 'full' }, from); return; }
        const r = { id: from, name: String(p.name || 'DJ').slice(0, 40), photo: okPhoto(p.photo) }, was = pend.some((x) => x.id === from);
        pend = pend.filter((x) => x.id !== from).concat(r); paint(); if (!was) ask(r);
      }
      return;
    }
    if (S.role === 'guest' && ev === 'nope') { status = p.why === 'full' ? 'La stanza è già piena.' : 'Non ti ha fatto entrare.'; toast(status); paint(); return; }
    if (S.role === 'guest' && ev === 'welcome') {
      partner = { id: from, name: String(p.name || 'DJ').slice(0, 40), photo: okPhoto(p.photo) };
      jam = Array.isArray(p.jam) ? p.jam : []; status = ''; toast('Sei nella jam di ' + partner.name);
      C.send('prof', me(), from); C.ping(from); paint(); return;
    }
    if (!partner || from !== partner.id) return;
    switch (ev) {
      case 'decks': remote = { A: p.A, B: p.B, at: now(), from }; if (bar) paintBar(); break;
      case 'wave': if (p && p.k) waves[p.d] = p; break;
      case 'prof': partner.name = String(p.name || 'DJ').slice(0, 40); partner.photo = okPhoto(p.photo); paint(); break;
      case 'jam': jam = p.list || []; paintJam(); break;
      case 'jop': if (S.role === 'host') jamOp(p, partner); break;
      case 'bye': toast(partner.name + ' è uscito dalla jam'); if (S.role === 'guest') { partner = null; status = 'La stanza è stata chiusa.'; close(true); S = null; sessionStorage.removeItem(K.sess); } else { partner = null; } paint(); break;
    }
  }
  const okPhoto = (s) => (typeof s === 'string' && /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(s) && s.length < 90000) ? s : '';
  function accept(id) {
    const r = pend.find((x) => x.id === id); if (!r || partner) return;
    partner = r; pend = pend.filter((x) => x.id !== id);
    C.send('welcome', Object.assign(me(), { jam }), id);
    for (const x of pend) C.send('nope', { why: 'full' }, x.id); pend = [];
    sentWave = {}; C.ping(id); hideAsk(); toast(partner.name + ' è nella jam'); paint();
  }
  function decline(id) { C.send('nope', {}, id); pend = pend.filter((x) => x.id !== id); hideAsk(); paint(); }
  // richiesta di ingresso: piccolo riquadro in alto, discreto ma da non perdere
  let askEl = null;
  function ask(r) {
    hideAsk();
    askEl = document.createElement('div'); askEl.className = 'bb-ask';
    askEl.innerHTML = `${Profile.avatar(r)}<div class="bb-askt"><b>${escapeHtml(r.name)}</b><span>vuole entrare nella jam B2B</span></div><button data-a="no">Rifiuta</button><button class="primary" data-a="ok">Fai entrare</button>`;
    askEl.onclick = (e) => { const b = e.target.closest('[data-a]'); if (b) b.dataset.a === 'ok' ? accept(r.id) : decline(r.id); };
    document.body.appendChild(askEl); requestAnimationFrame(() => askEl && askEl.classList.add('in'));
  }
  function hideAsk() { if (askEl) { const a = askEl; askEl = null; a.classList.remove('in'); setTimeout(() => a.remove(), 300); } }

  // ---------- stato dei miei deck verso il socio ----------
  function deckInfo(d) {
    if (!d.track || !d.a) return d.track ? { title: d.track.title, artist: d.track.artist || '', play: d.playing } : null;
    const t = linkTrack(d.track), ct = ctx.currentTime;
    return { k: d.track.key || String(d.track.id), title: t.title, artist: t.artist, key: t.key, kc: t.kc, bpm: t.bpm, eff: +d.effBpm().toFixed(3), dur: +(d.buffer ? d.buffer.duration : 0).toFixed(2),
      pos: +d.posAt(ct).toFixed(3), rate: +d.rate.toFixed(5), play: d.playing, air: Remote.audible(d), beat: +d.beatOf(d.posAt(ct)).toFixed(4), at: Math.round(epochOf(ct) * 10) / 10 };
  }
  function waveOf(d) {
    const w = d.a && d.a.wave; if (!w) return null;
    const N = 240, n = w.low.length, b = new Uint8Array(N * 3);
    for (let i = 0; i < N; i++) { const a = Math.floor(i * n / N), z = Math.max(a + 1, Math.floor((i + 1) * n / N)); let l = 0, m = 0, h = 0; for (let j = a; j < z; j++) { l = Math.max(l, w.low[j]); m = Math.max(m, w.mid[j]); h = Math.max(h, w.high[j]); } b[i * 3] = l; b[i * 3 + 1] = m; b[i * 3 + 2] = h; }
    let s = ''; for (const x of b) s += String.fromCharCode(x); return btoa(s);
  }
  function tick() {
    if (!C || !ctx) return;
    paintBar();
    keepSync();
    if (!partner) return;
    const direct = C.direct(partner.id), T = Date.now();
    const st = { A: deckInfo(decks.A), B: deckInfo(decks.B) };
    const s2 = JSON.stringify([st.A && [st.A.k, st.A.play, st.A.air, st.A.rate], st.B && [st.B.k, st.B.play, st.B.air, st.B.rate]]);
    // diretto: 5 volte al secondo; dal server: quando cambia qualcosa e ogni 2 s (il socio fa scorrere il tempo da solo)
    if ((direct && T - lastSent >= 190) || s2 !== sig || T - lastSent > 2000) { sig = s2; lastSent = T; C.send('decks', st, partner.id); }
    for (const d of [decks.A, decks.B]) { const k = d.track && d.a ? (d.track.key || String(d.track.id)) : null; if (k && sentWave[d.id] !== k) { const w = waveOf(d); if (w) { sentWave[d.id] = k; C.send('wave', { d: d.id, k, w }, partner.id); } } }
    if (S.role === 'host') autoPlayed();
  }

  // ---------- il socio in tempo reale: posizione e beat stimati adesso ----------
  function rNow(r) {
    if (!r || !r.at) return null;
    const off = C.clk.get(partner.id), at = r.at - (off ? off.off : 0);   // istante udibile del socio nel mio orologio
    const dt = r.play ? (now() - at) / 1000 : 0;
    return { pos: r.pos + dt * r.rate, beat: r.beat + dt * r.eff / 60 };
  }
  function rAir() { const r = remote; if (!r || !r.from) return null; const L = ['A', 'B'].map((id) => r[id] && Object.assign({ id }, r[id])).filter((x) => x && x.play && x.a !== false && x.eff); return L.find((x) => x.air) || L[0] || null; }

  // ---------- SYNC verso il socio (il master) ----------
  // Se l'altro mio deck non suona e il socio ha un brano in onda, SYNC aggancia tempo e fase al suo.
  function wantsRemote(d) { return linked() && rAir() && d.a && !(d.other.playing && d.other.a); }
  function syncRemote(d) {
    const R = rAir(); if (!R) return false;
    const t = bestTempoRatio(R.eff, d.a.bpm);
    if (Math.abs(t.r - 1) > d.range) { d.range = Math.abs(t.r - 1) > 0.16 ? 0.5 : 0.16; d.el.querySelector('.range').value = String(d.range); }
    d.syncOn = true; d._b2b = { id: R.id, mult: t.mult };
    d.rateNow = t.r;
    if (d.playing) { const when = ctx.currentTime + 0.05, p = alignTo(d, R, d.posAt(when), when); d.killSrc(); d.playing = false; d.play(when, p); }
    else d.setRate(t.r);
    updateDeckUI(d); toast(`Deck ${d.id} a tempo con ${partner.name}`);
    return true;
  }
  function alignTo(d, R, p, when) {
    const m = d._b2b ? d._b2b.mult : 1, rb = rNow(R).beat + (epochOf(when) - now()) / 1000 * R.eff / 60;
    const mb = gBeatOf(d.a, p) * m; let x = (rb - Math.floor(rb)) - (mb - Math.floor(mb)); if (x > 0.5) x -= 1; if (x < -0.5) x += 1;
    return p + x * d.a.beatLen / m;
  }
  // errore di fase in ms tra il mio deck agganciato e il socio (positivo = sono avanti)
  function phaseErr(d, R) {
    const m = d._b2b.mult, ct = ctx.currentTime, mb = d.beatOf(d.posAt(ct)) * m, rb = rNow(R).beat + (epochOf(ct) - now()) / 1000 * R.eff / 60;
    let x = (mb - Math.floor(mb)) - (rb - Math.floor(rb)); if (x > 0.5) x -= 1; if (x < -0.5) x += 1;
    return x * 60000 / R.eff;
  }
  let lockT = 0;
  function keepSync() {
    for (const d of [decks.A, decks.B]) {
      if (!d._b2b) continue;
      const R = remote[d._b2b.id] && Object.assign({ id: d._b2b.id }, remote[d._b2b.id]);
      if (!d.syncOn || !linked() || !R || !R.play || !d.playing || (d.other.playing && d.other.a)) { if (!d.syncOn || !linked()) d._b2b = null; continue; }
      const target = bestTempoRatio(R.eff, d.a.bpm).r;
      if (now() - lockT < 240) continue;
      lockT = now();
      const e = phaseErr(d, R);
      d._b2bErr = e;
      // correzione dolce: al massimo ±0,4% per un quarto di secondo se fuori di più di 2 ms (non si sente), salto se oltre 120 ms
      if (Math.abs(e) > 120) { const when = ctx.currentTime + 0.05; d.rateNow = target; const p = alignTo(d, R, d.posAt(when), when); d.killSrc(); d.playing = false; d.play(when, p); continue; }
      const corr = Math.abs(e) > 2 ? clamp(-e * 0.0008, -0.004, 0.004) : 0;
      d.setRate(target * (1 + corr)); d.rateNow = target;
    }
  }
  const origSync = Deck.prototype.sync;
  Deck.prototype.sync = function () { if (wantsRemote(this)) { if (syncRemote(this)) return; } this._b2b = null; return origSync.call(this); };

  // ---------- coda jam (chi ospita la tiene, l'altro manda le modifiche) ----------
  function jamItem(t) { const v = linkTrack(t); return { j: S.role[0] + (jamSeq++) + '_' + Math.random().toString(36).slice(2, 6), title: v.title, artist: v.artist, bpm: v.bpm, key: v.key, kc: v.kc, dur: v.dur, by: me().name, byMe: null, played: false }; }
  function jamOp(op, who) {
    const i = jam.findIndex((x) => x.j === op.j);
    if (op.op === 'add' && op.item && !jam.some((x) => x.j === op.item.j)) { const it = Object.assign({}, op.item, { by: String((who && who.name) || op.item.by || 'DJ').slice(0, 40), played: false }); jam.splice(op.to != null ? clamp(op.to, 0, jam.length) : jam.length, 0, it); }
    else if (op.op === 'move' && i >= 0) { const [x] = jam.splice(i, 1); jam.splice(clamp(op.to | 0, 0, jam.length), 0, x); }
    else if (op.op === 'rm' && i >= 0) jam.splice(i, 1);
    else if (op.op === 'played' && i >= 0) jam[i].played = true;
    if (jam.length > 200) jam = jam.slice(-200);
    if (partner) C.send('jam', { list: jam }, partner.id);
    paintJam();
  }
  // le modifiche si vedono subito anche da chi le fa; chi ospita poi rimanda la coda giusta a tutti e due
  function jamDo(op) { if (S.role === 'host') jamOp(op, null); else { applyLocal(op); C.send('jop', op, partner && partner.id); } }
  function applyLocal(op) { const i = jam.findIndex((x) => x.j === op.j); if (op.op === 'add') jam.push(op.item); else if (op.op === 'move' && i >= 0) { const [x] = jam.splice(i, 1); jam.splice(op.to, 0, x); } else if (op.op === 'rm' && i >= 0) jam.splice(i, 1); paintJam(); }
  function addTrack(t) { if (!t) return; if (!t.a) { toast('Aspetta che il brano sia analizzato'); Analyzer.bump(t); return; } const it = jamItem(t); jamDo({ op: 'add', j: it.j, item: it }); }
  // brano della jam nella mia libreria?
  const libIdx = { sig: '', m: new Map() };
  function mine(it) {
    const sg = lib.tracks.length; if (libIdx.sig !== sg) { libIdx.sig = sg; libIdx.m = new Map(); for (const t of lib.tracks) libIdx.m.set(norm(t.title) + '|' + norm(t.artist), t); }
    const k = norm(it.title) + '|' + norm(it.artist); if (libIdx.m.has(k)) return libIdx.m.get(k);
    if (window.__dj && __dj.Requests && __dj.Requests.matchScore) { let best = null, bs = 0; for (const t of lib.tracks) { const s = __dj.Requests.matchScore({ title: it.title, artist: it.artist }, t); if (s > bs) { bs = s; best = t; } } if (bs >= 0.8) return best; }
    return null;
  }
  // quando un brano della jam va in onda (mio o del socio) per 20 s, diventa "suonato"
  const airSince = new Map();
  function autoPlayed() {
    const onAir = [];
    for (const d of [decks.A, decks.B]) if (d.track && Remote.audible(d)) onAir.push(norm(d.track.title) + '|' + norm(d.track.artist));
    for (const id of ['A', 'B']) { const r = remote[id]; if (r && r.play && r.air) onAir.push(norm(r.title) + '|' + norm(r.artist)); }
    const T = Date.now();
    for (const it of jam) {
      if (it.played) continue;
      const k = norm(it.title) + '|' + norm(it.artist);
      if (onAir.includes(k)) { if (!airSince.has(it.j)) airSince.set(it.j, T); else if (T - airSince.get(it.j) > 20000) { airSince.delete(it.j); jamOp({ op: 'played', j: it.j }); } }
      else airSince.delete(it.j);
    }
  }
  // consiglio discreto: lo spostamento di un brano che rende i passaggi più morbidi (BPM e tonalità)
  function pairCost(a, b) {
    if (!a || !b || !a.bpm || !b.bpm) return 0.5;
    const r = bestTempoRatio(a.bpm, b.bpm), bd = Math.abs(r.r - 1);
    const ka = /^(\d+)([AB])$/.exec(a.key || ''), kb = /^(\d+)([AB])$/.exec(b.key || '');
    const ks = ka && kb ? keyRelation(+ka[1], ka[2], +kb[1], kb[2]).s : 0.5;
    return 0.55 * Math.min(1, bd / 0.12) + 0.45 * (1 - ks);
  }
  function suggest() {
    const L = jam.filter((x) => !x.played); if (L.length < 3) return null;
    const R = rAir(), cur = [decks.A, decks.B].find((d) => d.track && Remote.audible(d));
    const start = cur ? linkTrack(cur.track) : R ? { bpm: R.bpm, key: R.key } : null;
    const cost = (arr) => { let c = 0, prev = start; for (const x of arr) { if (prev) c += pairCost(prev, x); prev = x; } return c; };
    const base = cost(L); let best = null;
    for (let i = 0; i < L.length; i++) for (let j = 0; j < L.length; j++) {
      if (i === j || j === i + 1) continue;
      const a = L.slice(), [x] = a.splice(i, 1); a.splice(j > i ? j - 1 : j, 0, x);
      const g = base - cost(a); if (g > 0.3 && (!best || g > best.g)) best = { g, it: L[i], to: j > i ? j - 1 : j, after: (j > i ? L[j - 1] : L[j - 1]) || null, before: L[j] || null };
    }
    return best;
  }

  // ---------- interfaccia: barra coi deck del socio (C e D) ----------
  function ensureBar() {
    if (bar) return bar;
    bar = document.createElement('div'); bar.className = 'bb-bar'; bar.id = 'b2bBar';
    bar.innerHTML = `<div class="bb-who"></div>${['C', 'D'].map((id) => `<div class="bb-dk" data-id="${id}" style="--c:${COL[id]}"><span class="bb-b">${id}</span><div class="bb-m"><div class="bb-t">—</div><div class="bb-s"></div></div><div class="bb-st"><b class="bb-bpm">--.-</b><span class="bb-rem">0:00</span></div><canvas class="bb-wv"></canvas><i class="bb-air"></i></div>`).join('')}`;
    $('#waves').before(bar);
    requestAnimationFrame(() => bar && bar.classList.add('in'));
    return bar;
  }
  function paintBar() {
    if (!linked()) { if (bar) { const b = bar; bar = null; b.classList.remove('in'); setTimeout(() => b.remove(), 350); document.body.classList.remove('b2b-on'); } return; }
    ensureBar(); document.body.classList.add('b2b-on');
    const who = bar.querySelector('.bb-who'), st = link === 'direct' ? 'Diretto' : link === 'relay' ? 'Via internet' : 'Riconnessione…';
    const rtt = C.rtt(partner.id), key = partner.name + st + (rtt ? Math.round(rtt / 5) : '') + (partner.photo ? 1 : 0);
    if (who._k !== key) { who._k = key; who.innerHTML = `${Profile.avatar(partner)}<div><b>${escapeHtml(partner.name)}</b><span><i class="cn-dot ${link === 'direct' ? 'ok' : link === 'relay' ? 'ok2' : 'wait'}"></i>${st}${rtt && link === 'direct' ? ' · ' + Math.max(1, Math.round(rtt / 2)) + ' ms' : ''}</span></div>${S.role === 'guest' ? '<em class="bb-master" title="Tiene il tempo: SYNC si aggancia al suo brano in onda">MASTER</em>' : ''}`; }
    for (const [id, src] of [['C', 'A'], ['D', 'B']]) {
      const el = bar.querySelector(`.bb-dk[data-id="${id}"]`), r = remote[src];
      el.classList.toggle('empty', !r); el.classList.toggle('air', !!(r && r.play && r.air)); el.classList.toggle('play', !!(r && r.play));
      if (!r) { if (el._k !== '-') { el._k = '-'; el.querySelector('.bb-t').textContent = 'Deck vuoto'; el.querySelector('.bb-s').textContent = ''; el.querySelector('.bb-bpm').textContent = '--.-'; el.querySelector('.bb-rem').textContent = ''; clearWave(el); } continue; }
      const k = r.title + '|' + r.key + '|' + r.eff;
      if (el._k !== k) { el._k = k; el.querySelector('.bb-t').textContent = r.title || '—'; el.querySelector('.bb-s').innerHTML = `${escapeHtml(r.artist || '')}${r.key ? ` <span class="keychip" style="background:${escapeHtml(r.kc || '#888')}">${escapeHtml(r.key)}</span>` : ''}`; el.querySelector('.bb-bpm').textContent = r.eff ? r.eff.toFixed(1) : '--.-'; }
      const n = rNow(r); const pos = n ? n.pos : r.pos || 0, rem = Math.max(0, ((r.dur || 0) - pos) / Math.max(0.5, r.rate || 1));
      const rt = fmtDur(rem); if (el._r !== rt) { el._r = rt; el.querySelector('.bb-rem').textContent = '-' + rt; }
      drawWave(el, src, r, pos);
    }
  }
  function clearWave(el) { const cv = el.querySelector('.bb-wv'); cv.getContext('2d').clearRect(0, 0, cv.width, cv.height); cv._k = null; }
  function drawWave(el, src, r, pos) {
    const cv = el.querySelector('.bb-wv'), W = Math.round(cv.clientWidth * devicePixelRatio), H = Math.round(cv.clientHeight * devicePixelRatio); if (!W || !H) return;
    if (cv.width !== W || cv.height !== H) { cv.width = W; cv.height = H; cv._k = null; }
    const w = waves[src], k = (w && w.k === r.k ? w.k : 'none') + W;
    if (cv._k !== k) {
      cv._k = k; cv._img = document.createElement('canvas'); cv._img.width = W; cv._img.height = H;
      const g = cv._img.getContext('2d');
      if (w && w.k === r.k) {
        const b = atob(w.w), N = b.length / 3, col = getComputedStyle(el).getPropertyValue('--c').trim() || '#b08cff';
        for (let x = 0; x < W; x++) { const i = Math.floor(x * N / W) * 3, l = b.charCodeAt(i) / 255, m = b.charCodeAt(i + 1) / 255, h = b.charCodeAt(i + 2) / 255; const a = Math.max(l, m * 0.8, h * 0.6) * H * 0.46; g.fillStyle = col; g.globalAlpha = 0.85; g.fillRect(x, H / 2 - a, 1, a * 2); g.globalAlpha = 0.5; g.fillStyle = '#fff'; const hh = h * H * 0.22; g.fillRect(x, H / 2 - hh, 1, hh * 2); }
      } else { g.fillStyle = 'rgba(255,255,255,.12)'; g.fillRect(0, H / 2 - 1, W, 2); }
    }
    const f = r.dur ? clamp(pos / r.dur, 0, 1) : 0, px = Math.round(f * W);
    if (cv._px === px && cv._kk === cv._k) return; cv._px = px; cv._kk = cv._k;
    const g = cv.getContext('2d'); g.clearRect(0, 0, W, H);
    g.globalAlpha = 0.38; g.drawImage(cv._img, 0, 0, px, H, 0, 0, px, H); g.globalAlpha = 1; g.drawImage(cv._img, px, 0, W - px, H, px, 0, W - px, H);
    g.fillStyle = '#fff'; g.fillRect(px, 0, Math.max(1, devicePixelRatio), H);
  }

  // ---------- interfaccia: sezione nella scheda Collega ----------
  function html() {
    const avs = (list) => `<span class="bb-avs">${list.map((p) => Profile.avatar(p, 'sm')).join('')}</span>`;
    if (!C) return `<div class="cn-sec bb-sec"><div class="cn-h">${LINK_ICONS.b2b}<b>B2B</b></div>
      <div class="hint">Suonate in due, ognuno dal suo PC: vedi i deck del socio come C e D, il SYNC va a tempo col suo brano e la coda è condivisa come una jam.</div>
      <div class="bb-row"><button class="primary" data-cn="bHost">Apri una stanza</button></div>
      <div class="bb-row"><input id="bbCode" class="bb-code-in" placeholder="Codice del socio" maxlength="9" autocomplete="off" spellcheck="false"><button data-cn="bJoin">Entra</button></div>
      ${status ? `<div class="hint warn">${escapeHtml(status)}</div>` : ''}</div>`;
    const lk = { direct: ['ok', 'Diretto'], relay: ['ok2', 'Via internet'], connecting: ['wait', 'Mi collego…'], offline: ['bad', 'Senza rete'] }[link] || ['wait', ''];
    let h = `<div class="cn-sec bb-sec"><div class="cn-h">${LINK_ICONS.b2b}<b>B2B</b>${partner ? avs([me(), partner]) : ''}<span class="cn-live">${partner ? 'in jam' : 'aperta'}</span></div>`;
    if (S.role === 'host') h += `<div class="bb-code"><span>Codice stanza</span><b data-cn="bCopy" title="Copia">${fmtCode(S.code)}</b></div>`;
    if (!partner) {
      h += S.role === 'host' ? `<div class="hint">Detta il codice al socio: lo scrive in <i>Collega → B2B → Entra</i> sul suo PC. Poi lo fai entrare tu.</div>` : `<div class="cn-peer muted"><span class="cn-dot wait"></span><span class="grow">${escapeHtml(status || 'In attesa…')}</span></div>`;
      for (const r of pend) h += `<div class="bb-pend">${Profile.avatar(r, 'sm')}<span class="grow">${escapeHtml(r.name)}</span><button data-cn="bNo" data-id="${r.id}">Rifiuta</button><button class="primary" data-cn="bOk" data-id="${r.id}">Fai entrare</button></div>`;
    } else {
      h += `<div class="cn-peer"><span class="cn-dot ${lk[0]}"></span><span class="grow">Con <b>${escapeHtml(partner.name)}</b> · ${lk[1]}</span>${S.role === 'guest' ? '<span class="hint">tiene il tempo lui</span>' : '<span class="hint">tieni tu il tempo</span>'}</div>`;
    }
    h += `<div class="rq-btns"><button data-cn="bLeave">${S.role === 'host' ? 'Chiudi la stanza' : 'Esci'}</button></div></div>`;
    if (partner) h += jamHtml();
    return h;
  }
  function jamHtml() {
    const L = jam.filter((x) => !x.played), P = jam.filter((x) => x.played);
    sugg = suggest();
    const avatarOf = (it) => Profile.avatar({ name: it.by, photo: it.by === me().name ? me().photo : partner && it.by === partner.name ? partner.photo : '' }, 'sm');
    const row = (it, i) => {
      const t = mine(it), sg = sugg && sugg.it.j === it.j;
      return `<div class="bb-ji${it.played ? ' done' : ''}" data-j="${it.j}">${avatarOf(it)}<div class="bb-jt"><b>${escapeHtml(it.title)}</b><span>${escapeHtml(it.artist || '')}</span></div>
        ${sg ? `<button class="bb-sg" data-cn="bSug" title="Starebbe meglio ${sugg.after ? 'dopo «' + escapeHtml(sugg.after.title) + '»' : 'in cima'}: BPM e tonalità più vicini. Tocca per spostarlo."><svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="${sugg.to < i ? 'M12 19V5M6 11l6-6 6 6' : 'M12 5v14M6 13l6 6 6-6'}"/></svg></button>` : ''}
        <span class="bb-jm">${it.bpm ? it.bpm.toFixed(0) : '--'}${it.key ? ` <span class="keychip" style="background:${escapeHtml(it.kc || '#888')}">${escapeHtml(it.key)}</span>` : ''}</span>
        ${it.played ? '' : t ? `<span class="bb-ja"><button data-cn="bLoad" data-d="A" data-id="${t.id}" title="Carica sul deck A">A</button><button data-cn="bLoad" data-d="B" data-id="${t.id}" title="Carica sul deck B">B</button></span>` : '<span class="bb-no" title="Non è nella tua libreria: lo suona il socio">—</span>'}
        ${it.played ? '' : `<button class="ghost bb-x" data-cn="bRm" title="Togli">×</button><span class="bb-h" title="Trascina per spostare"><svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M5 9h14M5 15h14"/></svg></span>`}</div>`;
    };
    return `<div class="cn-sec bb-jam"><div class="cn-h"><b>Coda della jam</b><span class="hint">${L.length} brani</span></div>
      <div class="bb-jl" id="bbJam">${L.length ? L.map(row).join('') : '<div class="hint bb-drop">Trascina qui i brani dalla libreria, o aggiungi quello selezionato. Li vedete tutti e due, con BPM e tonalità.</div>'}</div>
      <div class="rq-btns"><button data-cn="bAddSel" title="Aggiunge il brano selezionato in libreria">+ Brano selezionato</button></div>
      ${P.length ? `<details class="bb-pl"><summary>Suonati (${P.length})</summary>${P.slice(-30).reverse().map(row).join('')}</details>` : ''}</div>`;
  }
  function paintJam() {
    if (!Connect.visible()) return;
    const el = $('#tab-connect .bb-jam'); if (!el || dragging) { if (!dragging) Connect.render(); return; }
    const tmp = document.createElement('div'); tmp.innerHTML = jamHtml(); el.replaceWith(tmp.firstElementChild);
  }
  function paint() { Connect.render(); paintBar(); }

  // trascina nella coda jam (riordina) e dalla libreria (aggiunge)
  let dragging = null;
  function bindDrag() {
    const tab = $('#tab-connect'); if (!tab) return;
    tab.addEventListener('pointerdown', (e) => {
      const hd = e.target.closest('.bb-h'); if (!hd) return;
      const li = hd.closest('.bb-ji'), list = li.parentElement, items = Array.from(list.querySelectorAll('.bb-ji')), from = items.indexOf(li), H = li.offsetHeight + 2, y0 = e.clientY;
      e.preventDefault(); hd.setPointerCapture(e.pointerId); dragging = { from, to: from }; li.classList.add('drag');
      const mv = (ev) => { const dy = ev.clientY - y0; li.style.transform = `translateY(${dy}px)`; const to = clamp(from + Math.round(dy / H), 0, items.length - 1); dragging.to = to; items.forEach((x, i) => { if (x === li) return; let s = 0; if (from < to && i > from && i <= to) s = -H; if (from > to && i < from && i >= to) s = H; x.style.transform = s ? `translateY(${s}px)` : ''; }); };
      const up = () => { hd.removeEventListener('pointermove', mv); hd.removeEventListener('pointerup', up); hd.removeEventListener('pointercancel', up); const to = dragging.to; dragging = null; items.forEach((x) => { x.style.transform = ''; }); li.classList.remove('drag'); if (to !== from) { const L = jam.filter((x) => !x.played), tgt = L[to]; jamDo({ op: 'move', j: li.dataset.j, to: jam.indexOf(tgt) }); } else paintJam(); };
      hd.addEventListener('pointermove', mv); hd.addEventListener('pointerup', up); hd.addEventListener('pointercancel', up);
    });
    tab.addEventListener('dragover', (e) => { if (!partner || !e.target.closest('.bb-jam') || !e.dataTransfer.types.includes('text/x-track')) return; e.preventDefault(); e.target.closest('.bb-jam').classList.add('over'); });
    tab.addEventListener('dragleave', (e) => { const j = e.target.closest('.bb-jam'); if (j && !j.contains(e.relatedTarget)) j.classList.remove('over'); });
    tab.addEventListener('drop', (e) => { const j = e.target.closest('.bb-jam'); if (!j || !partner) return; e.preventDefault(); j.classList.remove('over'); addTrack(byId(e.dataTransfer.getData('text/x-track'))); });
  }

  async function click(a, b) {
    if (a === 'bHost') { open('host', newCode()); return; }
    if (a === 'bJoin') { const inp = $('#bbCode'); const c = cleanCode(inp && inp.value); if (c.length !== 8) { toast('Il codice ha 8 caratteri, es. K7QX-M2PA'); return; } open('guest', c); return; }
    if (a === 'bLeave') { close(false); return; }
    if (a === 'bCopy') { try { await navigator.clipboard.writeText(fmtCode(S.code)); toast('Codice copiato'); } catch (e) { } return; }
    if (a === 'bOk') return accept(b.dataset.id);
    if (a === 'bNo') return decline(b.dataset.id);
    if (a === 'bAddSel') { if (!lib.sel) { toast('Seleziona un brano in libreria'); return; } addTrack(lib.sel); return; }
    const it = b.closest('.bb-ji');
    if (a === 'bRm' && it) return jamDo({ op: 'rm', j: it.dataset.j });
    if (a === 'bSug' && sugg) { const L = jam.filter((x) => !x.played), tgt = L[sugg.to]; return jamDo({ op: 'move', j: sugg.it.j, to: Math.max(0, jam.indexOf(tgt)) }); }
    if (a === 'bLoad') { const d = decks[b.dataset.d], t = byId(b.dataset.id); if (!d || !t) return; if (Remote.audible(d)) { toast(`Il deck ${d.id} è in onda`); return; } await d.load(t); setFocusDeck(d); }
  }
  function profileChanged() { if (partner) C.send('prof', me(), partner.id); if (C) C.setMeta({ name: me().name }); }
  function init() {
    bindDrag();
    try { const s = JSON.parse(sessionStorage.getItem(K.sess) || 'null'); if (s && s.code) open(s.role, s.code); } catch (e) { }
  }
  return { init, click, html, profileChanged, get active() { return !!C; }, get linked() { return linked(); }, get state() { return { S, partner, link, jam, remote, pend }; }, rNow, phaseErr, rAir, accept, addTrack, jamDo, suggest, cleanCode };
})();
window.B2B = B2B;
queueMicrotask(() => { B2B.init(); if (window.__dj) window.__dj.B2B = B2B; });
