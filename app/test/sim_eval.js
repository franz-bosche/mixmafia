// Valutazione del set simulato (vedi sim_set.js): tutto misurato sull'audio registrato dei due canali,
// confrontato con la griglia VERA dei brani generati (non con quella dell'analisi).
module.exports = function (file, TR) {
  const fs = require('fs');
  const D = JSON.parse(fs.readFileSync(file)); const H = D.H;
  const sec = (t, b) => t.bass ? t.bass.some(([a, c]) => b >= a && b < c) : (() => { const i = t.drop; return (b >= i && b < i + 64) || (b >= i + 80 && b < i + 144); })(); // bassi e voce: strofa e ritornello
  // latenza dello ScriptProcessor: il blocco registrato contiene audio di qualche blocco prima di playbackTime.
  // Si stima confrontando l'inviluppo dei bassi registrato con quello originale del brano.
  const lagOf = (id) => { const E = D.rec[id].filter(e => e[1] >= 0 && e[2] > 0); let best = 0, bv = -1e18;
    for (let lag = -8; lag <= 8; lag++) { let sxy = 0, sx = 0, sy = 0, sxx = 0, syy = 0, n = 0;
      for (const e of E) { const r = D.raw[e[3]]; const k = Math.floor((e[1] - lag * H / r.sr * e[2]) * r.sr / H); if (k < 0 || k >= r.lo.length) continue; const x = e[4], y = r.lo[k]; sxy += x * y; sx += x; sy += y; sxx += x * x; syy += y * y; n++; }
      const c = (sxy - sx * sy / n) / Math.sqrt((sxx - sx * sx / n) * (syy - sy * sy / n) + 1e-12); if (c > bv) { bv = c; best = lag; } }
    return best; };
  const LAG = { A: lagOf('A'), B: lagOf('B') };
  console.log('latenza misuratori (blocchi da', H, 'campioni):', JSON.stringify(LAG));
  for (const id of ['A', 'B']) for (const e of D.rec[id]) if (e[1] >= 0) { const sr = (D.raw[e[3]] || { sr: 48000 }).sr; e[1] -= LAG[id] * H / sr * e[2]; }
  const rows = [], S = { sync: [], gap: [], ov: [], swap: [], vov: [], drop: [] };
  const fmt = (x, d = 0) => x == null || isNaN(x) ? '—' : x.toFixed(d);
  D.log.forEach((l, n) => {
    const tO = TR[l.oName], tI = TR[l.iName]; if (!tO || !tI) return;
    const w0 = l.tPrep - 1, w1 = (l.tEnd || l.tPrep + 20) + (l.tail || 0) + 1;
    const pick = (id, name) => D.rec[id].filter(e => e[0] >= w0 && e[0] <= w1 && e[3] === name && e[1] >= 0);
    const eO = pick(l.O, l.oName), eI = pick(l.I, l.iName);
    const info = (e, tr) => { const r = D.raw[e[3]], k = Math.floor(e[1] * r.sr / H); if (k < 0 || k >= r.lo.length) return null;
      let bl = 60 / tr.bpm, tb = (e[1] - tr.first) / bl;
      if (tr.bt) { const bt = tr.bt; let lo = 0, hi = bt.length - 1; if (e[1] <= bt[0]) tb = (e[1] - bt[0]) / bl; else if (e[1] >= bt[hi]) tb = hi + (e[1] - bt[hi]) / bl; else { while (hi - lo > 1) { const m = (lo + hi) >> 1; if (bt[m] <= e[1]) lo = m; else hi = m; } bl = bt[lo + 1] - bt[lo]; tb = lo + (e[1] - bt[lo]) / bl; } }
      const P = bl / (e[2] || 1);
      return { t: e[0], tb, P, gLo: r.lo[k] > 0.01 ? e[4] / r.lo[k] : null, gVo: r.vo[k] > 0.004 ? e[5] / r.vo[k] : null, gAl: r.al[k] > 0.003 ? e[6] / r.al[k] : 0, bass: sec(tr, Math.floor(tb)) }; };
    const mO = new Map(); for (const e of eO) { const x = info(e, tO); if (x) mO.set(e[0].toFixed(4), x); }
    const sync = [], vO = []; let ov = 0, vov = 0, lastO = null, firstI = null, swapMs = null, dropD = null; const dt = H / (D.raw[l.iName] || D.raw[l.oName]).sr;
    for (const e of eI) {
      const i = info(e, tI); if (!i) continue; const o = mO.get(e[0].toFixed(4));
      if (i.bass && i.gLo != null && i.gLo > 0.5 && firstI == null) { firstI = i.t; const db = i.tb - Math.round(i.tb / 4) * 4; swapMs = db * i.P * 1000; dropD = Math.round(i.tb) - tI.drop; }
      if (!o) continue;
      if (i.gAl > 0.1 && o.gAl > 0.1 && i.tb >= 0 && o.tb >= 0) {
        const r = i.P / o.P, okR = [0.5, 1, 2].some(x => Math.abs(r / x - 1) < 0.015);
        if (okR) { const P = Math.min(i.P, o.P), dI = (Math.ceil(i.tb) - i.tb) * i.P, dO = (Math.ceil(o.tb) - o.tb) * o.P; let off = ((dI - dO) % P + P) % P; if (off > P / 2) off -= P; sync.push(Math.abs(off) * 1000); }
      }
      if (i.bass && o.bass && i.gLo > 0.5 && o.gLo > 0.5) ov += dt;
      if (i.bass && o.bass && i.gVo != null && o.gVo != null && i.gVo > 0.5 && o.gVo > 0.5) vov += dt;
    }
    // buco nei bassi: da quando il vecchio, pur avendo ancora bassi nel brano, viene davvero tagliato (o filtrato)
    // a quando entrano i bassi del nuovo. Negativo = bassi dei due brani insieme.
    let gap = null;
    const oBassNear = firstI != null && [...mO.values()].some(o => o.bass && Math.abs(o.t - firstI) < 0.5);
    if (firstI != null && oBassNear) {
      const os = [...mO.values()].filter(o => o.bass && o.gLo != null).sort((a, b) => a.t - b.t);
      let cut = null; for (const o of os) { if (o.t > firstI + 0.1) break; if (o.gLo < 0.5) { if (cut == null) cut = o.t; } else cut = null; }
      const lastOn = os.filter(o => o.gLo >= 0.5 && o.t <= firstI + 0.5).pop();
      if (cut != null && os.some(o => o.t >= cut - 1.5 && o.t < cut && o.gLo >= 0.5)) gap = (firstI - cut) * 1000;
      else if (lastOn && lastOn.t > firstI) gap = (firstI - lastOn.t) * 1000;
    }
    const rI = eI.length ? (eI.find(e => e[0] >= (firstI || 0)) || eI[eI.length - 1])[2] : null;
    sync.sort((a, b) => a - b); const med = sync.length ? sync[Math.floor(sync.length / 2)] : null, p95 = sync.length ? sync[Math.floor(sync.length * 0.95)] : null;
    rows.push([n + 1, `${l.oName.replace('.wav', '')}→${l.iName.replace('.wav', '')}`, l.style, l.L, l.pace, fmt(med, 1), fmt(p95, 1), fmt(gap), fmt(swapMs), fmt(ov, 2), fmt(vov, 2), dropD == null ? '—' : dropD, rI == null ? '—' : rI.toFixed(3)]);
    if (med != null) S.sync.push(p95); if (gap != null) S.gap.push(gap); if (swapMs != null) S.swap.push(Math.abs(swapMs)); S.ov.push(ov); S.vov.push(vov); if (dropD != null) S.drop.push(dropD);
  });
  console.log(['#', 'transizione', 'stile', 'L', 'ritmo', 'sync med ms', 'sync p95 ms', 'buco bassi ms', 'swap vs downbeat ms', 'bassi insieme s', 'voci insieme s', 'drop Δbeat', 'velocità nuovo al drop'].join(' | '));
  for (const r of rows) console.log(r.join(' | '));
  const mx = a => a.length ? Math.max(...a) : null;
  console.log('RIASSUNTO sync p95 max', fmt(mx(S.sync), 1), 'ms · buco bassi max', fmt(mx(S.gap)), 'ms · swap max', fmt(mx(S.swap)), 'ms · bassi insieme max', fmt(mx(S.ov), 2), 's · voci insieme max', fmt(mx(S.vov), 2), 's · drop Δ', JSON.stringify(S.drop));
  return { rows, S };
};
if (require.main === module) { const fs = require('fs'); const T = JSON.parse(fs.readFileSync((process.argv[3] || '/tmp/sim') + '/truth.json')); module.exports(process.argv[2] || '/tmp/sim_data.json', Object.fromEntries(T.map(t => [t.name + '.wav', t]))); }
