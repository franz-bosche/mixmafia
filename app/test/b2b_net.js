// B2B e telecomando quando la rete fa i capricci: password doppia, password sbagliata, server che cade e torna,
// pagina ricaricata (rientro automatico), chi ospita che ricarica, uscita volontaria, telefono bloccato e sbloccato.
// uso: node test/b2b_net.js [cartellaBrani]   (NOP2P=1 RT_DELAY=60 RT_JITTER=120: solo server, ritardi irregolari)
const puppeteer = require('puppeteer-core'); const path = require('path'); const fs = require('fs'); const { spawn } = require('child_process');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const DIR = process.argv[2] || '/tmp/sim', PORT = 9000 + Math.floor(Math.random() * 90);
let srv = null;
async function startSrv() { srv = spawn('node', [path.join(__dirname, 'fake_rt.mjs'), String(PORT)], { stdio: ['ignore', 'pipe', 'inherit'], env: process.env }); await new Promise((r) => srv.stdout.once('data', r)); }
(async () => {
  await startSrv();
  const errs = [], fails = []; const ok = (c, m) => { console.log((c ? 'OK  ' : 'FAIL') + ' ' + m); if (!c) fails.push(m); };
  const b = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new', userDataDir: '/tmp/mmnet' + Date.now(), args: ['--no-sandbox', '--autoplay-policy=no-user-gesture-required', '--disable-features=WebRtcHideLocalIpsWithMdns', '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows'] });
  const files = fs.readdirSync(DIR).filter((f) => /\.(wav|mp3)$/.test(f)).slice(0, 6).map((f) => path.join(DIR, f));
  const prep = (p, name, tag) => { p.on('dialog', (d) => d.accept().catch(() => {})); p.on('pageerror', (e) => errs.push(tag + ': ' + e.message)); p.on('console', (m) => { if (m.type() === 'error' && !/ERR_CONNECTION_REFUSED|WebSocket connection/.test(m.text())) errs.push(tag + ': ' + m.text()); }); return p.evaluateOnNewDocument((port, nop2p, name) => { if (location.protocol !== 'http:') return; localStorage.setItem('mm_rt', `ws://127.0.0.1:${port}/socket`); localStorage.setItem('mm_site', `http://127.0.0.1:${port}`); if (name) localStorage.setItem('mmProfile', JSON.stringify({ name })); if (nop2p) window.RTCPeerConnection = undefined; }, PORT, !!process.env.NOP2P, name); };
  async function pcPage(name, tag, withFiles = true) {
    const p = await (await b.createBrowserContext()).newPage(); await prep(p, name, tag);
    await p.setViewport({ width: 1440, height: 900 }); await p.goto(`http://127.0.0.1:${PORT}/app`);
    if (withFiles) { await (await p.$('#fileInput')).uploadFile(...files); await p.waitForFunction((n) => __dj.lib.tracks.length === n && __dj.lib.tracks.every((t) => t.status === 'pronto'), { timeout: 150000, polling: 500 }, files.length); }
    else await p.waitForFunction(() => window.__dj && __dj.B2B, { timeout: 20000 });
    await p.evaluate(() => document.querySelector('.tabs [data-tab="connect"]').click());
    return p;
  }
  const wf = (p, fn, ms = 6000, ...a) => p.waitForFunction(fn, { timeout: ms, polling: 100 }, ...a).then(() => true).catch(() => false);
  const host = (p, pw) => p.evaluate((pw) => { document.querySelector('#bbPass').value = pw; __dj.B2B.click('bHost'); }, pw);
  const join = (p, pw) => p.evaluate((pw) => { document.querySelector('#bbCode').value = pw; __dj.B2B.click('bJoin'); }, pw);
  const [H, G] = await Promise.all([pcPage('Vega', 'host'), pcPage('Marco', 'guest')]);
  // password troppo corta
  await host(H, '12'); ok(await H.evaluate(() => !__dj.B2B.active), 'password di 2 caratteri rifiutata');
  await host(H, '1234'); ok(await H.evaluate(() => __dj.B2B.active && __dj.B2B.state.S.code === '1234'), 'jam aperta con password 1234');
  // un altro apre con la stessa password: cede lui
  const X = await pcPage('Altro', 'altro', false); await sleep(300);
  await host(X, '1234');
  ok(await wf(X, () => !__dj.B2B.active && /già usata/.test(document.querySelector('#tab-connect').textContent), 6000), 'stessa password già aperta: il secondo deve sceglierne un\'altra');
  ok(await H.evaluate(() => __dj.B2B.active && __dj.B2B.state.S.code === '1234'), 'la prima jam resta aperta');
  // password sbagliata
  await join(G, '9999');
  ok(await wf(G, () => /Nessuna jam aperta/.test(document.querySelector('#tab-connect').textContent), 9000), 'password sbagliata: "Nessuna jam aperta con questa password"');
  // troppi tentativi
  await G.evaluate(() => sessionStorage.setItem('mm_b2b_tries', JSON.stringify([1, 2, 3, 4, 5, 6].map(() => Date.now()))));
  await join(G, '1234'); ok(await G.evaluate(() => /Troppi tentativi/.test(document.querySelector('#toast').textContent)), 'più di 6 tentativi al minuto: attesa');
  await G.evaluate(() => sessionStorage.removeItem('mm_b2b_tries'));
  // rifiuto, poi ingresso
  await join(G, '1234'); ok(await wf(H, () => document.querySelector('.bb-ask.in')), 'richiesta di ingresso');
  await H.evaluate(() => document.querySelector('.bb-ask [data-a="no"]').click());
  ok(await wf(G, () => /Non ti ha fatto entrare/.test(document.querySelector('#tab-connect').textContent)), 'rifiutato: torna ai campi con il messaggio');
  ok(await G.evaluate(() => document.querySelector('#bbCode').value === '1234'), 'password già scritta per riprovare');
  await join(G, '1234'); await sleep(1500);
  ok(await H.evaluate(() => !document.querySelector('.bb-ask.in')), 'chi è stato rifiutato non può insistere subito (1 minuto)');
  await G.evaluate(() => __dj.B2B.click('bLeave')); await H.evaluate(() => __dj.B2B.click('bLeave')); await host(H, '1234'); await sleep(300);
  await join(G, '1234'); ok(await wf(H, () => document.querySelector('.bb-ask.in')), 'nuova jam: nuova richiesta');
  await H.evaluate(() => document.querySelector('.bb-ask [data-a="ok"]').click());
  const inn = await wf(G, () => __dj.B2B.linked) && await wf(H, () => __dj.B2B.linked); ok(inn, 'dentro');
  if (!inn) console.log(await G.evaluate(() => JSON.stringify({ st: __dj.B2B.state.S, link: __dj.B2B.state.link, txt: document.querySelector('#tab-connect').textContent.slice(0, 300) })), await H.evaluate(() => JSON.stringify({ pend: __dj.B2B.state.pend, p: __dj.B2B.state.partner && __dj.B2B.state.partner.name })));
  // jam e sync
  await H.evaluate(async () => { const d = __dj.decks.A; await d.load(__dj.lib.tracks.find((t) => /house1/.test(t.title))); d.play(); });
  await G.evaluate(async () => { const d = __dj.decks.A; await d.load(__dj.lib.tracks.find((t) => /house2/.test(t.title))); d.play(); });
  await G.evaluate((ids) => ids.forEach((i) => __dj.B2B.addTrack(__dj.lib.tracks[i])), [3, 4]);
  await wf(H, () => __dj.B2B.state.jam.length === 2);
  await wf(G, () => !!__dj.B2B.rAir(), 4000); await G.evaluate(() => __dj.decks.A.sync());
  const probe = (p) => p.evaluate(() => { const ctx = __dj.ctx, d = __dj.decks.A, ts = ctx.getOutputTimestamp(), ct = ctx.currentTime; return { beat: d.beatOf(d.posAt(ct)), ep: performance.timeOrigin + ts.performanceTime + (ct - ts.contextTime) * 1000, eff: d.a.bpm * d.rateAt(ct), mult: d._b2b ? d._b2b.mult : 1 }; });
  async function phase(label, n = 10) {
    await sleep(2500); const e = [];
    for (let i = 0; i < n; i++) { const [h, g] = await Promise.all([probe(H), probe(G)]); const hb = h.beat + (g.ep - h.ep) / 60000 * h.eff, gb = g.beat * g.mult; let x = (gb - Math.floor(gb)) - (hb - Math.floor(hb)); if (x > 0.5) x -= 1; if (x < -0.5) x += 1; e.push(x * 60000 / h.eff); await sleep(500); }
    const ae = e.map(Math.abs).sort((a, b) => a - b), p90 = ae[Math.floor(ae.length * 0.9)];
    console.log(`     fase ${label} (ms):`, e.map((x) => x.toFixed(1)).join(' '));
    ok(p90 < 15, `${label}: a tempo, errore p90 ${p90.toFixed(1)} ms`);
  }
  await phase('prima dei problemi');
  // il server cade per 5 s
  srv.kill('SIGKILL'); await sleep(5000); await startSrv();
  const t0 = Date.now();
  ok(await wf(G, () => __dj.B2B.linked && __dj.B2B.state.link !== 'offline' && __dj.B2B.state.link !== 'connecting', 20000) && await wf(H, () => __dj.B2B.linked, 20000), `server tornato: di nuovo in jam in ${((Date.now() - t0) / 1000).toFixed(1)} s`);
  ok(await H.evaluate(() => __dj.B2B.state.jam.length) === 2 && await G.evaluate(() => __dj.B2B.state.jam.length) === 2, 'coda jam intatta');
  ok(await G.evaluate(() => !!__dj.decks.A._b2b), 'SYNC ancora agganciato');
  await phase('dopo la caduta del server');
  // Marco ricarica la pagina: rientra da solo
  await G.reload(); await G.waitForFunction(() => window.__dj && __dj.B2B, { timeout: 20000 });
  ok(await wf(G, () => __dj.B2B.linked, 10000), 'Marco ricarica: rientra senza chiedere');
  ok(await H.evaluate(() => !document.querySelector('.bb-ask.in')), 'nessuna richiesta a Vega');
  ok(await wf(G, () => __dj.B2B.state.jam.length === 2), 'Marco ritrova la coda');
  // Vega (chi ospita) ricarica
  await H.reload(); await H.waitForFunction(() => window.__dj && __dj.B2B, { timeout: 20000 });
  ok(await wf(H, () => __dj.B2B.active && __dj.B2B.state.jam.length === 2, 8000), 'Vega ricarica: jam riaperta con la sua coda');
  ok(await wf(H, () => __dj.B2B.linked, 12000) && await wf(G, () => __dj.B2B.linked, 12000), 'Marco rientra da solo nella jam di Vega');
  // Marco esce di sua volontà: per rientrare serve di nuovo il sì
  await G.evaluate(() => { document.querySelector('.tabs [data-tab="connect"]').click(); __dj.B2B.click('bLeave'); }); await H.evaluate(() => document.querySelector('.tabs [data-tab="connect"]').click()); await wf(H, () => !__dj.B2B.linked);
  await join(G, '1234'); ok(await wf(H, () => document.querySelector('.bb-ask.in'), 6000), 'uscito apposta: per rientrare serve di nuovo il sì');
  await H.evaluate(() => document.querySelector('.bb-ask [data-a="ok"]').click()); ok(await wf(G, () => __dj.B2B.linked), 'rientrato');
  // telefono: bloccato (pagina congelata) e sbloccato, poi comando
  await H.evaluate(() => __dj.Remote.start(false)); await sleep(300);
  const url = await H.evaluate(() => __dj.Remote.url());
  const P = await b.newPage(); await prep(P, '', 'phone'); await P.emulate(puppeteer.KnownDevices['iPhone 13']); await P.goto(url);
  ok(await wf(P, () => window.__remote && __remote.S, 10000), 'telefono collegato');
  const cdp = await P.target().createCDPSession();
  await cdp.send('Page.setWebLifecycleState', { state: 'frozen' }); srv.kill('SIGKILL'); await sleep(3000); await startSrv(); await sleep(1500);
  await cdp.send('Page.setWebLifecycleState', { state: 'active' });
  await P.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  ok(await wf(P, () => window.__remote && !document.querySelector('#app').classList.contains('gone'), 20000), 'telefono sbloccato: si ricollega da solo');
  const before = await H.evaluate(() => +document.querySelector('#master').value);
  await P.evaluate(() => { const v = document.querySelector('#vol'); v.value = 0.42; v.dispatchEvent(new Event('input')); });
  ok(await wf(H, () => Math.abs(+document.querySelector('#master').value - 0.42) < 0.01, 6000), `comando dopo lo sblocco (volume ${before} → 0.42)`);
  const reg = await wf(G, () => __dj.B2B.linked, 15000) && await wf(H, () => __dj.B2B.linked, 5000); ok(reg, 'la jam regge anche alla seconda caduta');
  if (!reg) for (const [n, p] of [['G', G], ['H', H]]) console.log(n, await p.evaluate(() => { const B = __dj.B2B, st = B.state; return JSON.stringify({ S: st.S, partner: st.partner && st.partner.name, link: st.link, pend: st.pend.length }); }));
  const e2 = errs.filter((e) => !/favicon|404/.test(e));
  console.log('ERRS', JSON.stringify(e2));
  console.log(fails.length ? `\n${fails.length} FALLITI` : '\nTUTTO OK');
  await b.close(); srv.kill('SIGTERM'); process.exit(fails.length || e2.length ? 1 : 0);
})().catch((e) => { console.error(e); try { srv.kill(); } catch (x) { } process.exit(2); });
