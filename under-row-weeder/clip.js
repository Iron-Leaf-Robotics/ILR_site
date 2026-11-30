/* R83 G4 weeder clip: play only while in view; stay on the poster for people who turn motion off. */
(() => {
  const vs = [...document.querySelectorAll('.wd-video:not(.wd-renderv)')];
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
/* R83 render clip: a visible Play button (Ryan 2026-11-30: "Have a visible play button on the renders but not the
   detection clips"). Waits on its poster until the visitor taps the button. */
(() => {
  const v = document.querySelector('.wd-renderv'), b = document.querySelector('.wd-play');
  if (!v || !b) return;
  const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  let inView = false, started = false && !reduce;
  const play = (fromTap) => {
    v.preload = 'auto';
    const p = v.play();
    if (p && p.then) p.then(() => { b.hidden = true; if (!inView && !fromTap) v.pause(); }).catch((e) => { if (e.name === 'NotAllowedError') b.hidden = false; });
    else b.hidden = true;
  };
  b.addEventListener('click', () => { started = true; play(true); });
  v.addEventListener('playing', () => { b.hidden = true; });
  if (!started) b.hidden = false;
  if (!('IntersectionObserver' in window)) { inView = true; if (started) play(false); return; }
  new IntersectionObserver((es) => es.forEach((e) => {
    inView = e.isIntersecting;
    if (!inView) v.pause(); else if (started) play(false);
  }), { threshold: 0.35 }).observe(v);
})();
