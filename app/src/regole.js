// ======================= Playlist intelligenti: si riempiono da sole con delle regole =======================
// p.smart = regole; i brani si calcolano ogni volta (Playlists.keysOf). Un brano ancora da analizzare non entra finché manca il dato richiesto.
const ID3_GENRES = { 0: 'Blues', 2: 'Country', 3: 'Dance', 4: 'Disco', 5: 'Funk', 7: 'Hip-Hop', 8: 'Jazz', 9: 'Metal', 13: 'Pop', 14: 'R&B', 15: 'Rap', 16: 'Reggae', 17: 'Rock', 18: 'Techno', 20: 'Alternative', 21: 'Ska', 26: 'Ambient', 27: 'Trip-Hop', 30: 'Fusion', 31: 'Trance', 32: 'Classical', 34: 'Acid', 35: 'House', 42: 'Soul', 43: 'Punk', 52: 'Electronic', 54: 'Eurodance', 62: 'Pop/Funk', 63: 'Jungle', 68: 'Rave', 86: 'Latin', 98: 'Easy Listening', 112: 'Club', 113: 'Tango', 114: 'Samba', 124: 'Euro-House', 125: 'Dance Hall', 126: 'Goa', 127: 'Drum & Bass', 128: 'Club-House', 129: 'Hardcore' };
function cleanGenre(s) { return String(s || '').split(' / ').map(x => x.replace(/^\((\d+)\)$|^(\d+)$/, (m, a, b) => ID3_GENRES[a || b] || '').replace(/^\(\d+\)\s*/, '')).filter(Boolean).join(' / '); }
const Smart = {
  SORTS: [['added', 'Aggiunti di recente'], ['fame', 'Più famosi'], ['bpm', 'BPM crescente'], ['energy', 'Più energia'], ['title', 'Titolo']],
  NUM: ['bpm0', 'bpm1', 'en0', 'en1', 'fame', 'days', 'added', 'max'],
  lastPlayed() { const m = new Map(); for (const s of SetHistory.data) for (const i of s.items || []) if (!(m.get(i.key) > i.at)) m.set(i.key, i.at); return m; },
  words(s) { return String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9&]+/g, ' ').trim(); },
  tracks(r) {
    const now = Date.now(), day = 864e5, played = r.days ? this.lastPlayed() : null, gen = String(r.genre || '').split(',').map(x => this.words(x)).filter(Boolean), key = String(r.key || '').toUpperCase().match(/\b(1[0-2]|[1-9])[AB]\b/g);
    const out = lib.tracks.filter(t => {
      if (gen.length) { const g = this.words(t.genre); if (!g || !gen.some(x => g.includes(x))) return false; }
      if (r.bpm0 != null || r.bpm1 != null) { if (!t.a) return false; const b = trackBpm(t); if ((r.bpm0 != null && b < r.bpm0 - 0.05) || (r.bpm1 != null && b > r.bpm1 + 0.05)) return false; }
      if (r.en0 != null || r.en1 != null) { if (!t.a || (r.en0 != null && t.a.energy < r.en0) || (r.en1 != null && t.a.energy > r.en1)) return false; }
      if (key) { if (!t.a || !key.includes(t.a.key.camelotNum + t.a.key.camelotLetter)) return false; }
      if (r.fame && !(Fame.all(t) >= r.fame)) return false;
      if (r.chart && !Fame.rank(t)) return false;
      if (played && now - (played.get(t.key) || 0) < r.days * day) return false;
      if (r.added && now - (t.added || 0) > r.added * day) return false;
      return true;
    });
    const s = r.sort || 'added', v = (t) => s === 'fame' ? Fame.all(t) || 0 : s === 'energy' ? (t.a ? t.a.energy : 0) : t.added || 0;
    if (s === 'title') out.sort((a, b) => AZ.compare(a.title, b.title)); else if (s === 'bpm') out.sort((a, b) => (trackBpm(a) || 999) - (trackBpm(b) || 999)); else out.sort((a, b) => v(b) - v(a));
    return r.max ? out.slice(0, r.max) : out;
  },
  keys(p) { return this.tracks(p.smart).map(t => t.key); },
  read(f) {
    const r = { genre: f.genre.value.trim(), key: f.key.value.trim(), chart: f.chart.checked, sort: f.sort.value };
    for (const k of this.NUM) { const x = parseFloat(String(f[k].value).replace(',', '.')); r[k] = isFinite(x) && x >= 0 ? x : null; }
    if (r.fame) r.fame *= 1000; for (const [a, b] of [['bpm0', 'bpm1'], ['en0', 'en1']]) if (r[a] != null && r[b] != null && r[a] > r[b]) [r[a], r[b]] = [r[b], r[a]];
    return r;
  },
  edit(p) {
    const r = p ? p.smart : { sort: 'added' }, val = (k, m = 1) => r[k] == null ? '' : r[k] / m, num = (k, ph, m) => `<input name="${k}" inputmode="decimal" value="${val(k, m)}" placeholder="${ph}" aria-label="${ph}">`, row = (l, c) => `<div class="rg-r"><span>${l}</span><div>${c}</div></div>`;
    const gens = [...new Set(lib.tracks.map(t => t.genre).filter(Boolean))].sort(AZ.compare).slice(0, 60);
    const ov = Scopri.overlay(`<h2>${p ? 'Regole della playlist' : 'Nuova playlist intelligente'}</h2><div class="hint">Lascia vuoto quello che non ti interessa. La playlist si aggiorna da sola.</div><form class="rg">
      ${row('Nome', `<input name="nm" maxlength="60" value="${escapeHtml(p ? p.name : '')}" placeholder="Es. Riscaldamento house">`)}
      ${row('Genere', `<input name="genre" list="rgG" value="${escapeHtml(r.genre || '')}" placeholder="house, techno"><datalist id="rgG">${gens.map(g => `<option value="${escapeHtml(g)}">`).join('')}</datalist>`)}
      ${row('BPM', num('bpm0', 'da') + num('bpm1', 'a'))}${row('Energia (1-10)', num('en0', 'da') + num('en1', 'a'))}
      ${row('Tonalità', `<input name="key" value="${escapeHtml(r.key || '')}" placeholder="8A, 9A, 8B">`)}
      ${row('Fama', num('fame', 'almeno, in migliaia', 1000) + `<label class="rg-c"><input type="checkbox" name="chart" ${r.chart ? 'checked' : ''}> in classifica adesso</label>`)}
      ${row('Non suonati da', num('days', 'giorni'))}${row('Aggiunti negli ultimi', num('added', 'giorni'))}
      ${row('Ordine', `<select name="sort">${this.SORTS.map(([v, l]) => `<option value="${v}" ${v === (r.sort || 'added') ? 'selected' : ''}>${l}</option>`).join('')}</select>` + num('max', 'massimo brani'))}
      <div class="sc-btns"><span class="hint rg-n" role="status"></span><button class="primary">${p ? 'Salva' : 'Crea'}</button></div></form>`);
    const f = ov.querySelector('form'), el = f.elements, show = () => { const x = this.read(el), n = this.tracks(x).length, w = (x.fame || x.chart) && !(x.chart ? Fame.chart : Fame.data.size); ov.querySelector('.rg-n').textContent = w ? 'Prima ordina la libreria per Fama, così i dati ci sono' : n + (n === 1 ? ' brano' : ' brani'); };
    f.addEventListener('keydown', (e) => e.key !== 'Escape' && e.stopPropagation()); f.addEventListener('input', show); show(); el.nm.focus();
    f.onsubmit = (e) => {
      e.preventDefault(); const x = this.read(el), name = el.nm.value.trim() || 'Playlist intelligente'; let q = p;
      if (q) { q.smart = x; q.name = name; } else { q = { id: Playlists.seq++, name, keys: [], src: '', parent: Playlists.place(), smart: x }; q.ord = q.id; Playlists.list.push(q); }
      Playlists.save(); Playlists.reveal(q); Playlists.renderSide(); ov.close(); setLibView('pl:' + q.id);
    };
  },
  // arrivano analisi, tag o ascolti nuovi: la vista aperta si aggiorna, senza ridisegnare per ogni singolo brano
  soon() { clearTimeout(this._t); this._t = setTimeout(() => { if (!Playlists.list.some(p => p.smart)) return; Playlists.renderSide(); const p = Playlists.atView(lib.view); if (p && (p.smart || p.folder)) { updateLibHeader(); renderLibrary(true); } }, 1200); },
  init() {
    const b = document.createElement('button'); b.className = 'ib'; b.id = 'plSmart'; b.title = 'Nuova playlist intelligente: si riempie da sola'; b.setAttribute('aria-label', b.title); b.innerHTML = AutomixUI.svg('M12 3l1.9 5.1L19 10l-5.1 1.9L12 17l-1.9-5.1L5 10l5.1-1.9zM18.5 16v4M16.5 18h4'); b.onclick = () => this.edit(); $('#plNew').after(b);
    $('#plBar').addEventListener('click', (e) => { if (e.target.closest('[data-rules]')) { const p = Playlists.atView(lib.view); if (p && p.smart) this.edit(p); } });
    const an = Playlists.analyzed, lg = SetHistory.log; Playlists.analyzed = function (t) { an.call(this, t); Smart.soon(); }; SetHistory.log = function (...a) { lg.apply(this, a); Smart.soon(); };
    if (window.__dj) window.__dj.Smart = Smart;
  }
};
queueMicrotask(() => Smart.init());
