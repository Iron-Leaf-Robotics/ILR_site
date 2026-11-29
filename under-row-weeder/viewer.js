/* R83 weeder camera viewer, restyled for the site from R48's standalone viewer
   (ilr-ops evidence/R48/weeder_render/viewer/index.html, commit 20a2794e). Behaviour kept:
   - flat view: the whole stitched panorama, swiped sideways, ticks for left / straight ahead / right;
   - 3D view: aimed by the phone's motion sensors (iPhone permission asked on the tap) or by dragging;
     pressing "3D view" marks where the phone points as straight ahead; "Set straight ahead" re-marks it;
   - a link ending in #3d opens straight into the 3D view.
   Site rules (Ryan 2026-11-28): the panorama loads only when the viewer is scrolled into view (inline) or opened
   (overlay); reduced-motion users get the poster and a Play button; video is muted + playsinline.
   Concept render: planned, not built. */
(() => {
  const root = document.querySelector('[data-wcv]');
  if (!root) return;
  const overlay = root.dataset.wcv === 'overlay';
  const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const PITCH_TOP = 0, PITCH_BOTTOM = -85;           // must match R48 stitch.py --sphere --pitch-min
  const THREE_URL = 'https://cdnjs.cloudflare.com/ajax/libs/three.js/r128/three.min.js';
  const q = (s) => root.querySelector(s);
  const video = q('.wcv-video'), stage = q('.wcv-stage'), flat = q('.wcv-flat'), scroller = q('.wcv-scroll');
  const gl = q('.wcv-gl'), toggle = q('[data-wcv-toggle]'), recenter = q('[data-wcv-recenter]');
  const readout = q('.wcv-readout'), dirEl = q('.wcv-dir'), wedge = q('.wcv-wedge');
  const msg = q('.wcv-msg'), live = q('.wcv-live'), playBtn = q('.wcv-play'), hint = q('.wcv-hint');
  const dialog = q('.wcv-dialog'), openBtn = q('[data-wcv-open]'), closeBtn = q('[data-wcv-close]');
  let mode = 'flat', loaded = false, renderer, scene, camera, raf = 0, msgTimer = 0, threeP = null;

  const say = (text, ms = 3200) => {
    msg.textContent = text; msg.hidden = false; live.textContent = text;
    clearTimeout(msgTimer); msgTimer = setTimeout(() => { msg.hidden = true; }, ms);
  };
  const centreFlat = () => { scroller.scrollLeft = (scroller.scrollWidth - scroller.clientWidth) / 2; };
  video.addEventListener('loadedmetadata', centreFlat);

  function threeLib() {
    if (window.THREE) return Promise.resolve();
    if (!threeP) {
      threeP = new Promise((res, rej) => {
        const s = document.createElement('script');
        s.src = THREE_URL; s.async = true; s.crossOrigin = 'anonymous';
        s.onload = res; s.onerror = () => { threeP = null; rej(new Error('three.js')); };
        document.head.appendChild(s);
      });
    }
    return threeP;
  }
  function showPoster() {                             // overlay: the preview card's image becomes the viewer's poster
    const card = openBtn && openBtn.querySelector('img');
    const p = video.dataset.poster || (card && card.currentSrc) || '';
    if (!video.poster && p) video.poster = p;
  }
  function load(play) {                               // fetch the panorama (once)
    showPoster();
    if (!loaded) {
      loaded = true;
      video.querySelectorAll('source').forEach((s) => { s.src = s.dataset.src; });
      video.preload = 'auto';
      video.load();
      threeLib().catch(() => {});                     // warm the 3D library while the video loads
    }
    if (play) video.play().then(() => { playBtn.hidden = true; }).catch(() => { playBtn.hidden = false; });
  }
  playBtn.addEventListener('click', () => load(true));

  // ---------------------------------------------------------------- 3D scene
  function build3d() {
    const T = window.THREE;
    renderer = new T.WebGLRenderer({ antialias: true });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.outputEncoding = T.sRGBEncoding;
    gl.appendChild(renderer.domElement);
    scene = new T.Scene();
    scene.background = new T.Color(0x000000);
    camera = new T.PerspectiveCamera(72, 1, 0.1, 200);
    camera.rotation.order = 'YXZ';
    const tex = new T.VideoTexture(video);
    tex.minFilter = T.LinearFilter; tex.magFilter = T.LinearFilter; tex.encoding = T.sRGBEncoding;
    const rad = T.MathUtils.degToRad;
    // phiStart pi/2 puts the panorama's centre column (straight ahead) on -Z; scale(-1,1,1) views it from inside
    const geo = new T.SphereGeometry(50, 128, 64, Math.PI / 2, Math.PI * 2, rad(90 - PITCH_TOP), rad(PITCH_TOP - PITCH_BOTTOM));
    geo.scale(-1, 1, 1);
    scene.add(new T.Mesh(geo, new T.MeshBasicMaterial({ map: tex })));
    resize();
  }
  function resize() {
    if (!renderer) return;
    const w = gl.clientWidth || stage.clientWidth, h = gl.clientHeight || stage.clientHeight;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.fov = w > h ? 62 : 80;                     // wider when upright, so a phone still sees a row
    camera.updateProjectionMatrix();
  }
  window.addEventListener('resize', () => { resize(); if (mode === 'flat') centreFlat(); });

  // ---------------------------------------------------------------- aiming: phone sensors or drag
  let device = null, sensors = false, wantCentre = false, centreYaw = 0, lon = 0, lat = -30;
  let V = null;                                       // three.js scratch objects, made once three.js is loaded
  function scratch() {
    const T = window.THREE;
    V = { zee: new T.Vector3(0, 0, 1), y: new T.Vector3(0, 1, 0), euler: new T.Euler(), q0: new T.Quaternion(),
          q1: new T.Quaternion(-Math.sqrt(0.5), 0, 0, Math.sqrt(0.5)), qDev: new T.Quaternion(), qYaw: new T.Quaternion() };
  }
  function deviceQuat(e) {
    const rad = window.THREE.MathUtils.degToRad;
    const orient = rad((screen.orientation && screen.orientation.angle) || window.orientation || 0);
    V.euler.set(rad(e.beta || 0), rad(e.alpha || 0), -rad(e.gamma || 0), 'YXZ');
    V.qDev.setFromEuler(V.euler); V.qDev.multiply(V.q1); V.qDev.multiply(V.q0.setFromAxisAngle(V.zee, -orient));
    return V.qDev;
  }
  function headingOf(qt) {                            // degrees, + to the right of the marked straight-ahead
    const f = new window.THREE.Vector3(0, 0, -1).applyQuaternion(qt);
    return window.THREE.MathUtils.radToDeg(Math.atan2(f.x, -f.z));
  }
  function onOrient(e) {
    if (e.alpha == null && e.beta == null) return;
    device = e;
    if (!sensors) { sensors = true; gl.style.touchAction = 'pan-y'; }
    if (wantCentre && V) { centreYaw = window.THREE.MathUtils.degToRad(headingOf(deviceQuat(e))); wantCentre = false; }
  }
  async function startSensors() {                     // called first thing in the tap: iPhone asks here
    if (typeof DeviceOrientationEvent === 'undefined') return false;
    try {
      if (typeof DeviceOrientationEvent.requestPermission === 'function') {
        const r = await DeviceOrientationEvent.requestPermission();
        if (r !== 'granted') return false;
      }
    } catch (err) { return false; }
    window.addEventListener('deviceorientation', onOrient);
    return true;
  }
  let dragging = false, px = 0, py = 0;
  gl.addEventListener('pointerdown', (e) => { if (sensors) return; dragging = true; px = e.clientX; py = e.clientY; gl.setPointerCapture(e.pointerId); });
  gl.addEventListener('pointermove', (e) => {
    if (!dragging || sensors) return;
    const k = camera ? camera.fov / (gl.clientHeight || 400) : 0.1;
    lon -= (e.clientX - px) * k; lat += (e.clientY - py) * k;
    lat = Math.max(-89, Math.min(10, lat)); px = e.clientX; py = e.clientY;
  });
  gl.addEventListener('pointerup', () => { dragging = false; });
  gl.addEventListener('pointercancel', () => { dragging = false; });

  function frame() {
    raf = requestAnimationFrame(frame);
    const T = window.THREE;
    if (sensors && device) {
      const qd = deviceQuat(device);
      V.qYaw.setFromAxisAngle(V.y, centreYaw);       // rotate the world so the marked heading is straight ahead
      camera.quaternion.copy(V.qYaw).multiply(qd);
    } else {
      camera.rotation.set(T.MathUtils.degToRad(lat), T.MathUtils.degToRad(-lon), 0, 'YXZ');
    }
    const h = headingOf(camera.quaternion);
    const f = new T.Vector3(0, 0, -1).applyQuaternion(camera.quaternion);
    const down = Math.round(-T.MathUtils.radToDeg(Math.asin(Math.max(-1, Math.min(1, f.y)))));
    const a = Math.round(Math.abs(h));
    dirEl.textContent = (a < 4 ? 'Straight ahead' : a > 176 ? 'Behind' : `${a}° ${h > 0 ? 'right' : 'left'}`) +
                        (down > 3 ? ` · ${down}° down` : '');
    wedge.style.transform = `rotate(${h}deg)`;
    renderer.render(scene, camera);
  }

  // ---------------------------------------------------------------- mode switch (the button marks straight ahead)
  async function enter3d(fromTap) {
    const sensorsP = fromTap ? startSensors() : Promise.resolve(false);   // must start inside the tap (iPhone)
    load(true);
    try { await threeLib(); } catch (err) { say('The 3D view could not load. Swipe the flat view instead.'); return; }
    if (!V) scratch();
    if (!renderer) build3d();
    mode = '3d';
    root.classList.add('is-3d');
    flat.classList.add('off'); gl.hidden = false; readout.hidden = false; recenter.hidden = false;
    if (hint) hint.hidden = true;
    toggle.textContent = 'Flat view'; toggle.setAttribute('aria-pressed', 'true');
    resize();
    const ok = await sensorsP;
    if (ok) {
      wantCentre = true; centreYaw = 0;
      setTimeout(() => {
        if (!sensors) say('No motion sensor found. Drag to look around.');
        else say('Straight ahead is where your phone was pointing. Move the phone to look around.');
      }, 700);
    } else {
      lon = 0; lat = -30;
      say('Drag to look around. (Motion control needs a phone and permission to use motion.)');
    }
    cancelAnimationFrame(raf); frame();
  }
  function enterFlat() {
    mode = 'flat';
    cancelAnimationFrame(raf);
    root.classList.remove('is-3d');
    gl.hidden = true; readout.hidden = true; recenter.hidden = true; flat.classList.remove('off');
    if (hint) hint.hidden = false;
    toggle.textContent = '3D view'; toggle.setAttribute('aria-pressed', 'false');
    requestAnimationFrame(centreFlat);
  }
  toggle.addEventListener('click', () => (mode === 'flat' ? enter3d(true) : enterFlat()));
  recenter.addEventListener('click', () => {
    if (sensors) { wantCentre = true; say('Straight ahead set to where the phone points now.', 2000); }
    else { lon = 0; lat = -30; }
  });

  // ---------------------------------------------------------------- inline: load when scrolled into view
  if (!overlay) {
    if ('IntersectionObserver' in window) {
      const io = new IntersectionObserver((es) => es.forEach((e) => {
        if (e.isIntersecting) { load(!reduce); if (reduce && video.paused) playBtn.hidden = false; }
        else if (loaded) video.pause();               // play only while on screen
      }), { rootMargin: '200px 0px' });
      io.observe(stage);
    } else { load(!reduce); }
    const hash3d = () => { if (location.hash === '#3d') { root.closest('section').scrollIntoView(); if (mode !== '3d') enter3d(false); } };
    hash3d(); window.addEventListener('hashchange', hash3d);
    return;
  }

  // ---------------------------------------------------------------- overlay: load when opened
  let lastFocus = null;
  function open(to3d) {
    lastFocus = document.activeElement;
    dialog.hidden = false;
    document.documentElement.classList.add('wcv-lock');
    load(!reduce);
    if (reduce) playBtn.hidden = false;
    requestAnimationFrame(centreFlat);
    closeBtn.focus();
    if (to3d) enter3d(false);
  }
  function close() {
    enterFlat();
    video.pause();
    dialog.hidden = true;
    document.documentElement.classList.remove('wcv-lock');
    if (lastFocus) lastFocus.focus();
  }
  openBtn.addEventListener('click', () => open(false));
  closeBtn.addEventListener('click', close);
  document.addEventListener('keydown', (e) => {
    if (dialog.hidden) return;
    if (e.key === 'Escape') close();
    if (e.key === 'Tab') {                            // keep focus inside the dialog
      const f = [...dialog.querySelectorAll('button:not([hidden])')];
      if (!f.length) return;
      if (e.shiftKey && document.activeElement === f[0]) { e.preventDefault(); f[f.length - 1].focus(); }
      else if (!e.shiftKey && document.activeElement === f[f.length - 1]) { e.preventDefault(); f[0].focus(); }
    }
  });
  const hash3d = () => { if (location.hash === '#3d' && dialog.hidden) open(true); };
  hash3d(); window.addEventListener('hashchange', hash3d);
})();
