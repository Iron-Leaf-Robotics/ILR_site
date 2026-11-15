/* R83 G2 clump clip: play only while in view; stay on the poster for people who turn motion off. */
(() => {
  const v = document.querySelector('.clump-video');
  if (!v || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  if (!('IntersectionObserver' in window)) { v.preload = 'auto'; v.play().catch(() => {}); return; }
  new IntersectionObserver((es) => es.forEach((e) => {
    if (e.isIntersecting) { v.preload = 'auto'; v.play().catch(() => {}); } else { v.pause(); }
  }), { threshold: 0.35 }).observe(v);
})();
