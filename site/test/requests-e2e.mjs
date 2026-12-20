// Prova end-to-end delle richieste del pubblico via QR.
// Esegue il vero api/requests.js con un database finto in memoria (stessa interfaccia di supabase-js per le chiamate usate),
// serve la pagina pubblica /r/CODICE e l'app (dist/index.html) in Chrome headless: telefono che chiede, DJ che riceve.
//   node test/requests-e2e.mjs ../dj-app/dist/index.html
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { fileURLToPath } from 'node:url';
import { chromium } from '/opt/node22/lib/node_modules/playwright/index.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const site = path.resolve(here, '..');
const appFile = path.resolve(process.argv[2] || path.join(site, '../dj-app/dist/index.html'));
const PORT = 8788, BASE = 'http://127.0.0.1:' + PORT;

// ---------- database finto ----------
const T = { mm_req_sessions: [], mm_requests: [], mm_req_votes: [] };
const st = { plan: 'pro' };
let seq = 0;
class Q {
  constructor(t) { this.t = t; this.f = []; this.op = 'select'; }
  select(_c, o) { if (this.op === 'select') this.op = 'select'; this.ret = true; this.head = o?.head; this.cnt = o?.count; return this; }
  insert(r) { this.op = 'insert'; this.row = r; return this; }
  update(r) { this.op = 'update'; this.row = r; return this; }
  delete() { this.op = 'delete'; return this; }
  eq(k, v) { this.f.push((r) => r[k] === v); return this; }
  in(k, v) { this.f.push((r) => v.includes(r[k])); return this; }
  is(k, v) { this.f.push((r) => (r[k] ?? null) === v); return this; }
  order(k, o) { this.ord = [k, o?.ascending !== false]; return this; }
  limit(n) { this.lim = n; return this; }
  maybeSingle() { this.one = 'maybe'; return this; }
  single() { this.one = 'single'; return this; }
  run() {
    const tab = T[this.t];
    if (this.op === 'insert') {
      const r = { ...this.row };
      if (this.t === 'mm_req_votes') { if (tab.some((x) => x.request_id === r.request_id && x.client_hash === r.client_hash)) return { error: { message: 'duplicate' } }; }
      else { r.id ??= 'id' + (++seq); r.created_at ??= new Date(Date.now() + seq).toISOString(); }
      if (this.t === 'mm_req_sessions' && tab.some((x) => x.code === r.code)) return { error: { message: 'dup code' } };
      if (this.t === 'mm_requests') { r.votes ??= 1; r.status ??= 'new'; }
      tab.push(r);
      return { data: this.one ? r : [r], error: null };
    }
    let rows = tab.filter((r) => this.f.every((f) => f(r)));
    if (this.op === 'update') { rows.forEach((r) => Object.assign(r, this.row)); return { data: rows, error: null }; }
    if (this.op === 'delete') { T[this.t] = tab.filter((r) => !rows.includes(r)); return { data: null, error: null }; }
    if (this.ord) { const [k, asc] = this.ord; rows = [...rows].sort((a, b) => (a[k] > b[k] ? 1 : a[k] < b[k] ? -1 : 0) * (asc ? 1 : -1)); }
    if (this.lim) rows = rows.slice(0, this.lim);
    if (this.head) return { count: rows.length, data: null, error: null };
    if (this.one) return { data: rows[0] ?? null, error: this.one === 'single' && !rows[0] ? { message: 'none' } : null };
    return { data: rows.map((r) => ({ ...r })), error: null };
  }
  then(a, b) { return Promise.resolve(this.run()).then(a, b); }
}
globalThis.__fakeDb = {
  from: (t) => new Q(t),
  rpc: async (fn, { rid }) => { const r = T.mm_requests.find((x) => x.id === rid); r.votes = T.mm_req_votes.filter((v) => v.request_id === rid).length; return { error: null }; },
};

// copia di api/requests.js con un core.js finto accanto (stesse funzioni HTTP, utente e piano simulati)
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'mmreq-'));
fs.mkdirSync(path.join(tmp, '_lib'));
fs.copyFileSync(path.join(site, 'api/requests.js'), path.join(tmp, 'requests.js'));
fs.writeFileSync(path.join(tmp, '_lib/core.js'), `
import crypto from 'node:crypto';
const CORS = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization, content-type', 'Access-Control-Allow-Methods': 'GET, POST, OPTIONS' };
export const json = (d, s = 200) => new Response(JSON.stringify(d), { status: s, headers: { 'content-type': 'application/json', ...CORS } });
export const preflight = () => new Response(null, { status: 204, headers: CORS });
export const body = async (r) => { try { return await r.json(); } catch { return {}; } };
export const handle = (fn) => async (r) => { try { return await fn(r); } catch (e) { console.error(e); return json({ error: 'Errore del server' }, 500); } };
export const sha256 = (s) => crypto.createHash('sha256').update(s).digest('hex');
export const randomToken = (n = 32) => crypto.randomBytes(n).toString('base64url');
export const SITE = () => '${BASE}';
export const db = () => globalThis.__fakeDb;
export const userFromDevice = async (req) => (req.headers.get('authorization') === 'Bearer mmd_x' ? { id: 'u1' } : null);
export const getProfile = async () => ({});
export const planFromProfile = () => ({ plan: globalThis.__plan() });
`);
globalThis.__plan = () => st.plan;
const handler = await import(path.join(tmp, 'requests.js'));

