/* R83: play [data-inview] clips only while in view; stay on the poster for people who turn motion off. */
(() => {
  const vs = document.querySelectorAll('video[data-inview]');
  if (!vs.length || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  if (!('IntersectionObserver' in window)) { vs.forEach((v) => { v.preload = 'auto'; v.play().catch(() => {}); }); return; }
  const io = new IntersectionObserver((es) => es.forEach((e) => {
    const v = e.target;
    if (e.isIntersecting) { v.preload = 'auto'; v.play().catch(() => {}); } else { v.pause(); }
  }), { threshold: 0.35 });
  vs.forEach((v) => io.observe(v));
})();
