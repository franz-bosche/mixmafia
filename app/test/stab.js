// Prova di stabilità accelerata: Automix completo con transizioni a raffica (il brano in onda salta vicino al
// punto di mix), per simulare ore di set in pochi minuti. Misura memoria JS dopo GC, nodi audio vivi, nodi DOM,
// listener, task lunghi sul thread principale, ritardi dei callback audio, errori.
// uso: node stab.js [transizioni] [cartella]
const puppeteer = require('puppeteer-core'); const path = require('path'); const fs = require('fs');
const sleep = ms => new Promise(r => setTimeout(r, ms));
const N = +process.argv[2] || 120, DIR = process.argv[3] || '/tmp/sim';
(async () => {
  const b = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new', userDataDir: '/tmp/mmst' + Date.now(), args: ['--no-sandbox', '--autoplay-policy=no-user-gesture-required', '--js-flags=--expose-gc'] });
  const p = await b.newPage(); const errs = []; p.on('pageerror', e => errs.push(e.message)); p.on('console', m => { if (m.type() === 'error') errs.push(m.text()); });
  const cdp = await p.target().createCDPSession();
  let live = 0, created = 0; await cdp.send('WebAudio.enable');
  cdp.on('WebAudio.audioNodeCreated', () => { live++; created++; }); cdp.on('WebAudio.audioNodeWillBeDestroyed', () => live--);
  if (process.env.CPU) { await cdp.send('Emulation.setCPUThrottlingRate', { rate: +process.env.CPU }); console.log('CPU rallentata', process.env.CPU, 'volte'); }
  await p.goto('file://' + path.resolve(__dirname, '../dist/index.html'));
  const files = fs.readdirSync(DIR).filter(f => f.endsWith('.wav')).map(f => path.join(DIR, f));
  await (await p.$('#fileInput')).uploadFile(...files);
  await p.waitForFunction((n) => __dj.lib.tracks.length === n && __dj.lib.tracks.every(t => t.status === 'pronto' || t.status === 'errore'), { timeout: 300000, polling: 500 }, files.length);
  await p.evaluate(() => {
    window.__lt = []; new PerformanceObserver(l => { for (const e of l.getEntries()) __lt.push(e.duration); }).observe({ entryTypes: ['longtask'] });
    // ritardo del thread audio: un AudioWorklet non c'è nel test, si usa lo scarto fra currentTime e l'orologio di sistema
    window.__drift = []; let t0 = performance.now(), c0 = __dj.ctx.currentTime;
    setInterval(() => { const t = performance.now(), c = __dj.ctx.currentTime; __drift.push(((t - t0) / 1000) - (c - c0)); }, 1000);
    document.querySelector('#amAuto').checked = true; document.querySelector('#amSwitch').value = 'random';
    // il set ricomincia quando finiscono i brani: "già suonati" si azzera per poter andare avanti all'infinito
    const am = __dj.Automix, pn = am.pickNext.bind(am);
    am.pickNext = function (cur, played) { let t = pn(cur, played); if (!t) { am.played = new Set(cur ? [cur.id] : []); am.lastOut = null; t = pn(cur, new Set(cur ? [cur.id] : [])); } return t; };
    window.__n = 0; const oc = am.commit.bind(am); am.commit = function (...a) { __n++; return oc(...a); };
  });
  await p.evaluate(async () => { await __dj.decks.A.load(__dj.lib.tracks[0], { force: true }); await __dj.Automix.start(); });
  const samples = []; const tStart = Date.now(); let lastN = -1, stuck = 0;
  const sample = async (n) => {
    await p.evaluate(() => window.gc && gc()); await sleep(200);
    const h = await cdp.send('Runtime.getHeapUsage'); const dom = await cdp.send('Memory.getDOMCounters');
    const st = await p.evaluate(() => ({ segsA: __dj.decks.A.segs.length, segsB: __dj.decks.B.segs.length, lt: __lt.length, ltMax: Math.max(0, ...__lt), drift: __drift.length ? __drift[__drift.length - 1] : 0, played: __dj.Automix.played.size, histKB: +(JSON.stringify(__dj.SetHistory.data).length / 1024).toFixed(1) }));
    samples.push({ n, min: ((Date.now() - tStart) / 60000).toFixed(1), heapMB: +(h.usedSize / 1048576).toFixed(1), nodes: live, created, dom: dom.nodes, listeners: dom.jsEventListeners, ...st });
    console.log(JSON.stringify(samples[samples.length - 1]));
  };
  await sample(0);
  if (process.env.PROF) { await cdp.send('Profiler.enable'); await cdp.send('Profiler.setSamplingInterval', { interval: 500 }); await cdp.send('Profiler.start'); }
  while (true) {
    const st = await p.evaluate(() => {
      const am = __dj.Automix, O = am.lead;
      if (!am.on) return { n: __n, off: true };
      if (am.plan && !am.trans && O && O.playing && O.a) { const target = am.prepBeat(am.plan) - 6, cur = O.beatOf(O.pos); if (cur < target - 4) O.seek(O.posOfBeat(target)); }
      return { n: __n, trans: !!am.trans, plan: !!am.plan, lead: O && O.id, playing: O && O.playing };
    });
    if (st.off) { console.log('Automix si è spento!', JSON.stringify(st)); break; }
    if (st.n !== lastN) { lastN = st.n; stuck = 0; if (st.n % 10 === 0 && st.n) await sample(st.n); } else if (++stuck > 400) { console.log('BLOCCATO', JSON.stringify(st)); break; }
    if (st.n >= N && !st.trans) break;
    await sleep(250);
  }
  if (process.env.PROF) { const { profile } = await cdp.send('Profiler.stop'); const self = new Map(); const byId = new Map(profile.nodes.map(n => [n.id, n])); const dt = profile.timeDeltas; const cnt = new Map();
    profile.samples.forEach((id, i) => cnt.set(id, (cnt.get(id) || 0) + (dt[i] || 0)));
    for (const [id, us] of cnt) { const n = byId.get(id); const k = (n.callFrame.functionName || '(anon)') + ':' + n.callFrame.lineNumber; self.set(k, (self.get(k) || 0) + us); }
    console.log('PROFILO (ms di CPU propria):'); [...self].sort((a, b) => b[1] - a[1]).slice(0, 25).forEach(([k, us]) => console.log('  ', (us / 1000).toFixed(0), k)); }
  await sample(lastN);
  const lt = await p.evaluate(() => __lt.slice().sort((a, b) => b - a).slice(0, 8)); console.log('task lunghi totali', await p.evaluate(() => __lt.length + ' sopra 100 ms: ' + __lt.filter(x => x > 100).length));
  console.log('task lunghi più lenti (ms):', lt.map(x => x.toFixed(0)).join(', '));
  console.log('ERRS', errs.slice(0, 10), 'tot', errs.length);
  await b.close();
})();