let fakeIp = '1.1.1.1';
const srv = http.createServer(async (req, res) => {
  const url = new URL(req.url, BASE);
  if (url.pathname === '/api/requests') {
    let b = ''; for await (const c of req) b += c;
    const r = new Request(BASE + req.url, { method: req.method, headers: { ...req.headers, 'x-forwarded-for': fakeIp }, body: req.method === 'POST' ? b : undefined });
    const out = await (req.method === 'OPTIONS' ? handler.OPTIONS(r) : handler.POST(r));
    res.writeHead(out.status, Object.fromEntries(out.headers)); return res.end(await out.text());
  }
  let f = url.pathname.startsWith('/r/') ? 'r.html' : url.pathname.slice(1);
  const p = path.join(site, 'public', f);
  if (!fs.existsSync(p)) { res.writeHead(404); return res.end(); }
  const ct = { html: 'text/html', css: 'text/css', svg: 'image/svg+xml', png: 'image/png', js: 'text/javascript' }[f.split('.').pop()];
  res.writeHead(200, { 'content-type': ct }); res.end(fs.readFileSync(p));
}).listen(PORT);

// ---------- prova ----------
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let fails = 0;
const ok = (name, cond, extra) => { if (!cond) fails++; console.log((cond ? 'PASS ' : 'FAIL ') + name, extra !== undefined && !cond ? JSON.stringify(extra) : ''); };
const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox', '--allow-file-access-from-files'] });
const errs = [];

// app del DJ
const app = await (await browser.newContext({ viewport: { width: 1440, height: 900 } })).newPage();
app.on('pageerror', (e) => errs.push('app: ' + e.message));
await app.goto('file://' + appFile); await sleep(800);
await app.evaluate((base) => { localStorage.mm_req_api = base; localStorage.mm_device = 'mmd_x'; }, BASE);
await app.reload(); await sleep(1000);
ok('scheda Richieste presente', await app.locator('.tabs [data-tab="requests"]').count() === 1);

// libreria finta: brani già analizzati
await app.evaluate(() => {
  const dj = window.__dj, K = (n, l, name) => ({ camelotNum: n, camelotLetter: l, camelot: n + l, name, confidence: 0.9 });
  const mk = (id, artist, title, bpm, key, energy) => ({ id, artist, title, key: 'k' + id, a: { bpm, key, energy, duration: 200 } });
  dj.lib.tracks.push(
    mk(901, 'Daddy Yankee', 'Gasolina', 96, K(8, 'A', 'A min'), 8),
    mk(902, 'Bad Bunny', 'Tití Me Preguntó', 107, K(3, 'A', 'Bb min'), 7),
    mk(903, 'Calvin Harris', 'Summer (Extended Mix)', 128, K(8, 'A', 'A min'), 8),
    mk(904, 'Don Omar', 'Danza Kuduro', 95, K(9, 'A', 'E min'), 8),
  );
  dj.decks.A.track = dj.lib.tracks.find((t) => t.id === 904);   // "in onda": Danza Kuduro 95 BPM 9A
});
await app.click('.tabs [data-tab="requests"]');
await app.fill('#rqTitle', 'Sabato al Mafia Club');
await app.click('[data-rq="open"]'); await sleep(600);
let s = await app.evaluate(() => window.__dj.Requests.state.session);
ok('il DJ apre la serata e riceve il codice', !!s && /^[A-Z2-9]{6}$/.test(s.code), s);
ok('QR mostrato nella scheda', await app.locator('.rq-qr svg path').count() === 1);
const pageUrl = s.url;

// telefono 1
const phoneCtx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
const ph = await phoneCtx.newPage();
ph.on('pageerror', (e) => errs.push('phone: ' + e.message));
await ph.goto(pageUrl); await sleep(500);
ok('pagina pubblica mostra il nome della serata', (await ph.textContent('#evt')) === 'Sabato al Mafia Club');
await ph.fill('#title', 'gasolina'); await ph.fill('#artist', 'daddy yanke'); await ph.fill('#name', 'Giulia'); await ph.click('#send'); await sleep(400);
ok('richiesta inviata', /Inviata/.test(await ph.textContent('#m')), await ph.textContent('#m'));
ok('compare in "Le tue richieste" come In attesa', /In attesa/.test(await ph.textContent('#mine')));
await ph.fill('#title', 'Summer'); await ph.click('#send'); await sleep(300);
ok('seconda richiesta troppo ravvicinata bloccata', /Aspetta/.test(await ph.textContent('#m')), await ph.textContent('#m'));
await ph.screenshot({ path: path.join(tmp, 'phone.png') });

