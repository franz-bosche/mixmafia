// Server finto di Supabase Realtime (broadcast + presence, protocollo Phoenix) + file statici, per i test di telecomando e B2B.
// node test/fake_rt.mjs PORT  → ws://127.0.0.1:PORT/socket ; http://127.0.0.1:PORT/app (dist/index.html), /t (pagina telefono), /link.js
// RT_DELAY=ms aggiunge un ritardo a ogni messaggio inoltrato (simula internet).
import http from 'http';
import fs from 'fs';
import path from 'path';
import { createRequire } from 'module';
const require = createRequire(import.meta.url);
let WS; try { WS = require('ws'); } catch (e) { WS = require('/home/claude/djapp/node_modules/ws'); }
const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..', '..');
const PORT = +process.argv[2] || 8787, DELAY = +process.env.RT_DELAY || 0, JIT = +process.env.RT_JITTER || 0;
const files = {
  '/app': 'app/dist/index.html', '/t': 'site/public/t.html', '/link.js': 'app/src/link.js', '/logo.svg': 'site/public/logo.svg',
};
const srv = http.createServer((q, r) => {
  const u = q.url.split('?')[0].split('#')[0];
  const f = files[u] || (u.startsWith('/fonts/') || u.startsWith('/icons/') ? 'site/public' + u : null);
  if (!f) { r.writeHead(404); return r.end('no'); }
  const p = path.join(ROOT, f), ext = path.extname(p);
  r.writeHead(200, { 'content-type': ext === '.js' ? 'text/javascript' : ext === '.svg' ? 'image/svg+xml' : ext === '.woff2' ? 'font/woff2' : 'text/html; charset=utf-8' });
  fs.createReadStream(p).pipe(r);
});
const wss = new WS.WebSocketServer({ server: srv, path: '/socket' });
const topics = new Map(); // topic -> Map(ws -> {key, meta, jref})
let stats = { msgs: 0 };
// RT_JITTER: ritardo casuale in più per ogni messaggio (andata e ritorno diversi, come su 4G)
const out = (ws, m) => { stats.msgs++; const s = JSON.stringify(m), d = DELAY + Math.random() * JIT; d ? setTimeout(() => ws.readyState === 1 && ws.send(s), d) : ws.readyState === 1 && ws.send(s); };
function presState(t) { const o = {}; for (const [, c] of topics.get(t) || []) if (c.meta) o[c.key] = { metas: [Object.assign({ phx_ref: 'r' + c.key }, c.meta)] }; return o; }
wss.on('connection', (ws) => {
  ws.on('message', (data) => {
    let m; try { m = JSON.parse(data); } catch (e) { return; }
    const t = m.topic;
    if (m.event === 'heartbeat') return out(ws, { topic: 'phoenix', event: 'phx_reply', ref: m.ref, payload: { status: 'ok', response: {} } });
    if (m.event === 'phx_join') {
      if (!topics.has(t)) topics.set(t, new Map());
      const key = (m.payload.config && m.payload.config.presence && m.payload.config.presence.key) || Math.random().toString(36).slice(2);
      topics.get(t).set(ws, { key, meta: null, jref: m.join_ref });
      out(ws, { topic: t, event: 'phx_reply', ref: m.ref, join_ref: m.join_ref, payload: { status: 'ok', response: { postgres_changes: [] } } });
      out(ws, { topic: t, event: 'presence_state', payload: presState(t) });
      return;
    }
    const room = topics.get(t); if (!room || !room.has(ws)) return;
    const me = room.get(ws);
    if (m.event === 'presence' && m.payload.event === 'track') {
      me.meta = m.payload.payload;
      for (const [w] of room) out(w, { topic: t, event: 'presence_diff', payload: { joins: { [me.key]: { metas: [Object.assign({ phx_ref: 'r' }, me.meta)] } }, leaves: {} } });
      return;
    }
    if (m.event === 'broadcast') { for (const [w] of room) if (w !== ws) out(w, { topic: t, event: 'broadcast', payload: m.payload }); return; }
    if (m.event === 'phx_leave') { leave(ws, t); return; }
  });
  ws.on('close', () => { for (const t of topics.keys()) leave(ws, t); });
});
function leave(ws, t) {
  const room = topics.get(t); if (!room || !room.has(ws)) return;
  const me = room.get(ws); room.delete(ws);
  if (me.meta) for (const [w] of room) out(w, { topic: t, event: 'presence_diff', payload: { joins: {}, leaves: { [me.key]: { metas: [me.meta] } } } });
}
srv.listen(PORT, '127.0.0.1', () => console.log('fake rt on', PORT));
process.on('SIGTERM', () => { console.log('msgs', stats.msgs); process.exit(0); });
