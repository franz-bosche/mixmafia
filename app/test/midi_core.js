// Logica della console MIDI senza browser: node test/midi_core.js  (messaggi finti, deck e mixer finti)
const fs = require('fs'), vm = require('vm'), path = require('path');
const R = (f) => fs.readFileSync(path.join(__dirname, '../src', f), 'utf8');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let bad = 0; const ok = (n, c, x) => { if (!c) bad++; console.log((c ? 'ok   ' : 'NO   ') + n + (x !== undefined ? '  (' + x + ')' : '')); };
function rig(name, saved) {
  const log = [];
  const mk = (id) => ({ id, playing: false, buffer: { duration: 200 }, track: { id: 1 }, range: 0.08, rateNow: 1, pausedPos: 0, cue: 0, hot: [null, 5, null, null], loop: null, syncOn: false, a: { beatLen: 0.5 },
    get rate() { return this.rateNow; }, setRate(r) { this.rateNow = r; }, toggle() { this.playing = !this.playing; log.push('toggle' + id); }, play(w, p) { this.playing = true; if (p != null) this.pausedPos = p; log.push('play' + id); }, pause() { this.playing = false; log.push('pause' + id); },
    cueBtn() { log.push('cue' + id); if (this.playing) { this.playing = false; this.pausedPos = this.cue; } else this.cue = this.pausedPos; }, sync() { this.syncOn = true; }, syncBtn() { this.syncOn = !this.syncOn; }, hotCue(i) { log.push('hot' + id + (i + 1)); }, setLoop() { this.loop = {}; }, exitLoop() { this.loop = null; } });
  const decks = { A: mk('A'), B: mk('B') }, xf = { value: 0.5 };
  const mixerState = { A: { fader: 0.85, trim: 0, hi: 0, mid: 0, low: 0, filter: 0 }, B: { fader: 0.85, trim: 0, hi: 0, mid: 0, low: 0, filter: 0 } };
  const inp = { id: '1', name, state: 'connected' }, sent = [], out = { id: '2', name, state: 'connected', send: (b) => sent.push([...b]) };
  const acc = { inputs: new Map([['1', inp]]), outputs: new Map([['2', out]]) };
  const env = { decks, mixerState, console, setTimeout, clearTimeout, setInterval, clearInterval, performance, Promise, Map, Set, URL,
    Hold: { on: false }, get focusDeck() { return decks.A; }, ctx: { currentTime: 0 }, lib: { sel: null }, Automix: { on: false, start() { this.on = true; }, stop() { this.on = false; } }, LiveMash: { toggle() { log.push('mash'); } },
    $: (s) => (s === '#xfader' ? xf : null), $$: () => [], toast: (t) => log.push('toast:' + t), escapeHtml: String, clamp: (v, a, b) => Math.max(a, Math.min(b, v)), resumeAudio() { }, updateDeckUI() { }, updateDeckLive() { },
    mixerSet: (id, k, v) => { mixerState[id][k] = v; }, setXfader: (v) => { xf.value = v; }, DB: { get: async () => saved || null, put: async (s, k, v) => { env.saved = v; } },
    navigator: { requestMIDIAccess: async () => acc }, document: { }, window: {}, addEventListener() { } };
  vm.createContext(env); vm.runInContext(R('midi-presets.js') + '\n' + R('midi.js') + '\nthis.Midi=Midi;this.MIDI_PRESETS=MIDI_PRESETS;', env);
  return { env, decks, mixerState, xf, log, sent, acc, inp, Midi: env.Midi, send: (...b) => inp.onmidimessage({ data: new Uint8Array(b) }) };
}
(async () => {
  let r = rig('DDJ-FLX4'); await r.Midi.init(true);
  // --- pitch bend: lo slider manda valori sempre diversi nel primo byte ---
  let d = rig('Denon MC3000'); await d.Midi.init(true); d.send(0xE0, 0, 0); await sleep(12);
  ok('slider pitch bend (Denon MC3000) riconosciuto', Math.abs(d.decks.A.rateNow - 1.08) < 1e-3, d.decks.A.rateNow);
  // --- preset sporchi: un tasto non deve mai muovere pitch o volume ---
  let h = rig('DJControl Inpulse 500'); await h.Midi.init(true); h.send(0x96, 70, 127); h.send(0x96, 70, 0); await sleep(12);
  ok('un tasto non sposta il pitch (Inpulse 500)', h.decks.A.rateNow === 1, h.decks.A.rateNow);
  // --- aggancio morbido ---
  r.decks.A.playing = true;
  r.send(0xB0, 0x13, 10); r.send(0xB0, 0x33, 0); await sleep(12);
  ok('deck in onda: il fader lontano non fa saltare il volume', r.mixerState.A.fader === 0.85, r.mixerState.A.fader);
  for (let v = 10; v <= 127; v += 6) { r.send(0xB0, 0x13, v); r.send(0xB0, 0x33, 0); } await sleep(12);
  ok('dopo aver raggiunto il valore a schermo il fader comanda', r.mixerState.A.fader > 0.95, r.mixerState.A.fader);
  r.mixerState.A.fader = 0.3; r.send(0xB0, 0x13, 120); r.send(0xB0, 0x33, 0); await sleep(12);
  ok('valore cambiato a schermo: di nuovo da agganciare', r.mixerState.A.fader === 0.3);
  r.send(0xB1, 0x13, 40); r.send(0xB1, 0x33, 0); await sleep(12);
  ok('deck fermo: il fader prende subito la posizione vera', Math.abs(r.mixerState.B.fader - 40 * 128 / 16383) < 0.01, r.mixerState.B.fader);
  r.decks.A.rateNow = 1.05; r.decks.A.syncOn = true; r.send(0xB0, 0, 64); r.send(0xB0, 0x20, 0); await sleep(12);
  ok('dopo SYNC sfiorare il pitch non cambia velocità', r.decks.A.rateNow === 1.05 && r.decks.A.syncOn, r.decks.A.rateNow);
  // --- 14 bit senza scatti ---
  r = rig('DDJ-FLX4'); await r.Midi.init(true); { const D = r.decks.A; let mono = true, prev = 9; const seen = []; const o = D.setRate; D.setRate = function (x) { seen.push(x); o.call(D, x); };
    for (let v = 0; v < 16384; v += 37) { r.send(0xB0, 0, v >> 7); r.send(0xB0, 0x20, v & 127); }
    await sleep(12); for (const x of seen) { if (x > prev + 1e-9) mono = false; prev = x; } ok('pitch a 14 bit: corsa senza scatti indietro', mono && seen.length > 400, seen.length + ' valori'); }
  // --- controllo imparato: usa da solo i 14 bit ---
  let u = rig('Console Strana'); await u.Midi.init(true); u.Midi.startLearn('rate', 'A', 'x'); u.send(0xB0, 9, 64);
  const vals = new Set(); for (let v = 9000; v < 9400; v += 10) { u.send(0xB0, 9, v >> 7); u.send(0xB0, 41, v & 127); vals.add(u.decks.A.rateNow); } await sleep(12);
  ok('pitch imparato: risoluzione fine', vals.size > 25, vals.size + ' valori distinti');
  let pb = rig('Console Strana'); await pb.Midi.init(true); pb.Midi.startLearn('rate', 'B', 'x'); pb.send(0xE1, 17, 64); pb.send(0xE1, 99, 0); await sleep(12);
  ok('pitch bend imparato', pb.decks.B.rateNow > 1.07, pb.decks.B.rateNow);
  let old = rig('Console Strana', { learned: { 'Console Strana|225|17': { a: 'rate', d: 'B' } } }); await old.Midi.init(true); old.send(0xE1, 3, 0); await sleep(12);
  ok('pitch bend imparato con la versione vecchia', old.decks.B.rateNow > 1.07);
  // --- jog: stesso verso e stessa forza su tutte le codifiche ---
  const jog = (name, msgs) => { const j = rig(name), got = []; return j.Midi.init(true).then(() => { j.Midi.jog = (dk, x) => got.push(x); for (const m of msgs) j.send(...m); return got; }); };
  ok('jog Pioneer (centro 64), anche veloce', JSON.stringify(await jog('DDJ-FLX4', [[0xB0, 0x21, 65], [0xB0, 0x21, 63], [0xB0, 0x21, 100], [0xB0, 0x21, 30]])) === '[1,-1,36,-34]');
  ok('jog Hercules (complemento a due), anche veloce', JSON.stringify(await jog('DJControl Inpulse 200', [[0xB1, 10, 1], [0xB1, 10, 127], [0xB1, 10, 50], [0xB1, 10, 78]])) === '[1,-1,50,-50]');
  // --- pitch mosso mentre si spinge col jog ---
  { const j = rig('DDJ-FLX4'); await j.Midi.init(true); const D = j.decks.A; D.playing = true; j.send(0xB0, 0, 64); j.send(0xB0, 0x20, 0); j.send(0xB0, 0x21, 70); await sleep(20); j.send(0xB0, 0, 32); j.send(0xB0, 0x20, 0); await sleep(500);
    ok('pitch cambiato durante la spinta del jog: resta', Math.abs(D.rateNow - 1.04) < 1e-3, D.rateNow); }
  // --- CUE tenuto premuto ---
  { const j = rig('DDJ-FLX4'); await j.Midi.init(true); const D = j.decks.A; j.send(0x90, 12, 127); const on = D.playing; j.send(0x90, 12, 0); ok('CUE tenuto: suona finché premi e torna al cue', on && !D.playing && D.pausedPos === D.cue);
    j.send(0x90, 12, 127); j.send(0x90, 11, 127); j.send(0x90, 11, 0); j.send(0x90, 12, 0); ok('CUE + PLAY: resta in play', D.playing);
    j.send(0x90, 12, 127); j.send(0x90, 12, 0); ok('CUE in play: torna al cue e si ferma', !D.playing); }
  // --- tasti che mandano CC: il rilascio non è una seconda pressione ---
  { const j = rig('Console Strana'); await j.Midi.init(true); j.Midi.startLearn('play', 'A', 'x'); j.send(0xB0, 20, 127); j.send(0xB0, 20, 0); const n = j.log.filter((x) => x === 'toggleA').length; j.send(0xB0, 20, 127); j.send(0xB0, 20, 0); ok('play su CC: una pressione, un comando', j.log.filter((x) => x === 'toggleA').length === n + 1); }
  // --- luci ---
  { const j = rig('DDJ-FLX4'); await j.Midi.init(true); await sleep(150); j.sent.length = 0; j.decks.A.playing = true; await sleep(250); ok('luce PLAY accesa sulla console', j.sent.some((b) => b[0] === 0x90 && b[1] === 11 && b[2] === 127), JSON.stringify(j.sent));
    const n = j.sent.length; await sleep(300); ok('luci: niente messaggi se non cambia nulla', j.sent.length === n);
    const n2 = j.log.length; j.acc.outputs.get('2').send = (x) => j.send(...x); j.decks.A.playing = false; await sleep(150); j.decks.A.playing = true; await sleep(150); ok('eco delle luci (porte virtuali) ignorata', !j.log.slice(n2).includes('toggleA')); }
  // --- scollegata ---
  { const j = rig('DDJ-FLX4'); await j.Midi.init(true); j.inp.state = 'disconnected'; j.acc.onstatechange(); ok('console staccata: avviso', j.log.some((x) => /scollegata/.test(x))); }
  console.log(bad ? bad + ' prove fallite' : 'tutte a posto'); process.exit(bad ? 1 : 0);
})();
