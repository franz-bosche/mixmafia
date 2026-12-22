// Kit del venerdì sul server: la logica è la stessa dell'app, e la funzione risponde come deve. node test/kit.mjs (Node 22.18 o più nuovo)
import fs from 'node:fs'; import assert from 'node:assert'; import path from 'node:path'; import { fileURLToPath } from 'node:url';
const here = path.dirname(fileURLToPath(import.meta.url)), S = path.join(here, '../../site/supabase/functions/fridays/handler.ts');
const core = (f) => fs.readFileSync(f, 'utf8').replace(/\r/g, '').split('// >>> nucleo del kit')[1].split('// <<< nucleo del kit')[0];
assert.equal(core(path.join(here, '../src/kit.js')), core(S), 'app e server preparano il kit in modo diverso');
const { makeHandler, KitCore } = await import('file://' + S.replace(/\\/g, '/').replace(/^\/?/, '/'));
const DAY = 864e5; let now = Date.parse('2026-12-19T10:00:00Z'), calls = 0, down = false; const db = new Map(), fri = '2026-12-18';
const rel = (id, date, artist, type = 'Single', sec) => ({ release_date: date, release_group_mbid: id, release_mbid: id, artist_mbids: ['a' + id], artist_credit_name: artist, release_name: 'Uscita ' + id, release_group_primary_type: type, release_group_secondary_type: sec, release_tags: [] });
const get = async (p, body) => {
  calls++; if (down) throw new Error('giù'); await new Promise(r => setTimeout(r, 5));
  if (p.startsWith('explore/')) return { payload: { releases: [rel('1', fri, 'Uno'), rel('2', '2026-12-14', 'Due'), rel('3', '2026-12-10', 'Vecchio'), rel('4', fri, 'Dal vivo', 'Album', 'Live'), rel('1', fri, 'Uno')] } };
  if (p.startsWith('popularity/')) return body.artist_mbids.map(m => ({ artist_mbid: m, total_user_count: m === 'a2' ? 900 : 100 }));
  if (p.startsWith('metadata/')) return ['a1', 'a2'].map(m => ({ artist_mbid: m, area: 'Italy', tag: { artist: [{ tag: 'house', count: 3 }] } })); throw new Error(p);
};
const h = makeHandler({ get, now: () => now, load: async f => db.get(f) || null, store: async (f, items) => { db.set(f, { at: now, items }); } });
const ask = async (q, o) => { const r = await h(new Request('https://x.test/functions/v1/fridays' + q, o)); return [r.status, r.status === 204 || o?.method === 'OPTIONS' ? null : await r.json(), r]; };
const many = await Promise.all([1, 2, 3, 4].map(() => ask('?friday=' + fri))); assert(many.every(x => x[0] === 200)); assert.equal(calls, 3, 'richieste insieme = un lavoro solo');
assert.deepEqual(many[0][1].items.map(x => x.artist), ['Due', 'Uno']); assert(many[0][1].items[0].g.length, 'genere riconosciuto'); assert.equal(many[0][2].headers.get('access-control-allow-origin'), '*');
await ask('?friday=' + fri); assert.equal(calls, 3, 'secondo giro dalla memoria');
now += 13 * 36e5; await ask('?friday=' + fri); assert.equal(calls, 6, 'dopo 12 ore si rifà');
now += 13 * 36e5; down = true; const old = await ask('?friday=' + fri); assert.equal(old[0], 200, 'ListenBrainz giù: resta il kit di prima'); const c = calls; await ask('?friday=' + fri); assert.equal(calls, c, 'niente tentativi a raffica');
db.clear(); assert.equal((await ask('?friday=' + fri))[0], 503);
for (const bad of ['', '?friday=2026-12-17', '?friday=2026-12-25', '?friday=2020-01-03', '?friday=boh']) assert.equal((await ask(bad))[0], 400, bad);
assert.equal((await ask('?friday=' + fri, { method: 'POST' }))[0], 405); assert.equal((await ask('', { method: 'OPTIONS' }))[0], 200);
assert.equal(KitCore.friday(new Date(2026, 11, 18)), fri); assert.equal(KitCore.friday(new Date(2026, 11, 24)), fri);
console.log('kit server: ok');
