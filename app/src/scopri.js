// ======================= Spotify (solo elenco), fama dei brani, novità del venerdì =======================
// Inserito da build.js dentro app.js come gli altri moduli: vede lib, Playlists, DJImport, DB, toast, AutomixUI...
// Da Spotify arrivano solo i nomi dei brani, dal file "Scarica i tuoi dati": l'audio è sempre quello dei file in libreria.
// Fama e uscite: ListenBrainz (dati aperti, niente account). I titoli della libreria partono solo dopo il consenso.

// ---------- stesso brano scritto in modi diversi ----------
const Match = {
  KEEP: /remix|rework|bootleg|flip|\bvip\b|cover|\blive\b|acoustic|instrumental|a ?cappella|mashup|sped|slowed/i,
  DROP: /^\s*(feat|ft|featuring|with|con|prod)\b|original|extended|radio|club mix|remaster|official|video|audio|lyric|explicit|clean|dirty|version|visuali[sz]er|\bh[dq]\b|\b4k\b|\bedit\b/i,
  words(s) { return String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f'’`]/g, '').replace(/[^\p{L}\p{N}]+/gu, ' ').trim(); },
  title(s, whole) {
    s = String(s || ''); if (!whole) s = s.replace(/\s[-–]\s([^-–()[\]]+)$/, (m, x) => this.KEEP.test(x) || this.DROP.test(x) ? ` (${x})` : m);
    s = s.replace(/[([]([^)\]]*)[)\]]/g, (m, x) => !this.KEEP.test(x) && this.DROP.test(x) ? ' ' : ` ${x} `);
    return this.words(s.replace(/\s(feat|ft|featuring)\b\.?\s.*$/i, ' '));
  },
  artists(s) { return String(s || '').split(/\s*[,;/&+]\s*|\s+(?:feat|ft|featuring|vs|x|and|e|with)\b\.?\s+/i).map(x => this.words(x)).filter(Boolean); },
  sameArtist(a, b) {
    const wa = this.words(a), wb = this.words(b); if (!wa || !wb) return false; if (wa === wb) return true;
    const B = new Set(this.artists(b)); return this.artists(a).some(x => B.has(x)) || B.has(wa) || this.artists(a).includes(wb);
  },
  // artista del file: senza tag può mancare, o essere solo il numero di traccia ("01 - Artista - Titolo")
  loose(t) { return !t.artist || /^\d+\.?$/.test(t.artist.trim()); },
  // "Artista - Radio": con un solo trattino quello che segue è il titolo, non la versione
  fileWords(t) { const s = t.name.replace(/\.[^.]+$/, '').replace(/_/g, ' ').replace(/^\d{1,3}[\s.-]+/, ''); return new Set(this.title(s, s.split(/\s[-–]\s/).length < 3).split(' ')); },
  index(tracks) {
    const by = new Map(), loose = [];
    for (const t of tracks) { if (this.loose(t)) loose.push([t, this.fileWords(t)]); else { const k = this.title(t.title); if (!by.has(k)) by.set(k, []); by.get(k).push(t); } }
    return (artist, title) => {
      const k = this.title(title); if (!k) return null;
      const hit = (by.get(k) || []).find(t => this.sameArtist(artist, t.artist)); if (hit) return hit;
      const tw = k.split(' '), names = this.artists(artist).map(a => a.split(' '));
      // tolti titolo e artisti non devono restare parole: "Titolo (Tizio Remix)" non è "Titolo"
      const all = new Set([...tw, ...names.flat()]);
      const l = loose.find(([, w]) => tw.every(x => w.has(x)) && names.some(n => n.every(x => w.has(x))) && [...w].every(x => all.has(x)));
      return l ? l[0] : null;
    };
  }
};

