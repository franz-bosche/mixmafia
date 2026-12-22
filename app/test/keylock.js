// Keylock: intonazione, tempo, salti e collegamento ai deck. CHROME=percorso di Chrome.
const puppeteer = require('puppeteer-core'), path = require('path'), assert = require('assert');
(async () => {
  const b = await puppeteer.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', headless: 'new', args: ['--no-sandbox', '--autoplay-policy=no-user-gesture-required'] }), p = await b.newPage(), errs = []; p.on('pageerror', e => errs.push(e.message));
  await p.goto('file://' + path.resolve(__dirname, '../dist/index.html')); await p.waitForFunction(() => window.__dj && __dj.Keylock && __dj.Keylock.ok, { timeout: 15000 });
  const r = await p.evaluate(async () => {
    const K = __dj.Keylock, sr = 44100, out = {};
    const render = async (fill, rate, secs, plan, ch = 2) => { // stesso giro del deck, ma fuori tempo reale
      const c = new OfflineAudioContext(4, sr * secs, sr); await K.load(c); const buf = c.createBuffer(ch, sr * (secs * 1.6 + 1), sr); for (let k = 0; k < ch; k++) fill(buf.getChannelData(k), k);
      const k = K.make(c, buf, 0, 0, rate); k.wet.connect(c.destination); if (plan) for (const [x, t] of plan) K.rate(c, k, x, t);
      if (plan) await new Promise(r => setTimeout(r, 100)); const t = performance.now(), res = await c.startRendering(); return { x: res.getChannelData(0), y: res.getChannelData(1), v: res.getChannelData(2), ms: performance.now() - t };
    };
    const freq = (x, a, z) => { let n = 0, f = 0, l = 0; for (let i = a * sr | 0; i < z * sr; i++) if (x[i - 1] < 0 && x[i] >= 0) { const t = i - x[i] / (x[i] - x[i - 1]); if (!n) f = t; l = t; n++; } return (n - 1) * sr / (l - f); };
    const sine = (hz, a = 0.5) => (d) => { for (let i = 0; i < d.length; i++) d[i] = a * Math.sin(2 * Math.PI * hz * i / sr); };
    out.pitch = []; for (const [hz, rate] of [[440, 1.08], [440, 0.92], [110, 1.04], [55, 1.06], [1000, 1.3], [440, 1]]) { const { x } = await render(sine(hz), rate, 5); let lo = 9, hi = 0; for (let t = 0.5; t < 4.8; t += 0.05) { let e = 0; for (let i = t * sr | 0, n = 0; n < 2205; n++) e += x[i + n] ** 2; e = Math.sqrt(e / 2205); lo = Math.min(lo, e); hi = Math.max(hi, e); } out.pitch.push([hz, rate, 1200 * Math.log2(freq(x, 0.5, 4.8) / hz), 20 * Math.log10(lo / hi)]); }
    // colpi ogni mezzo secondo: devono uscire all'istante in cui li suona il deck
    const drum = (d) => { for (let k = 0; k * 0.5 * sr < d.length; k++) for (let i = 0; i < 6000 && k * 0.5 * sr + i < d.length; i++) d[Math.round(k * 0.5 * sr) + i] += Math.exp(-i / 1500) * Math.sin(2 * Math.PI * 60 * i / sr) * 0.7 + (i < 200 ? (((i * 7919) % 101) / 50 - 1) * 0.4 * (1 - i / 200) : 0); };
    const onsets = (x) => { const o = []; let quiet = 0; for (let i = 0; i < x.length; i++) { if (Math.abs(x[i]) < 0.04) quiet++; else { if (quiet > 0.05 * sr) o.push(i / sr); quiet = 0; } } return o; };
    out.time = []; for (const rate of [1.05, 0.95, 1.12]) { const { x } = await render(drum, rate, 8), o = onsets(x), err = []; for (let k = 1; k * 0.5 / rate + K.LEAD < 7.9; k++) { const t = K.LEAD + k * 0.5 / rate, n = o.reduce((a, v) => Math.abs(v - t) < Math.abs(a - t) ? v : a, -9); err.push((n - t) * 1000); } out.time.push([rate, Math.max(...err.map(Math.abs)), err.reduce((a, v) => a + v, 0) / err.length]); }
    { // tempo che cambia di continuo, come fa l'Automix, e di colpo
      const plan = []; let rt = 1, pos = 0, at = K.LEAD; const segs = [[K.LEAD, 0, 1]]; for (let i = 0; i < 60; i++) { const t = 1 + i * 0.05; pos += (t - at) * rt; at = t; rt = 1 + 0.06 * Math.min(1, i / 40); plan.push([rt, t]); segs.push([t, pos, rt]); }
      const { x } = await render(drum, 1, 8, plan), o = onsets(x), err = []; for (let k = 1; k < 15; k++) { let s = segs[0]; for (const g of segs) if (g[1] <= k * 0.5) s = g; const t = s[0] + (k * 0.5 - s[1]) / s[2]; if (t < 7.8) err.push(Math.abs(o.reduce((a, v) => Math.abs(v - t) < Math.abs(a - t) ? v : a, -9) - t) * 1000); } out.ramp = Math.max(...err); }
    { const { x, y, v } = await render((d, c) => { const v = c === 2 ? 1 : c === 1 ? 0.5 : 1; for (let i = 0; i < d.length; i++) d[i] = v * (0.3 * Math.sin(2 * Math.PI * 300 * i / sr) + (c === 2 ? 0 : 0.3 * Math.sin(2 * Math.PI * 100 * i / sr))); }, 1.05, 3, null, 4); let e = 0; for (let i = sr; i < 2 * sr; i++) e = Math.max(e, Math.abs(x[i] - 2 * y[i])); out.stereo = e; out.voice = freq(v, 0.5, 2.8); }
    await render(drum, 1.05, 5); out.cpu0 = (await render(drum, 1, 20)).ms / 20000; out.cpu = (await render(drum, 1.05, 20)).ms / 20000;
    return out;
  });
  console.log('intonazione (centesimi), calo di volume (dB):', r.pitch.map(x => `${x[0]}Hz×${x[1]}: ${x[2].toFixed(1)}c ${x[3].toFixed(1)}dB`).join('  ')); console.log('tempo: errore massimo e medio (ms):', r.time.map(x => `×${x[0]}: ${x[1].toFixed(1)} / ${x[2].toFixed(1)}`).join('  '), ' rampa', r.ramp.toFixed(1)); console.log('stereo', r.stereo.toFixed(4), 'voce', r.voice.toFixed(1), 'carico', (r.cpu * 100).toFixed(1) + '%', 'a velocità 1:', (r.cpu0 * 100).toFixed(1) + '%');
  for (const x of r.pitch) { assert(Math.abs(x[2]) < 5, 'intonazione ' + x); assert(x[3] > -3, 'volume ' + x); } for (const x of r.time) assert(x[1] < 13, 'tempo ' + x); assert(r.ramp < 14); assert(r.stereo < 1e-3); assert(Math.abs(r.voice - 300) < 1.5); assert(r.cpu < 0.1); assert.deepStrictEqual(errs, []);
  console.log('ok'); await b.close();
})().catch(e => { console.error('FALLITO', e); process.exit(1); });
