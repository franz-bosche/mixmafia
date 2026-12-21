// Home: asterischi del logo sparsi per tutta la pagina, ognuno con il suo movimento lento.
(() => {
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  let seed = 11;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const NS = 'http://www.w3.org/2000/svg';
  const layer = document.createElement('div');
  layer.className = 'ast-layer'; layer.setAttribute('aria-hidden', 'true');
  // zone da lasciare sempre libere: loghi, scritte, link e pulsanti (più il margine del movimento)
  const KEEP = 'header, footer, h1, h2, h3, a, .btn, button, .price, .ast.big';
  const KEEP_WIDE = ', p, li'; // su schermi larghi anche i testi, sul telefono non c'è spazio ai lati
  const place = () => {
    layer.textContent = '';
    const H = document.documentElement.scrollHeight, W = document.documentElement.clientWidth;
    const sy = scrollY, pad = 44;
    const busy = [...document.querySelectorAll(KEEP + (innerWidth >= 700 ? KEEP_WIDE : ''))].map((el) => el.getBoundingClientRect())
      .filter((r) => r.width && r.height)
      .map((r) => ({ l: r.left - pad, t: r.top + sy - pad, r: r.right + pad, b: r.bottom + sy + pad }));
    const header = document.querySelector('header'), footer = document.querySelector('footer');
    const top = header ? header.getBoundingClientRect().bottom + sy + 30 : 100;
    const bottom = footer ? footer.getBoundingClientRect().top + sy - 50 : H;
    const free = (x, y, sz) => !busy.some((z) => x + sz > z.l && x < z.r && y + sz > z.t && y < z.b);
    const n = Math.round(Math.min(64, Math.max(22, H / (W < 600 ? 150 : 100))));
    for (let i = 0; i < n; i++) {
      const big = rnd() < 0.12, size = big ? 56 + rnd() * 44 : 14 + rnd() * 30;
      const red = rnd() < 0.2;
      // cerca un punto libero nella sua fascia di pagina; se non lo trova, salta quell'asterisco
      let x, y, ok = false;
      for (let k = 0; k < 30 && !ok; k++) {
        const side = rnd();
        x = (side < 0.4 ? rnd() * 0.18 : side < 0.8 ? 0.82 + rnd() * 0.16 : 0.18 + rnd() * 0.64) * W - size / 2;
        y = top + ((i + rnd()) / n) * (bottom - top - size);
        ok = x > 0 && x + size < W && free(x, y, size);
      }
      if (!ok) continue;
      const svg = document.createElementNS(NS, 'svg');
      svg.setAttribute('viewBox', '-50 -50 100 100');
      const use = document.createElementNS(NS, 'use'); use.setAttribute('href', '#mmA'); svg.append(use);
      svg.setAttribute('class', 'fl' + (red ? ' red' : ''));
      svg.style.cssText = `left:${x.toFixed(0)}px;top:${y.toFixed(0)}px;width:${size.toFixed(0)}px;opacity:${(red ? 0.5 : 0.18 + rnd() * 0.4).toFixed(2)};` +
        `--r0:${Math.round(rnd() * 360)}deg;--dx:${Math.round((rnd() - 0.5) * 50)}px;--dy:${Math.round((rnd() - 0.5) * 60)}px;` +
        `animation-duration:${(14 + rnd() * 22).toFixed(1)}s,${(18 + rnd() * 30).toFixed(1)}s;animation-delay:-${(rnd() * 20).toFixed(1)}s,-${(rnd() * 20).toFixed(1)}s;` +
        `animation-direction:normal,${rnd() < 0.5 ? 'normal' : 'reverse'}`;
      layer.append(svg);
    }
  };
  const start = () => { document.body.prepend(layer); place(); (document.fonts ? document.fonts.ready : Promise.resolve()).then(() => { seed = 11; place(); }); };
  if (document.readyState === 'loading') addEventListener('DOMContentLoaded', start); else start();
  let t; addEventListener('resize', () => { clearTimeout(t); t = setTimeout(() => { seed = 11; place(); }, 300); });
  if (reduce) layer.classList.add('still');
})();
