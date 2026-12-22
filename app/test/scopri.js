// Spotify (json e zip), brani mancanti, fama e novità del venerdì. Rete finta salvo LIVE=1.
// CHROME=percorso di Chrome; con LIVE=1 usa ListenBrainz vero. SHOT=cartella per le schermate.
const puppeteer = require('puppeteer-core'), path = require('path'), fs = require('fs'), os = require('os'), zlib = require('zlib'), assert = require('assert');
const LIVE = !!process.env.LIVE, SHOT = process.env.SHOT, tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'mmsc-'));
function wav(name, hz) { // 8 s di impulsi: basta per l'analisi
  const sr = 22050, n = sr * 8, b = Buffer.alloc(44 + n * 2); b.write('RIFF', 0); b.writeUInt32LE(36 + n * 2, 4); b.write('WAVEfmt ', 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22); b.writeUInt32LE(sr, 24); b.writeUInt32LE(sr * 2, 28); b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34); b.write('data', 36); b.writeUInt32LE(n * 2, 40);
  for (let i = 0; i < n; i++) b.writeInt16LE(Math.round(12000 * Math.sin(2 * Math.PI * hz * i / sr) * Math.exp(-(i % (sr / 2)) / 2000)), 44 + i * 2);
  const f = path.join(tmp, name); fs.writeFileSync(f, b); return f;
}
function zip(files) { // zip minimo, compresso, con le dimensioni solo nell'indice (come fanno molti programmi)
  const loc = [], cen = []; let at = 0;
  for (const [name, txt] of files) {
    const n = Buffer.from(name), d = zlib.deflateRawSync(Buffer.from(txt)), l = Buffer.alloc(30), c = Buffer.alloc(46);
    l.writeUInt32LE(0x04034b50, 0); l.writeUInt16LE(8, 6); l.writeUInt16LE(8, 8); l.writeUInt16LE(n.length, 26);
    c.writeUInt32LE(0x02014b50, 0); c.writeUInt16LE(8, 10); c.writeUInt32LE(d.length, 20); c.writeUInt32LE(txt.length, 24); c.writeUInt16LE(n.length, 28); c.writeUInt32LE(at, 42);
    loc.push(l, n, d); cen.push(c, n); at += 30 + n.length + d.length;
  }
  const cd = Buffer.concat(cen), e = Buffer.alloc(22); e.writeUInt32LE(0x06054b50, 0); e.writeUInt16LE(files.length, 8); e.writeUInt16LE(files.length, 10); e.writeUInt32LE(cd.length, 12); e.writeUInt32LE(at, 16);
  return Buffer.concat([...loc, cd, e]);
}
const tr = (artistName, trackName) => ({ track: { trackName, artistName, albumName: '', trackUri: 'x' }, episode: null, localTrack: null });
const PL = JSON.stringify({ playlists: [{ name: 'Sabato', items: [tr('Daft Punk', 'One More Time - Radio Edit'), tr('FISHER', 'Losing It'), tr('Dua Lipa', 'Levitating (feat. DaBaby)'), tr('Bad Bunny', 'Tití Me Preguntó'), { track: null, episode: { episodeName: 'podcast' } }] }, { name: 'Vuota', items: [] }] });
const LIBR = JSON.stringify({ tracks: [{ artist: 'Dua Lipa', track: 'Levitating', album: '' }] });
(async () => {
  const b = await puppeteer.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', headless: 'new', userDataDir: path.join(tmp, 'p'), args: ['--no-sandbox'] });
  const p = await b.newPage(); await p.setViewport({ width: 1500, height: 900 }); const errs = [], sent = []; p.on('pageerror', e => errs.push(e.message));
  if (!LIVE) {
    await p.setRequestInterception(true);
    p.on('request', r => {
      const u = r.url(); if (!u.includes('listenbrainz.org')) return r.continue(); sent.push(u);
      const J = (x) => r.respond({ status: 200, headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' }, contentType: 'application/json', body: JSON.stringify(x) });
      if (r.method() === 'OPTIONS') return J({});
      const q = decodeURIComponent(u);
      if (u.includes('recording-search')) return J(/daft/i.test(q) ? [{ recording_mbid: 'd1', artist_credit_name: 'Daft Punk', recording_name: 'One More Time' }, { recording_mbid: 'd2', artist_credit_name: 'Daft Punk', recording_name: 'One More Time (radio edit)' }, { recording_mbid: 'dx', artist_credit_name: 'Altri', recording_name: 'One More Time' }] : /levitating/i.test(q) ? [{ recording_mbid: 'l1', artist_credit_name: 'Dua Lipa', recording_name: 'Levitating' }] : []);
      if (u.includes('popularity/recording')) return J([['d1', 1000000], ['d2', 300000], ['dx', 9e9], ['l1', 240000]].map(x => ({ recording_mbid: x[0], total_listen_count: x[1] })));
      if (u.includes('stats/sitewide')) return J({ payload: { recordings: [{ artist_name: 'BTS', track_name: 'SWIM' }, { artist_name: 'Dua Lipa', track_name: 'Levitating' }] } });
      if (u.includes('fresh-releases')) return p.evaluate(() => __dj.Fridays.friday()).then(f => J({ payload: { releases: [['Uno', 'House Song', 'Single', '', 'a1'], ['Due', 'Rock Song', 'Single', '', 'a2'], ['Uno', 'Dal vivo', 'Album', 'Live', 'a1'], ['Dua Lipa', 'Levitating', 'Single', '', 'a3']].map((x, i) => ({ artist_credit_name: x[0], release_name: x[1], release_group_primary_type: x[2], release_group_secondary_type: x[3], artist_mbids: [x[4]], release_date: f, release_group_mbid: 'g' + i, release_tags: [] })) } }));
      if (u.includes('popularity/artist')) return J([['a1', 50], ['a2', 90], ['a3', 70]].map(x => ({ artist_mbid: x[0], total_user_count: x[1] })));
      if (u.includes('metadata/artist')) return J([['a1', 'house'], ['a2', 'rock'], ['a3', 'house']].map(x => ({ artist_mbid: x[0], area: 'Italy', tag: { artist: [{ tag: x[1], count: 3 }] } })));
      return r.abort();
    });
  }
  const step = (m) => console.log('ok', m);
  await p.goto('file://' + path.resolve(__dirname, '../dist/index.html'));
  const add = async (files, n) => { await (await p.$('#fileInput')).uploadFile(...files); await p.waitForFunction(n => __dj.lib.tracks.length === n, { timeout: 20000 }, n); };
  // nomi: stessa canzone o no
  const m = await p.evaluate(() => { const M = __dj.Match, f = M.index([{ name: 'a.mp3', artist: 'FISHER (OZ)', title: 'Losing It (Extended Mix)' }, { name: 'b.mp3', artist: 'Dua Lipa', title: 'Levitating (Tizio Remix)' }, { name: '01 - Bad Bunny - Titi Me Pregunto (Official Video).mp3', artist: '01', title: 'x' }, { name: '02 - Rammstein - Radio.mp3', artist: '02', title: 'x' }, { name: 'c.mp3', artist: 'Simon & Garfunkel', title: 'America' }]); return [M.title('Song - Remastered 2011') === 'song', M.title('Song (Bob Remix)') === 'song bob remix', !f('Dua Lipa', 'Levitating'), !!f('Bad Bunny', 'Tití Me Preguntó'), !!f('Simon & Garfunkel', 'America'), !f('Altro', 'America'), !!f('Rammstein', 'Radio'), !!f('Dua Lipa', 'Levitating - Tizio Remix')]; });
  assert.deepStrictEqual(m, m.map(() => true)); step('abbinamento nomi');
  await add([wav('Daft Punk - One More Time (Extended Mix).wav', 60), wav('Sconosciuto - Zzqx.wav', 70)], 2);
  const z = path.join(tmp, 'my_spotify_data.zip'); fs.writeFileSync(z, zip([['Spotify Account Data/Playlist1.json', PL], ['Spotify Account Data/YourLibrary.json', LIBR], ['Spotify Account Data/Payments.json', '{}']]));
  const lists = () => p.evaluate(() => __dj.Playlists.list.map(x => [x.name, x.keys.length, x.keys.filter(k => k.startsWith('want|')).length]));
  await (await p.$('#rbInput')).uploadFile(z); await p.waitForFunction(() => __dj.Playlists.list.length === 2);
  assert.deepStrictEqual(await lists(), [['Sabato', 4, 3], ['Brani che ti piacciono', 1, 1]]); step('zip di Spotify');
  const j = path.join(tmp, 'Playlist1.json'); fs.writeFileSync(j, PL); await (await p.$('#rbInput')).uploadFile(j); await new Promise(r => setTimeout(r, 500));
  assert.deepStrictEqual(await lists(), [['Sabato', 4, 3], ['Brani che ti piacciono', 1, 1]]); step('importare due volte non duplica');
  await p.evaluate(() => { const pl = __dj.Playlists.list[0]; __dj.setLibView('pl:' + pl.id); }); await p.click('[data-want]');
  assert.strictEqual(await p.$$eval('.sc-want .sug', x => x.length), 3); if (SHOT) await p.screenshot({ path: path.join(SHOT, 'mancanti.png') }); await p.keyboard.press('Escape'); step('elenco dei mancanti');
  await add([wav('Dua Lipa - Levitating.wav', 80)], 3); await p.waitForFunction(() => __dj.Playlists.list[1].keys[0].indexOf('want|') !== 0, { timeout: 5000 });
  assert.deepStrictEqual(await lists(), [['Sabato', 4, 2], ['Brani che ti piacciono', 1, 0]]); step('il file nuovo entra nelle playlist');
  // fama: niente parte prima del consenso
  await p.evaluate(() => __dj.setLibView('all')); assert.strictEqual(sent.length, 0);
  const pick = async (n) => { await p.click('th[data-sort=fame]'); await p.waitForFunction(() => [...document.querySelectorAll('[role=option]')].some(o => /di sempre/.test(o.textContent) && o.offsetParent)); await p.evaluate(n => [...document.querySelectorAll('[role=option]')].filter(o => o.offsetParent)[n].click(), n); };
  await pick(0); await p.waitForSelector('[data-sc=no]'); assert.strictEqual(sent.length, 0); await p.click('[data-sc=no]'); await pick(0); await p.click('[data-sc=ok]');
  await p.waitForFunction(() => !__dj.Fame.busy && __dj.Fame.data.size === 3, { timeout: 50000 });
  const rows = () => p.$$eval('#libBody tr.trk', r => r.map(x => x.children[2].textContent + ':' + x.children[7].textContent));
  await new Promise(r => setTimeout(r, 400)); let r = await rows(); console.log(r.join('  ')); if (LIVE) assert(/^Daft/.test(r[0]) && /^Dua/.test(r[1])); else assert.deepStrictEqual(r, ['Daft Punk:1,3M', 'Dua Lipa:240k', 'Sconosciuto:–']); step('fama di sempre');
  if (SHOT) await p.screenshot({ path: path.join(SHOT, 'fama.png') });
  await pick(1); await p.waitForFunction(() => !__dj.Fame.busy && __dj.Fame.chart, { timeout: 40000 }); await new Promise(r => setTimeout(r, 400)); r = await rows(); console.log(r.join('  ')); if (!LIVE) assert.strictEqual(r[0], 'Dua Lipa:#2'); else console.log('classifica', await p.evaluate(() => __dj.Fame.chart.rows.length)); step('classifica della settimana');
  // venerdì
  assert.deepStrictEqual(await p.evaluate(() => ['2026-12-18', '2026-12-22', '2026-12-24', '2026-12-25', '2027-01-01'].map(d => { const [y, m, g] = d.split('-').map(Number); return __dj.Fridays.friday(new Date(y, m - 1, g)); })), ['2026-12-18', '2026-12-18', '2026-12-18', '2026-12-25', '2027-01-01']);
  await p.click('.tabs [data-tab=novita]'); await p.waitForFunction(() => __dj.Fridays.kit && !__dj.Fridays.busy, { timeout: 50000 }); await p.click('[data-g=house]');
  const kit = await p.evaluate(() => ({ tot: __dj.Fridays.kit.items.length, sh: __dj.Fridays.shown().map(i => i.artist + ' - ' + i.title) })); console.log(kit.tot, kit.sh.slice(0, 12)); if (LIVE) assert(kit.sh.length > 3); else assert.deepStrictEqual(kit.sh, ['Dua Lipa - Levitating', 'Uno - House Song']); step('kit del venerdì');
  if (SHOT) await p.screenshot({ path: path.join(SHOT, 'novita.png') });
  await p.click('[data-fr=pl]'); await new Promise(r => setTimeout(r, 300)); const last = (await lists()).pop(); console.log(last); if (!LIVE) assert.deepStrictEqual(last.slice(1), [2, 1]); step('playlist del kit');
  if (SHOT) { await p.setViewport({ width: 1100, height: 760 }); await p.evaluate(() => __dj.setLibView('all')); await new Promise(r => setTimeout(r, 400)); await p.hover('#libBody tr.trk'); await new Promise(r => setTimeout(r, 300)); await p.screenshot({ path: path.join(SHOT, 'stretto.png') }); }
  assert.deepStrictEqual(errs, []); step('nessun errore nella pagina'); await b.close(); fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
})().catch(e => { console.error('FALLITO', e); process.exit(1); });
