// ======================= Console MIDI =======================
// Web MIDI: quando colleghi una console la riconosce dal nome e la mappa da sola.
// Le console sconosciute si configurano con "Impara" (MIDI learn). Le mappature imparate restano salvate.
const MIDI_ACTIONS = [
  ['play', 'Play / pausa'], ['cue', 'Cue'], ['sync', 'Sync'], ['rate', 'Pitch (tempo)'], ['jog', 'Jog wheel'],
  ['fader', 'Volume canale'], ['trim', 'Gain'], ['hi', 'EQ alti'], ['mid', 'EQ medi'], ['low', 'EQ bassi'], ['filter', 'Filtro'],
  ['hot1', 'Hot cue 1'], ['hot2', 'Hot cue 2'], ['hot3', 'Hot cue 3'], ['hot4', 'Hot cue 4'], ['loop', 'Loop 4 beat'], ['load', 'Carica brano selezionato'],
  ['touch', 'Piatto: tocco (scratch)'], ['fxsel', 'Rotella: scegli effetto'], ['fxon', 'Effetto on/off'], ['fxamt', 'Quantità effetto'],
  ['rollsel', 'Rotella: scegli roll'], ['roll', 'Roll (tieni premuto)'], ['loopoff', 'Esci dal loop'], ['brake', 'Stop vinile (tasto o manopola)'], ['bpmback', 'BPM originale piano piano']
];
const MIDI_GLOBAL = [['xf', 'Crossfader'], ['automix', 'Avvia/ferma Automix'], ['mixnow', 'Mixa ora'], ['fxswitch', 'Switch con effetto'], ['livemash', 'Mashup live']];
// comandi che portano un valore assoluto (manopole e cursori)
const MIDI_ABS = new Set(['fader', 'trim', 'hi', 'mid', 'low', 'filter', 'rate', 'xf', 'fxamt', 'brake']);
const MIDI_PICK = { fader: 'Volume', trim: 'Gain', hi: 'Alti', mid: 'Medi', low: 'Bassi', filter: 'Filtro', rate: 'Pitch', xf: 'Crossfader' };
const Midi = {
  soft: true, lights: true, ctl: new Map(), rels: new Map(), ledT: null,
  access: null, turn: {}, calib: null, inputs: new Map(), maps: new Map(), learn: null, msb: new Map(), invertPitch: false, last: '',
  supported() { return !!navigator.requestMIDIAccess; },
  // la pagina è dentro un riquadro che non permette il MIDI (es. anteprima/link condiviso)?
  blockedHere() {
    try { const fp = document.permissionsPolicy || document.featurePolicy; if (fp && fp.allowsFeature && !fp.allowsFeature('midi')) return true; } catch (e) { }
    return false;
  },
  // scarica la pagina stessa: aperta da file in Chrome/Edge il MIDI funziona
  download() {
    const html = window.__MM_SRC || ('<!DOCTYPE html>\n' + document.documentElement.outerHTML);
    const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([html], { type: 'text/html' })); a.download = 'MixMafia.html';
    document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 2000);
  },
  blockedMsg() { return 'In questo link il browser non lascia usare le console MIDI (la pagina è aperta dentro un riquadro protetto). Scarica MixMafia e aprilo con Chrome o Edge: lì la console viene riconosciuta da sola. <button id="midiDl" class="big" style="margin-top:8px">Scarica MixMafia</button>'; },
  async init(fromUser) {
    if (!this.supported()) { this.renderPanel('Il tuo browser non supporta le console MIDI. Usa Chrome o Edge, oppure l\'app desktop di MixMafia.'); return false; }
    if (this.access) { this.scan(); return true; }
    if (this.blockedHere()) { this.renderPanel(this.blockedMsg()); return false; }
    try {
      // se il permesso non arriva mai (riquadri senza prompt) non resta appeso
      this.access = await Promise.race([navigator.requestMIDIAccess({ sysex: false }), new Promise((_, rj) => setTimeout(() => rj(new Error('timeout')), 8000))]);
    } catch (e) {
      const framed = (() => { try { return window.top !== window; } catch (x) { return true; } })();
      this.renderPanel(framed ? this.blockedMsg() : (fromUser ? 'Accesso alle console MIDI negato. Consenti l\'accesso MIDI dall\'icona accanto all\'indirizzo, poi riprova.' : ''));
      return false;
    }
    const saved = await DB.get('meta', '__midi');
    if (saved) { this.turn = saved.turn || {}; this.soft = saved.soft !== false; this.lights = saved.lights !== false; this.invertPitch = !!saved.invertPitch; for (const [k, v] of Object.entries(saved.learned || {})) this.maps.set('L:' + this.pbKey(k), v); }
    this.access.onstatechange = () => this.scan(true);
    this.scan(false);
    return true;
  },
  save() {
    const learned = {};
    for (const [k, v] of this.maps) if (k.startsWith('L:')) learned[k.slice(2)] = v;
    DB.put('meta', '__midi', { invertPitch: this.invertPitch, learned, turn: this.turn, soft: this.soft, lights: this.lights });
  },
  // nel pitch bend il primo byte è parte del valore, non il numero del comando: si salva sempre 0
  // (le mappature imparate con le versioni vecchie avevano dentro un numero a caso)
  pbKey(k) { const p = k.split('|'), st = +p[p.length - 2]; if ((st & 0xF0) === 0xE0) p[p.length - 1] = '0'; return p.join('|'); },
  // trova il preset dal nome della porta MIDI (es. "DDJ-FLX4", "DJControl Inpulse 200 MIDI 1", "MC7000")
  findPreset(portName) {
    const words = ' ' + (portName || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ') + ' ';
    const flat = words.replace(/ /g, '');
    let best = null, bs = 0, bh = 0;
    for (const p of MIDI_PRESETS) {
      const toks = p.match;
      const hit = toks.filter(t => words.includes(' ' + t + ' ') || (t.length >= 4 && /\d/.test(t) && flat.includes(t))).length;
      const s = hit / toks.length;
      if (s >= 0.75 && (hit > bh || (hit === bh && s > bs))) { bs = s; bh = hit; best = p; }
    }
    return best;
  },
  scan(announce) {
    if (!this.access) return;
    const seen = new Set();
    for (const inp of this.access.inputs.values()) {
      if (inp.state === 'disconnected') continue; // Chrome tiene in elenco anche le porte staccate
      seen.add(inp.id);
      if (this.inputs.has(inp.id)) continue;
      const preset = this.findPreset(inp.name);
      const info = { input: inp, name: inp.name, preset, out: null, led: new Map(), echo: new Map() };
      this.inputs.set(inp.id, info);
      inp.onmidimessage = (e) => this.onMsg(info, e.data);
      if (announce !== false) toast(preset ? `Console collegata: ${preset.name}. Mappata in automatico.` : `Console collegata: ${inp.name}. Non la conosco ancora: usa "Impara" nel pannello Console.`, 5000);
    }
    for (const id of [...this.inputs.keys()]) if (!seen.has(id)) { const i = this.inputs.get(id); this.inputs.delete(id); toast('Console scollegata: ' + i.name); }
    // uscita con lo stesso nome: serve per le luci
    const outs = [...(this.access.outputs ? this.access.outputs.values() : [])].filter(o => o.state !== 'disconnected');
    for (const i of this.inputs.values()) { const o = outs.find(x => x.name === i.name) || null; if (o !== i.out) { i.out = o; i.led.clear(); } }
    clearInterval(this.ledT); this.ledT = [...this.inputs.values()].some(i => i.out) ? setInterval(() => this.leds(), 60) : null;
    this.renderPanel();
  },
  // tasti della console collegati a un comando: { status, nota, azione, deck }
  noteMap(info) {
    const L = new Map();
    if (info.preset) { this.index(info); for (const [k, m] of info.idx) if (k >> 8 >= 0x90 && k >> 8 <= 0x9F) L.set(k, m); }
    for (const [k, m] of this.maps) { if (!k.startsWith('L:' + info.name + '|')) continue; const p = k.split('|'), no = +p.pop(), st = +p.pop(); if (st >= 0x90 && st <= 0x9F) L.set(st * 256 + no, m); }
    return L;
  },
  lit(a, d) {
    switch (a) {
      case 'play': return d.playing && !d._midiCueHeld;
      case 'cue': return !!d.buffer && (d._midiCueHeld || (!d.playing && Math.abs(d.pausedPos - d.cue) < 0.02));
      case 'sync': return !!d.syncOn;
      case 'loop': return !!d.loop;
      case 'hot1': case 'hot2': case 'hot3': case 'hot4': return d.hot[+a.slice(3) - 1] != null;
      case 'automix': return !!Automix.on;
      case 'livemash': return !!LiveMash.on;
    }
    return null;
  },
  // luci: quasi tutte le console accendono il tasto che riceve indietro la sua stessa nota. Si manda solo ciò che cambia.
  leds(off) {
    for (const i of this.inputs.values()) {
      if (!i.out) continue;
      for (const [k, m] of this.noteMap(i)) {
        const v = this.lit(m.a, m.d ? decks[m.d] : focusDeck || decks.A); if (v == null) continue;
        const x = v && this.lights && !off ? 127 : 0; if ((i.led.get(k) || 0) === x) continue;
        i.led.set(k, x); i.echo.set(k, { v: x, t: performance.now() });
        try { i.out.send([k >> 8, k & 255, x]); } catch (e) { }
      }
    }
  },
  index(info) {
    if (info.idx) return; info.idx = new Map();
    for (const m of info.preset.map) {
      const t = m[0] & 0xF0, a = m[2].replace(/Lsb$/, '');
      // nei preset c'è qualche tasto segnato come manopola (es. "reset pitch"): premerlo farebbe saltare il pitch
      if (t < 0xB0 && (a === 'jog' || (MIDI_ABS.has(a) && a !== 'brake'))) continue;
      info.idx.set(m[0] * 256 + (t === 0xE0 ? 0 : m[1]), { a: m[2], d: m[3] || null });
    }
  },
  lookup(info, st, no) {
    const k = info.name + '|' + st + '|' + no;
    if (this.maps.has('L:' + k)) return this.maps.get('L:' + k);
    if (info.preset) {
      this.index(info);
      return info.idx.get(st * 256 + no) || null;
    }
    return null;
  },
  onMsg(info, data) {
    let [st, no, v] = data; if (data.length < 3) v = 0;
    let type = st & 0xF0;
    if (type === 0x80) { type = 0x90; st = 0x90 | (st & 0x0F); v = 0; } // note-off come note-on a velocità 0
    if (type !== 0x90 && type !== 0xB0 && type !== 0xE0) return;
    // porte virtuali: la luce appena mandata torna indietro come se fosse un tasto premuto
    const ec = type === 0x90 && info.echo.get(st * 256 + no); if (ec) { info.echo.delete(st * 256 + no); if (ec.v === v && performance.now() - ec.t < 30) return; }
    let lsb = 0; if (type === 0xE0) { lsb = no; no = 0; }
    this.last = `${info.name}: ${type === 0xB0 ? 'CC' : type === 0xE0 ? 'Pitch bend' : 'Nota'} ${no} (canale ${(st & 0x0F) + 1}) = ${v}`;
    const lastEl = $('#midiLast'); if (lastEl) lastEl.textContent = this.last;
    if (this.learn) {
      if (type === 0x90 && v === 0) return; // aspetta la pressione, non il rilascio
      const L = this.learn; this.learn = null;
      this.maps.set('L:' + info.name + '|' + st + '|' + no, { a: L.a, d: L.d });
      this.save(); toast(`Imparato: ${L.label}`); this.renderPanel(); return;
    }
    const m = this.lookup(info, st, no) || this.pairedLsb(info, st, no); if (!m) return;
    resumeAudio();
    let a = m.a; const d = m.d ? decks[m.d] : focusDeck;
    // --- manopole e cursori ---
    if (a.endsWith('Lsb') || (MIDI_ABS.has(a) && type !== 0x90)) {
      const lo = a.endsWith('Lsb'); if (lo) a = a.slice(0, -3);
      if (type === 0xE0) return this.abs(info, a, d, m.d, (v * 128 + lsb) / 16383);
      const key = info.name + '|' + st + '|' + (lo ? no - 32 : no); let c = this.msb.get(key); if (!c) this.msb.set(key, c = { hi: null, two: false, t: 0, at: 0 });
      clearTimeout(c.t);
      if (lo) { if (c.hi == null) return; c.two = true; return this.abs(info, a, d, m.d, (c.hi * 128 + v) / 16383); }
      c.hi = v; c.at = performance.now();
      // 14 bit: la posizione vera arriva col secondo byte, subito dopo. Usare il primo da solo farebbe tremare il pitch.
      if (c.two) { c.t = setTimeout(() => this.abs(info, a, d, m.d, (v * 128 + 64) / 16383), 6); return; }
      return this.abs(info, a, d, m.d, v / 127);
    }
    if (a === 'jog') return this.jog(d, this.rel(v, info.name + '|' + st + '|' + no), info);
    // comandi da tenere premuti: serve anche il rilascio
    if (a === 'touch') { if (v > 0) Hands.scratchStart(d); else Hands.scratchEnd(d); return; }
    if (a === 'roll') return Hands.roll(d, v > 0);
    if (a === 'fxon') return v > 0 ? Hands.fxDown(d) : Hands.fxUp(d);
    // rotelle: valore relativo; se è un tasto passa al successivo
    if (a === 'fxsel' || a === 'rollsel') {
      const k = type === 0xB0 ? Math.sign(this.rel(v, info.name + '|' + st + '|' + no)) : v > 0 ? 1 : 0, h = Hands.S[d.id]; if (!k) return;
      if (a === 'fxsel') Hands.setFx(d, h.fx.sel + k); else Hands.setRoll(d, type === 0xB0 ? h.roll + k : (h.roll + 1) % HAND_ROLLS.length); return;
    }
    if (v === 0) { // rilascio (anche dei tasti che mandano CC)
      if (a === 'cue' && d._midiCueHeld) { d._midiCueHeld = false; if (d.playing) d.pause(); d.pausedPos = d.cue; updateDeckUI(d); }
      return;
    }
    switch (a) {
      case 'play': if (d._midiCueHeld && d.playing) { d._midiCueHeld = false; updateDeckUI(d); } else d.toggle(); break; // CUE tenuto + PLAY = resta in play
      case 'cue':
        // come sui CDJ: fermo sul cue, suona finché tieni premuto
        if (d.buffer && !d.playing && Math.abs(d.pausedPos - d.cue) < 0.02) { d.play(null, d.cue); d._midiCueHeld = true; } else d.cueBtn();
        break;
      case 'sync': if (d.syncOn) { d.syncOn = false; updateDeckUI(d); } else d.sync(); break;
      case 'hot1': case 'hot2': case 'hot3': case 'hot4': d.hotCue(+a.slice(3) - 1, false); break;
      case 'loop': d.loop ? d.exitLoop() : d.setLoop(4); updateDeckUI(d); break;
      case 'load': if (lib.sel) d.load(lib.sel); else toast('Seleziona un brano in libreria'); break;
      case 'automix': Automix.on ? Automix.stop() : Automix.start(); break;
      case 'mixnow': Automix.mixNow(); break;
      case 'fxswitch': Automix.fxSwitch(Automix.fxChoice); break;
      case 'loopoff': if (v > 0) Hands.loopOff(d); break;
      case 'bpmback': if (v > 0) Hands.bpmBack(d); break;
      case 'brake': Hands.brakeStep(d); break;
      case 'livemash': if (v > 0) LiveMash.toggle(); break;
    }
  },
  // Secondo byte (14 bit) di un controllo senza preset o imparato: numero = primo byte + 32. Vale solo se arriva sempre
  // attaccato al primo, così una manopola qualunque con quel numero non viene scambiata per lui.
  pairedLsb(info, st, no) {
    if ((st & 0xF0) !== 0xB0 || no < 32 || no > 63) return null;
    const m = this.lookup(info, st, no - 32); if (!m || !MIDI_ABS.has(m.a)) return null;
    const c = this.msb.get(info.name + '|' + st + '|' + (no - 32)); if (!c) return null;
    const near = performance.now() - c.at < 6 && c.seen !== c.at; c.seen = c.at; c.n = near ? (c.n || 0) + 1 : c.n >= 4 ? c.n : 0;
    return c.n >= 4 ? { a: m.a + 'Lsb', d: m.d } : null;
  },
  // valore attuale a schermo, 0-1 come lo manderebbe la console
  curVal(a, d, id) {
    if (a === 'xf') return +$('#xfader').value;
    if (a === 'rate') { const r = d._jogBase || d.rateNow; return ((this.invertPitch ? -1 : 1) * (1 - r) / d.range + 1) / 2; }
    const v = mixerState[id || d.id][a]; return v == null ? null : a === 'fader' ? v : (v + 1) / 2;
  },
  // Aggancio morbido: se il valore a schermo è cambiato (SYNC, Automix, mouse, telefono) il cursore vero non lo
  // fa saltare: comanda di nuovo da quando ci passa sopra. A deck fermo prende subito la posizione vera.
  abs(info, a, d, id, x) {
    const live = a === 'xf' ? decks.A.playing || decks.B.playing : d.playing;
    if (this.soft && MIDI_PICK[a]) {
      const key = info.name + '|' + a + '|' + (id || d.id), c = this.ctl.get(key) || {}, cur = this.curVal(a, d, id); this.ctl.set(key, c);
      const mine = c.set != null && cur != null && Math.abs(cur - c.set) < 0.004;
      const prev = c.x; c.x = x;
      if (live && cur != null && !mine && !(Math.abs(x - cur) < (a === 'rate' ? 0.004 : 0.02) || (prev != null && (prev - cur) * (x - cur) <= 0))) {
        const now = performance.now();
        if (Math.abs(x - (c.say == null ? 9 : c.say)) > 0.08 && now - (this._pickT || -9e9) > 4000) { this._pickT = now; toast(`${MIDI_PICK[a]}${a === 'xf' ? '' : ' ' + (id || d.id)}: portalo sul valore a schermo (${x < cur ? 'alza' : 'abbassa'}) e si aggancia`, 2600); }
        c.say = x; return;
      }
      this.cont(a, d, id, x); c.set = this.curVal(a, d, id); return;
    }
    this.cont(a, d, id, x);
  },
  cont(a, d, id, x) {
    x = clamp(x, 0, 1);
    switch (a) {
      case 'xf': setXfader(x); break;
      case 'fxamt': Hands.setAmt(d, x); break;
      case 'brake': Hands.setBrake(d, x * x * 4); break;
      case 'fader': mixerSet(id || d.id, 'fader', x); break;
      case 'trim': case 'hi': case 'mid': case 'low': case 'filter': {
        let v = x * 2 - 1; if (Math.abs(v) < 0.03) v = 0; // centro con un po' di zona morta
        mixerSet(id || d.id, a, v); break;
      }
      case 'rate': {
        let v = (this.invertPitch ? -1 : 1) * (x * 2 - 1); if (Math.abs(v) < 0.01) v = 0;
        // stessa convenzione delle mappature di riferimento: valore basso = più veloce
        const r = 1 - v * d.range; if (d._brk) break;
        d.syncOn = false; if (d._jogBase) { d._jogBase = r; d.rateNow = r; } else { d.rateNow = r; d.setRate(r); } updateDeckUI(d); break;
      }
    }
  },
  // Valori relativi (jog, rotelle): centrati su 64 (Pioneer) o in complemento a due (Numark, Hercules). La codifica si
  // capisce dal primo movimento, che è sempre lento, e poi resta quella anche girando veloce: a indovinare a ogni
  // messaggio, un giro svelto in avanti diventava un colpo all'indietro.
  rel(v, key) {
    let r = this.rels.get(key); const slow64 = v >= 58 && v <= 70, slow2 = v > 0 && (v <= 6 || v >= 122);
    if (!r) this.rels.set(key, r = { c: slow64 ? 64 : slow2 ? 2 : v >= 44 && v <= 84 ? 64 : 2, last: 0 });
    // si ricrede solo davanti a un salto impossibile da fermo (da quasi zero a 60 tacche in un colpo)
    else if (Math.abs(r.last) < 20 && (r.c === 2 ? v >= 62 && v <= 66 : slow2)) r.c = r.c === 2 ? 64 : 2;
    return r.last = r.c === 64 ? v - 64 : v < 64 ? v : v - 128;
  },
  // delta: tacche con segno, uguali per tutte le console
  jog(d, delta, info) {
    if (this.calib) { this.calib.n += delta; this.calib.name = info.name; const c = $('#jogN'); if (c) c.textContent = Math.abs(this.calib.n); return; }
    if (!delta || !d.buffer) return;
    // mano sul piatto: scratch. Tacche per giro misurate con "Calibra piatto" (720 se non è stato fatto)
    if (d.scr) return Hands.scratchMove(d, delta / ((info && this.turn[info.name]) || 720) * TURN);
    if (d.playing) {
      // spinta come sul piatto: ogni tacca sposta il brano di ~0,8 ms, qualunque sia la velocità con cui giri
      // (la console manda più o meno messaggi a seconda della velocità). Lo spostamento si fa con un pitch bend
      // breve e morbido, poi il tempo torna esattamente quello di prima.
      d._jogS = clamp((d._jogS || 0) + delta * 0.0008, -0.25, 0.25);
      if (!d._jogBase) d._jogBase = d.rate;
      if (!d._jogLoop) {
        let last = performance.now();
        d._jogLoop = setInterval(() => {
          const now = performance.now(), dt = Math.min(0.05, (now - last) / 1000); last = now;
          if (!d.playing || Math.abs(d._jogS) < 0.0002) { clearInterval(d._jogLoop); d._jogLoop = null; if (d._jogBase) d.setRate(d._jogBase); d._jogBase = null; d._jogS = 0; return; }
          const e = clamp(d._jogS / 0.06, -0.1, 0.1);
          d.setRate(d._jogBase * (1 + e)); d._jogS -= d._jogBase * e * dt;
        }, 10);
      }
    } else {
      const step = d.a ? d.a.beatLen / 32 : 0.01;
      d.pausedPos = clamp(d.pausedPos + delta * step, 0, d.buffer.duration - 0.05); d.cue = d.pausedPos; updateDeckLive && updateDeckLive(d);
    }
  },
  calibrate() {
    if (!this.calib) { this.calib = { n: 0 }; this.renderPanel(); return; }
    const c = this.calib, n = Math.abs(c.n); this.calib = null;
    if (n >= 24) { this.turn[c.name] = n; this.save(); toast(`Piatto calibrato: ${n} tacche per giro`); } else toast('Il piatto non ha mandato dati: controlla che "Jog wheel" sia mappato');
    this.renderPanel();
  },
  startLearn(a, d, label) { this.learn = { a, d, label }; this.renderPanel(); },
  clearLearned() { for (const k of [...this.maps.keys()]) if (k.startsWith('L:')) this.maps.delete(k); this.save(); this.renderPanel(); toast('Mappature imparate cancellate'); },
  renderPanel(msg) {
    const el = $('#midiPanel'); if (!el) return;
    const devs = [...this.inputs.values()];
    let h = '';
    if (msg) h += `<div class="hint warn">${msg}</div>`;
    if (!this.access && !msg && this.blockedHere()) h += `<div class="hint warn">${this.blockedMsg()}</div>`;
    else if (!this.access) h += `<button id="midiOn" class="big">Attiva le console MIDI</button><div class="hint">Il browser ti chiederà il permesso di usare i dispositivi MIDI.</div>`;
    else if (!devs.length) h += '<div class="hint">Nessuna console collegata. Collegala via USB: la riconosco da sola.</div>';
    for (const i of devs) h += `<div class="mdev"><b>${escapeHtml(i.name)}</b><span class="${i.preset ? 'ok' : 'hint'}">${i.preset ? 'Mappata in automatico (' + escapeHtml(i.preset.name) + ')' : 'Non riconosciuta: usa Impara qui sotto'}</span></div>`;
    if (this.access) {
      h += `<div class="hint" id="midiLast">${escapeHtml(this.last || 'Muovi un controllo della console per vederlo qui.')}</div>`;
      h += `<label class="hint"><input type="checkbox" id="midiInv" ${this.invertPitch ? 'checked' : ''}> inverti il pitch (se il cursore va al contrario)</label>`;
      h += `<label class="hint"><input type="checkbox" id="midiSoft" ${this.soft ? 'checked' : ''}> aggancio morbido: fader e pitch non fanno saltare il suono se a schermo il valore è diverso</label>`;
      if (devs.some(i => i.out)) h += `<label class="hint"><input type="checkbox" id="midiLed" ${this.lights ? 'checked' : ''}> accendi le luci dei tasti sulla console</label>`;
      h += this.calib ? `<div class="hint"><b>Gira un piatto di un giro esatto, senza fermarti, poi premi Fatto.</b> Tacche: <span id="jogN">0</span></div><button id="jogCal" class="big">Fatto</button>` : '<button id="jogCal" title="Fa corrispondere un giro del piatto a un giro del disco: serve per uno scratch preciso">Calibra piatto per lo scratch</button>';
      h += `<div class="sideh">Impara (MIDI learn)</div><div class="hint">${this.learn ? `<b>Ora muovi o premi sulla console il controllo per: ${escapeHtml(this.learn.label)}</b>` : 'Clicca un comando, poi muovi il controllo sulla console.'}</div>`;
      h += '<div class="mlearn">' + ['A', 'B'].map(id => `<div><div class="hint">Deck ${id}</div>` + MIDI_ACTIONS.map(([a, l]) => `<button data-ml="${a}" data-md="${id}" class="${this.learn && this.learn.a === a && this.learn.d === id ? 'on' : ''}">${l}</button>`).join('') + '</div>').join('') +
        `<div><div class="hint">Generale</div>` + MIDI_GLOBAL.map(([a, l]) => `<button data-ml="${a}" class="${this.learn && this.learn.a === a ? 'on' : ''}">${l}</button>`).join('') + `<button id="midiClear">Cancella imparati</button></div></div>`;
    }
    h += '<div class="hint foot">Display e jog HD di alcuni modelli (HID) arrivano con l\'app desktop.</div>';
    el.innerHTML = h;
    const on = $('#midiOn'); if (on) on.onclick = () => this.init(true);
    const dl = $('#midiDl'); if (dl) dl.onclick = () => this.download();
    const jc = $('#jogCal'); if (jc) jc.onclick = () => this.calibrate();
    const inv = $('#midiInv'); if (inv) inv.onchange = () => { this.invertPitch = inv.checked; this.save(); };
    const sf = $('#midiSoft'); if (sf) sf.onchange = () => { this.soft = sf.checked; this.save(); };
    const ld = $('#midiLed'); if (ld) ld.onchange = () => { this.lights = ld.checked; this.save(); this.leds(); };
    const cl = $('#midiClear'); if (cl) cl.onclick = () => this.clearLearned();
    el.querySelectorAll('[data-ml]').forEach(b => b.onclick = () => this.startLearn(b.dataset.ml, b.dataset.md || null, (b.dataset.md ? 'Deck ' + b.dataset.md + ' · ' : '') + b.textContent));
  }
};
// alla chiusura le luci si spengono
addEventListener('pagehide', () => Midi.leds(true));
