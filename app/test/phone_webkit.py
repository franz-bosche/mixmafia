#!/usr/bin/env python3
"""MixMafia dal telefono sul motore di Safari (WebKitGTK): python3 test/phone_webkit.py /tmp/sim [cartella schermate]
Prima: node build.js e apt install webkit2gtk-driver xvfb gstreamer1.0-plugins-good gstreamer1.0-libav. Non è un iPhone vero:
prova pagina, analisi, audio e menu, non il tocco, la memoria o le uscite di iOS."""
import base64, functools, glob, http.server, json, os, subprocess, sys, threading, time, urllib.request
HERE = os.path.dirname(os.path.abspath(__file__)); SIM = sys.argv[1] if len(sys.argv) > 1 else '/tmp/sim'; OUT = sys.argv[2] if len(sys.argv) > 2 else ''
PORT, D = 4455, ':77'; bad = []
class Quiet(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass
srv = http.server.ThreadingHTTPServer(('127.0.0.1', 0), functools.partial(Quiet, directory=HERE + '/../dist')); threading.Thread(target=srv.serve_forever, daemon=True).start()
procs = [subprocess.Popen(['Xvfb', D, '-screen', '0', '1400x900x24'], stderr=subprocess.DEVNULL)]; time.sleep(1)
procs.append(subprocess.Popen(['WebKitWebDriver', f'--port={PORT}'], env={**os.environ, 'DISPLAY': D}, stderr=subprocess.DEVNULL)); time.sleep(1)
net = urllib.request.build_opener(urllib.request.ProxyHandler({}))
def call(m, u, b=None):
    r = urllib.request.Request(f'http://127.0.0.1:{PORT}{u}', method=m, data=None if b is None else json.dumps(b).encode(), headers={'Content-Type': 'application/json'})
    try: return json.load(net.open(r, timeout=120))['value']
    except urllib.error.HTTPError as e: raise RuntimeError(u + ' ' + e.read().decode()[:300])
def ok(c, m): print('ok ' if c else 'NO ', m); c or bad.append(m)
try:
    box = glob.glob('/usr/lib/*/webkit2gtk-4.1/MiniBrowser')[0]
    s = call('POST', '/session', {'capabilities': {'alwaysMatch': {'webkitgtk:browserOptions': {'binary': box, 'args': ['--automation']}}}}); S = '/session/' + s['sessionId']
    js = lambda x: call('POST', S + '/execute/sync', {'script': x, 'args': []})
    el = lambda q: list(call('POST', S + '/element', {'using': 'css selector', 'value': q}).values())[0]
    click = lambda q: call('POST', f'{S}/element/{el(q)}/click', {})
    def shot(n): OUT and open(f'{OUT}/{n}.png', 'wb').write(base64.b64decode(call('GET', S + '/screenshot')))
    def go(k): click('#phMenu'); time.sleep(.5); click(f'#phNav [data-v={k}]'); time.sleep(.6)
    call('POST', S + '/window/rect', {'width': 750, 'height': 380}); call('POST', S + '/url', {'url': f'http://127.0.0.1:{srv.server_port}/index.html?telefono'}); time.sleep(3)
    js('window.__e=[];addEventListener("error",e=>__e.push(e.message));addEventListener("unhandledrejection",e=>__e.push(String(e.reason)))'); click('.ph-start .primary'); time.sleep(.6)
    js("const f=document.querySelector('#fileInput');f.hidden=false;f.style.cssText='position:fixed;z-index:999;top:0;left:0;display:block'")
    call('POST', f'{S}/element/{el("#fileInput")}/value', {'text': '\n'.join(sorted(glob.glob(SIM + '/*.wav'))[:4])}); js("const f=document.querySelector('#fileInput');f.style.cssText='';f.hidden=true")
    for _ in range(90):
        n = js('return __dj.lib.tracks.filter(t=>t.a).length')
        if n == 4: break
        time.sleep(1)
    ok(n == 4, 'quattro brani analizzati'); go('lib'); click('#libBody tr.trk:nth-child(1) [data-act=A]'); click('#libBody tr.trk:nth-child(2) [data-act=B]'); time.sleep(3); shot('libreria')
    go('mix'); click('#deckA .play'); click('#deckB .play'); time.sleep(3); shot('suona')
    r = js('const d=__dj.decks;return [d.A.playing&&d.B.playing,Math.min(d.A.pos,d.B.pos),__dj.outBus.context.state]'); ok(r[0] and r[1] > 1 and r[2] == 'running', f'suonano tutti e due {r}')
    c = js('const r=document.querySelector(".mixer").getBoundingClientRect();return r.left+r.width/2-innerWidth/2'); ok(abs(c) <= 1, 'mixer al centro')
    for k, q in [('hp', '#hpBar .hp-box'), ('auto', '#amToggle'), ('fx', '#fxGrid'), ('mashup', '#mashList'), ('requests', '#tab-requests'), ('connect', '#tab-connect'), ('backup', '#settings'), ('acc', '#settings'), ('help', '#settings'), ('set', '#settings'), ('hist', '#history')]:
        go(k); shot(k); ok(js(f'const e=document.querySelector("{q}"),r=e&&e.getBoundingClientRect();return !!r&&r.width>50&&r.height>20'), 'menu: ' + k)
        js("for(const o of document.querySelectorAll('.overlay:not([hidden])'))o.querySelector('.xclose').click()")
    go('auto'); click('#amToggle'); time.sleep(2); ok(js('return __dj.Automix.on'), 'Automix parte'); e = js('return __e'); ok(not e, f'nessun errore {e}'); call('DELETE', S)
finally:
    for p in procs[::-1]: p.terminate()
sys.exit(1 if bad else 0)
