/* R83 G2 strip C: add .play once the strip is 40% in view (site.js puts .js on <html>). */
(() => {
  const s = document.querySelector('.strip[data-play]');
  if (!s) return;
  if (!('IntersectionObserver' in window)) { s.classList.add('play'); return; }
  const io = new IntersectionObserver((es) => { if (es[0].isIntersecting) { s.classList.add('play'); io.disconnect(); } }, { threshold: 0.4 });
  io.observe(s);
})();
