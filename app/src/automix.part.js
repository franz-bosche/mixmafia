// ======================= Automix =======================
// Regole (decise con l'utente):
// - il brano nuovo suona SEMPRE al suo BPM originale: il drop non è mai rallentato o accelerato;
// - è il brano in uscita ad adattarsi, solo per poco, e torna al suo BPM appena esce;
// - con BPM molto diversi niente tempo tirato: switch con loop, vinyl, scratch, echo…;
// - tipo di switch casuale (mai due uguali di fila) oppure fisso, scelto dall'utente.
const FX = [
  { id: 'bassswap', name: 'Bass swap', kind: 'blend', beats: 0, desc: 'Blend lungo con scambio dei bassi' },
  { id: 'xfilter', name: 'Filtri incrociati', kind: 'blend', beats: 0, desc: 'Il nuovo si apre dal passa-basso, il vecchio sale col passa-alto' },
  { id: 'breakdown', name: 'Blend nel break', kind: 'blend', beats: 0, desc: 'Dissolvenza morbida nel tratto senza bassi' },
  { id: 'looproll', name: 'Loop out 4→2', kind: 'fx', beats: 0, desc: 'Il vecchio va in loop da 4 e poi da 2 beat, filtri incrociati, poi via il loop' },
  { id: 'roll', name: 'Beat roll', kind: 'fx', beats: 4, desc: 'Loop sempre più corti: 1/2, 1/4, 1/8, 1/16' },
  { id: 'echo', name: 'Echo out', kind: 'fx', beats: 2, desc: 'Eco a tempo che sfuma' },
  { id: 'brake', name: 'Vinyl brake', kind: 'fx', beats: 1, desc: 'Frenata del piatto' },
  { id: 'tapestop', name: 'Tape stop', kind: 'fx', beats: 2, desc: 'Il nastro rallenta fino a fermarsi' },
  { id: 'backspin', name: 'Backspin', kind: 'fx', beats: 1, desc: 'Il disco gira all\'indietro' },
  { id: 'scratch', name: 'Scratch', kind: 'fx', beats: 2, desc: 'Baby scratch sull\'ultimo beat' },
  { id: 'filter', name: 'Filter sweep', kind: 'fx', beats: 8, desc: 'Passa-alto che sale per 2 battute' },
  { id: 'reverb', name: 'Reverb wash', kind: 'fx', beats: 2, desc: 'Coda di riverbero sul vecchio brano' }
];
const fxById = (id) => FX.find(f => f.id === id);
const STYLE_NAMES = Object.fromEntries(FX.map(f => [f.id, f.name]));
const RANDOM_POOLS = {
  near: ['bassswap', 'bassswap', 'xfilter', 'breakdown', 'looproll', 'looproll', 'roll', 'echo', 'filter'],      // BPM entro l'8%
  mid: ['looproll', 'looproll', 'echo', 'brake', 'scratch', 'roll', 'tapestop', 'reverb'],                      // 8-20%
  far: ['brake', 'scratch', 'backspin', 'echo', 'tapestop', 'roll', 'reverb', 'brake', 'scratch']               // oltre il 20%
};
const Automix = {
  fxChoice: 'looproll', oneShot: false, lastStyle: null,
  on: false, queue: [], lead: null, plan: null, trans: null, timer: null, played: new Set(), firstMix: false,
  get L() { return +$('#amLen').value; },
  add(t) { if (!t) return; this.queue.push(t); this.renderQueue(); if (this.on && !this.plan && !this.trans) this.prepareNext(); },
  addMany(list) { list.forEach(t => this.queue.push(t)); this.renderQueue(); if (this.on && !this.plan && !this.trans) this.prepareNext(); },
  remove(i) { this.queue.splice(i, 1); this.renderQueue(); },
  move(i, d) { const j = i + d; if (j < 0 || j >= this.queue.length) return; [this.queue[i], this.queue[j]] = [this.queue[j], this.queue[i]]; this.renderQueue(); },
  clear() { this.queue = []; this.renderQueue(); },
  pairScore(cur, t, step) {
    const cv = trackView(cur), c = compat(cv, trackView(t));
    const mode = $('#amEnergy').value;
    const de = t.a.energy - cv.energy;
    const want = mode === 'up' ? 1 : mode === 'down' ? -1 : mode === 'wave' ? ((step % 6) < 3 ? 1 : -1) : 0;
    const eFit = 1 - Math.min(1, Math.abs(de - want) / 3);
    return 0.4 * c.key.s + 0.45 * Math.max(0, 1 - c.bpmDiff / 0.25) + 0.15 * eFit;
  },
  // come una coda di Spotify: uno a caso tra i 5 più adatti (BPM simile prima di tutto)
  pickNext(cur, exclude, pool) {
    let cands = (pool || lib.tracks).filter(t => t.a && !exclude.has(t.id));
    // come Spotify: se ha suonato tutto, ricomincia dai brani suonati (tranne quello in onda)
    if (!cands.length && !pool) cands = lib.tracks.filter(t => t.a && (!cur || t.id !== cur.id));
    if (!cands.length) return null;
    if (!cur || !cur.a) return cands[Math.floor(Math.random() * cands.length)];
    // prima i brani con BPM simile (entro l'8%, anche metà/doppio), poi il resto
    const near = cands.filter(t => Math.abs(bestTempoRatio(trackBpm(t), trackBpm(cur)).r - 1) <= 0.08);
    if (near.length >= 1) cands = near;
    const sc = cands.map(t => ({ t, s: this.pairScore(cur, t, 0) })).sort((x, y) => y.s - x.s).slice(0, 5);
    const tot = sc.reduce((a, x) => a + x.s * x.s, 0); let r = Math.random() * tot;
    for (const x of sc) { r -= x.s * x.s; if (r <= 0) return x.t; }
    return sc[0].t;
  },
  // ordina una lista di brani per compatibilità a partire da "start"
  orderByCompat(list, start) {
    const rest = list.filter(t => t.a), out = [];
    let cur = start && start.a ? start : rest.shift();
    if (cur && !start) out.push(cur);
    while (rest.length) {
      let bi = 0, bs = -1;
      rest.forEach((t, i) => { const s = this.pairScore(cur, t, out.length); if (s > bs) { bs = s; bi = i; } });
      cur = rest.splice(bi, 1)[0]; out.push(cur);
    }
    return out.concat(list.filter(t => !t.a));
  },
  fill() {
    const used = new Set(this.queue.map(t => t.id));
    for (const d of [decks.A, decks.B]) if (d.track) used.add(d.track.id);
    let cur = this.queue[this.queue.length - 1] || (this.lead && this.lead.track) || decks.A.track || decks.B.track || lib.sel;
    let n = 0;
    while (n < 20) { const nx = this.pickNext(cur, used); if (!nx) break; this.queue.push(nx); used.add(nx.id); cur = nx; n++; }
    this.renderQueue(); toast(n ? `In coda: ${this.queue.length} brani` : 'Nessun altro brano analizzato in libreria');
  },
  renderQueue() {
    const el = $('#queue'); el.innerHTML = '';
    if (this.queueSource) { const h = document.createElement('div'); h.className = 'hint'; h.textContent = this.queueSource; el.appendChild(h); }
    this.queue.forEach((t, i) => {
      const d = document.createElement('div'); d.className = 'qitem';
      const k = t.a ? keyChip(t.a.key.camelotNum, t.a.key.camelotLetter) : '';
      d.innerHTML = `<span class="n">${i + 1}</span><span class="t">${escapeHtml(t.title)} <span class="hint">${t.a ? trackBpm(t).toFixed(1) : '--'}</span></span>${k}<button data-qa="up" data-i="${i}">↑</button><button data-qa="down" data-i="${i}">↓</button><button data-qa="rm" data-i="${i}">✕</button>`;
      el.appendChild(d);
    });
  },
  async start() {
    if (!requirePro('automix')) return;
    resumeAudio();
    const A_ = decks.A, B_ = decks.B;
    let lead = null, next = null;
    if (A_.playing || B_.playing) {
      lead = A_.playing && B_.playing ? (A_.ch.fader.gain.value >= B_.ch.fader.gain.value ? A_ : B_) : (A_.playing ? A_ : B_);
      if (lead.other.track && !lead.other.playing) next = lead.other.track;
    } else if (A_.track || B_.track) {
      lead = A_.track ? A_ : B_;
      if (lead.other.track) next = lead.other.track;
    } else {
      const t = this.queue.shift() || this.pickNext(null, new Set());
      if (!t) { toast('Carica dei brani nella libreria prima di avviare l\'Automix'); return; }
      this.renderQueue();
      await A_.load(t, { force: true }); lead = A_;
    }
    if (!lead.a) { toast('Il brano non è ancora analizzato, riprova tra qualche secondo'); return; }
    this.on = true; this.oneShot = false; this.firstMix = true; $('#amToggle').textContent = '■ Ferma Automix'; $('#amToggle').classList.add('on');
    for (const id of ['A', 'B']) { mixerSet(id, 'low', 0); mixerSet(id, 'filter', 0); mixerSet(id, 'fader', 0.85); }
    setXfader(0.5);
    lead.syncOn = false; lead.ch.resetAuto(); lead.other.ch.resetAuto();
    if (!lead.playing) { if (lead.pausedPos < 0.05) lead.pausedPos = Math.max(0, lead.posOfBeat(lead.a.mixIn)); lead.play(ctx.currentTime + 0.05); }
    lead.other.stop();
    this.lead = lead; this.played.add(lead.track.id);
    await this.prepareNext(next);
    clearInterval(this.timer); this.timer = setInterval(() => this.tick(), 50);
  },
  stop() {
    this.on = false; this.oneShot = false; clearInterval(this.timer); this.timer = null;
    $('#amToggle').textContent = '▶ Avvia Automix'; $('#amToggle').classList.remove('on');
    for (const d of [decks.A, decks.B]) { d.ch.resetAuto(); if (d.playing && d.segs.length > 1) { d.rateNow = d.rate; d.setRate(d.rate); } }
    if (this.trans) { this.trans.O.stop(); this.trans.O.rateNow = 1; this.trans.O.setRate(1); this.trans = null; }
    this.plan = null; $('#amState').innerHTML = 'Automix spento.';
  },
  async prepareNext(preloaded) {
    this.plan = null;
    const O = this.lead; if (!O || !O.a) return;
    const I = O.other;
    let t = preloaded || null;
    if (!t) {
      t = this.queue[0];
      if (t) { this.queue.shift(); this.renderQueue(); }
      else if ($('#amAuto').checked) t = this.pickNext(O.track, new Set([...this.played, O.track.id]));
    }
    if (!t) { this.status(); return; }
    if (!t.a) { this.status('Il prossimo brano è ancora in analisi…'); this.queue.unshift(t); setTimeout(() => this.on && !this.plan && !this.trans && this.prepareNext(), 1500); return; }
    if (!(I.track === t && I.buffer)) { const ok = await I.load(t, { force: true }); if (!ok) return this.prepareNext(); }
    I.stop(); I.rateNow = 1; I.setRate(1); I.ch.resetAuto(); I.ch.autoGain.gain.setValueAtTime(0, ctx.currentTime); I.syncOn = false; I.loop = null;
    this.plan = this.makePlan(O, I, this.firstMix || $('#amPoint').value === 'break' ? 'break' : 'outro');
    this.status();
  },
  breaks(a, fromBeat) {
    const lb = a.lowBeats; if (!lb) return [];
    const out = []; let k = Math.max(0, Math.ceil(fromBeat));
    const thr = 120;
    while (k < a.lastSoundBeat) {
      if (lb[k] < thr) {
        let e = k; while (e < a.lastSoundBeat && lb[e] < thr) e++;
        if (e - k >= 8) { const bar = a.barOffset + Math.ceil((k - a.barOffset) / 4) * 4; if (e - bar >= 8) out.push({ start: bar, end: e }); }
        k = e + 1;
      } else k++;
    }
    return out;
  },
  chooseStyle(sel, diff, oBreak, iFull) {
    if (sel && sel !== 'random' && sel !== 'auto' && fxById(sel)) return sel;
    if (sel === 'auto') {
      if (diff <= 0.08) return oBreak ? 'breakdown' : iFull ? 'xfilter' : 'bassswap';
      return diff <= 0.2 ? 'looproll' : 'brake';
    }
    const pool = (diff <= 0.08 ? RANDOM_POOLS.near : diff <= 0.2 ? RANDOM_POOLS.mid : RANDOM_POOLS.far).filter(x => x !== this.lastStyle);
    return pool[Math.floor(Math.random() * pool.length)];
  },
  makePlan(O, I, mode, styleSel) {
    const a = O.a, b = I.a;
    const sel = styleSel || $('#amSwitch').value;
    const curBeat = O.beatOf(O.pos);
    // il brano in uscita si adatta al BPM ORIGINALE del nuovo (metà/doppio se più vicino)
    const t = bestTempoRatio(b.bpm, a.bpm), rO = t.r, diff = Math.abs(rO - 1);
    const oBpm = a.bpm * O.rate;
    const kr = compat({ bpm: b.bpm, key: a.key, energy: a.energy }, { bpm: b.bpm, key: b.key, energy: b.energy }).key;
    const iFull = (b.introEnd - b.mixIn) < 8;
    const base = a.phraseOffset % 16;
    const ceil16 = (k) => base + Math.ceil((k - base) / 16) * 16, floor16 = (k) => base + Math.floor((k - base) / 16) * 16;
    const endBeat = a.lastSoundBeat;
    // per sapere quanta "rincorsa" serve si sceglie lo stile su una stima, poi si conferma sul punto scelto
    let style = this.chooseStyle(sel, diff, false, iFull);
    const fxInfo = () => fxById(style);
    const leadBeats = () => { const f = fxInfo(); if (f.kind === 'blend') return diff < 0.005 ? 0 : 16; if (style === 'looproll') return diff <= 0.2 && diff >= 0.005 ? 8 : 0; return f.beats + 4; };
    let L = fxInfo().kind === 'blend' ? this.L : 0;
    const minStart = curBeat + leadBeats() + 4;
    let m, where;
    if (mode === 'now') { m = a.barOffset + Math.ceil((curBeat + leadBeats() + 1.5 - a.barOffset) / 4) * 4; where = 'subito'; if (L) L = Math.min(L, 16); }
    else {
      const br = this.breaks(a, Math.max(minStart, mode === 'break' ? a.introEnd : 0));
      const nextPhrase = a.phraseOffset + Math.ceil((Math.max(minStart, mode === 'break' ? a.introEnd : 0) - a.phraseOffset) / 16) * 16;
      if (mode === 'break' && br.length && br[0].start <= nextPhrase + 48) { m = br[0].start; where = 'primo break senza bassi'; }
      else if (mode === 'break' && nextPhrase + 16 <= endBeat) { m = nextPhrase; where = 'prossima frase (il brano ha sempre i bassi: switch con effetto o scambio bassi)'; }
      else {
        const late = br.filter(x => x.start > a.nBeats * 0.6 && x.start + 8 <= endBeat);
        const latest = floor16(endBeat - Math.max(L, 16));
        if (late.length && late[0].start <= latest + 16) { m = late[0].start; where = 'outro senza bassi'; }
        else if (a.outroStart > a.nBeats * 0.5 && a.outroStart < latest && a.outroStart >= minStart) { m = floor16(a.outroStart); where = 'outro'; }
        else { m = Math.max(latest, ceil16(minStart)); where = 'fine brano'; }
      }
      if (m < minStart) m = ceil16(minStart);
    }
    const oBreak = a.lowBeats ? a.lowBeats[Math.min(a.nBeats - 1, m)] < 120 : false;
    if (sel === 'auto') style = this.chooseStyle(sel, diff, oBreak, iFull);
    const f = fxInfo();
    if (f.kind === 'blend' && L && m + L > endBeat) L = Math.max(8, Math.floor((endBeat - m) / 4) * 4);
    // ingresso: il drop del nuovo cade alla fine della transizione, al suo BPM originale
    const drop = b.introEnd < b.nBeats * 0.5 ? b.introEnd : b.mixIn;
    const inBeat = f.kind === 'blend' ? (drop - L >= b.mixIn ? drop - L : b.mixIn) : drop;
    return { m, L, R: leadBeats() - (f.kind === 'fx' && style !== 'looproll' ? f.beats + 4 : 0), E: f.kind === 'fx' ? f.beats : 0,
      inBeat, rO, mult: t.mult, oBpm, iBpm: b.bpm, diff, style, kind: f.kind, where, keyLabel: kr.label, mode, sel };
  },
  mixNow() {
    if (!this.on) { toast('Avvia prima l\'Automix'); return; }
    if (!this.lead || this.trans || !this.plan) return;
    this.plan = this.makePlan(this.lead, this.lead.other, 'now', this.plan.style);
    this.status();
  },
  // quando il brano in uscita deve iniziare a muoversi (rampa di tempo o effetto)
  prepBeat(p) { return p.m - Math.max(p.R, p.kind === 'fx' && p.style !== 'looproll' ? p.E : 0); },
  tick() {
    if (!this.on || !ctx) return;
    const now = ctx.currentTime, O = this.lead;
    if (this.trans) { if (now >= this.trans.tEnd) this.finish(); this.status(); return; }
    if (!O || !O.playing) {
      if (O && !O.playing && this.plan) { const I = O.other; I.rateNow = 1; I.setRate(1); I.ch.resetAuto(); I.play(now + 0.05, I.posOfBeat(this.plan.inBeat)); this.lead = I; this.played.add(I.track.id); this.firstMix = false; this.prepareNext(); }
      else if (O && !O.playing && !this.plan) { this.status('Fine della scaletta.'); this.stop(); }
      return;
    }
    if (!this.plan) { this.status(); return; }
    const p = this.plan;
    if (O.loop) O.exitLoop();
    const tPrep = O.timeAtPos(O.posOfBeat(this.prepBeat(p)));
    // se il momento è passato (es. scheda in background, timer rallentati) mixa alla prossima battuta invece di rimandare a fine brano
    if (tPrep < now + 0.05) { this.plan = this.makePlan(O, O.other, 'now', p.sel === 'random' ? p.style : p.sel); return; }
    const look = (p.kind === 'fx' && p.style !== 'looproll' ? 5 * O.a.beatLen / O.rate : 0) + 2.5; // margine ampio: in background i timer girano 1 volta al secondo // l'effetto fa entrare il nuovo 4 beat prima
    if (tPrep - now < look) this.commit(O, O.other, p, tPrep);
    this.status();
  },
  // rampa di tempo del brano in uscita fino al BPM del nuovo; ritorna l'istante in cui arriva al beat "toBeat"
  rampOut(O, fromT, beats, rTarget) {
    const r0 = O.rate; let t = fromT;
    if (beats <= 0 || Math.abs(rTarget - r0) < 1e-4) return O.timeAtPos(O.posOfBeat(this.plan.m));
    for (let k = 1; k <= beats; k++) { const r = r0 + (rTarget - r0) * k / beats; O.setRate(r, t); t += O.a.beatLen / r; }
    return t;
  },
  commit(O, I, p, tPrep) {
    const now = ctx.currentTime, ci = I.ch, co = O.ch;
    for (const pr of [ci.autoGain.gain, ci.autoLow.gain, ci.autoHP.frequency, ci.autoLP.frequency, ci.echoSend.gain, co.autoGain.gain, co.autoLow.gain, co.autoHP.frequency, co.autoLP.frequency, co.echoSend.gain, co.revSend.gain, co.fxIn.gain, co.fxHP.frequency]) pr.cancelScheduledValues(now);
    ci.autoGain.gain.setValueAtTime(0, now); ci.autoLow.gain.setValueAtTime(-40, now); co.fxIn.gain.setValueAtTime(1, now);
    I.rateNow = 1; I.setRate(1); I.syncOn = false;
    const u = I.a.beatLen; // durata di un beat del nuovo brano (al suo BPM originale)
    const curve = (from, to, shape) => { const n = 64, a = new Float32Array(n); for (let i = 0; i < n; i++) { const x = i / (n - 1); const y = shape === 'sin' ? Math.sin(x * Math.PI / 2) : shape === 'cos' ? Math.cos((1 - x) * Math.PI / 2) : x; a[i] = from + (to - from) * y; } return a; };
    const playI = (when, beat) => { const pos = I.posOfBeat(beat); I.play(when + Math.max(0, -pos), Math.max(0, pos)); };
    const cutO = (at, dur) => { co.autoGain.gain.setValueAtTime(1, Math.max(now, at - (dur || 0.02))); co.autoGain.gain.linearRampToValueAtTime(0, at); };
    const bassIn = (at) => { ci.autoLow.gain.setValueAtTime(-40, Math.max(now, at - u * 0.25)); ci.autoLow.gain.linearRampToValueAtTime(0, at + 0.02); };
    let tStart, tEnd, tail = 0;
    if (p.kind === 'blend') {
      // il vecchio raggiunge il BPM del nuovo con una rampa di 16 beat, poi blend al BPM originale del nuovo
      tStart = this.rampOut(O, tPrep, p.R, p.rO);
      const L = p.L, tB = (k) => tStart + k * u, half = tB(L / 2); tEnd = tB(L);
      playI(tStart, p.inBeat);
      const bassSwap = (at) => { co.autoLow.gain.setValueAtTime(0, at - u * 0.5); co.autoLow.gain.linearRampToValueAtTime(-40, at + u * 0.25); bassIn(at); };
      if (p.style === 'bassswap') {
        ci.autoGain.gain.setValueCurveAtTime(curve(0, 1, 'sin'), tStart, half - tStart - 0.01);
        bassSwap(half);
        // il vecchio resta più a lungo, poi esce con un filtro leggero
        co.autoGain.gain.setValueAtTime(1, tB(L * 0.7)); co.autoGain.gain.setValueCurveAtTime(curve(1, 0, 'cos'), tB(L * 0.7), tEnd - tB(L * 0.7));
        co.autoHP.frequency.setValueAtTime(10, tB(L * 0.6)); co.autoHP.frequency.exponentialRampToValueAtTime(300, tEnd);
      } else if (p.style === 'breakdown') {
        ci.autoGain.gain.setValueCurveAtTime(curve(0, 1, 'sin'), tStart, tB(L * 0.6) - tStart);
        bassSwap(half);
        co.autoGain.gain.setValueAtTime(1, tB(L * 0.5)); co.autoGain.gain.setValueCurveAtTime(curve(1, 0, 'cos'), tB(L * 0.5), tEnd - tB(L * 0.5));
      } else { // xfilter
        ci.autoLP.frequency.setValueAtTime(250, now); ci.autoLP.frequency.setValueAtTime(250, tStart); ci.autoLP.frequency.exponentialRampToValueAtTime(20000, half);
        ci.autoGain.gain.setValueCurveAtTime(curve(0, 1, 'sin'), tStart, tB(L / 4) - tStart);
        bassSwap(half);
        co.autoHP.frequency.setValueAtTime(10, half); co.autoHP.frequency.exponentialRampToValueAtTime(1500, tEnd);
        co.autoGain.gain.setValueAtTime(1, tB(L * 0.8)); co.autoGain.gain.linearRampToValueAtTime(0, tEnd);
      }
    } else {
      const res = this.fxSwitchAudio(O, I, p, tPrep, u, { now, cutO, bassIn, playI, curve });
      tStart = res.tStart; tEnd = res.tEnd; tail = res.tail;
    }
    this.lastStyle = p.style;
    this.trans = { O, I, tPrep, tStart, tEnd, L: p.L, bd: u, style: p.style, kind: p.kind, oBpm: p.oBpm, iBpm: p.iBpm, tail };
    this.plan = null;
  },
  // switch con effetto: il nuovo entra già 4 beat prima, filtrato e senza bassi, e "esplode" sul drop
  fxSwitchAudio(O, I, p, tPrep, u, h) {
    const { now, cutO, bassIn, playI, curve } = h, co = O.ch, ci = I.ch;
    const src = (buf, when, offset, rate, stopAt, gain) => {
      const s = ctx.createBufferSource(); s.buffer = buf; s.playbackRate.value = rate;
      const g = ctx.createGain(), gv = gain == null ? 1 : gain;
      g.gain.setValueAtTime(0, when); g.gain.linearRampToValueAtTime(gv, when + 0.004);
      g.gain.setValueAtTime(gv, Math.max(when + 0.005, stopAt - 0.006)); g.gain.linearRampToValueAtTime(0, stopAt);
      s.connect(g); g.connect(co.fxIn); s.start(when, Math.max(0, offset)); s.stop(stopAt + 0.01); return s;
    };
    const reversed = (from, dur) => {
      const sr = O.buffer.sampleRate, n = Math.max(1, Math.floor(dur * sr)), st = Math.max(0, Math.floor(from * sr) - n);
      const b = ctx.createBuffer(O.buffer.numberOfChannels, n, sr);
      for (let c = 0; c < b.numberOfChannels; c++) { const s0 = O.buffer.getChannelData(c), d = b.getChannelData(c); for (let i = 0; i < n; i++) d[i] = s0[st + n - 1 - i] || 0; }
      return b;
    };
    // ingresso del nuovo: 4 beat prima del drop, filtrato, poi pieno con i bassi sul drop
    const preIn = (tDrop, beats) => {
      beats = beats || 4;
      const t0 = tDrop - beats * u;
      playI(t0, p.inBeat - beats);
      ci.autoLP.frequency.setValueAtTime(350, now); ci.autoLP.frequency.setValueAtTime(350, t0); ci.autoLP.frequency.exponentialRampToValueAtTime(20000, tDrop);
      ci.autoGain.gain.setValueAtTime(0, t0); ci.autoGain.gain.setValueCurveAtTime(curve(0, 0.9, 'sin'), t0, beats * u * 0.9); ci.autoGain.gain.setValueAtTime(1, tDrop);
      bassIn(tDrop);
    };
    const r0 = O.rate, bd = O.a.beatLen / r0;
    let tStart, tail = 0;
    switch (p.style) {
      case 'looproll': {
        // rincorsa breve (8 beat) verso il BPM del nuovo, poi loop 4 beat ×2 e 2 beat ×2 al tempo del nuovo
        const tm = this.rampOut(O, tPrep, p.R, p.R ? p.rO : r0);
        const rate = O.a.beatLen / u; // i loop suonano già al tempo del nuovo brano
        cutO(tm, 0.005);
        let t = tm;
        for (const [len, times] of [[4, 2], [2, 2]]) {
          const P = O.posOfBeat(p.m - len);
          for (let i = 0; i < times; i++) { src(O.buffer, t, P, rate, t + len * u); t += len * u; }
        }
        tStart = t;
        co.fxHP.frequency.setValueAtTime(10, tm + 4 * u); co.fxHP.frequency.exponentialRampToValueAtTime(900, tStart);
        co.fxIn.gain.setValueAtTime(1, tStart - 2 * u); co.fxIn.gain.linearRampToValueAtTime(0, tStart);
        preIn(tStart, 8);
        break;
      }
      case 'roll': {
        const tFx = tPrep; cutO(tFx + 0.005);
        const P = O.posAt(tFx), rate = O.a.beatLen / u; let t = tFx;
        [0.5, 0.25, 0.125, 0.0625].forEach(frac => { const n = Math.round(1 / frac); for (let i = 0; i < n; i++) { const dur = u * frac; src(O.buffer, t, P, rate, t + dur); t += dur; } });
        tStart = t;
        co.fxHP.frequency.setValueAtTime(10, tFx); co.fxHP.frequency.exponentialRampToValueAtTime(1200, tStart);
        preIn(tStart); break;
      }
      case 'tapestop': case 'brake': {
        const E = p.E, steps = 24; let t = tPrep;
        for (let k = 1; k <= steps; k++) { const x = k / steps; const r = Math.max(0.02, r0 * (p.style === 'brake' ? 1 - x : Math.pow(1 - x, 1.6))); O.setRate(r, t); t += (E * bd) / steps; }
        tStart = tPrep + E * bd;
        co.autoLP.frequency.setValueAtTime(20000, tPrep); co.autoLP.frequency.exponentialRampToValueAtTime(p.style === 'brake' ? 600 : 300, tStart);
        cutO(tStart); preIn(tStart); break;
      }
      case 'backspin': {
        cutO(tPrep + 0.01);
        tStart = tPrep + bd * 1.5;
        const b = reversed(O.posAt(tPrep), 3.5), s = src(b, tPrep, 0, 3, tStart);
        s.playbackRate.setValueAtTime(3, tPrep); s.playbackRate.exponentialRampToValueAtTime(0.25, tStart);
        preIn(tStart); break;
      }
      case 'scratch': {
        cutO(tPrep + 0.005);
        const P = O.posAt(tPrep), seg = O.a.beatLen * 0.6, rb = reversed(P + seg, seg);
        let t = tPrep;
        for (let i = 0; i < p.E * 2; i++) {
          const dur = bd * 0.5, s = i % 2 === 0 ? src(O.buffer, t, P, 0.01, t + dur) : src(rb, t, 0, 0.01, t + dur);
          const c = new Float32Array(32); for (let k = 0; k < 32; k++) c[k] = 0.05 + 1.9 * Math.sin(Math.PI * k / 31);
          s.playbackRate.setValueCurveAtTime(c, t, dur); t += dur;
        }
        tStart = t; preIn(tStart); break;
      }
      case 'echo': {
        tStart = tPrep + p.E * bd;
        co.echoDelay.delayTime.setValueAtTime(clamp(bd * 0.75, 0.05, 3.9), now); co.echoFb.gain.setValueAtTime(0.6, now);
        co.echoSend.gain.setValueAtTime(0, tPrep); co.echoSend.gain.linearRampToValueAtTime(0.9, tPrep + bd);
        co.autoHP.frequency.setValueAtTime(10, tPrep); co.autoHP.frequency.exponentialRampToValueAtTime(500, tStart);
        cutO(tStart, bd * 0.5); co.echoSend.gain.setValueAtTime(0.9, tStart); co.echoSend.gain.linearRampToValueAtTime(0, tStart + 0.05);
        tail = 6; preIn(tStart); break;
      }
      case 'filter': {
        tStart = tPrep + p.E * bd;
        co.autoHP.frequency.setValueAtTime(10, tPrep); co.autoHP.frequency.exponentialRampToValueAtTime(2500, tStart);
        cutO(tStart, bd); preIn(tStart); break;
      }
      case 'reverb': default: {
        tStart = tPrep + p.E * bd;
        co.revSend.gain.setValueAtTime(0, tPrep); co.revSend.gain.linearRampToValueAtTime(1, tStart);
        co.autoHP.frequency.setValueAtTime(10, tPrep); co.autoHP.frequency.exponentialRampToValueAtTime(400, tStart);
        cutO(tStart, bd * 0.5); co.revSend.gain.setValueAtTime(1, tStart); co.revSend.gain.linearRampToValueAtTime(0, tStart + 0.05);
        tail = 4; preIn(tStart); break;
      }
    }
    return { tStart, tEnd: tStart + 0.05, tail };
  },
  // pulsante "Esegui mix con questo effetto": funziona anche con l'Automix spento
  async fxSwitch(fxId) {
    resumeAudio();
    if (this.trans) return;
    let O = this.on ? this.lead : (decks.A.playing && decks.B.playing ? focusDeck : decks.A.playing ? decks.A : decks.B.playing ? decks.B : null);
    if (!O || !O.playing) { toast('Fai partire un brano, poi carica l\'altro deck'); return; }
    const I = O.other;
    if (!I.buffer || !I.a) {
      const nx = this.queue.shift() || this.pickNext(O.track, new Set([O.track.id]));
      if (!nx) { toast('Carica un brano sull\'altro deck'); return; }
      this.renderQueue(); await I.load(nx, { force: true });
    }
    if (I.playing) I.stop();
    I.rateNow = 1; I.setRate(1);
    if (!this.on) { this.oneShot = true; this.on = true; this.lead = O; clearInterval(this.timer); this.timer = setInterval(() => this.tick(), 50); }
    this.plan = this.makePlan(O, I, 'now', fxId === 'auto' ? 'auto' : fxId);
    this.status();
  },
  finish() {
    const tr = this.trans, { O, I } = tr; this.trans = null;
    // il brano uscito torna subito al suo BPM originale (con echo e reverb dopo la coda)
    this.lead = I;
    const restore = () => { if (this.lead !== O) { O.stop(); O.ch.resetAuto(); O.rateNow = 1; O.setRate(1); updateDeckUI(O); } };
    if (tr.tail) { O.ch.autoGain.gain.setValueAtTime(0, ctx.currentTime); setTimeout(restore, tr.tail * 1000); } else restore();
    for (const p of [I.ch.autoGain.gain, I.ch.autoLow.gain, I.ch.autoHP.frequency, I.ch.autoLP.frequency]) p.cancelScheduledValues(ctx.currentTime);
    I.ch.resetAuto();
    this.lead = I; this.played.add(I.track.id); this.firstMix = false;
    if (this.oneShot) { this.oneShot = false; this.on = false; clearInterval(this.timer); this.timer = null; this.plan = null; $('#amState').innerHTML = 'Switch completato. Automix spento.'; return; }
    this.prepareNext();
  },
  status(msg) {
    const el = $('#amState');
    if (!this.on) return;
    const O = this.lead;
    let h = msg ? msg + '<br>' : '';
    if (this.trans) {
      const tr = this.trans, now = ctx.currentTime;
      if (now < tr.tStart && tr.kind === 'blend') {
        h += `<b>Rincorsa di tempo</b> sul deck ${tr.O.id}: ${tr.O.effBpm().toFixed(1)} → ${tr.iBpm.toFixed(1)} BPM<br>Ingresso del deck ${tr.I.id} tra ${Math.max(0, Math.ceil((tr.tStart - now) / tr.bd))} beat`;
      } else if (tr.kind === 'fx') {
        h += `<b>Switch ${tr.O.id} → ${tr.I.id}</b> con <b>${STYLE_NAMES[tr.style]}</b>` + (now < tr.tStart ? ` · drop tra ${Math.max(0, Math.ceil((tr.tStart - now) / tr.bd))} beat` : ' · drop!');
      } else {
        const k = clamp((now - tr.tStart) / tr.bd, 0, tr.L);
        h += `<b>Transizione ${tr.O.id} → ${tr.I.id}</b> · ${STYLE_NAMES[tr.style]}<br>Beat ${Math.floor(k)}/${tr.L} · ${k < tr.L / 2 ? `scambio bassi tra ${Math.ceil(tr.L / 2 - k)} beat` : 'bassi scambiati'} · ${tr.iBpm.toFixed(1)} BPM`;
        h += `<div class="prog"><i style="width:${k / tr.L * 100}%"></i></div>`;
      }
    } else if (O && O.track) {
      h += `In onda: <b>${escapeHtml(O.track.title)}</b> (deck ${O.id})<br>`;
      if (this.plan && O.a) {
        const p = this.plan, left = O.timeAtPos(O.posOfBeat(this.prepBeat(p))) - ctx.currentTime;
        h += `Prossimo: <b>${escapeHtml(O.other.track ? O.other.track.title : '')}</b><br>` +
          `Switch sul ${p.where}, battuta ${Math.floor((p.m - O.a.barOffset) / 4) + 1}, tra <b>${fmtDur(Math.max(0, left))}</b><br>` +
          `Tipo: <b>${STYLE_NAMES[p.style]}</b>${p.sel === 'random' ? ' (casuale)' : p.sel === 'auto' ? ' (scelto dall\'Automix)' : ''} · ${p.keyLabel}<br>` +
          `Il nuovo brano entra al suo BPM originale (${p.iBpm.toFixed(1)})` + (p.R && p.diff >= 0.005 ? `; il vecchio si avvicina da ${p.oBpm.toFixed(1)} solo negli ultimi ${p.R} beat` : '');
      } else h += $('#amAuto').checked ? 'Tutti i brani della libreria sono già passati: aggiungine altri o mettili in coda con +Q.' : 'Nessun brano successivo: aggiungine alla coda o attiva "continua da solo".';
    }
    el.innerHTML = h;
  }
};

