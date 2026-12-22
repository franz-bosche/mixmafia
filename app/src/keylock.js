// ======================= Keylock: cambia il tempo, l'intonazione resta =======================
// Il deck suona come sempre (d.src con playbackRate): tempo, loop e posizione li decide ancora lui, al campione.
// Accanto parte una copia dello stesso brano in anticipo di LEAD secondi, che entra in un processore audio. Lui la rilegge alla
// velocità originale e ogni tanto salta avanti o indietro di qualche millesimo, nel punto in cui l'onda combacia, per stare al passo.
// L'anticipo copre il tempo che gli serve: quello che esce è già a tempo con l'altro deck, senza ritardo.
// Se qualcosa esce dai limiti (scratch, stop vinile, tempo molto lontano) si torna in 10 ms al suono diretto.
const KEYLOCK_SRC = `
class MMKeylock extends AudioWorkletProcessor {
  constructor(opt) {
    super(); const n = this.N = 1 << 15; this.M = n - 1; this.b = [0, 1, 2, 3].map(() => new Float32Array(n)); this.m = new Float32Array(n);
    this.lp = 0; this.on = false; this.alive = true; this.ev = [opt.processorOptions.start]; this.rho = 1; this.D = 0; this.r = 0; this.r2 = 0; this.f = 0; this.F = Math.round(0.008 * sampleRate); this.nc = 2; this.q = 0; this.g1 = new Float32Array(1024); this.g0 = new Float32Array(1024);
    this.port.onmessage = (e) => { const x = e.data; if (x === 'stop') this.alive = false; else { this.ev.push(x); this.ev.sort((a, b) => a.t - b.t); } };
  }
  // quanto si somigliano il suono attorno ad "a" e quello attorno a "c" (somma dei canali, solo la parte grave e media)
  sim(a, c, step) {
    const m = this.m, M = this.M, lo = -Math.round(0.008 * sampleRate), hi = Math.round(0.012 * sampleRate); let xy = 0, xx = 1e-9, yy = 1e-9;
    for (let k = lo; k < hi; k += step) { const x = m[(a + k) & M], y = m[(c + k) & M]; xy += x * y; xx += x * x; yy += y * y; }
    return xy / Math.sqrt(xx * yy);
  }
  splice(now, e) {
    const s = sampleRate, a = Math.floor(this.r), dir = e > 0 ? -1 : 1, d0 = Math.abs(e) - 0.001 * s, d1 = Math.abs(e) + 0.011 * s; let best = -2, bd = 0;
    for (let d = Math.max(0.003 * s, d0) | 0; d < d1; d += 4) { const c = a + dir * d; if (c + 0.013 * s > now) break; const v = this.sim(a, c, 8) - Math.abs(Math.abs(e) - d) / s * 25; if (v > best) { best = v; bd = d; } }
    if (best < -1) return;
    const late = Math.min(1, (Math.abs(e) - 0.004 * s) / (0.007 * s)); if (best < 0.97 - 1.9 * late * late) return; // più passa il tempo, più ci si accontenta
    let fb = -2, fd = bd; for (let d = bd - 4; d <= bd + 4; d++) { const v = this.sim(a, a + dir * d, 3); if (v > fb) { fb = v; fd = d; } }
    this.r2 = this.r; this.r += dir * fd; this.f = this.F; this.up = Math.max(0, fb);
  }
  // copia n campioni dal punto p in poi, con interpolazione; g0..g1 = volume (null = pieno, scrive; altrimenti somma)
  read(b, p, out, i0, n, gain) {
    const M = this.M, rho = this.rho; let q = p; const i1 = i0 + n;
    if (rho === 1 && q === Math.floor(q) && !gain) { for (let i = i0; i < i1; i++) out[i] = b[q++ & M]; return; }
    for (let i = i0; i < i1; i++) {
      const j = Math.floor(q), t = q - j, y0 = b[(j - 1) & M], y1 = b[j & M], y2 = b[(j + 1) & M], y3 = b[(j + 2) & M];
      const v = ((((y3 - y0) * 0.5 + 1.5 * (y1 - y2)) * t + y0 - 2.5 * y1 + 2 * y2 - 0.5 * y3) * t + 0.5 * (y2 - y0)) * t + y1;
      out[i] = gain ? out[i] + v * gain[i] : v; q += rho;
    }
  }
  process(ins, outs) {
    if (!this.alive) return false;
    const I = ins[0], o = outs[0], n = o[0].length, m = this.m, at = currentFrame & this.M, k = 1 - Math.exp(-2 * Math.PI * 2500 / sampleRate); if (I.length > 2) this.nc = Math.min(4, o.length);
    // la memoria è un multiplo del blocco: ogni blocco ci sta sempre intero
    for (let c = 0; c < 4; c++) { if (I[c]) this.b[c].set(I[c], at); else this.b[c].fill(0, at, at + n); }
    { const x = this.b[0], y = this.b[1]; let l = this.lp; for (let p = at; p < at + n; p++) { l += k * (x[p] + y[p] - l); m[p] = l; } this.lp = Math.abs(l) < 1e-15 ? 0 : l; }
    const now = currentFrame + n - 1; let i = 0;
    while (i < n) {
      const f = currentFrame + i;
      while (this.ev.length && this.ev[0].t * sampleRate <= f) { const x = this.ev.shift(); this.rho = Math.abs(x.rho - 1) < 1e-7 ? 1 : x.rho; this.D = x.D * sampleRate; if (!this.on) { this.on = true; this.r = Math.round(f - this.D); } }
      let z = n - i; if (this.ev.length) z = Math.min(z, Math.max(1, Math.ceil(this.ev[0].t * sampleRate - f)));
      if (!this.on) { i += z; continue; }
      if (!this.f && ++this.q & 1) { const e = this.r - (f - this.D); if (Math.abs(e) > 0.03 * sampleRate) this.r = Math.round(f - this.D); else if (Math.abs(e) > 0.004 * sampleRate) this.splice(now, e); }
      if (this.f) {
        // onde uguali: dissolvenza lineare; onde diverse: a potenza costante, così il volume non cala
        z = Math.min(z, this.f); const A = this.g1, B = this.g0, u = this.up;
        for (let j = 0; j < z; j++) { const w = 0.5 - 0.5 * Math.cos(Math.PI * (1 - (this.f - j) / this.F)); A[i + j] = Math.sqrt(w) * (1 - u) + w * u; B[i + j] = Math.sqrt(1 - w) * (1 - u) + (1 - w) * u; }
        for (let c = 0; c < this.nc; c++) { this.read(this.b[c], this.r, o[c], i, z, A); this.read(this.b[c], this.r2, o[c], i, z, B); }
        this.r2 += this.rho * z; this.f -= z;
      } else for (let c = 0; c < this.nc; c++) this.read(this.b[c], this.r, o[c], i, z, null);
      this.r += this.rho * z; i += z;
    }
    return true;
  }
}
registerProcessor('mm-keylock', MMKeylock);`;

