// Home: asterischi del logo sparsi per tutta la pagina, ognuno con il suo movimento lento.
(() => {
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  let seed = 11;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const NS = 'http://www.w3.org/2000/svg';
  const layer = document.createElement('div');
  layer.className = 'ast-layer'; layer.setAttribute('aria-hidden', 'true');
  const place = () => {
    layer.textContent = '';
    const H = document.documentElement.scrollHeight, W = document.documentElement.clientWidth;
    const n = Math.round(Math.min(64, Math.max(22, H / (W < 600 ? 150 : 100))));
    for (let i = 0; i < n; i++) {
      const svg = document.createElementNS(NS, 'svg');
      svg.setAttribute('viewBox', '-50 -50 100 100');
      const use = document.createElementNS(NS, 'use'); use.setAttribute('href', '#mmA'); svg.append(use);
      const big = rnd() < 0.12, size = big ? 56 + rnd() * 44 : 14 + rnd() * 30;
      const red = rnd() < 0.2;
      svg.setAttribute('class', 'fl' + (red ? ' red' : ''));
      // stanno ai lati del testo: più fitti vicino ai bordi
      const side = rnd(), x = side < 0.4 ? rnd() * 18 : side < 0.8 ? 82 + rnd() * 16 : 18 + rnd() * 64;
      svg.style.cssText = `left:${x}%;top:${(i + rnd()) / n * 100}%;width:${size.toFixed(0)}px;opacity:${(red ? 0.5 : 0.18 + rnd() * 0.4).toFixed(2)};` +
        `--r0:${Math.round(rnd() * 360)}deg;--dx:${Math.round((rnd() - 0.5) * 60)}px;--dy:${Math.round((rnd() - 0.5) * 70)}px;` +
        `animation-duration:${(14 + rnd() * 22).toFixed(1)}s,${(18 + rnd() * 30).toFixed(1)}s;animation-delay:-${(rnd() * 20).toFixed(1)}s,-${(rnd() * 20).toFixed(1)}s;` +
        `animation-direction:normal,${rnd() < 0.5 ? 'normal' : 'reverse'}`;
      layer.append(svg);
    }
  };
  const start = () => { document.body.prepend(layer); place(); };
  if (document.readyState === 'loading') addEventListener('DOMContentLoaded', start); else start();
  let t; addEventListener('resize', () => { clearTimeout(t); t = setTimeout(place, 300); });
  if (reduce) layer.classList.add('still');
})();