// ---------- brani di una playlist che non sono ancora in libreria: chiave "want|artista<TAB>titolo" ----------
const Wanted = {
  key(artist, title) { return 'want|' + String(artist || '').replace(/\t/g, ' ') + '\t' + String(title || '').replace(/\t/g, ' '); },
  parse(k) { if (!k.startsWith('want|')) return null; const [artist, title] = k.slice(5).split('\t'); return { artist, title }; },
  keys(items) { const find = Match.index(lib.tracks); return [...new Set(items.map(i => { const t = find(i.artist, i.title); return t ? t.key : this.key(i.artist, i.title); }))]; },
  // crea la playlist, o aggiorna quella importata prima con lo stesso nome
  put(name, items, src, parent = null) {
    const keys = this.keys(items), old = Playlists.list.find(p => p.src === src && p.name === name);
    if (old) old.keys = keys; else { const id = Playlists.seq++; Playlists.list.push({ id, name, keys, src, parent, ord: id }); }
    return { p: old || Playlists.list[Playlists.list.length - 1], found: keys.filter(k => !k.startsWith('want|')).length };
  },
  // quando arrivano file nuovi (e i loro tag) i brani mancanti si agganciano da soli
  soon() { clearTimeout(this._t); this._t = setTimeout(() => this.relink(), 600); },
  relink() {
    if (!Playlists.list.some(p => p.keys.some(k => k.startsWith('want|')))) return 0;
    const find = Match.index(lib.tracks); let n = 0;
    for (const p of Playlists.list) {
      let ch = false;
      const keys = p.keys.map(k => { const w = this.parse(k), t = w && find(w.artist, w.title); if (!t) return k; ch = true; n++; return t.key; });
      if (ch) p.keys = [...new Set(keys)];
    }
    if (n) { Playlists.save(); Playlists.renderSide(); updateLibHeader(); if (Playlists.atView(lib.view)) renderLibrary(true); }
    return n;
  },
  list(p) { const have = new Set(lib.tracks.map(t => t.key)); return Playlists.keysOf(p).filter(k => !have.has(k)).map(k => this.parse(k)).filter(Boolean); },
  show(p) {
    const w = this.list(p); if (!w.length) return;
    const ov = Scopri.overlay(`<h2>Da trovare: ${w.length}</h2><div class="hint">Brani di "${escapeHtml(p.name)}" che non hai in libreria. Quando aggiungi i file entrano da soli nella playlist.</div>
      <div class="sc-want">${w.map(x => `<div class="sug"><div class="t"><b>${escapeHtml(x.title)}</b><span class="mdata">${escapeHtml(x.artist)}</span></div>${Scopri.links(x.artist, x.title)}</div>`).join('')}</div>
      <div class="sc-btns"><button data-sc="copy" class="primary">Copia l'elenco</button></div>`);
    ov.querySelector('[data-sc=copy]').onclick = () => navigator.clipboard.writeText(w.map(x => `${x.artist} - ${x.title}`).join('\n')).then(() => toast('Elenco copiato'), () => toast('Non riesco a copiare'));
  }
};

