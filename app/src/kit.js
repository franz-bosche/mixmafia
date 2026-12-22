// ======================= Kit del venerdì: come si prepara =======================
const KIT_API = /*__MM_KIT_API__*/'';
// >>> nucleo del kit: identico in app/src/kit.js e site/supabase/functions/fridays/handler.ts (lo controlla app/test/kit.mjs)
const KitCore = {
  GENRES: [['house', 'House', /\bhouse\b/], ['techno', 'Techno', /techno/], ['dance', 'Dance / EDM', /\bedm\b|\bdance\b|dance-pop|electro\b|electro house|big room|eurodance|trance|future bass|hardstyle/], ['bass', 'Drum & bass / Dubstep', /drum and bass|drum & bass|\bdnb\b|jungle|dubstep/], ['hiphop', 'Hip hop / Trap', /hip.?hop|\brap\b|\btrap\b(?! edm)|drill/], ['latin', 'Reggaeton / Latin', /reggaeton|latin|dembow|bachata|salsa|cumbia|urbano/], ['afro', 'Afro', /\bafro|amapiano/], ['pop', 'Pop', /\bpop\b/], ['rnb', 'R&B / Funk / Disco', /r&b|\brnb\b|soul|funk|disco/], ['rock', 'Rock', /rock|metal|punk/], ['ita', 'Italiana', /^italy$|italian|italo/]],
  SKIP: /live|compilation|broadcast|audiobook|dj-mix|interview|spokenword|audio drama|demo|mixtape/i, VARIOUS: '89ad4ac3-39f7-470e-963a-56509c546377',
  iso(d) { return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; },
  plus(s, n) { return new Date(Date.parse(s + 'T00:00:00Z') + n * 864e5).toISOString().slice(0, 10); },
  friday(now = new Date()) { return this.iso(new Date(now.getFullYear(), now.getMonth(), now.getDate() - (now.getDay() + 2) % 7)); },
  // get(percorso, corpo) chiama ListenBrainz. Uscite da sabato a venerdì, ordinate per ascoltatori dell'artista
  async build(get, fri, now) {
    const from = this.plus(fri, -6), days = Math.min(90, Math.max(1, Math.ceil((now - Date.parse(from + 'T00:00:00Z')) / 864e5) + 1));
    const all = (await get(`explore/fresh-releases/?days=${days}&past=true&future=false&sort=release_date`)).payload.releases, seen = new Set();
    const rel = all.filter((r) => r.release_date >= from && r.release_date <= fri && !this.SKIP.test(r.release_group_secondary_type || '') && !/broadcast|other/i.test(r.release_group_primary_type || '') && !seen.has(r.release_group_mbid) && seen.add(r.release_group_mbid));
    const ids = [...new Set(rel.flatMap((r) => r.artist_mbids))].filter((x) => x !== this.VARIOUS), pop = new Map(), info = new Map();
    for (let i = 0; i < ids.length; i += 900) for (const a of (await get('popularity/artist', { artist_mbids: ids.slice(i, i + 900) })) || []) pop.set(a.artist_mbid, a.total_user_count || 0);
    const score = (r) => Math.max(0, ...r.artist_mbids.map((m) => pop.get(m) || 0));
    const top = rel.map((r) => [score(r), r]).filter((x) => x[0] > 0).sort((a, b) => b[0] - a[0]).slice(0, 300), need = [...new Set(top.flatMap((x) => x[1].artist_mbids))].filter((x) => x !== this.VARIOUS);
    for (let i = 0; i < need.length; i += 50) for (const a of (await get(`metadata/artist/?inc=tag&artist_mbids=${need.slice(i, i + 50).join(',')}`)) || [])
      info.set(a.artist_mbid, { tags: ((a.tag && a.tag.artist) || []).sort((x, y) => y.count - x.count).slice(0, 5).map((t) => t.tag), area: a.area || '' });
    const items = top.map(([n, r]) => {
      const own = r.release_tags || [], who = r.artist_mbids.map((m) => info.get(m)).filter(Boolean), tags = [...(own.length ? own : who.flatMap((w) => w.tags)), ...who.map((w) => w.area)].map((x) => String(x).toLowerCase());
      return { n, artist: r.artist_credit_name, title: r.release_name, type: r.release_group_primary_type || '', date: r.release_date, g: this.GENRES.filter((g) => tags.some((t) => g[2].test(t))).map((g) => g[0]) };
    });
    return { friday: fri, items };
  }
};
// <<< nucleo del kit
