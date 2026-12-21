// ======================= Collegamento tra dispositivi (telecomando e B2B) =======================
// Un "canale" è una stanza: il server Supabase Realtime (broadcast + presence) fa solo da punto d'incontro.
// Appena possibile i dispositivi si parlano diretti con WebRTC (stessa rete o hotspot: pochi ms),
// altrimenti i messaggi passano dal server. Funziona sia dentro l'app sia nella pagina del telefono (/t).
// Test: localStorage.mm_rt = 'ws://127.0.0.1:PORT/socket' usa un server finto (app/test/fake_rt.mjs).
(function () {
  const RT_URL = 'wss://tvqrqhqhebqvltjiulwx.supabase.co/realtime/v1/websocket';
  // chiave pubblica "anon" del progetto: è fatta per stare nel client (le stanze sono protette dal nome casuale)
  const ANON = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InR2cXJxaHFoZWJxdmx0aml1bHd4Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTc3ODE5MTgsImV4cCI6MjExMzM1NzkxOH0.lnOayjvFmosCrMHmL1_S9Sz_p-Kso0tvpDEgnDIDILw';
  const ICE = [{ urls: 'stun:stun.l.google.com:19302' }, { urls: 'stun:stun.cloudflare.com:3478' }];
  const now = () => performance.timeOrigin + performance.now();
  const rid = (n = 16) => { const b = new Uint8Array(n); crypto.getRandomValues(b); return Array.from(b, (x) => 'abcdefghijkmnpqrstuvwxyz23456789'[x & 31]).join(''); };

  // ---------- socket condiviso (protocollo Phoenix di Supabase Realtime) ----------
  let ws = null, wsOpen = false, ref = 1, hb = null, retry = 0, retryT = null;
  const chans = new Set();
  function rtUrl() {
    let u = RT_URL; try { u = localStorage.getItem('mm_rt') || RT_URL; } catch (e) { }
    return u + (u.includes('?') ? '&' : '?') + 'apikey=' + ANON + '&vsn=1.0.0';
  }
  function raw(m) { if (ws && wsOpen && ws.readyState === 1) { ws.send(JSON.stringify(m)); return true; } return false; }
  function sock() {
    if (ws) return;
    try { ws = new WebSocket(rtUrl()); } catch (e) { return later(); }
    ws.onopen = () => {
      wsOpen = true; retry = 0;
      clearInterval(hb); hb = setInterval(() => raw({ topic: 'phoenix', event: 'heartbeat', payload: {}, ref: String(ref++) }), 25000);
      for (const c of chans) c._join();
    };
    ws.onmessage = (e) => { let m; try { m = JSON.parse(e.data); } catch (x) { return; } for (const c of chans) if (c.topic === m.topic) c._in(m); };
    ws.onclose = () => { wsOpen = false; ws = null; clearInterval(hb); for (const c of chans) c._down(); if (chans.size) later(); };
    ws.onerror = () => { };
  }
  function later() { clearTimeout(retryT); const ms = Math.min(10000, 700 * Math.pow(1.7, retry++)); retryT = setTimeout(sock, ms); }
  addEventListener('online', () => { if (!ws && chans.size) { retry = 0; sock(); } });

  // ---------- stanza ----------
  // opts: { topic, role: 'host'|'guest'|'phone', meta, onMsg(ev, data, fromId), onPeers(list), onLink(state), p2p }
  function join(opts) {
    const me = opts.id || rid(10);
    const C = {
      topic: 'realtime:' + opts.topic, id: me, joined: false, peers: new Map(), pcs: new Map(), opts,
      state: 'connecting', q: [],
      _join() {
        this.jref = String(ref++);
        raw({ topic: this.topic, event: 'phx_join', join_ref: this.jref, ref: this.jref, access_token: ANON,
          payload: { config: { broadcast: { self: false, ack: false }, presence: { key: me }, private: false }, access_token: ANON } });
      },
      _down() { this.joined = false; this._set(); },
      _in(m) {
        const p = m.payload || {};
        if (m.event === 'phx_reply' && m.ref === this.jref) {
          if (p.status === 'ok') { this.joined = true; this._track(); this._set(); const q = this.q.filter((x) => Date.now() - x.t < 8000); this.q = []; for (const x of q) raw({ topic: this.topic, event: 'broadcast', ref: String(ref++), join_ref: this.jref, payload: { type: 'broadcast', event: 'm', payload: x.e } }); } else { this.err = (p.response && (p.response.reason || p.response.message)) || 'join'; this._set(); }
          return;
        }
        if (m.event === 'presence_state') { this.peers = new Map(); this._pres(p, {}); return; }
        if (m.event === 'presence_diff') { this._pres(p.joins || {}, p.leaves || {}); return; }
        if (m.event === 'broadcast' && p.event === 'm') this._env(p.payload, 'relay');
        if (m.event === 'phx_error' || m.event === 'phx_close') { this.joined = false; this._set(); setTimeout(() => wsOpen && chans.has(this) && this._join(), 1500); }
      },
      _track() { raw({ topic: this.topic, event: 'presence', ref: String(ref++), join_ref: this.jref, payload: { type: 'presence', event: 'track', payload: Object.assign({ id: me, role: opts.role }, this.meta) } }); },
      meta: Object.assign({}, opts.meta || {}),
      setMeta(m) { Object.assign(this.meta, m); if (this.joined) this._track(); },
      _pres(joins, leaves) {
        for (const k of Object.keys(leaves)) if (k !== me) { this.peers.delete(k); this._closePc(k); }
        for (const k of Object.keys(joins)) if (k !== me) { const ms = joins[k].metas || []; const meta = ms[ms.length - 1] || {}; this.peers.set(k, Object.assign({ id: k }, meta)); }
        for (const [k, v] of this.peers) if (opts.p2p !== false && this._offerer(v) && !this.pcs.has(k)) this._pc(k, true);
        opts.onPeers && opts.onPeers(this.list());
        this._set();
      },
      list() { return Array.from(this.peers.values()).map((p) => Object.assign({}, p, { direct: this.direct(p.id) })); },
      // chi chiama: sempre l'ospite verso chi ospita (il telefono verso il PC, il socio verso il master)
      _offerer(peer) { return opts.role !== 'host' && peer.role === 'host'; },
      direct(id) { const x = this.pcs.get(id); return !!(x && x.dc && x.dc.readyState === 'open'); },
      _set() {
        const s = !wsOpen && !Array.from(this.pcs.values()).some((x) => x.dc && x.dc.readyState === 'open') ? 'offline' : !this.joined ? 'connecting' : Array.from(this.pcs.values()).some((x) => x.dc && x.dc.readyState === 'open') ? 'direct' : 'relay';
        if (s !== this.state) { this.state = s; opts.onLink && opts.onLink(s); }
      },
      _env(env, via) {
        if (!env || env.from === me) return;
        if (env.to && env.to !== me) return;
        if (env.ev === '__sig') return this._sig(env.from, env.p);
        if (env.ev === '__ping') return this.send('__pong', { t0: env.p.t0, t1: now() }, env.from);
        if (env.ev === '__pong') return this._pong(env.from, env.p);
        opts.onMsg && opts.onMsg(env.ev, env.p, env.from, via);
      },
      // invio: diretto se c'è il canale WebRTC, altrimenti dal server. to = id del destinatario (vuoto = tutti)
      send(ev, p, to) {
        const env = { ev, p, from: me, to: to || '' }, s = JSON.stringify(env);
        const targets = to ? [to] : Array.from(this.peers.keys()), slow = [];
        for (const k of targets) { const x = this.pcs.get(k); if (x && x.dc && x.dc.readyState === 'open' && s.length < 60000) { try { x.dc.send(s); continue; } catch (e) { } } slow.push(k); }
        // se il server non c'è in questo momento, il messaggio aspetta (max 8 s) e parte appena si ricollega
        const rel = (e) => { if (this.joined && raw({ topic: this.topic, event: 'broadcast', ref: String(ref++), join_ref: this.jref, payload: { type: 'broadcast', event: 'm', payload: e } })) return true; if (e.ev !== '__ping' && e.ev !== '__pong') { this.q.push({ e, t: Date.now() }); if (this.q.length > 60) this.q.shift(); } return false; };
        if (!targets.length) return rel(env);                       // nessuno ancora in stanza: lo lascia passare comunque
        if (slow.length === targets.length) return rel(env);
        for (const k of slow) rel(Object.assign({}, env, { to: k }));   // solo a chi non è diretto, per non arrivare due volte
        return true;
      },
      // ---------- WebRTC ----------
      _pc(k, offer) {
        if (typeof RTCPeerConnection === 'undefined') return null;
        this._closePc(k);
        const pc = new RTCPeerConnection({ iceServers: ICE }), x = { pc, dc: null, rtt: [], off: 0 };
        this.pcs.set(k, x);
        const sig = (p) => this.send('__sig', p, k);
        pc.onicecandidate = (e) => { if (e.candidate) sig({ c: e.candidate.toJSON ? e.candidate.toJSON() : e.candidate }); };
        const bind = (dc) => {
          x.dc = dc;
          dc.onopen = () => { this._set(); opts.onPeers && opts.onPeers(this.list()); };
          dc.onclose = () => { this._set(); opts.onPeers && opts.onPeers(this.list()); };
          dc.onmessage = (e) => { let env; try { env = JSON.parse(e.data); } catch (z) { return; } this._env(env, 'direct'); };
        };
        pc.ondatachannel = (e) => bind(e.channel);
        pc.onconnectionstatechange = () => {
          if (pc.connectionState === 'failed' && this.pcs.get(k) === x) { this._closePc(k); this._set(); if (offer) setTimeout(() => this.peers.has(k) && !this.pcs.has(k) && this._pc(k, true), 4000); }
        };
        if (offer) {
          bind(pc.createDataChannel('mm', { ordered: true }));
          pc.createOffer().then((o) => pc.setLocalDescription(o)).then(() => sig({ sdp: pc.localDescription.toJSON ? pc.localDescription.toJSON() : pc.localDescription })).catch(() => { });
        }
        return x;
      },
      async _sig(from, p) {
        let x = this.pcs.get(from);
        try {
          if (p.sdp) {
            if (p.sdp.type === 'offer') { x = this._pc(from, false); if (!x) return; }
            if (!x) return;
            await x.pc.setRemoteDescription(p.sdp);
            for (const c of x.pend || []) await x.pc.addIceCandidate(c).catch(() => { }); x.pend = null;
            if (p.sdp.type === 'offer') { await x.pc.setLocalDescription(await x.pc.createAnswer()); this.send('__sig', { sdp: x.pc.localDescription.toJSON ? x.pc.localDescription.toJSON() : x.pc.localDescription }, from); }
          } else if (p.c && x) {
            if (!x.pc.remoteDescription) (x.pend = x.pend || []).push(p.c); else await x.pc.addIceCandidate(p.c).catch(() => { });
          }
        } catch (e) { }
      },
      _closePc(k) { const x = this.pcs.get(k); if (!x) return; this.pcs.delete(k); try { x.dc && x.dc.close(); } catch (e) { } try { x.pc.close(); } catch (e) { } },
      // ---------- orologio comune (per andare a tempo tra due PC) ----------
      clk: new Map(),
      ping(k) { this.send('__ping', { t0: now() }, k); },
      _pong(k, p) {
        const t3 = now(), rtt = t3 - p.t0, off = p.t1 - (p.t0 + t3) / 2;
        const c = this.clk.get(k) || { s: [] }; c.s.push({ rtt, off }); if (c.s.length > 60) c.s.shift();
        // il campione col giro più veloce è il più affidabile (errore al massimo metà della sua attesa in più)
        const best = c.s.reduce((a, b) => (b.rtt < a.rtt ? b : a));
        c.rtt = best.rtt; c.off = best.off; c.at = t3;
        this.clk.set(k, c);
      },
      // ora del peer k convertita nel mio orologio
      toLocal(k, t) { const c = this.clk.get(k); return t - (c ? c.off : 0); },
      rtt(k) { const c = this.clk.get(k); return c ? c.rtt : null; },
      close() {
        for (const k of Array.from(this.pcs.keys())) this._closePc(k);
        raw({ topic: this.topic, event: 'phx_leave', ref: String(ref++), join_ref: this.jref, payload: {} });
        chans.delete(this);
        if (!chans.size && ws) { const w = ws; ws = null; wsOpen = false; clearInterval(hb); w.onclose = null; w.onmessage = null; setTimeout(() => { if (w.readyState <= 1) try { w.close(); } catch (e) { } }, 300); }
      },
    };
    chans.add(C);
    if (wsOpen) C._join(); else sock();
    return C;
  }
  window.MMLink = { join, rid, now };
})();