// ---------- Spotify: Playlist1.json, YourLibrary.json o lo zip intero ----------
const SpotifyImport = {
  isFile(name) { return /\.zip$/i.test(name) || /(playlist\d*|yourlibrary)[^/\\]*\.json$/i.test(name); },
  // legge dallo zip solo i file che servono
  async unzip(f) {
    const b = new Uint8Array(await f.arrayBuffer()), dv = new DataView(b.buffer), out = [], dec = new TextDecoder();
    let e = b.length - 22; while (e >= 0 && dv.getUint32(e, true) !== 0x06054b50) e--;
    if (e < 0) throw new Error('zip rovinato');
    let p = dv.getUint32(e + 16, true);
    for (let n = dv.getUint16(e + 10, true); n > 0; n--) {
      if (dv.getUint32(p, true) !== 0x02014b50) break;
      const how = dv.getUint16(p + 10, true), size = dv.getUint32(p + 20, true), nl = dv.getUint16(p + 28, true), at = dv.getUint32(p + 42, true), name = dec.decode(b.subarray(p + 46, p + 46 + nl));
      p += 46 + nl + dv.getUint16(p + 30, true) + dv.getUint16(p + 32, true);
      if (!/\.json$/i.test(name) || !this.isFile(name)) continue;
      const s = at + 30 + dv.getUint16(at + 26, true) + dv.getUint16(at + 28, true), raw = b.subarray(s, s + size);
      out.push(how === 0 ? dec.decode(raw) : await new Response(new Blob([raw]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).text());
    }
    return out;
  },
  parse(txt) {
    const j = JSON.parse(txt), out = [];
    for (const p of Array.isArray(j.playlists) ? j.playlists : []) {
      const items = (p.items || []).map(i => i.track || i.localTrack).filter(t => t && t.trackName).map(t => ({ artist: t.artistName || '', title: t.trackName }));
      if (items.length) out.push({ name: String(p.name || '').trim() || 'Senza nome', items });
    }
    if (Array.isArray(j.tracks)) { const items = j.tracks.filter(t => t && t.track).map(t => ({ artist: t.artist || '', title: t.track })); if (items.length) out.push({ name: 'Brani che ti piacciono', items }); }
    return out;
  },
  async importFile(f) {
    const lists = (/\.zip$/i.test(f.name) ? await this.unzip(f) : [await f.text()]).flatMap(t => this.parse(t));
    if (!lists.length) return { msg: `${f.name}: non ci sono playlist di Spotify` };
    let box = Playlists.folders.find(x => x.src === 'spotify'), found = 0, tot = 0; const used = new Map();
    if (!box) { box = Playlists.createFolder('Spotify'); box.src = 'spotify'; }
    for (const l of lists) {
      const n = (used.get(l.name) || 0) + 1; used.set(l.name, n);
      const r = Wanted.put(n > 1 ? `${l.name} (${n})` : l.name, l.items, 'spotify', box.id); found += r.found; tot += r.p.keys.length;
    }
    Playlists.setOpen('fd:' + box.id, true); Playlists.save();
    return { msg: `Spotify: ${lists.length} playlist, ${found}/${tot} brani già in libreria` };
  }
};

// ---------- ListenBrainz ----------
const LB = {
  API: 'https://api.listenbrainz.org/1/', LABS: 'https://labs.api.listenbrainz.org/',
  wait: (ms) => new Promise(r => setTimeout(r, ms)),
  // è un servizio gratuito di tutti: una richiesta alla volta, con una pausa, o risponde con un controllo anti-bot
  GAP: 350, _q: Promise.resolve(),
  get(url, body) { const p = this._q.then(() => this.ask(url, body)); this._q = p.catch(() => {}).then(() => this.wait(this.GAP)); return p; },
  async ask(url, body, tries = 3) {
    const r = await fetch(url, { signal: AbortSignal.timeout(30000), ...(body ? { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) } : {}) });
    if (r.status === 429 && tries > 1) { await this.wait(1000 * Math.min(30, +r.headers.get('x-ratelimit-reset-in') || 5) + 200); return this.ask(url, body, tries - 1); }
    if (r.status === 204) return null;
    if (!r.ok) throw new Error('ListenBrainz ' + r.status);
    if (!/json/.test(r.headers.get('content-type') || '')) throw new Error('ListenBrainz non disponibile');
    return r.json();
  }
};

