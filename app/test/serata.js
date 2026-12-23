// Cose che non devono andare storte a metà serata: registrazione, schermo acceso, file lasciati cadere fuori posto.
// node build.js && node test/serata.js   (serve playwright)
const { chromium } = require('playwright'), path = require('path'), fs = require('fs');
let bad = 0; const ok = (n, c, x) => { if (!c) bad++; console.log(c ? 'ok  ' : 'NO  ', n, x == null ? '' : JSON.stringify(x)); };
const secs = (f) => { const b = fs.readFileSync(f); return b.readUInt32LE(40) / 4 / b.readUInt32LE(24); };
(async () => {
  const b = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required'] }), p = await b.newPage({ acceptDownloads: true }), errs = []; p.on('pageerror', (e) => errs.push(e.message));
  await p.addInitScript(() => { window.__wl = 0; Object.defineProperty(navigator, 'wakeLock', { value: { request: async () => { window.__wl++; return { release: async () => { window.__wl--; } }; } } }); });
  await p.goto('file://' + path.resolve(__dirname, '../dist/index.html')); await p.waitForFunction(() => window.__dj && __dj.Rec && __dj.Backup);
  await p.evaluate(() => { const c = __dj.ctx, o = c.createOscillator(); o.connect(__dj.outBus); o.start(); return c.resume(); });
  const two = async () => { await p.click('#rec'); await p.click('#rec'); }, idle = () => p.waitForFunction(() => !__dj.Rec.busy && !__dj.Rec.cur, null, { timeout: 15000 });

  // la chiusura del registratore dà errore: si salva lo stesso
  await p.click('#rec'); await p.waitForTimeout(3000); await p.evaluate(() => { const R = __dj.Rec.cur, e = R.end; R.end = () => e().then(() => { throw new Error('prova'); }); });
  let d = p.waitForEvent('download', { timeout: 15000 }).catch(() => null); await two(); d = await d; ok('errore in chiusura: il file arriva lo stesso', d && secs(await d.path()) > 2);
  ok('e il tasto Rec torna libero', await idle().then(() => true, () => false));

  // lettura dal disco non riuscita: la registrazione resta e viene riproposta
  await p.click('#rec'); await p.waitForTimeout(3000);
  await p.evaluate(() => { const R = __dj.Rec, o = window.__tx = R.tx; window.__id = R.cur.m.id; R.tx = function (s, m, f) { return s === 'dati' && m === 'readonly' ? Promise.reject(new Error('prova')) : o.call(this, s, m, f); }; });
  await two(); await idle(); const left = await p.evaluate(async () => { __dj.Rec.tx = window.__tx; const i = await __dj.Rec.info(window.__id); return { c: !!i, saved: i && i.saved }; });
  ok('disco che non si legge: niente viene cancellato', left.c && !left.saved, left);
  await p.waitForSelector('.rec-back.in', { timeout: 5000 }).catch(() => { }); d = p.waitForEvent('download', { timeout: 8000 }).catch(() => null); await p.click('.rec-back [data-a=ok]', { timeout: 3000 }).catch(() => { }); d = await d;
  ok('si salva appena il disco risponde', d && secs(await d.path()) > 2);

  // file troppo lungo: la seconda parte parte prima di consegnare la prima
  await p.waitForTimeout(600); await p.evaluate(() => { const R = __dj.Rec, s = R.save; window.__max = R.MAX; window.__at = []; R.MAX = 44100 * 4 * 2; R.save = async function (...a) { window.__at.push([a[0].part, this.cur && this.cur.m.part]); R.save = s; R.MAX = window.__max; await new Promise((r) => setTimeout(r, 2500)); return s.apply(this, a); }; });
  d = p.waitForEvent('download', { timeout: 20000 }).catch(() => null); await p.click('#rec'); d = await d; ok('oltre il limite: registra già la parte 2 mentre salva la 1', (await p.evaluate(() => JSON.stringify(window.__at))) === '[[1,2]]');
  const held = await p.evaluate(() => __dj.Rec.secs(__dj.Rec.cur.m)); ok('la musica suonata durante il salvataggio c\'è', held > 1.5, held);
  d = p.waitForEvent('download', { timeout: 15000 }).catch(() => null); await two(); d = await d; ok('la parte 2 si salva col suo nome', d && /-parte2\.wav$/.test(d.suggestedFilename()), d && d.suggestedFilename()); await idle();

  // due registrazioni da salvare insieme, rimaste solo in memoria (disco pieno): la seconda aspetta il suo turno
  await p.evaluate(() => { for (const part of [1, 2]) __dj.Rec.offer({ id: part, start: Date.now(), at: Date.now(), part, n: 1, bytes: 176400, sr: 44100, wav: true, ext: 'wav', type: 'audio/wav' }, [new Blob([new Uint8Array(176400)])], 0); });
  const one = await p.locator('.rec-back').count(), names = []; for (let i = 0; i < 2; i++) { d = p.waitForEvent('download', { timeout: 5000 }).catch(() => null); await p.click('.rec-back.in [data-a=ok]', { timeout: 3000 }).catch(() => { }); d = await d; names.push(d && /-parte2/.test(d.suggestedFilename()) ? 2 : d ? 1 : 0); await p.waitForTimeout(500); }
  ok('due registrazioni in sospeso: una proposta alla volta, si salvano tutte e due', one === 1 && names.join() === '1,2', names);

  // schermo acceso solo con la musica
  const wl = () => p.evaluate(() => window.__wl); ok('musica ferma: lo schermo può spegnersi', (await wl()) === 0);
  await p.evaluate(() => { Object.defineProperty(__dj.decks.A, 'playing', { value: true, writable: true, configurable: true }); }); await p.waitForTimeout(1300); ok('musica in onda: schermo acceso, una richiesta sola', (await wl()) === 1, await wl());
  await p.evaluate(() => { __dj.decks.A.playing = false; }); await p.waitForTimeout(1200); ok('tra un brano e l\'altro resta acceso', (await wl()) === 1);
  await p.evaluate(() => { __dj.Awake.on -= 30000; }); await p.waitForTimeout(1200); ok('dopo il silenzio torna normale', (await wl()) === 0);

  // file fuori posto
  const drop = await p.evaluate(() => ['dragover', 'drop'].map((t) => { const dt = new DataTransfer(); dt.items.add(new File(['x'], 'brano.mp3')); const e = new DragEvent(t, { dataTransfer: dt, bubbles: true, cancelable: true }); document.querySelector('header').dispatchEvent(e); return e.defaultPrevented; }));
  ok('un brano lasciato fuori posto non chiude l\'app', drop.every(Boolean), drop);
  ok('nessun errore', !errs.length, errs); await b.close(); console.log(bad ? bad + ' prove fallite' : 'tutte a posto'); process.exit(bad ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
