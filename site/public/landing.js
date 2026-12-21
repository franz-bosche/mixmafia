// Home: forme d'onda finte per i due deck e il conto alla rovescia del drop, a tempo con l'animazione CSS da 8 s.
(() => {
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  let seed = 7;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  document.querySelectorAll('[data-wave]').forEach((w) => {
    const n = innerWidth < 520 ? 48 : 72, drop = w.dataset.wave === 'b' ? 0.45 : 0;
    for (let i = 0; i < n; i++) {
      const x = i / n, body = x > drop ? 0.55 + 0.45 * rnd() : 0.15 + 0.25 * rnd();
      const b = document.createElement('i');
      b.style.height = Math.round(Math.max(2, body * 34 * (i % 4 === 0 ? 1 : 0.7))) + 'px';
      w.append(b);
    }
  });
  const hud = document.querySelector('[data-hud]');
  if (!hud || reduce) return;
  const t0 = performance.now(), labels = (t) => {
    // 0-2.8 s: conto alla rovescia, 2.8-4.8 s: passaggio, 4.8-7.2 s: B in onda, poi si riparte
    if (t < 2.8) return 'drop tra ' + Math.max(1, 8 - Math.floor(t / 0.35)) + ' beat';
    if (t < 4.8) return 'scambio dei bassi';
    if (t < 7.2) return 'B in onda';
    return 'prossimo brano pronto';
  };
  let last = '';
  const tick = (now) => {
    const s = labels(((now - t0) / 1000) % 8);
    if (s !== last) { hud.textContent = s; last = s; }
    requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
})();
