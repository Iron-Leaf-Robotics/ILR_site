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
   detection clips"). Waits on its poster until the visitor taps the button or the picture; the film begins on that picture. */
(() => {
  const v = document.querySelector('.wd-renderv'), b = document.querySelector('.wd-play');
  if (!v || !b) return;
  let inView = false, on = false, waiting = false, slow = 0, last = -1e3;  // on: the visitor wants it playing
  const show = (text, cls) => { b.textContent = text; ['is-on', 'is-wait'].forEach((c) => b.classList.toggle(c, c === cls)); };
  const ready = () => { waiting = false; clearTimeout(slow); };
  const stop = () => { on = false; ready(); show('Play the render'); };
  const play = () => {
    if (v.networkState === 3) v.load();                                     // no file worked last time: look again
    waiting = true; v.preload = 'auto'; b.classList.add('is-wait');
    clearTimeout(slow); slow = setTimeout(() => { if (waiting) show('Starting…', 'is-wait'); }, 150);
    const p = v.play();
    if (p && p.catch) p.catch((e) => { if (e.name === 'AbortError') ready(); else stop(); });
  };
  const tap = () => {
    if (waiting || performance.now() - last < 300) return;                 // it is loading, or this is a double tap: that must not cancel it
    last = performance.now();
    if (on && !v.paused) { stop(); v.pause(); return; }
    on = true; play();
  };
  v.addEventListener('playing', () => { if (v.paused) return; on = true; ready(); show('Pause', 'is-on'); });
  v.addEventListener('pause', () => { if (on && inView) stop(); else ready(); });   // paused by the phone, not by scrolling away
  // one file that fails is no fault while the next one can still play: only the film itself or its last file counts
  [v, [...v.querySelectorAll('source')].pop()].forEach((x) => x && x.addEventListener('error', stop));
  b.addEventListener('click', tap);
  v.addEventListener('click', tap);
  v.style.cursor = 'pointer';
  b.hidden = false;
  if (!('IntersectionObserver' in window)) { inView = true; return; }
  new IntersectionObserver((es) => es.forEach((e) => {
    inView = e.isIntersecting;
    if (!on) return;
    if (!inView) { ready(); v.pause(); } else if (v.paused) play();
  }), { threshold: 0.35 }).observe(v);
})();