// altri telefoni (altro IP / altro client)
const ph2 = await (await browser.newContext({ viewport: { width: 390, height: 844 } })).newPage();
fakeIp = '2.2.2.2';
await ph2.goto(pageUrl); await sleep(300);
await ph2.fill('#title', 'Summer'); await ph2.fill('#artist', 'Calvin Harris'); await ph2.click('#send'); await sleep(300);
await ph2.fill('#title', 'Despacito'); await ph2.click('#send'); await sleep(300);
ok('limite di tempo per telefono rispettato anche qui', /Aspetta/.test(await ph2.textContent('#m')));
T.mm_requests.forEach((r) => (r.created_at = new Date(Date.now() - 60e3).toISOString()));
await ph2.fill('#title', 'Despacito'); await ph2.click('#send'); await sleep(300);
await ph2.reload(); await sleep(400);
const votes = await ph2.locator('.vote').count();
ok('il pubblico vede le richieste degli altri da votare', votes >= 3, votes);
await ph2.locator('.vote:not([disabled])').first().click(); await sleep(400);
fakeIp = '3.3.3.3';
const ph3 = await (await browser.newContext()).newPage();
await ph3.goto(pageUrl); await sleep(300);
await ph3.fill('#title', 'GASOLINA'); await ph3.fill('#artist', 'Daddy Yankee'); await ph3.click('#send'); await sleep(300);
ok('stessa canzone già chiesta diventa un +1', /\+1/.test(await ph3.textContent('#m')), await ph3.textContent('#m'));
const gas = T.mm_requests.find((r) => /gasolina/i.test(r.title));
ok('voti contati', gas.votes === 3, gas.votes);

// il DJ riceve e vede le richieste ordinate
await app.evaluate(() => window.__dj.Requests.poll()); await sleep(300);
const g = await app.evaluate(() => { const c = window.__dj.Requests.classify(); const f = (l) => l.map((x) => x.r.title + (x.t ? ' → ' + x.t.title : '')); return { now: f(c.now), later: f(c.later), missing: f(c.missing) }; });
ok('Gasolina (95→96 BPM, 8A su 9A) è tra le "Adatte adesso" anche con il refuso', g.now.some((x) => /gasolina → Gasolina/.test(x)), g);
ok('Summer (128 BPM) è in libreria ma "più avanti"', g.later.some((x) => /Summer → Summer/.test(x)), g);
ok('Despacito non è in libreria', g.missing.includes('Despacito'), g);
await app.screenshot({ path: path.join(tmp, 'app.png') });

// il DJ mette in coda Gasolina: il telefono lo vede "In scaletta"
const gid = gas.id;
await app.click(`[data-rq="queue"][data-id="${gid}"]`); await sleep(400);
const q = await app.evaluate(() => window.__dj.Automix.queue.map((t) => t.title));
ok('+Q aggiunge il brano della libreria alla coda Automix', q.includes('Gasolina'), q);
fakeIp = '1.1.1.1';
await ph.reload(); await sleep(400);
ok('sul telefono di chi l\'ha chiesta: In scaletta', /In scaletta/.test(await ph.textContent('#mine')), await ph.textContent('#mine'));
const desp = T.mm_requests.find((r) => r.title === 'Despacito');
await app.click(`[data-rq="rejected"][data-id="${desp.id}"]`); await sleep(300);
ok('scartata: stato salvato', desp.status === 'rejected');

// pausa e chiusura
await app.click('[data-rq="pause"]'); await sleep(300);
fakeIp = '4.4.4.4';
const ph4 = await (await browser.newContext()).newPage();
await ph4.goto(pageUrl); await sleep(400);
ok('in pausa il pulsante Invia è disattivato', await ph4.isDisabled('#send'));
await app.click('[data-rq="pause"]'); await sleep(300);
await app.click('[data-rq="big"]'); await sleep(200);
ok('QR a schermo intero', await app.locator('.rq-big svg').count() === 1);
await app.screenshot({ path: path.join(tmp, 'app-big.png') });
await app.keyboard.press('Escape'); await sleep(100);
ok('Esc chiude lo schermo intero', await app.locator('.rq-big').count() === 0);
await app.reload(); await sleep(1200);
ok('la serata resta aperta dopo il riavvio dell\'app', !!(await app.evaluate(() => window.__dj.Requests.state.session)));
await app.click('.tabs [data-tab="requests"]'); await app.click('[data-rq="close"]'); await sleep(300);
await ph4.reload(); await sleep(400);
ok('serata chiusa: il telefono mostra Grazie', await ph4.isVisible('#end'));

// piano Free
st.plan = 'free';
await app.click('[data-rq="open"]'); await sleep(400);
ok('senza Pro il server rifiuta', /piano Pro/.test(await app.textContent('#tab-requests')), await app.textContent('#tab-requests'));
ok('nessun errore JS', errs.length === 0, errs);
console.log('screenshot in', tmp);
await browser.close(); srv.close();
process.exit(fails ? 1 : 0);