// ---------- fama: ascolti di sempre e classifica della settimana ----------
const Fame = {
  mode: 'all', data: new Map(), chart: null, busy: false, KEEP_MS: 30 * 864e5,
  async load() { const v = await DB.get('meta', '__fame'); if (v) { this.data = new Map(v.data); this.chart = v.chart || null; this._idx = null; } if (localStorage.mmFame === 'now') this.mode = 'now'; if (lib.tracks.length) renderLibrary(true); },
  save() { return DB.put('meta', '__fame', { data: [...this.data], chart: this.chart }); },
  _ids: new WeakMap(),
  id(t) { const k = t.artist + '\n' + t.title, c = this._ids.get(t); if (c && c[0] === k) return c[1]; const v = this.makeId(t); this._ids.set(t, [k, v]); return v; },
  makeId(t) { return Match.loose(t) ? 'f|' + [...Match.fileWords(t)].join(' ') : Match.words(t.artist) + '|' + Match.title(t.title); },
  chartIndex() {
    if (this._idx) return this._idx; const m = new Map();
    (this.chart ? this.chart.rows : []).forEach((r, i) => { const k = Match.title(r[1]); if (!m.has(k)) m.set(k, []); m.get(k).push([r[0], i + 1]); });
    return this._idx = m;
  },
  rank(t) {
    const loose = Match.loose(t), c = !loose && this.chartIndex().get(Match.title(t.title));
    const hit = c && c.find(([a]) => Match.sameArtist(a, t.artist)); return hit ? hit[1] : null;
  },
  val(t) { if (this.mode === 'now') { const r = this.rank(t); return r ? -r : null; } return this.all(t); },
  all(t) { const v = this.data.get(this.id(t)); return v && v.n ? v.n : null; },
  short(n) { return n >= 1e6 ? (n / 1e6).toFixed(1).replace('.', ',') + 'M' : n >= 1e3 ? Math.round(n / 1e3) + 'k' : String(n); },
  cell(t) { const v = this.val(t); return v == null ? '–' : this.mode === 'now' ? '#' + -v : this.short(v); },
  menu(th) {
    AutomixUI.pop(th, 'Ordina per fama', [['all', 'I più famosi di sempre'], ['now', 'Famosi adesso (classifica della settimana)']], lib.sort.k === 'fame' ? this.mode : null, (v) => this.sort(v));
  },
  async sort(mode) {
    if (!await this.consent()) return;
    this.mode = mode; try { localStorage.mmFame = mode; } catch (e) { }
    lib.sort = { k: 'fame', dir: -1 }; lib.order = 'pl'; updateLibHeader(); renderLibrary();
    await this.update();
  },
  consent() {
    if (localStorage.mmFameOk) return Promise.resolve(true);
    return new Promise(res => {
      const ov = Scopri.overlay(`<h2>Quanto sono famosi i tuoi brani</h2><div>Per saperlo MixMafia cerca titolo e artista su ListenBrainz, un archivio musicale aperto. Parte solo questo: niente file audio, niente nome o account.</div>
        <div class="sc-btns"><button data-sc="no">Annulla</button><button data-sc="ok" class="primary">Va bene</button></div>`, () => res(false));
      ov.querySelector('[data-sc=no]').onclick = () => ov.close();
      ov.querySelector('[data-sc=ok]').onclick = () => { try { localStorage.mmFameOk = '1'; } catch (e) { } res(true); ov.close(); };
    });
  },
  redraw() { if (lib.sort.k === 'fame') renderLibrary(true); else lib.tracks.forEach(renderRow); },
  async update() {
    if (this.busy) return; this.busy = true;
    try {
      if (this.mode === 'now') await this.loadChart(); else await this.loadAll();
    } catch (e) { console.warn(e); toast('ListenBrainz non risponde: la fama dei brani per ora non si aggiorna. Riprova più tardi', 5000); }
    this.busy = false; this.redraw(); Smart.soon();
  },
  async loadChart() {
    if (this.chart && Date.now() - this.chart.at < 864e5) return;
    let rows = [];
    for (const range of ['week', 'month']) { const j = await LB.get(this.url(range)); rows = (j && j.payload.recordings) || []; if (rows.length) break; }
    if (!rows.length) throw new Error('classifica vuota');
    this.chart = { at: Date.now(), rows: rows.map(r => [r.artist_name, r.track_name]) }; this._idx = null; await this.save();
  },
  url(range) { return LB.API + 'stats/sitewide/recordings?count=1000&range=' + range; },
  // un brano ha spesso più schede (singolo, album, radio edit): si sommano quelle con lo stesso titolo e artista
  async lookup(t) {
    const loose = Match.loose(t), w = loose ? Match.fileWords(t) : null, title = Match.title(t.title), q = loose ? [...w].join(' ') : (Match.artists(t.artist)[0] || '') + ' ' + title;
    const rows = await LB.get(LB.LABS + 'recording-search/json?query=' + encodeURIComponent(q)) || [];
    return rows.filter(r => {
      const rt = Match.title(r.recording_name); if (!rt) return false;
      if (!loose) return rt === title && Match.sameArtist(r.artist_credit_name, t.artist);
      const all = new Set([...rt.split(' '), ...Match.artists(r.artist_credit_name).join(' ').split(' ')]); return all.size === w.size && [...all].every(x => w.has(x));
    }).map(r => r.recording_mbid);
  },
  async loadAll() {
    const now = Date.now(), todo = new Map();
    for (const t of lib.tracks) { const id = this.id(t), v = this.data.get(id); if (!v || now - v.at > this.KEEP_MS) todo.set(id, t); }
    const list = [...todo], tot = list.length; if (!tot) return;
    let done = 0, bad = 0, last = null; toast(`Cerco la fama di ${tot} brani…`);
    const work = async () => {
      while (list.length && bad < 4) {
        const part = list.splice(0, 5), ids = [];
        for (const [id, t] of part) { try { ids.push([id, await this.lookup(t)]); bad = 0; } catch (e) { bad++; last = e; if (bad >= 4) break; } }
        const all = [...new Set(ids.flatMap(x => x[1]))], n = new Map();
        try { if (all.length) for (const r of await LB.get(LB.API + 'popularity/recording', { recording_mbids: all })) n.set(r.recording_mbid, r.total_listen_count || 0); } catch (e) { bad++; last = e; continue; }
        for (const [id, m] of ids) this.data.set(id, { at: Date.now(), n: [...new Set(m)].reduce((s, x) => s + (n.get(x) || 0), 0) });
        done += part.length; if (done % 20 < 5) this.redraw();
        if (done < tot) toast(`Fama: ${done} di ${tot} brani`);
      }
    };
    await work(); await this.save();
    if (bad >= 4) throw last; toast('Fama dei brani aggiornata');
  }
};

