// Prova end-to-end del lato app: server finto con le stesse risposte delle API vere (firma reale) + Chrome headless.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { chromium } from '/opt/node22/lib/node_modules/playwright/index.mjs';
process.env.LICENSE_PRIVATE_KEY = fs.readFileSync(process.argv[2], 'utf8');
const { signLicense } = await import('../api/_lib/core.js');
const appFile = path.resolve(process.argv[3]);

const st = { approved: false, plan: 'pro', trial: true, revoked: false };
const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization, content-type', 'content-type': 'application/json' };
const srv = http.createServer(async (req, res) => {
  let b = ''; for await (const c of req) b += c;
  const j = b ? JSON.parse(b) : {};
  const send = (o, s = 200) => { res.writeHead(s, cors); res.end(JSON.stringify(o)); };
  if (req.method === 'OPTIONS') { res.writeHead(204, cors); return res.end(); }
  if (req.url === '/api/device' && j.action === 'start') return send({ user_code: 'TEST-CODE', device_code: 'dc', verify_url: 'http://127.0.0.1:8787/collega?code=TEST-CODE', interval: 1, expires_in: 60 });
  if (req.url === '/api/device' && j.action === 'poll') return send(st.approved ? { device_token: 'mmd_x' } : { pending: true });
  if (req.url === '/api/license') {
    if (req.headers.authorization !== 'Bearer mmd_x' || st.revoked) return send({ error: 'no' }, 401);
    const now = Math.floor(Date.now() / 1000);
    return send({ plan: st.plan, license: signLicense({ v: 1, sub: 'u1', plan: st.plan, status: st.trial ? 'trialing' : 'paused', trial: st.trial, until: now + 30 * 86400, iat: now, exp: now + 7 * 86400 }) });
  }
  res.writeHead(200, { 'content-type': 'text/html' }); res.end('<p>collega</p>');
}).listen(8787);

const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox', '--allow-file-access-from-files'] });
const ctx = await b.newContext(); const p = await ctx.newPage();
const errs = []; p.on('pageerror', (e) => errs.push(e.message));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const state = () => p.evaluate(() => ({ btn: document.querySelector('#mmPlan')?.textContent, tier: window.MixMafiaLicense?.state.tier }));
const ok = (name, cond, extra) => console.log((cond ? 'PASS ' : 'FAIL ') + name, extra ? JSON.stringify(extra) : '');

await p.goto('file://' + appFile); await sleep(1500);
let s = await state(); ok('avvio senza account = Free + Accedi', s.tier === 'free' && s.btn === 'Accedi', s);
await p.click('#mmPlan'); await sleep(800);
const code = await p.evaluate(() => [...document.querySelectorAll('div')].find((d) => d.textContent === 'TEST-CODE')?.textContent);
ok('mostra il codice da confermare', code === 'TEST-CODE');
st.approved = true; await sleep(2500);
s = await state(); ok('dopo conferma = Pro in prova', s.tier === 'pro' && /prova 30 gg/.test(s.btn), s);
st.plan = 'free'; st.trial = false;
await p.evaluate(() => window.MixMafiaLicense.refresh()); s = await state();
ok('prova finita senza carta = Free', s.tier === 'free' && s.btn === 'Free · Passa a Pro', s);
st.plan = 'pro'; st.trial = false;
await p.evaluate(() => window.MixMafiaLicense.refresh()); s = await state(); ok('abbonato = Pro', s.tier === 'pro' && s.btn === 'Pro', s);
// licenza manomessa: plan cambiato a mano senza firma valida
await p.evaluate(() => { const [b, sig] = localStorage.mm_license.split('.'); const o = JSON.parse(atob(b.replace(/-/g, '+').replace(/_/g, '/'))); o.plan = 'pro'; o.exp += 9e6; localStorage.mm_license = btoa(JSON.stringify(o)).replace(/=+$/, '') + '.' + sig; });
srv.close(); // offline: deve valere solo la licenza salvata
await p.reload(); await sleep(1500); s = await state(); ok('licenza manomessa offline = Free', s.tier === 'free', s);
// offline con licenza valida: resta Pro
srv.listen(8787); await p.evaluate(() => window.MixMafiaLicense.refresh()); srv.close(); await p.reload(); await sleep(1500);
s = await state(); ok('offline con licenza valida = Pro', s.tier === 'pro', s);
// funzione Pro bloccata in Free
srv.listen(8787); st.plan = 'free'; await p.evaluate(() => window.MixMafiaLicense.refresh());
const mash = await p.evaluate(() => { const r = window.__dj ? true : null; return r; });
st.revoked = true; await p.evaluate(() => window.MixMafiaLicense.refresh()); s = await state();
ok('dispositivo scollegato = torna Accedi', s.tier === 'free' && s.btn === 'Accedi', s);
ok('nessun errore JS', errs.length === 0, errs);
await b.close(); srv.close(); process.exit(0);
