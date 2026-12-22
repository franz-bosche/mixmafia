// Tutti i test automatici: node test/all.js  (prima: node build.js). CHROME=percorso di Chrome. Tre alla volta; chi fallisce si riprova una volta da solo.
const { spawn, spawnSync } = require('child_process'), fs = require('fs'), path = require('path');
const T = ['pl2.js', 'pl.js', 'nuove.js', 'scopri.js', 'schermi.js', 'midi_core.js', 'sort.js', 'keylock.js', 'kit.mjs'];
if (![0, 1, 2, 3, 4, 5, 6, 7].every(i => fs.existsSync(path.join(__dirname, `t${i}.wav`)))) for (const g of ['gen.py', 'gen2.py']) { const r = spawnSync(process.platform === 'win32' ? 'python' : 'python3', [g], { cwd: __dirname, stdio: 'inherit' }); if (r.status !== 0) process.exit(1); } // brani di prova (serve numpy)
const run = (f) => new Promise(ok => { const t = Date.now(), c = spawn(process.execPath, [f], { cwd: __dirname }); let out = ''; c.stdout.on('data', d => out += d); c.stderr.on('data', d => out += d); const k = setTimeout(() => { out += '\nTEMPO SCADUTO'; c.kill(); }, 150000); c.on('close', code => { clearTimeout(k); ok({ f, ok: code === 0, out, s: ((Date.now() - t) / 1000).toFixed(0) }); }); });
(async () => {
  const q = [...T], bad = []; const work = async () => { while (q.length) { const r = await run(q.shift()); console.log(r.ok ? 'ok     ' : 'NO     ', r.f, r.s + 's'); if (!r.ok) { console.log(r.out.slice(-1500)); bad.push(r.f); } } }; await Promise.all([work(), work(), work()]);
  let left = 0; for (const f of bad) { const r = await run(f); console.log(r.ok ? 'ok (al secondo tentativo)' : 'FALLITO', f); if (!r.ok) { console.log(r.out.slice(-3000)); left++; } }
  console.log(left ? left + ' test falliti' : 'Tutti i test passano'); process.exit(left ? 1 : 0);
})();
