// Scatti: quanto resta fermo lo schermo quando si cambia ordine a una playlist di 371 brani e quando l'Automix carica il brano dopo.
// Uso: node test/smooth.js [index.html] [ordine|carico|tutto] [cartella wav] [PROF=1 per vedere le funzioni più lente]   (dopo node build.js, da solo)
const { chromium } = require('playwright'), path = require('path'), http = require('http'), fs = require('fs');
const F = path.resolve(process.argv[2] || path.join(__dirname, '../dist/index.html')), WHAT = process.argv[3] || 'tutto', DIR = process.argv[4] || '/tmp/sim', N = 371;
const MAX = { ordine: 120, carico: 50 }; // ms, blocco più lungo ammesso (container senza scheda video)
(async () => {
  const srv = http.createServer((q, r) => { const f = path.join(path.dirname(F), q.url === '/' ? path.basename(F) : path.basename(q.url)); if (!fs.existsSync(f)) { r.writeHead(404); return r.end(); } r.setHeader('content-type', /js$/.test(f) ? 'text/javascript' : 'text/html'); r.end(fs.readFileSync(f)); }).listen(0), URL = 'http://localhost:' + srv.address().port + '/';
  const b = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required'] }); let bad = 0; const errs = [];
  const open = async (cx) => { const p = await cx.newPage(); p.on('pageerror', e => errs.push(e.message)); await p.addInitScript(() => { window.__lt = []; new PerformanceObserver(l => { for (const e of l.getEntries()) __lt.push([Math.round(e.startTime), Math.round(e.duration)]); }).observe({ type: 'longtask', buffered: true }); }); await p.goto(URL); await p.waitForFunction(() => window.__dj); await p.waitForTimeout(500); return p; };
  // blocchi del thread della pagina e fotogrammi lunghi mentre gira f
  const meas = (p, f, ms) => p.evaluate(async ([f, ms]) => {
    __lt.length = 0; let last = performance.now(), on = true; const gaps = []; const t0 = last; requestAnimationFrame(function k(t) { const n = performance.now(); gaps.push([n, n - last]); last = n; if (on) requestAnimationFrame(k); });
    await (0, eval)('(' + f + ')')(); await new Promise(r => setTimeout(r, ms)); on = false; const da = window.__fine || t0; window.__fine = 0; const all = gaps.filter(g => g[0] >= da).map(g => g[1]); all.sort((a, b) => b - a);
    return { blocchi: __lt.map(x => x[1]), max: Math.max(0, ...__lt.map(x => x[1])), fotogrammi: all.length, piuLunghi: all.slice(0, 4).map(Math.round), dt: performance.now() - da };
  }, [f.toString(), ms]);
  const prof = async (p, f) => { if (!process.env.PROF) return f(); const c = await p.context().newCDPSession(p); await c.send('Profiler.enable'); await c.send('Profiler.setSamplingInterval', { interval: 500 }); await c.send('Profiler.start'); const r = await f(), { profile: P } = await c.send('Profiler.stop'), own = {}, M = new Map(P.nodes.map(n => [n.id, n]));
    P.samples.forEach((s, i) => { const n = M.get(s).callFrame, k = n.functionName + ':' + n.lineNumber; own[k] = (own[k] || 0) + P.timeDeltas[i] / 1000; }); let run = [], best = [], len = 0, top = 0; P.samples.forEach((s, i) => { const n = M.get(s).callFrame; if (/^\((idle|root|program)/.test(n.functionName)) { if (len > top) { top = len; best = run; } run = []; len = 0; } else { len += P.timeDeltas[i] / 1000; run.push([n.functionName + ':' + n.lineNumber, P.timeDeltas[i] / 1000]); } }); const g = {}; for (const [k, v] of best) g[k] = (g[k] || 0) + v; console.log('tratto più lungo ' + top.toFixed(0) + ' ms:', Object.entries(g).sort((a, b) => b[1] - a[1]).slice(0, 8).map(x => x[0] + ' ' + x[1].toFixed(1)).join(', '));
    if (process.env.PROF > 1) console.log(Object.entries(own).filter(x => !/^\((idle|root)/.test(x[0])).sort((a, b) => b[1] - a[1]).slice(0, 22).map(x => x[0] + ' ' + x[1].toFixed(0)).join('\n')); return r; };
  // il fotogramma più lungo comprende anche il disegno, che qui lo fa il processore: limite più largo
  const say = (n, r, lim) => { const ok = r.max <= lim && r.piuLunghi[0] <= lim + 50; if (!ok) bad++; console.log(ok ? 'OK  ' : 'NO  ', n, `blocco max ${r.max} ms (limite ${lim}), totale ${r.blocchi.reduce((a, b) => a + b, 0)} ms, fotogrammi più lunghi ${r.piuLunghi.join(' ')} ms, ${Math.round(r.fotogrammi / r.dt * 1000)} al secondo`); };
  if (WHAT !== 'carico') {
    const cx = await b.newContext({ viewport: { width: 1536, height: 730 }, deviceScaleFactor: 1.25 }); let p = await open(cx);
    await p.evaluate(async (N) => {
      const d = await new Promise(r => { const q = indexedDB.open('deckmind', 3); q.onsuccess = () => r(q.result); }), tx = d.transaction(['files', 'ana'], 'readwrite'), au = new Uint8Array(1e5), w = () => new Uint8Array(27000);
      for (let i = 0; i < N; i++) { const f = new File([au], `Artista ${i} - Brano ${i}.mp3`, { type: 'audio/mpeg', lastModified: 1e12 + i }), k = f.name + '|' + f.size + '|' + f.lastModified; tx.objectStore('files').put({ file: f, added: i, dirs: [] }, k);
        tx.objectStore('ana').put({ version: __dj.ANA_V || 8, minBpm: 80, bpm: 80 + i * 7 % 60, beatLen: .5, nBeats: 400, firstBeat: 0, duration: 200, barOffset: 0, phraseOffset: 0, introEnd: 32, outroStart: 360, mixIn: 0, lastSoundBeat: 399, firstSoundBeat: 0, energy: 1 + i % 9, key: { camelotNum: 1 + i * 5 % 12, camelotLetter: 'AB'[i % 2], name: 'x' }, phrases: [], beatTimes: null, wave: { fps: 150, low: w(), mid: w(), high: w() } }, k); }
      await new Promise((r, j) => { tx.oncomplete = r; tx.onerror = () => j(tx.error); });
    }, N);
    await p.close(); p = await open(cx); await p.waitForFunction(n => __dj.lib.tracks.length === n && __dj.lib.tracks.every(t => t.a), N, { timeout: 60000 });
    await p.evaluate(() => { const P = __dj.Playlists; P.list.push({ id: 987, name: 'BOUNCE', parent: null, keys: __dj.lib.tracks.map(t => t.key) }); __dj.setLibView('pl:987'); }); await p.waitForTimeout(1500);
    for (const k of ['compat', 'bpm', 'bpm', 'pl', 'compat']) say('ordine ' + k, await prof(p, () => meas(p, `async () => document.querySelector('#plBar [data-pla="${k}"]').click()`, 900)), MAX.ordine);
    // scorrendo, ogni riga visibile è quella giusta e al posto giusto, avanti e indietro, con la rotella e a salti
    const buchi = await p.evaluate(async () => {
      const box = document.querySelector('#lib'), P = __dj.Playlists, want = P.shown(P.atView('pl:987')).map(t => t.id), raf = () => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))); let bad = 0, max = 0; const see = new Set();
      const max0 = box.scrollHeight - box.clientHeight, seq = [0, .5, 1, .2, .9, 0]; for (let i = 0; i <= 60; i++) seq.push(i / 60); for (let i = 60; i >= 0; i -= 2) seq.push(i / 60);
      for (const q of seq) { box.scrollTop = q * max0; await raf(); const r = box.getBoundingClientRect(), h = box.querySelector('thead').offsetHeight; max = Math.max(max, box.querySelectorAll('tr.trk').length);
        for (let y = r.top + h + 6; y < r.bottom - 16; y += 25) { const e = document.elementFromPoint(r.left + 60, y), tr = e && e.closest('tr.trk'); if (!tr) { bad++; continue; } const n = +tr.cells[0].textContent; see.add(n); if (want[n - 1] !== +tr.dataset.id) bad++; } }
      box.scrollTop = 0; return { bad, viste: see.size, righe: max };
    });
    { const ok = !buchi.bad && buchi.viste > 100 && buchi.righe <= 90; if (!ok) bad++; console.log(ok ? 'OK  ' : 'NO  ', 'scorrimento', JSON.stringify(buchi)); }
    // Automix con tutta la playlist in coda: un passaggio vero, poi si guarda da quando il brano vecchio esce e si carica il successivo
    await p.setInputFiles('#fileInput', fs.readdirSync(DIR).filter(f => /\.(wav|mp3)$/.test(f)).sort().slice(0, 4).map(f => path.join(DIR, f))); await p.waitForFunction(n => __dj.lib.tracks.length === n + 4 && __dj.lib.tracks.every(t => t.a), N, { timeout: 60000 });
    await p.evaluate(async () => { const T = __dj.lib.tracks, am = __dj.Automix; document.querySelector('#amSwitch').value = 'eqblend'; am.addMany([...T.slice(-3), ...T.slice(0, -4)]); await __dj.decks.A.load(T[T.length - 4]); __dj.decks.A.play(); await am.start(); });
    for (let g = 1; g <= 2; g++) {
      await p.waitForFunction(() => { const d = __dj.Automix.lead.other; return __dj.Automix.plan && __dj.Stems.ready(d); }, null, { timeout: 60000 }); await p.waitForTimeout(1500); await p.evaluate(() => __dj.Automix.mixNow());
      await p.waitForFunction(() => __dj.Automix.trans, null, { timeout: 60000 });
      say('Automix, cambio di brano ' + g, await prof(p, () => meas(p, `async () => { const am = __dj.Automix; while (am.trans) await new Promise(r => setTimeout(r, 20)); __lt.length = 0; window.__fine = performance.now(); }`, 5000)), MAX.carico);
    }
    if (process.env.SHOT) await p.screenshot({ path: process.env.SHOT }); await cx.close();
  }
  if (WHAT !== 'ordine') {
    const cx = await b.newContext({ viewport: { width: 1536, height: 730 }, deviceScaleFactor: 1.25 }), p = await open(cx), files = fs.readdirSync(DIR).filter(f => /\.(wav|mp3)$/.test(f)).sort().slice(0, 4).map(f => path.join(DIR, f));
    await p.setInputFiles('#fileInput', files); await p.waitForFunction(n => __dj.lib.tracks.length === n && __dj.lib.tracks.every(t => t.a), files.length, { timeout: 60000 });
    // brano A in onda; sul B entra il prossimo: prima volta (parti e voce da calcolare), poi di nuovo con la voce già salvata
    await p.evaluate(async () => { await __dj.decks.A.load(__dj.lib.tracks[0]); await __dj.Stems.prepare(__dj.decks.A); __dj.decks.A.play(); }); await p.waitForTimeout(3000);
    for (const [n, i] of [['brano nuovo', 1], ['altro nuovo', 2], ['altro ancora', 3], ['già sentito', 1]]) say('carica ' + n, await prof(p, () => meas(p, `async () => { const d = __dj.decks.B; await d.load(__dj.lib.tracks[${i}], { force: true }); await new Promise(r => setTimeout(r, 700)); const t0 = performance.now(); while (!__dj.Stems.ready(d) && performance.now() - t0 < 40000) await new Promise(r => setTimeout(r, 100)); await __dj.VoiceDB.chain; }`, 600)), MAX.carico);
    await cx.close();
  }
  if (errs.length) { bad++; console.log('errori', errs.slice(0, 3)); }
  console.log(bad ? bad + ' oltre il limite' : 'TUTTO OK'); await b.close(); srv.close(); process.exit(bad ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