// ---------- novità del venerdì ----------
const Fridays = {
  get GENRES() { return KitCore.GENRES; }, TOP: 30,
  picked: new Set(), kit: null, busy: false, err: '',
  friday(now) { return KitCore.friday(now); },
  nice(s) { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d).toLocaleDateString('it-IT', { day: 'numeric', month: 'long' }); },
  stale() { return !this.kit || this.kit.friday !== this.friday() || Date.now() - this.kit.at > 12 * 36e5; }, // l'archivio si completa nei giorni dopo l'uscita
  async refresh(force) {
    if (this.busy || (!force && !this.stale())) return; this.busy = true; this.err = ''; this.render();
    try {
      const fri = this.friday(); let kit = null;
      if (KIT_API) try { const r = await fetch(KIT_API + '?friday=' + fri, { signal: AbortSignal.timeout(20000) }), j = r.ok && await r.json(); if (j && j.friday === fri && Array.isArray(j.items)) kit = j; } catch (e) { console.warn('Kit dal server non disponibile', String(e)); }
      if (!kit) kit = await KitCore.build((path, body) => LB.get(LB.API + path, body), fri, Date.now());
      const fresh = !this.kit || this.kit.friday !== fri; this.kit = { friday: fri, at: Date.now(), items: kit.items }; await DB.put('meta', '__fridays', this.kit);
      if (fresh && localStorage.mmFriSeen !== fri && !this.visible()) toast(`Novità di venerdì ${this.nice(fri)}: il tuo kit è pronto`, 5000);
    } catch (e) { console.warn(e); this.err = 'ListenBrainz non risponde: riprova più tardi. Se hai scelto i generi ci riprovo da solo ogni ora.'; }
    this.busy = false; this.render();
  },
  shown() { return this.kit ? this.kit.items.filter(i => !this.picked.size || i.g.some(g => this.picked.has(g))).slice(0, this.TOP) : []; },
  visible() { return this.body && !this.body.hidden; },
  playlist() {
    const songs = this.shown().filter(i => i.type === 'Single'); if (!songs.length) { toast('In questo kit non ci sono singoli'); return; }
    const g = this.GENRES.filter(x => this.picked.has(x[0])).map(x => x[1]).join(', ');
    const r = Wanted.put(`Venerdì ${this.nice(this.kit.friday)}${g ? ' · ' + g : ''}`, songs, 'novita');
    Playlists.save(); Playlists.renderSide(); setLibView('pl:' + r.p.id);
    toast(`Playlist creata: ${r.found} di ${songs.length} singoli già in libreria. Gli altri entrano quando aggiungi i file`, 6000);
  },
  render() {
    if (!this.body) return;
    const seen = this.kit && localStorage.mmFriSeen === this.kit.friday; if (this.visible() && this.kit && !seen) try { localStorage.mmFriSeen = this.kit.friday; } catch (e) { }
    this.btn.querySelector('.rq-badge').hidden = !this.kit || !this.picked.size || seen || this.visible();
    const list = this.shown(), find = Match.index(lib.tracks);
    this.body.innerHTML = `<div class="rq-intro"><b>Novità del venerdì</b><div class="hint">${this.kit ? `Uscite della settimana fino a venerdì ${this.nice(this.kit.friday)}, dagli artisti più ascoltati. ` : ''}Scegli i tuoi generi: ogni venerdì il kit si rinnova da solo.</div></div>
      <div class="sc-gen">${this.GENRES.map(g => `<button data-g="${g[0]}" class="${this.picked.has(g[0]) ? 'on' : ''}" aria-pressed="${this.picked.has(g[0])}">${escapeHtml(g[1])}</button>`).join('')}</div>
      <div class="sc-btns"><button data-fr="pl" class="primary" ${list.length ? '' : 'disabled'}>Crea playlist</button><button data-fr="up" ${this.busy ? 'disabled' : ''}>${this.busy ? 'Aggiorno…' : 'Aggiorna'}</button></div>
      ${this.err ? `<div class="hint warn">${this.err}</div>` : ''}${!list.length && !this.busy && this.kit ? '<div class="hint">Nessuna uscita per questi generi, per ora.</div>' : ''}
      <div class="sc-list">${list.map(i => `<div class="sug"><div class="t"><b title="${escapeHtml(i.title)}">${escapeHtml(i.title)}</b><span class="mdata">${escapeHtml(i.artist)}${i.type && i.type !== 'Single' ? ' · ' + escapeHtml(i.type) : ''}</span></div>${find(i.artist, i.title) ? '<span class="sc-have">In libreria</span>' : Scopri.links(i.artist, i.title)}</div>`).join('')}</div>`;
  },
  setup() {
    const tabs = $('.sidepanel .tabs'); if (!tabs) return;
    try { this.picked = new Set(JSON.parse(localStorage.mmFriGenres || '[]')); } catch (e) { }
    this.btn = document.createElement('button'); this.btn.dataset.tab = 'novita'; this.btn.title = 'Novità del venerdì';
    this.btn.innerHTML = AutomixUI.svg('M12 3l2.6 5.6 6 .7-4.5 4.1 1.2 6L12 16.4 6.7 19.4l1.2-6L3.4 9.3l6-.7z') + '<span class="tl">Novità</span><span class="rq-badge" hidden>1</span>';
    tabs.insertBefore(this.btn, tabs.querySelector('[data-tab="info"]'));
    this.body = document.createElement('div'); this.body.className = 'tabbody'; this.body.id = 'tab-novita'; this.body.hidden = true; $('#tab-mashup').after(this.body);
    this.btn.onclick = () => { showTab('novita'); this.render(); this.refresh(); };
    this.body.addEventListener('click', (e) => {
      const g = e.target.closest('[data-g]'), b = e.target.closest('[data-fr]');
      if (g) { const k = g.dataset.g; this.picked.has(k) ? this.picked.delete(k) : this.picked.add(k); try { localStorage.mmFriGenres = JSON.stringify([...this.picked]); } catch (x) { } this.render(); }
      else if (b) b.dataset.fr === 'pl' ? this.playlist() : this.refresh(true);
    });
  },
  // da solo: all'apertura e poi ogni ora, solo per chi ha scelto i generi
  async start() {
    this.setup(); this.kit = await DB.get('meta', '__fridays') || null; this.render();
    const go = () => { if (this.picked.size) this.refresh(); }; setTimeout(go, 8000); setInterval(go, 36e5);
  }
};

