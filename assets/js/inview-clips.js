/* R83: play [data-inview] clips only while in view; stay on the poster for people who turn motion off. */
(() => {
  const vs = [...document.querySelectorAll('video[data-inview]')];
  if (!vs.length || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const blocked = new Set();
  const start = (v) => {
    v.preload = 'auto';
    const p = v.play();
    if (p && p.then) p.then(() => { blocked.delete(v); if (!v._inView) v.pause(); }).catch((e) => { if (e.name === 'NotAllowedError') blocked.add(v); });
  };
  /* Phones that refuse autoplay (iPhone Low Power Mode) start the clips on the visitor's first tap. */
  const retry = () => { blocked.forEach(start); };
  document.addEventListener('touchend', retry, { capture: true, passive: true });
  document.addEventListener('click', retry, { capture: true, passive: true });
  if (!('IntersectionObserver' in window)) { vs.forEach((v) => { v._inView = true; start(v); }); return; }
  const io = new IntersectionObserver((es) => es.forEach((e) => {
    const v = e.target;
    v._inView = e.isIntersecting;
    if (e.isIntersecting) start(v); else v.pause();
  }), { threshold: 0.35 });
  vs.forEach((v) => io.observe(v));
})();
