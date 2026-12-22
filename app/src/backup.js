// ======================= Backup: playlist, cue, griglie, analisi, storico e impostazioni in un file =======================
// Una riga JSON per dato, compressa: anche con migliaia di brani non serve tenere tutto in memoria. I file audio non ci sono.
// Account, licenza e codici delle serate restano fuori: non devono finire in un file che si può passare ad altri.
const Backup = {
  LS: ['mmSettings', 'mmHands', 'mmFxSong', 'mmTree', 'mmQuantize', 'mmBpmRange', 'mmLearn', 'mmCoach', 'mmKeylock', 'mmFame', 'mmFriGenres'],
  SKIP: new Set(['__usbHandle', '__bgimg', '__fridays', '__adopt']), TYPES: { Uint8Array, Int8Array, Uint16Array, Int16Array, Uint32Array, Int32Array, Float32Array, Float64Array },
  pack(v) { return JSON.stringify(v, (k, x) => { if (!ArrayBuffer.isView(x)) return x; const b = new Uint8Array(x.buffer, x.byteOffset, x.byteLength); let s = ''; for (let i = 0; i < b.length; i += 8192) s += String.fromCharCode.apply(null, b.subarray(i, i + 8192)); return { $t: x.constructor.name, b: btoa(s) }; }); },
  unpack(s) { return JSON.parse(s, (k, x) => { if (!x || typeof x !== 'object' || typeof x.$t !== 'string' || typeof x.b !== 'string') return x; const T = Object.hasOwn(this.TYPES, x.$t) && this.TYPES[x.$t]; if (!T) throw new Error('dato sconosciuto'); const r = atob(x.b), b = new Uint8Array(r.length); for (let i = 0; i < r.length; i++) b[i] = r.charCodeAt(i); return new T(b.buffer); }); },
  name() { const d = new Date(), z = (n) => String(n).padStart(2, '0'); return `MixMafia-backup-${d.getFullYear()}-${z(d.getMonth() + 1)}-${z(d.getDate())}.mmbackup`; },
  async make() {
    const z = new CompressionStream('gzip'), w = z.writable.getWriter(), blob = new Response(z.readable).blob(), enc = new TextEncoder(); let n = 0; const line = async (x) => { await w.write(enc.encode(x + '\n')); };
    await line(JSON.stringify({ mixmafia: 'backup', v: 1, at: Date.now() }));
    for (const k of this.LS) { const v = localStorage.getItem(k); if (v != null) { await line(JSON.stringify(['ls', k, v])); n++; } }
    for (const st of ['meta', 'ana']) for (const k of await DB.keys(st) || []) { if (this.SKIP.has(k)) continue; const v = await DB.get(st, k); if (v == null || v instanceof Blob) continue; await line(`["${st}",${JSON.stringify(k)},${this.pack(v)}]`); n++; }
    await line(JSON.stringify(['fine', n])); await w.close(); return blob;
  },
  async save() { toast('Preparo il backup…', 6000); const ok = await saveFile(this.name(), await this.make(), 'Backup salvato'); if (ok) { try { localStorage.mmBackupAt = Date.now(); } catch (e) { } Settings.render(); } return ok; },
  async lines(f, each) {
    const r = f.stream().pipeThrough(new DecompressionStream('gzip')).pipeThrough(new TextDecoderStream()).getReader(); let buf = '', i = 0;
    for (;;) { const { value, done } = await r.read(); if (value) buf += value; let a = 0, e; while ((e = buf.indexOf('\n', a)) >= 0) { await each(buf.slice(a, e), i++); a = e + 1; } buf = buf.slice(a); if (done) break; }
    if (buf.trim()) throw new Error('file tagliato');
  },
  // le impostazioni finiscono nella pagina: si accettano solo valori semplici
  okSettings(v) { try { const o = JSON.parse(v), ok = (x) => x === null || typeof x === 'boolean' || typeof x === 'number' || (typeof x === 'string' && /^[\w#. -]{0,60}$/.test(x)) || (Array.isArray(x) && x.every(ok)); return !!o && typeof o === 'object' && Object.values(o).every(ok); } catch (e) { return false; } },
  async check(f) { // primo giro: si legge tutto senza toccare niente
    let head = null, n = 0, end = null, pl = 0, tr = 0;
    await this.lines(f, (s, i) => {
      if (!i) { head = JSON.parse(s); if (head.mixmafia !== 'backup' || head.v !== 1) throw new Error('non è un backup di MixMafia'); return; }
      const x = this.unpack(s); if (!Array.isArray(x)) throw new Error('riga non valida'); if (x[0] === 'fine') { end = x[1]; return; }
      if (!['ls', 'meta', 'ana'].includes(x[0]) || typeof x[1] !== 'string') throw new Error('riga non valida'); n++;
      if (x[0] === 'ana') tr++; if (x[1] === '__playlists') { if (!x[2] || !Array.isArray(x[2].list) || !x[2].list.every(p => p && Number.isInteger(p.id) && typeof p.name === 'string' && Array.isArray(p.keys))) throw new Error('playlist non valide'); pl = x[2].list.length; }
    });
    if (!head || end !== n) throw new Error('file incompleto'); return { at: head.at, n, pl, tr };
  },
  async pick(f) {
    if (decks.A.playing || decks.B.playing || Rec.on) { toast('Ferma la musica e la registrazione prima di ripristinare'); return; }
    let c; try { c = await this.check(f); } catch (e) { console.warn(e); toast('Questo file non è un backup di MixMafia, o è rovinato', 5000); return; }
    const ov = Scopri.overlay(`<h2>Ripristinare il backup?</h2><div>Backup del ${new Date(c.at).toLocaleDateString('it-IT', { day: 'numeric', month: 'long', year: 'numeric' })}: ${c.pl} playlist, ${c.tr} brani analizzati. Playlist, storico e impostazioni di adesso vengono sostituiti. I brani in libreria restano.</div><div class="hint">Prima salvo da solo un backup di com'è ora, così puoi tornare indietro.</div><div class="sc-btns"><button data-b="no">Annulla</button><button data-b="ok" class="primary">Ripristina</button></div>`);
    ov.querySelector('[data-b=no]').onclick = () => ov.close();
    ov.querySelector('[data-b=ok]').onclick = async (e) => { e.target.disabled = true; try { if (!await saveFile('prima-del-ripristino-' + this.name(), await this.make(), 'Copia di adesso salvata')) { ov.close(); return; } await this.restore(f); location.reload(); } catch (x) { console.warn(x); ov.close(); toast('Ripristino non riuscito: usa la copia appena salvata per tornare come prima', 8000); } };
  },
  async restore(f) {
    const by = {};
    await this.lines(f, async (s, i) => {
      if (!i) return; const [st, k, v] = this.unpack(s);
      if (st === 'ls') { if (this.LS.includes(k) && typeof v === 'string' && (k !== 'mmSettings' || this.okSettings(v))) localStorage.setItem(k, v); return; }
      if (st !== 'meta' && st !== 'ana') return; if (this.SKIP.has(k)) return;
      if (await DB.put(st, k, v) == null) throw new Error('scrittura non riuscita'); if (!k.startsWith('__')) by[k.slice(0, k.lastIndexOf('|'))] = k; // nome|dimensione -> chiave
    });
    const pl = await DB.get('meta', '__playlists'); for (const p of (pl && pl.list) || []) for (const k of p.keys) if (/\|\d+\|\d+$/.test(k)) by[k.slice(0, k.lastIndexOf('|'))] = k;
    await DB.put('meta', '__adopt', by);
  },
  // su un altro computer lo stesso file può avere un'altra data: si riconosce da nome e dimensione e riprende cue, analisi e playlist
  async adopt(t) {
    if (this.map === undefined) this.map = this._load || (this._load = DB.get('meta', '__adopt')); const m = this.map = await this.map; if (!m) return;
    const id = t.name + '|' + t.file.size, old = Object.hasOwn(m, id) && m[id]; if (!old) return; delete m[id];
    if (old !== t.key) {
      for (const st of ['meta', 'ana']) { const v = await DB.get(st, old); if (v != null && await DB.get(st, t.key) == null) await DB.put(st, t.key, v); }
      let ch = false; for (const p of Playlists.list) if (p.keys.includes(old)) { p.keys = [...new Set(p.keys.map(k => k === old ? t.key : k))]; ch = true; }
      let h = false; for (const s of SetHistory.data) for (const i of s.items || []) if (i.key === old) { i.key = t.key; h = true; } if (h) SetHistory.save();
      if (ch) { Playlists.save(); clearTimeout(this._u); this._u = setTimeout(() => { Playlists.renderSide(); updateLibHeader(); if (Playlists.atView(lib.view)) renderLibrary(true); }, 300); }
    }
    clearTimeout(this._s); this._s = setTimeout(() => DB.put('meta', '__adopt', m), 800);
  },
  html() {
    const at = +localStorage.mmBackupAt;
    return `<h3>Backup</h3><div class="st-hint">Playlist, cue, griglie, analisi, storico e impostazioni stanno nella memoria di questa app: se la svuoti, si perdono. Salvali in un file e tienilo al sicuro. I file musicali non sono inclusi.</div>` +
      Settings.row('Salva', '<button class="primary" data-bk="save">Salva un backup</button>', at ? 'Ultimo: ' + new Date(at).toLocaleDateString('it-IT', { day: 'numeric', month: 'long', year: 'numeric' }) : 'Non ne hai ancora fatto uno') +
      Settings.row('Ripristina', '<button data-bk="load">Scegli il file</button><input type="file" id="bkFile" accept=".mmbackup" hidden>', 'Anche su un altro computer: poi aggiungi i brani e ritrovi tutto');
  },
  init() {
    const ov = $('#settings');
    ov.addEventListener('click', (e) => { const b = e.target.closest('[data-bk]'); if (b) b.dataset.bk === 'save' ? this.save().catch(x => { console.warn(x); toast('Backup non riuscito'); }) : $('#bkFile').click(); });
    ov.addEventListener('change', (e) => { if (e.target.id === 'bkFile' && e.target.files[0]) { const f = e.target.files[0]; e.target.value = ''; this.pick(f); } });
    if (window.__dj) window.__dj.Backup = Backup;
  }
};
queueMicrotask(() => Backup.init());