const Scopri = {
  links(artist, title) {
    const q = encodeURIComponent(`${artist} ${title}`), a = (u, n, tip) => `<a href="${u}${q}" target="_blank" rel="noopener noreferrer" title="${tip}">${n}</a>`;
    return `<span class="sc-links">${a('https://www.youtube.com/results?search_query=', 'Ascolta', 'Cerca su YouTube')}${a('https://www.beatport.com/search?q=', 'Beatport', 'Compra il file su Beatport')}${a('https://bandcamp.com/search?q=', 'Bandcamp', 'Compra il file su Bandcamp')}</span>`;
  },
  overlay(html, onClose) {
    const ov = document.createElement('div'); ov.className = 'overlay sc-ov'; ov.innerHTML = `<div class="box" role="dialog" aria-modal="true"><button class="xclose box-x" aria-label="Chiudi" title="Chiudi">${AutomixUI.svg('M7 7l10 10M17 7L7 17')}</button>${html}</div>`;
    const esc = (e) => { if (e.key === 'Escape') { e.stopPropagation(); ov.close(); } };
    ov.close = () => { ov.remove(); document.removeEventListener('keydown', esc, true); if (onClose) onClose(); };
    ov.onclick = (e) => { if (e.target === ov || e.target.closest('.box-x')) ov.close(); };
    document.addEventListener('keydown', esc, true); document.body.appendChild(ov); return ov;
  },
  init() {
    $('#plBar').addEventListener('click', (e) => { if (e.target.closest('[data-want]')) { const p = Playlists.atView(lib.view); if (p) Wanted.show(p); } });
    Fame.load(); Fridays.start();
    if (window.__dj) Object.assign(window.__dj, { Match, Wanted, SpotifyImport, Fame, Fridays });
  }
};
queueMicrotask(() => Scopri.init());