const Keylock = {
  LEAD: 0.06, MIN: 0.6, MAX: 1.7, on: false, ok: false,
  async load(c) { try { await c.audioWorklet.addModule(URL.createObjectURL(new Blob([KEYLOCK_SRC], { type: 'text/javascript' }))); } catch (e) { await c.audioWorklet.addModule('data:text/javascript;base64,' + btoa(unescape(encodeURIComponent(KEYLOCK_SRC)))); } },
  async init() {
    const b = this.btn = $('#keylock'); if (!b) return;
    b.onclick = () => this.set(!this.on);
    try { await this.load(audio()); this.ok = true; } catch (e) { console.warn('Keylock non disponibile', String(e)); b.hidden = true; return; }
    if (localStorage.mmKeylock === '1') this.set(true, true);
  },
  set(on, quiet) {
    if (!this.ok || this.on === on) return;
    if (LiveMash.on || LiveMash.busy) { toast('Prima ferma LiveMash: la voce è già intonata per questa velocità'); return; }
    this.on = on; try { localStorage.mmKeylock = on ? '1' : '0'; } catch (e) { }
    this.btn.classList.toggle('on', on); this.btn.setAttribute('aria-pressed', on);
    for (const d of [decks.A, decks.B]) { if (on) this.attach(d); else this.detach(d); updateDeckUI(d); }
    Mashup.refreshIfFollowing(); if (!quiet) toast(on ? 'Keylock acceso: cambi il tempo e l\'intonazione resta' : 'Keylock spento');
  },
  // semitoni di cui si sposta davvero il brano a questa velocità
  semis(rate) { return this.on && rate > this.MIN && rate < this.MAX ? 0 : 12 * Math.log2(rate); },
  // copia in anticipo + processore. "pos" è il punto del brano che deve uscire all'istante t0 + LEAD
  make(c, buf, t0, pos, rate, loop) {
    const s = c.createBufferSource(), n = new AudioWorkletNode(c, 'mm-keylock', { numberOfInputs: 1, numberOfOutputs: 1, outputChannelCount: [4], channelCount: 4, channelCountMode: 'explicit', channelInterpretation: 'discrete', processorOptions: { start: { t: t0 + this.LEAD, rho: 1 / rate, D: this.LEAD } } }), wet = c.createGain();
    wet.channelCount = 4; wet.channelCountMode = 'explicit'; wet.channelInterpretation = 'discrete';
    s.buffer = buf; s.playbackRate.value = rate; if (loop) { s.loop = true; s.loopStart = loop.start; s.loopEnd = loop.end; }
    s.connect(n); n.connect(wet); s.start(t0, clamp(pos, 0, buf.duration - 0.001));
    return { s, n, wet, off: this.LEAD * rate, rate, last: 0 };
  },
  // cambio di velocità all'istante "when": la copia lo fa in anticipo; se non c'è tempo cambia solo il ritardo di lettura
  rate(c, k, r, when) {
    const tk = Math.max(c.currentTime, when - this.LEAD); k.off += (when - tk) * (r - k.rate); k.rate = r; k.last = when;
    k.s.playbackRate.setValueAtTime(r, tk); k.n.port.postMessage({ t: when, rho: 1 / r, D: k.off / r });
  },
  kill(k) { if (!k || k.dead) return; k.dead = true; try { k.s.stop(); } catch (e) { } k.s.disconnect(); k.n.port.postMessage('stop'); k.n.disconnect(); k.wet.disconnect(); },
  killAt(k, t) { if (!k || k.dead) return; k.hold = true; setTimeout(() => this.kill(k), Math.max(0, (t - ctx.currentTime) * 1000) + 30); },
  fade(p, a, b, t) { p.cancelScheduledValues(t); p.setValueAtTime(a, t); p.linearRampToValueAtTime(b, t + 0.008); },
  busy(d) { return !!(d.scr || d._brk || d._vinyl); },
  // vero se la copia vecchia resta giusta fino all'istante t (non deve incontrare prima il punto in cui il loop è cambiato)
  valid(d, k, t) { const e = k.edge, p = d.pos; return !k.dead && !(e != null && p <= e && p + (t - ctx.currentTime) * d.rate > e - this.LEAD * d.rate - 0.005); },
  attach(d) {
    const s = d.src; if (!this.on || !this.ok || !s || !d.playing || this.busy(d)) return;
    const now = ctx.currentTime, st = d.segs[0].t, T = Math.max(now + 0.01, st - this.LEAD), at = T + this.LEAD, r = d.rateAt(at);
    const later = d.segs.filter(x => x.t > at); if ([r, ...later.map(x => x.rate)].some(x => x < this.MIN || x > this.MAX)) return this.detach(d);
    const old = s._kl, src0 = this.wire(d, s), k = this.make(ctx, d.buffer, T, d.posAt(at), r, d.loop); k.wet.connect(src0); k.wet.gain.value = 0;
    for (const x of later) this.rate(ctx, k, x.rate, x.t);
    // la nuova entra quando ha riempito la memoria; se il brano deve ancora partire è pronta dal primo campione
    const tw = Math.max(at + 0.012, st), fresh = at <= st + 1e-4;
    const keep = old && this.valid(d, old, tw + 0.008);
    if (fresh && !old) { s._dry.gain.cancelScheduledValues(now); s._dry.gain.setValueAtTime(0, now); k.wet.gain.setValueAtTime(1, now); }
    else {
      this.fade(k.wet.gain, 0, 1, tw);
      if (old && !old.dead) { if (keep) { this.fade(old.wet.gain, 1, 0, tw); this.killAt(old, tw + 0.01); } else { this.fade(old.wet.gain, old.wet.gain.value, 0, now + 0.004); this.fade(s._dry.gain, s._dry.gain.value, 1, now + 0.004); this.killAt(old, now + 0.015); this.fade(s._dry.gain, 1, 0, tw); } }
      else { s._dry.gain.cancelScheduledValues(now); s._dry.gain.setValueAtTime(1, now); this.fade(s._dry.gain, 1, 0, tw); }
    }
    s._kl = k;
  },
  // suono diretto -> _dry -> volume della sorgente (_g); la copia entra nello stesso punto, così gli incroci di hands.js valgono per tutti e due
  wire(d, s) {
    if (s._dry) return s._g;
    if (!s._g) { s._g = ctx.createGain(); s._g.connect(d.ch.gate); }
    s._dry = ctx.createGain(); s.disconnect(); s.connect(s._dry); s._dry.connect(s._g);
    s.addEventListener('ended', () => { if (s._kl && !s._kl.hold) this.kill(s._kl); });
    // loop acceso, spento o spostato: la copia, che è più avanti, si riallinea
    const P = AudioBufferSourceNode.prototype;
    for (const n of ['loop', 'loopStart', 'loopEnd']) { const D = Object.getOwnPropertyDescriptor(P, n); Object.defineProperty(s, n, { configurable: true, get() { return D.get.call(s); }, set: (v) => {
      const was = D.get.call(s); if (was === v) return; const k = s._kl; if (k && k.edge === undefined) k.edge = s.loop ? s.loopEnd : null; D.set.call(s, v);
      if (!s._re) { s._re = true; queueMicrotask(() => { s._re = false; if (d.src !== s) return; const L = d.loop, e = k && k.edge; if (k) k.edge = L ? (e == null ? L.end : Math.min(e, L.end)) : e == null ? undefined : e; this.attach(d); }); }
    } }); }
    return s._g;
  },
  detach(d) {
    const s = d.src, k = s && s._kl; if (!k) return; s._kl = null; if (k.dead) { s._dry.gain.value = 1; return; }
    const t = ctx.currentTime + 0.004; this.fade(k.wet.gain, k.wet.gain.value, 0, t); this.fade(s._dry.gain, s._dry.gain.value, 1, t); this.killAt(k, t + 0.01);
  }
};
// ---- agganci: vengono dopo quelli di hands.js, quindi stanno all'esterno ----
{
  const P = Deck.prototype, o = { play: P.play, setRate: P.setRate, killSrc: P.killSrc, swapBuffer: P.swapBuffer };
  P.play = function (...a) { const was = this.src, r = o.play.apply(this, a); if (this.src && this.src !== was) Keylock.attach(this); return r; };
  P.killSrc = function () { const k = this.src && this.src._kl; if (k) Keylock.kill(k); return o.killSrc.call(this); };
  P.swapBuffer = function (nb) { const s = this.src, k = s && s._kl; o.swapBuffer.call(this, nb); if (this.src && this.src !== s) { if (k) { const t = this.segs[this.segs.length - 1].t; k.hold = true; k.wet.gain.setValueAtTime(0, t); Keylock.killAt(k, t); } Keylock.attach(this); } };
  P.setRate = function (r, when) {
    const n = Math.max(when || 0, ctx.currentTime), redo = this.segs.some(s => s.t > ctx.currentTime && s.t >= n); o.setRate.call(this, r, when);
    if (!Keylock.on || !this.src || !this.playing) return;
    const k = this.src._kl; if (Keylock.busy(this)) return;
    if (r < Keylock.MIN || r > Keylock.MAX) Keylock.detach(this); else if (!k || k.dead || redo) Keylock.attach(this); else Keylock.rate(ctx, k, r, n);
  };
  // lo stop vinile deve scendere di tono: qui il keylock si toglie da solo e torna quando il brano riparte
  const H = { brakeStart: Hands.brakeStart, brakeClear: Hands.brakeClear };
  Hands.brakeStart = function (d, ...a) { d._vinyl = true; Keylock.detach(d); return H.brakeStart.call(this, d, ...a); };
  Hands.brakeClear = function (d) { d._vinyl = false; return H.brakeClear.call(this, d); };
}
queueMicrotask(() => { Keylock.init(); if (window.__dj) window.__dj.Keylock = Keylock; });
