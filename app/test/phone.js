// MixMafia suonata dal telefono: node test/phone.js [cartella brani]  (prima: node build.js). SHOT=cartella salva le schermate.
// Viste, tasti raggiungibili col dito, due dita insieme, cursori che non saltano, brano caricato dalla libreria. Poi: sul computer non deve cambiare nulla.
const { chromium } = require('playwright'), path = require('path'), fs = require('fs'), assert = require('assert');
const DIR = process.argv[2] || '/tmp/sim', PAGE = 'file://' + path.resolve(__dirname, '../dist/index.html'), bad = [];
const ok = (c, m) => { console.log(c ? 'ok ' : 'NO ', m); if (!c) bad.push(m); };
(async () => {
  const b = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required'] });
  const c = await b.newContext({ viewport: { width: 800, height: 360 }, screen: { width: 800, height: 360 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 }), p = await c.newPage();
  p.on('pageerror', (e) => ok(false, 'errore nella pagina: ' + e.message)); await p.goto(PAGE); await p.waitForFunction(() => window.__dj && document.querySelector('.ph-start'));
  const cdp = await c.newCDPSession(p), W = (ms) => p.waitForTimeout(ms), shot = (n) => process.env.SHOT && p.screenshot({ path: path.join(process.env.SHOT, n + '.png') });
  const touch = (type, pts) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: pts.map((q, i) => ({ x: q[0], y: q[1], id: q[2] ?? i })) });
  const mid = (s) => p.evaluate((s) => { const r = document.querySelector(s).getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; }, s);
  const st = () => p.evaluate(() => ({ A: __dj.decks.A.playing, B: __dj.decks.B.playing, fa: +document.querySelector('.ch[data-ch=A] .fader').value, x: +document.querySelector('#xfader').value, low: +document.querySelector('.ch[data-ch=B] [data-k=low]').dataset.v, hotA: __dj.decks.A.hot[0] }));
  await p.setInputFiles('#fileInput', fs.readdirSync(DIR).filter((f) => /\.wav$/.test(f)).slice(0, 4).map((f) => path.join(DIR, f)));
  await p.tap('.ph-start .primary'); ok(!await p.$('.ph-start'), 'Inizia chiude la schermata iniziale');
  await p.waitForFunction(() => __dj.lib.tracks.length === 4 && __dj.lib.tracks.every((t) => t.a), null, { timeout: 90000 });
  // dalla libreria ai deck con un tocco
  await p.tap('#phNav [data-v=lib]'); await W(300);
  for (const [r, k] of [[1, 'A'], [2, 'B']]) await p.tap(`#libBody tr.trk:nth-child(${r}) [data-act=${k}]`);
  await p.waitForFunction(() => __dj.decks.A.buffer && __dj.decks.B.buffer && __dj.decks.A.a && __dj.decks.B.a); ok(true, 'brani caricati dalla libreria');
  const pos = () => p.evaluate(() => document.querySelector('#libBody tr.trk:nth-child(3) [data-act=A]').getBoundingClientRect().left);
  const x0 = await pos(); await p.tap('#libBody tr.trk:nth-child(3) td:nth-child(2)'); await W(200); ok(x0 === await pos(), 'il tasto A non si sposta quando la riga è scelta'); await shot('libreria');
  await p.tap('#phNav [data-v=mix]'); await W(300);
  await p.tap('#deckA .play'); await W(150); ok((await st()).A, 'play: un tocco, una volta sola');
  // un dito tiene il fader di A, l'altro preme play su B
  const f = await mid('.ch[data-ch=A] .fd'), pb = await mid('#deckB .play'), v0 = (await st()).fa;
  await touch('touchStart', [[...f, 1]]); await W(40); ok(Math.abs((await st()).fa - v0) < 1e-6, 'toccare il fader non lo fa saltare');
  await touch('touchStart', [[...f, 1], [...pb, 2]]); await W(60); await W(120); ok((await st()).B, 'play su B con un dito fermo sul fader di A');
  await touch('touchMove', [[f[0], f[1] + 50, 1], [...pb, 2]]); await W(60); const v1 = (await st()).fa; ok(v1 < v0 - 0.15 && v1 > 0.05, `il fader segue il dito (${v0} > ${v1.toFixed(2)})`); await touch('touchEnd', []);
  // due cursori insieme: crossfader e bassi di B
  const xf = await mid('.xfade'), lo = await mid('.ch[data-ch=B] .kw:nth-child(4)');
  await touch('touchStart', [[...xf, 1], [...lo, 2]]); await touch('touchMove', [[xf[0] + 40, xf[1], 1], [lo[0], lo[1] + 45, 2]]); await W(80); await touch('touchEnd', []); let s = await st();
  ok(s.x > 0.65 && s.low < -0.4, `crossfader e bassi insieme (${s.x.toFixed(2)}, ${s.low.toFixed(2)})`);
  // righe che cambiano e hot cue
  await p.tap('#deckA [data-p=cue]'); await p.tap('#deckA .pad'); await W(150); ok((await st()).hotA != null, 'hot cue messo');
  await p.tap('#deckA [data-p=pitch]'); await p.tap('#deckA .dmoreb'); await W(150); await p.tap('#deckA [data-hc="0"]'); await W(100); ok((await st()).hotA == null, 'hot cue cancellato dalle regolazioni'); await shot('regolazioni'); await p.tap('#waves'); await W(100); ok(!await p.isVisible('#deckA .dmore'), 'le regolazioni si chiudono toccando fuori');
  await p.evaluate(() => document.fullscreenElement && document.exitFullscreen()); await W(300); ok(await p.isVisible('#phNav [data-v=full]'), 'uscendo dallo schermo intero compare il tasto per rientrare');
  // niente fuori posto, tasti abbastanza grandi
  for (const [w, h] of [[667, 375], [740, 320], [780, 300], [800, 360], [844, 390], [915, 412]]) {
    await p.setViewportSize({ width: w, height: h });
    for (const pg of ['cue', 'loop', 'fx', 'stem', 'pitch']) {
      await p.tap(`#deckA [data-p=${pg}]`); await p.tap(`#deckB [data-p=${pg}]`); await W(60);
      const o = await p.evaluate(() => {
        const out = [], R = (e) => e.getBoundingClientRect(), vis = (e) => { const r = R(e); return r.width > 0 && r.height > 0; };
        for (const box of document.querySelectorAll('.deck,.mixer')) { const q = R(box); if (q.bottom > innerHeight || q.right > innerWidth) out.push(box.id + ' fuori schermo'); for (const e of box.querySelectorAll('button,.knob,.disc,.top,.overview,.fd,.xfade')) if (vis(e)) { const r = R(e); if (r.right > q.right + 1 || r.left < q.left - 1 || r.bottom > q.bottom + 1 || r.top < q.top - 1) out.push((box.id || 'mixer') + ' > ' + e.className); } }
        for (const d of document.querySelectorAll('.deck')) {
          const t = R(d.querySelector('.transport')); for (const e of d.querySelectorAll('.disc,.overview')) if (R(e).bottom > t.top + 1) out.push(d.id + ' ' + e.className + ' sotto i tasti');
          const k = R(d.querySelector('.kl')), m = R(d.querySelector('.v.time')), g = R(d.querySelector('.v.bpm')); if (k.right - 4 > m.left + 1 || g.right > k.left + 5) out.push(d.id + ' numeri sovrapposti');
          for (const e of d.querySelectorAll('.transport button,.ph-pg>button,.pad,.chipbtn')) if (vis(e) && (R(e).height < 40 || R(e).width < 34)) out.push('piccolo: ' + e.className + ' ' + Math.round(R(e).width) + 'x' + Math.round(R(e).height));
        } return out;
      }); ok(!o.length, `${w}x${h} ${pg} ${o.join(', ')}`);
    }
    await shot(`suona-${w}x${h}`);
  }
  await p.setViewportSize({ width: 800, height: 360 });
  // Automix e Altro
  await p.tap('#phNav [data-v=auto]'); await W(300); await p.tap('#amToggle'); await W(400); ok(await p.evaluate(() => __dj.Automix.on), 'Automix parte'); await shot('automix'); await p.tap('#amToggle');
  await p.tap('#phNav [data-v=more]'); await W(300); ok(await p.isVisible('#rec') && await p.isVisible('#settingsBtn') && !await p.isVisible('#tab-automix'), 'Altro: registrazione, impostazioni e schede'); await shot('altro');
  await p.tap('#settingsBtn'); await W(400); await shot('impostazioni'); await p.tap('#settings .st-close');
  ok(await p.evaluate(() => !__dj.Stems.worker), 'la rete della voce non si scarica da sola');
  await p.setViewportSize({ width: 360, height: 780 }); ok(await p.isVisible('.ph-turn'), 'in verticale chiede di girare il telefono'); await shot('verticale'); await c.close();
  // computer: nessuna traccia
  const q = await b.newPage({ viewport: { width: 1366, height: 768 } }); await q.goto(PAGE); await q.waitForFunction(() => window.__dj); await q.waitForTimeout(300);
  ok(await q.evaluate(() => !__dj.Phone.on && !document.querySelector('#phNav,.ph-tabs,.ph-start,.ph-tag') && !document.documentElement.className), 'sul computer non c\'è nulla del telefono');
  await b.close(); assert.deepStrictEqual(bad, []); console.log('phone: ok');
})().catch((e) => { console.error('FALLITO', e.message); process.exit(1); });
