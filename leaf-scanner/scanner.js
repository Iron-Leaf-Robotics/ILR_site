/* The planned leaf scanner, to turn and open. It sits on the
   picture in "The 2027 scanner, opened up" and starts closed on a leaf: drag sideways to turn it, the button opens the jaw and
   closes it again, and choosing a part turns the scanner to show that part, opened if it sits inside. The numbered pins follow the parts.
   Up-and-down swipes always scroll the page. Without JS, or if the files fail, the picture and its pins stay as they are.
   Reduced motion: nothing moves by itself and parts are shown without the turn. */
(() => {
  const section = document.getElementById('lv2-head'), box = document.getElementById('lv2-head-render');
  if (!section || !box || !window.fetch || !('IntersectionObserver' in window)) return;
  const canvas = box.querySelector('.sx-canvas'), bar = section.querySelector('.sx-bar');
  if (!canvas || !bar) return;
  const hint = bar.querySelector('.sx-hint'), btn = bar.querySelector('[data-sx-jaw]');
  const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const pins = [...box.querySelectorAll('[data-ps-pin]')];
  const AIM = [-30, 120, 225, 30, -45, 10];                            // degrees: where each part is best seen
  const INSIDE = [true, false, false, true, false, true];                  // parts that need the jaw open
  const TILT = 10;                                                         // degrees up and down, with the mouse (the live model only)
  const SHUT = 5, CLOSING = 1.5;                                           // the angle at which it has closed: jaw, leaf, button and light all show; seconds
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v)), ease = (u) => u * u * (3 - 2 * u);
  const faced = () => SHUT * ease(clamp((1 - jaw) / 0.8, 0, 1));           // how far of that it has turned by now
  const near = (a) => a - 360 * Math.round(a / 360);                       // the same angle, between -180 and 180
  const expose = (yes) => {                                                // the keyboard and screen readers find it only while it can be seen
    if (yes) { canvas.removeAttribute('aria-hidden'); canvas.tabIndex = 0; return; }
    if (document.activeElement === canvas) pins[step].focus({ preventScroll: true });
    canvas.setAttribute('aria-hidden', 'true'); canvas.removeAttribute('tabindex');
  };

  let az = SHUT, tilt = 0, spin = 0, jaw = 0, live = false, visible = false, seen = false, held = false, raf = 0, last = 0, sway = -1;
  let plan = [], step = Number(section.dataset.step || 0);

  // ---- a small live 3D model (three.js, the same library the weeder page's camera view uses). The circuit boards,
  // the inside of the light path and the cables are made up. It is lit by the same five lamps, and seen through the same colour
  // curve, as the still picture; how much of each lamp reaches a spot was worked out beforehand and comes with the model.
  // Directions as in the model: x right, y up, z from the case to the jaw; metres.
  const D = {"step":1e-05,"mesh":[["base",19526,55581],["jaw",3976,13473],["board",1175,5766],["leaf",5655,32712],["baseglass",659,3057],["jawglass",84,276]],"mats":[[0.003,0.003,0.003,0.92,0.0,0.12,0.0],[0.56,0.36,0.1,0.28,0.9,0.46,0.0],[0.56,0.045,0.03,0.42,0.0,0.36,0.0],[0.022,0.025,0.024,0.36,0.0,0.5,0.0],[0.6,0.33,0.09,0.27,0.92,0.46,0.0],[0.1529,0.1946,0.1746,0.62,0.0,0.2,0.0],[0.0203,0.0262,0.0242,0.47,0.0,0.36,0.0],[0.1,0.12,0.12,0.34,0.85,0.42,0.0],[0.0103,0.0168,0.0152,0.55,0.0,0.3,0.0],[0.0033,0.0048,0.004,0.84,0.0,0.18,0.0],[0.52,0.55,0.55,0.22,0.95,0.5,0.0],[0.0137,0.3968,0.147,0.25,0.0,0.4,2.88],[0.44,0.47,0.47,0.27,0.92,0.46,0.0],[0.3,0.32,0.32,0.5,0.92,0.46,0.0],[0.552,0.5776,0.5776,0.24,0.95,0.5,0.0],[0.5457,0.5711,0.5271,0.45,0.0,0.36,0.0],[0.008,0.0097,0.0103,0.46,0.0,0.42,0.0],[0.5841,0.5395,0.4233,0.52,0.0,0.35,0.0],[0.0176,0.0212,0.0232,0.6,0.0,0.3,0.0],[0.4735,0.3613,0.1022,0.42,0.2,0.4,0.0],[0.1095,0.1441,0.0452,0.72,0.0,0.2,0.0],[0.5841,0.3231,0.0685,0.28,0.95,0.5,0.0],[0.0009,0.0012,0.0012,0.9,0.0,0.1,0.0],[0.004,0.007,0.0144,0.05,0.0,0.6,0.0],[0.4851,0.2232,0.0137,0.48,0.0,0.38,0.0],[0.2664,0.2874,0.2831,0.3,0.92,0.5,0.0],[0.2664,0.1714,0.0908,0.5,0.0,0.35,0.0],[0.4851,0.491,0.4564,0.3,0.92,0.5,0.0],[0.0048,0.0423,0.0194,0.55,0.0,0.25,0.0],[0.0823,0.159,0.0331,0.59,0.0,0.26,0.0],[0.8228,0.9301,0.8963,0.0,0.0,0.5,0.0],[0.7913,0.8879,0.855,0.04,0.0,0.5,0.0]],"lamps":[[0.24,-0.38,0.34,-0.4259,0.6743,-0.6033,17.0,14.62,11.9,0.17],[-0.1,0.32,0.26,0.2425,-0.7761,-0.5821,6.2312,13.0,9.7882,0.11],[-0.33,-0.22,0.1,0.8068,0.5379,-0.2445,4.76,5.88,5.46,0.18],[0.34,0.12,0.1,-0.9087,-0.3207,-0.2673,5.32,6.58,5.88,0.1],[0.06,-0.26,-0.24,-0.1735,0.7518,0.6361,1.86,2.4,2.22,0.125]],"pin":[-0.04,0.0,0.0],"axis":[0.0,0.0,-0.015],"open":40.0,"first":-25.0,"shut":5.0,"leaf":[0.025,0.007,0.0002,0.133,100.0,0.0322,-0.006413],"away":0.15,"band":[[[-0.03378,0.01592],[-0.03461,0.01446],[-0.0352,0.01296],[-0.03455,0.0114],[-0.03292,0.00976],[-0.03133,0.00708],[-0.02968,0.00296],[-0.0285,-0.001],[-0.02849,-0.00382],[-0.02879,-0.0062],[-0.02814,-0.00861],[-0.02686,-0.01094]],[[-0.025,0.0082],[-0.02658,0.00762],[-0.02799,0.00685],[-0.02859,0.00502],[-0.02855,0.0024],[-0.02851,0.00057],[-0.0285,-4e-05],[-0.0285,-0.001],[-0.02872,-0.00332],[-0.02882,-0.00613],[-0.02814,-0.00861],[-0.02686,-0.01094]]],"bandmat":9,"pins":[[[1,-0.023,0.0,0.0003],[1,-0.01,0.0,0.014],[1,-0.01,0.015,0.007],[1,0.015,0.0,0.007],[1,-0.022,0.009,0.0003],[1,-0.024,0.0,0.014],[1,-0.024,0.015,0.007],[1,0.003,0.0,0.014],[1,0.006,0.015,0.007],[1,0.015,0.008,0.007]],[[0,-0.04,0.0183,0.00435],[0,-0.04435,0.0183,0.0],[0,-0.04,0.02185,0.0],[1,-0.0515,0.0,-0.01085],[0,-0.04,-0.0183,0.00435],[0,-0.04435,-0.0183,0.0],[0,-0.043,0.0183,-0.009],[1,-0.05,0.008,-0.01085]],[[0,0.0,-0.055,-0.0134,-0.0165],[0,0.0,-0.055,-0.0134,0.0165]],[[0,0.0196,0.0196,-0.0134],[0,0.0204,0.009,-0.0134],[0,0.0204,-0.002,-0.0134],[0,0.009,0.0204,-0.0134],[0,0.0204,0.014,-0.0134],[0,0.0045,0.0204,-0.0134]],[[0,0.035,-0.0233,-0.0275],[0,0.035,-0.033,-0.021],[0,0.035,-0.0233,-0.034],[0,0.035,-0.0125,-0.025],[0,0.035,-0.033,-0.009],[0,0.035,-0.0315,-0.03]],[[0,0.0215,0.0286,-0.03467],[0,0.0215,0.009,-0.03467],[0,0.012,0.024,-0.03467],[0,0.0215,0.0185,-0.03467],[0,0.007,0.031,-0.03467],[0,0.02,0.0,-0.03467]]],"path":[[0.3284,-0.0073,-0.0012],[0.3306,-0.0064,-0.0013],[0.3333,-0.0055,-0.0013],[0.3362,-0.0047,-0.0014],[0.3391,-0.0039,-0.0013],[0.342,-0.0032,-0.0013],[0.3449,-0.0025,-0.0012],[0.3478,-0.0018,-0.0011],[0.3507,-0.0012,-0.0009],[0.3527,-0.0006,-0.0008],[0.3537,0.0,-0.0006],[0.3541,0.0008,-0.0004],[0.3541,0.0014,-0.0002],[0.3539,0.0017,0.0],[0.3533,0.0019,0.0002],[0.3528,0.0018,0.0004],[0.3522,0.0019,0.0005],[0.3517,0.0021,0.0006],[0.3513,0.0024,0.0007],[0.3512,0.0029,0.0008],[0.3514,0.0035,0.001],[0.3518,0.0043,0.0012],[0.3523,0.0054,0.0013],[0.3532,0.0068,0.0014],[0.3542,0.0082,0.0015],[0.3552,0.0092,0.0015],[0.3562,0.0097,0.0015],[0.3571,0.0098,0.0016],[0.3578,0.0096,0.0015],[0.3582,0.0093,0.0015],[0.3583,0.0088,0.0015],[0.3584,0.0081,0.0014],[0.3583,0.0074,0.0014],[0.3582,0.0067,0.0015],[0.3578,0.0063,0.0016],[0.3572,0.006,0.0018],[0.3561,0.0056,0.002],[0.3546,0.005,0.0021],[0.3526,0.0042,0.0022],[0.3504,0.0032,0.0022],[0.3479,0.002,0.0022],[0.3454,0.0008,0.002],[0.3429,-0.0006,0.0017],[0.3405,-0.002,0.0014],[0.3385,-0.0033,0.001],[0.3367,-0.0043,0.0006],[0.3354,-0.0051,0.0001],[0.3343,-0.0056,-0.0002],[0.3335,-0.0059,-0.0005],[0.3328,-0.0064,-0.0008],[0.3321,-0.0071,-0.0009],[0.3313,-0.0078,-0.001],[0.3305,-0.0084,-0.0011],[0.3298,-0.0088,-0.0011],[0.329,-0.0091,-0.0011],[0.3282,-0.0093,-0.0011],[0.3276,-0.0093,-0.0011],[0.3272,-0.0093,-0.0011],[0.3269,-0.009,-0.0011],[0.327,-0.0082,-0.0012]],"view":[0.62089,-0.73994,0.25882],"lens":58.0,"sensor":23.04,"curve":[24,32.0],"base":"/assets/media/leaf-model/","seen":{"open":[[[1,3],[1,0],[1,0],[1,1],[1,0],[1,0]],[[1,3],[1,0],[1,0],[1,1],[1,0],[1,0]],[[1,3],[1,0],[1,0],[1,1],[1,0],[1,0]],[[1,3],[1,0],[1,0],[1,1],[1,0],[1,0]],[[1,3],[1,0],[1,0],[1,1],[1,0],[1,0]],[[1,3],[1,0],[1,0],[1,1],[1,3],[1,0]],[[1,3],[1,0],[1,0],[1,1],[1,3],[1,0]],[[1,3],[1,0],[1,0],[1,1],[1,3],[1,0]],[[1,1],[1,0],[1,0],[1,1],[1,3],[1,0]],[[1,1],[1,0],[1,0],[1,1],[1,3],[1,0]],[[1,1],[1,0],[1,0],[1,1],[1,3],[1,0]],[[1,1],[1,0],[1,0],[1,1],[1,3],[1,0]],[[1,1],[1,0],[1,0],[1,1],[0,3],[1,0]],[[1,1],[1,0],[1,0],[1,1],[0,3],[1,0]],[[1,1],[1,0],[1,0],[1,1],[0,3],[1,0]],[[1,1],[1,0],[1,0],[0,1],[0,3],[1,0]],[[1,1],[1,0],[1,0],[0,1],[0,3],[1,0]],[[1,1],[1,0],[1,0],[0,1],[0,3],[1,0]],[[1,1],[1,0],[1,0],[0,1],[0,3],[1,0]],[[1,1],[1,0],[1,0],[0,1],[0,3],[0,0]],[[1,1],[1,0],[1,0],[0,1],[0,3],[0,0]],[[1,1],[1,0],[1,0],[0,1],[0,3],[0,0]],[[1,1],[1,0],[1,0],[0,1],[0,3],[0,0]],[[1,1],[1,0],[1,0],[0,1],[0,3],[0,0]],[[1,1],[1,0],[1,0],[0,1],[0,3],[0,0]],[[1,1],[1,1],[1,0],[0,1],[0,3],[0,0]],[[1,1],[1,1],[1,0],[0,1],[0,3],[0,0]],[[1,1],[1,1],[1,0],[0,1],[0,3],[0,0]],[[1,1],[1,1],[1,0],[0,1],[0,3],[0,0]],[[1,1],[1,1],[1,0],[0,1],[0,3],[0,0]],[[1,1],[1,1],[1,0],[0,1],[0,3],[0,0]],[[1,1],[1,1],[1,0],[0,1],[0,3],[0,0]],[[1,1],[1,1],[1,0],[0,1],[0,1],[0,0]],[[1,1],[1,1],[1,0],[0,1],[0,1],[0,0]],[[1,1],[1,1],[1,0],[0,1],[0,1],[0,0]],[[1,1],[1,1],[1,0],[0,1],[0,1],[0,0]],[[1,1],[1,1],[1,0],[0,1],[0,1],[0,0]],[[0,1],[1,1],[1,0],[0,1],[0,1],[0,0]],[[0,1],[1,1],[1,0],[0,1],[0,1],[0,0]],[[0,1],[1,1],[0,0],[0,1],[0,1],[0,0]],[[0,1],[1,1],[0,0],[0,1],[0,1],[0,0]],[[0,1],[1,1],[0,0],[0,1],[0,1],[0,0]],[[0,1],[1,1],[1,0],[0,1],[0,1],[0,0]],[[0,1],[1,1],[1,0],[0,1],[0,1],[0,0]],[[0,1],[1,1],[1,0],[0,1],[0,1],[0,0]],[[0,1],[1,1],[1,0],[0,1],[0,1],[0,0]],[[0,1],[1,1],[1,0],[0,1],[0,1],[0,0]],[[0,8],[1,6],[1,0],[0,1],[0,1],[0,0]],[[0,8],[1,6],[1,0],[0,1],[0,1],[0,0]],[[0,8],[1,6],[1,0],[0,1],[0,1],[0,0]],[[0,8],[1,6],[1,0],[0,1],[0,1],[0,0]],[[0,8],[0,6],[1,0],[0,1],[1,1],[0,0]],[[0,8],[0,6],[1,0],[0,1],[1,1],[0,0]],[[0,8],[0,6],[1,0],[0,1],[1,1],[0,0]],[[0,8],[0,6],[1,0],[0,1],[1,1],[0,0]],[[0,8],[0,6],[1,0],[0,1],[1,0],[0,0]],[[1,8],[0,6],[1,0],[0,1],[1,0],[0,0]],[[1,8],[0,6],[0,0],[0,1],[1,0],[0,0]],[[1,8],[0,6],[0,0],[0,1],[1,0],[0,0]],[[1,3],[0,6],[0,0],[0,1],[1,0],[0,0]],[[1,3],[0,2],[1,0],[0,1],[1,0],[0,0]],[[1,3],[0,2],[1,0],[0,1],[1,0],[0,0]],[[1,3],[0,2],[1,0],[0,1],[1,0],[0,0]],[[1,3],[0,2],[1,0],[0,1],[1,0],[0,0]],[[1,3],[0,2],[1,0],[0,1],[1,0],[0,0]],[[1,3],[0,2],[1,0],[0,1],[1,0],[0,0]],[[1,3],[0,2],[1,0],[0,1],[1,0],[0,0]],[[1,3],[0,2],[1,0],[0,1],[1,0],[1,0]],[[1,3],[1,2],[1,0],[1,1],[1,0],[1,0]],[[1,3],[1,0],[0,0],[1,1],[1,0],[1,0]],[[1,3],[1,0],[1,0],[1,1],[1,1],[1,0]],[[1,3],[1,0],[1,0],[1,1],[1,0],[1,0]]],"closed":[[[1,1],[1,0],[1,0],[1,2],[1,0],[1,0]],[[1,1],[1,0],[1,0],[1,2],[1,0],[1,0]],[[1,1],[1,0],[1,0],[1,2],[1,0],[1,0]],[[1,1],[1,0],[1,0],[0,2],[1,0],[1,0]],[[1,1],[1,0],[1,0],[0,2],[1,0],[1,0]],[[1,1],[1,0],[1,0],[0,2],[1,0],[1,0]],[[1,1],[1,0],[1,0],[0,2],[1,1],[1,4]],[[1,1],[1,0],[1,0],[0,2],[1,1],[1,4]],[[1,1],[1,0],[1,0],[0,2],[1,1],[1,4]],[[1,1],[1,0],[1,0],[0,2],[1,1],[0,4]],[[1,1],[1,0],[1,0],[0,2],[1,1],[0,0]],[[1,1],[1,0],[1,0],[0,2],[1,1],[1,0]],[[1,1],[1,0],[1,0],[0,2],[0,1],[0,0]],[[1,1],[1,0],[1,0],[0,2],[0,1],[0,0]],[[1,1],[1,0],[1,0],[0,2],[0,1],[0,0]],[[1,1],[1,0],[1,0],[0,2],[0,1],[0,0]],[[1,1],[1,0],[1,0],[0,2],[0,1],[0,0]],[[1,1],[1,0],[1,0],[0,2],[0,1],[0,0]],[[1,1],[1,0],[1,0],[0,2],[0,1],[0,0]],[[1,1],[1,0],[1,0],[0,2],[0,1],[0,0]],[[1,1],[1,0],[1,0],[0,2],[0,1],[0,0]],[[1,1],[1,0],[1,0],[0,2],[0,1],[0,0]],[[1,1],[1,0],[1,0],[0,2],[0,1],[0,0]],[[1,1],[1,0],[1,0],[0,2],[0,1],[0,0]],[[1,1],[1,0],[1,0],[0,2],[0,1],[0,0]],[[1,1],[1,1],[1,0],[0,2],[0,1],[0,0]],[[1,1],[1,1],[1,0],[0,2],[0,1],[0,0]],[[1,1],[1,1],[1,0],[0,2],[0,1],[0,0]],[[1,1],[1,1],[1,0],[0,2],[0,1],[0,0]],[[1,1],[1,1],[1,0],[0,2],[0,1],[0,0]],[[0,1],[1,1],[1,0],[0,2],[0,1],[0,0]],[[0,1],[1,1],[1,0],[0,2],[0,1],[0,0]],[[0,1],[1,1],[1,0],[0,2],[0,1],[0,0]],[[0,1],[1,1],[1,0],[0,2],[0,1],[0,0]],[[0,1],[1,1],[1,0],[0,2],[0,1],[0,0]],[[0,1],[1,1],[1,0],[0,2],[0,1],[0,0]],[[0,1],[1,1],[1,0],[0,2],[0,1],[0,0]],[[0,1],[1,1],[1,0],[0,2],[0,1],[0,0]],[[0,1],[1,1],[1,0],[0,2],[0,1],[0,0]],[[0,1],[1,1],[0,0],[0,2],[0,1],[0,0]],[[0,1],[1,1],[0,0],[0,2],[0,1],[0,0]],[[0,1],[1,1],[0,0],[0,2],[0,1],[0,0]],[[0,1],[1,1],[1,0],[0,2],[0,1],[0,0]],[[0,1],[1,1],[1,0],[0,2],[0,1],[0,0]],[[0,1],[1,1],[1,0],[0,2],[0,1],[0,0]],[[0,1],[1,1],[1,0],[0,2],[0,1],[0,0]],[[0,1],[1,1],[1,0],[0,2],[0,1],[0,0]],[[0,1],[1,6],[1,0],[0,2],[0,1],[0,0]],[[0,1],[1,6],[1,0],[0,2],[0,1],[0,0]],[[0,3],[1,6],[1,0],[0,2],[0,1],[0,0]],[[0,3],[1,6],[1,0],[0,2],[0,1],[0,0]],[[0,3],[0,6],[1,0],[0,2],[1,1],[0,0]],[[0,3],[0,6],[1,0],[0,2],[1,1],[0,0]],[[0,3],[0,6],[1,0],[0,2],[1,1],[0,0]],[[0,3],[0,6],[1,0],[0,2],[1,1],[0,0]],[[0,3],[0,6],[1,0],[0,2],[1,0],[0,0]],[[0,3],[0,6],[1,0],[0,2],[1,0],[0,0]],[[0,3],[0,6],[0,0],[0,2],[1,0],[0,0]],[[0,3],[0,6],[0,0],[0,2],[1,0],[0,0]],[[0,3],[0,6],[0,0],[0,2],[1,0],[0,0]],[[0,3],[0,0],[1,0],[0,2],[1,0],[0,0]],[[0,3],[0,0],[1,0],[0,2],[1,0],[0,0]],[[0,3],[0,0],[1,0],[0,2],[1,0],[0,0]],[[0,3],[0,0],[1,0],[0,2],[1,0],[0,0]],[[0,3],[0,0],[1,0],[0,2],[1,0],[0,0]],[[0,3],[0,0],[1,0],[0,2],[1,0],[0,0]],[[0,3],[0,0],[1,0],[0,2],[1,0],[0,0]],[[1,3],[0,0],[1,0],[0,2],[1,0],[1,0]],[[1,3],[0,0],[1,0],[1,2],[1,0],[1,0]],[[1,3],[1,0],[1,0],[1,2],[1,0],[1,0]],[[1,3],[1,0],[1,0],[1,2],[1,0],[1,0]],[[1,1],[1,0],[1,0],[1,2],[1,0],[1,0]]]},"boards":[[0.053,0.0684],[0.0436,0.0436]]};                                           // the model's own measures
  const view = (() => {
    const THREE_URL = 'https://cdnjs.cloudflare.com/ajax/libs/three.js/r128/three.min.js';
    const rad = Math.PI / 180, MASK = 512;
    let T, gl, scene, cam, U, V, leaf = null, band = null, spots = [], fine = 2, slow = 0;
    function lib() {
      if (window.THREE) return Promise.resolve();
      return new Promise((res, rej) => {
        const s = document.createElement('script');
        s.src = THREE_URL; s.async = true; s.crossOrigin = 'anonymous'; s.onload = res; s.onerror = () => rej(new Error('three.js'));
        document.head.appendChild(s);
      });
    }
    async function bytes(url) {
      const r = await fetch(url);
      if (!r.ok) throw new Error(url);
      const raw = await r.arrayBuffer(), h = new Uint8Array(raw, 0, 2);
      return h[0] === 0x1f && h[1] === 0x8b ? new Response(new Blob([raw]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer() : raw;
    }
    const picture = (name) => new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = D.base + name; });

    // passed on per corner, read inside the triangle even where it covers only part of a pixel: otherwise thin edges get a dotted line
    const PASS = `
#if __VERSION__ >= 300
#define PASS centroid varying
#else
#define PASS varying
#endif
PASS vec3 P, N, base;
PASS vec4 look, reach;
PASS vec2 more;`;
    const VERT = `${PASS}
attribute vec4 turned, la, lb, lc, ld, sa, sb, sc, sd;                     // normal and material; light with the jaw open and shut
uniform mat4 toScreen, part;
uniform vec3 lampAt[5];
uniform float up;
uniform vec4 mats[MATS * 2];
vec2 way(vec3 l) { return normalize(vec2(l.x - P.x, P.z - l.z)); }         // seen from above
// how much of a lamp in direction d gets here: a high one, a lower one, the one below
float high(vec4 a, vec3 b, vec2 d) {
  float c = d.x, s = d.y, c2 = c * c - s * s, s2 = 2. * c * s;
  return a.x * 1.5 - .25 + dot(vec4(a.yzw, b.x) * 1.6 - .8, vec4(c, s, c2, s2)) + dot(b.yz * 1.6 - .8, vec2(c2 * c - s2 * s, s2 * c + c2 * s));
}
float lower(float a, vec4 b, vec2 d) { return a * 1.5 - .25 + dot(b * 1.6 - .8, vec4(d, d.x * d.x - d.y * d.y, 2. * d.x * d.y)); }
void main() {
  P = (part * vec4(position, 1.)).xyz;
  N = mat3(part) * turned.xyz;
  int m = int(turned.w * 127. + .5) * 2;
  if (m < MATS * 2) { base = mats[m].rgb; look = vec4(mats[m].w, mats[m + 1].xyz); } else { base = vec3(0.); look = vec4(0.); }
  vec4 a = mix(sa, la, up), b = mix(sb, lb, up), c = mix(sc, lc, up), d = mix(sd, ld, up);
  reach = clamp(vec4(high(a, b.xyz, way(lampAt[0])), high(a, b.xyz, way(lampAt[1])), lower(b.w, c, way(lampAt[2])), lower(b.w, c, way(lampAt[3]))), 0., 1.);
  more = vec2(clamp(d.x * 1.5 - .25 + dot(d.yz * 1.6 - .8, way(lampAt[4])), 0., 1.), d.w);
  gl_Position = toScreen * vec4(P, 1.);
}`;
    const FRAG = `${PASS}
uniform vec3 lampAt[5], lampTo[5], lampIs[5], eye;
uniform float lampR[5], leafOn, leafNear;
uniform vec4 leafAt;                                                       // where its veins meet: x, y, height; metres across its picture
uniform vec2 leafTurn;
uniform sampler2D curve, mask, map, relief;
const float PI = 3.14159265;
vec3 lin(vec3 c) { return mix(c / 12.92, pow((c + .055) / 1.055, vec3(2.4)), step(.04045, c)); }
vec3 film(vec3 c) {                                                        // light to screen colour, as in the still picture
  const float n = CURVE;
  vec3 u = clamp(log2(1. + max(c, 0.) * (4095. / REACH)) / 12., 0., 1.) * (n - 1.);
  float z = min(floor(u.b), n - 2.);
  vec2 q = (u.rg + .5) / n;
  vec3 a = texture2D(curve, vec2((q.x + z) / n, q.y)).rgb, b = texture2D(curve, vec2((q.x + z + 1.) / n, q.y)).rgb;
  float grain = fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453) - .5;
  return mix(a, b, u.b - z) + grain / 255.;
}
vec2 onLeaf(vec2 p) { p -= leafAt.xy; return vec2(dot(p, leafTurn), leafTurn.x * p.y - leafTurn.y * p.x) / leafAt.w + .5; }
vec3 leafPaint(vec2 uv, float side) {                                      // its deeper upper side, its paler underside
  vec3 t = lin(texture2D(map, uv).rgb);
  float m = max(max(t.r, t.g), t.b);
  t = max(.52 * (m - (m - t) * 1.18), 0.);
  if (side < 0.) { m = max(max(t.r, t.g), t.b); t = 1.25 * (m - (m - t) * .72); }
  return t;
}
float behindLeaf(vec3 l, float size) {                                     // the leaf's soft shadow: its outline, blurred by how far away it is
  float t = (leafAt.z - P.z) / l.z;
  if (t < .0003 || leafOn < .5) return 0.;
  return texture2DLodEXT(mask, onLeaf(P.xy + l.xy * t), log2(max(1.6 * t * size / leafAt.w * MASK, 1.))).r * smoothstep(.0003, .0018, t);
}
void main() {
#ifdef PLAIN
  if (!gl_FrontFacing) { gl_FragColor = vec4(film(vec3(.004)), 1.); return; }   // the inside of a wall, through a hair-thin gap
#endif
  vec3 E = normalize(eye - P), n = normalize(N), col = base;
  float rough = look.x, metal = look.y, shiny = look.z, side = 1., clear = 1.;
#ifdef BOARD
  vec2 at = P.z > -.025 ? vec2((BACK.x + FRONT.x * .5 + P.x) / (BACK.x + FRONT.x), 1. - (FRONT.y * .5 - P.y) / BACK.y) : vec2((BACK.x * .5 - P.x) / (BACK.x + FRONT.x), .5 - P.y / BACK.y);   // both boards are in one picture, side by side
  col = lin(texture2D(map, at).rgb); metal = .8 * smoothstep(.12, .3, col.r - col.b); rough = .48 - .2 * metal; shiny = .26;
#endif
#ifdef LEAF
  bool stem = look.x > 0.;
  vec2 uv = onLeaf(P.xy);
  side = dot(n, E) < 0. ? -1. : 1.;
  if (!stem) {
    col = leafPaint(uv, side); rough = .66; metal = 0.; shiny = .10;
    float rim = 1. - smoothstep(.55, .98, texture2DLodEXT(mask, uv, 1.).r);  // light comes through at its cut edge
    col = mix(col, vec3(.10, .25, .012), rim); shiny *= 1. - rim;
    const float e = 1.5 / 1024.;
    vec2 g = vec2(texture2D(relief, uv + vec2(e, 0.)).r - texture2D(relief, uv - vec2(e, 0.)).r, texture2D(relief, uv + vec2(0., e)).r - texture2D(relief, uv - vec2(0., e)).r);
    n = normalize(n - vec3(leafTurn.x * g.x - leafTurn.y * g.y, leafTurn.y * g.x + leafTurn.x * g.y, 0.) * (.00035 * .55 / (2. * e * leafAt.w)));
  }
  n *= side;
#endif
  vec3 bx = dFdx(n), by = dFdy(n);                                         // narrow round edges would glitter: treat them as rougher
  float nv = max(dot(n, E), .02), al = max(rough * rough, .0025), a2 = min(al * al + min(.5 * (dot(bx, bx) + dot(by, by)), .16), 1.), eta = sqrt(.08 * shiny);
  al = sqrt(a2);
  eta = (1. + eta) / (1. - eta);
#ifdef PLAIN
  float brim = smoothstep(.02, .16, dot(n, E));                            // the last sliver of an edge that turns away: a dotted line of glints
#else
  const float brim = 1.;
#endif
  vec3 soft = vec3(0.), shine = vec3(0.), through = vec3(0.), R = reflect(-E, n);
  for (int i = 0; i < 5; i++) {
    vec3 d = lampAt[i] - P;
    float r2 = dot(d, d), r = sqrt(r2), s = lampR[i] / r;
    vec3 l = d / r, is = lampIs[i] * (.25 * max(dot(-l, lampTo[i]), 0.) / r2);
    float got = i == 0 ? reach.x : i == 1 ? reach.y : i == 2 ? reach.z : i == 3 ? reach.w : more.x;
#ifndef LEAF
    is *= mix(vec3(1.), vec3(.035, .06, .012), behindLeaf(l, s));
#endif
    is *= got;
    float nl = dot(n, l);
    soft += is * (nl > s ? nl : nl < -s ? 0. : (nl + s) * (nl + s) / (4. * s));
#ifdef LEAF
    through += is * max(-nl, 0.);
#endif
    // the lamp mirrored in the surface: a smooth one shows the round lamp itself, a rough one a blur round its middle
    float f = s * s / (s * s + 8. * a2);
    vec3 c = dot(d, R) * R - d, q = normalize(d + c * (f * min(lampR[i] / max(length(c), 1e-5), 1.))), h = normalize(q + E);
    float nh = max(dot(n, h), 0.), ql = max(dot(n, q), 0.), eh = max(dot(E, h), .05), wide = s * s / (4. * eh), w2 = a2 + wide * (1. - f), w = nh * nh * (w2 - 1.) + 1.;
    float g = sqrt(eta * eta - 1. + eh * eh), m1 = (g - eh) / (g + eh), m2 = (eh * (g + eh) - 1.) / (eh * (g - eh) + 1.);
    vec3 F = mix(vec3(.5 * m1 * m1 * (1. + m2 * m2)), col + (1. - col) * pow(1. - eh, 5.), metal);
    float open = i > 1 ? smoothstep(.12, .45, got) : smoothstep(.3, .8, got);   // "got" is a smooth wave, a mirrored lamp is there or not
    shine += is * open * brim / max(got, .05) * F * (w2 * w2 / (PI * w * w * (a2 + wide)) * ql / (2. * (2. * ql * nv * (1. - al) + al * (ql + nv)) + 1e-4));
  }
  // thrown back by the lit leaf and by everything around; bare metal mirrors a little of its surroundings (measured on B's pictures)
  soft += PI * vec3(.316, .743, .085) * more.y * leafNear + vec3(.061, .084, .053);
  float streak = .5 + .5 * sin(7. * R.x + 3. * R.z);                        // a metal can shows light and dark bands
  vec3 light = col * (1. - metal) / PI * soft + shine * (1. - .4 * metal) + col * metal / PI * soft * .06 * (.4 + 1.6 * streak * streak) + base * look.w;
#ifdef LEAF
  light += .16 * vec3(.10, .22, .02) / PI * through;                       // some of it comes through the leaf
#endif
#ifdef GLASS
  light = shine;
  if (P.z < -.005) light = light * .12 + vec3(.034, .054, .045);           // the domes of the LEDs; the rest are the two windows
  clear = clamp(.09 + .96 * pow(1. - nv, 5.) + dot(light, vec3(2.)), 0., .9);
  light /= clear;
#endif
  gl_FragColor = vec4(film(light), clear);
}`;
    function points(buf) {                                                 // the packed file: every column holds steps from one point to the next
      const b = new Uint8Array(buf);
      let at = 0;
      const column = (n, to, k, w, base) => { let v = 0; for (let i = 0; i < n; i++) { v = (v + b[at + i]) & 255; to[i * w + k] = base ? (v + base[i * w + k]) & 255 : v; } at += n; };
      return D.mesh.map(([name, nv, ni]) => {
        const p = new Float32Array(nv * 3), turned = new Uint8Array(nv * 4), [open, shut] = [0, 1].map(() => [0, 1, 2, 3].map(() => new Uint8Array(nv * 4))), idx = new Uint16Array(ni);
        for (let k = 0; k < 3; k++) {
          let v = 0;
          for (let i = 0; i < nv; i++) { const z = b[at + i] | b[at + nv + i] << 8; v += (z >> 1) ^ -(z & 1); p[i * 3 + k] = v * D.step; }
          at += nv * 2;
        }
        for (let k = 0; k < 4; k++) column(nv, turned, k, 4);
        for (let k = 0; k < 15; k++) column(nv, open[k >> 2], k & 3, 4);
        for (let k = 0; k < 15; k++) column(nv, shut[k >> 2], k & 3, 4, open[k >> 2]);
        for (const a of [...open, ...shut]) for (let i = 0; i < a.length; i++) a[i] = Math.round(a[i] * 255 / 63);
        column(nv, open[3], 3, 4);
        for (let i = 3; i < nv * 4; i += 4) shut[3][i] = open[3][i];
        let top = 0;
        for (let i = 0; i < ni; i++) { const c = b[at + i] | b[at + ni + i] << 8; idx[i] = top - c; if (!c) top++; }
        at += ni * 2;
        return { name, p, turned: new Int8Array(turned.buffer), light: [...open, ...shut], idx };
      });
    }
    function flatZ(x, y, loose) {                                          // a point of the leaf in the closed jaw, from the way it lies loosely
      const X = x * 1000, Y = y * 1000, d = Math.hypot(Math.max(-34 - X, 0, X - 15), Math.max(0, Math.abs(Y) - 15));
      const own = (loose * 1000 - 5.5 - 0.0016 * Math.max(X - 10, 0) ** 2) / 1.25 - D.leaf[5];
      return (0.2 + 5.2 * (d / 34) ** 1.7 + own * 0.55 * Math.min(1, d / 14) ** 1.5) / 1000;
    }
    function press(t) {                                                    // 0 = the leaf lies loose, 1 = held flat
      if (Math.abs(t - leaf.at) < 1e-4) return;
      const { g, loose, flat, tri, sum } = leaf, p = g.attributes.position.array, n = g.attributes.turned.array;
      for (let i = 0; i < loose.length; i++) p[i * 3 + 2] = loose[i] + (flat[i] - loose[i]) * t;
      sum.fill(0);
      for (let i = 0; i < tri.length; i += 3) {
        const a = tri[i] * 3, b = tri[i + 1] * 3, c = tri[i + 2] * 3, ux = p[b] - p[a], uy = p[b + 1] - p[a + 1], uz = p[b + 2] - p[a + 2], vx = p[c] - p[a], vy = p[c + 1] - p[a + 1], vz = p[c + 2] - p[a + 2];
        const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
        for (let k = 0; k < 3; k++) { const q = tri[i + k] * 3; sum[q] += nx; sum[q + 1] += ny; sum[q + 2] += nz; }
      }
      for (let i = 0; i < loose.length; i++) {
        if (n[i * 4 + 3] !== 127) continue;
        const l = 127 / (Math.hypot(sum[i * 3], sum[i * 3 + 1], sum[i * 3 + 2]) || 1);
        for (let k = 0; k < 3; k++) n[i * 4 + k] = Math.round(sum[i * 3 + k] * l);
      }
      g.attributes.position.needsUpdate = g.attributes.turned.needsUpdate = true; leaf.at = t;
    }
    // the flat cable from the case into the jaw: 11 x 1 mm, four sides with two points each at every step along it
    const EDGE = [[-1, 1], [1, 1], [1, 1], [1, -1], [1, -1], [-1, -1], [-1, -1], [-1, 1]], FACE = [[0, 1], [1, 0], [0, -1], [-1, 0]];
    function strip() {
      const n = D.band[0].length, idx = [];
      for (let i = 0; i < n - 1; i++) for (let s = 0; s < 4; s++) { const a = i * 8 + s * 2; idx.push(a, a + 8, a + 1, a + 1, a + 8, a + 9); }
      return {
        name: 'band', p: new Float32Array(n * 24), turned: new Int8Array(n * 32).fill(D.bandmat), idx: new Uint16Array(idx),
        light: Array.from({ length: 8 }, (_, q) => new Uint8Array(n * 32).map((_, i) => (q % 4 === 3 && i % 4 === 3 ? 0 : 128))),
      };
    }
    function bend(t) {                                                     // 0 = jaw shut, 1 = open
      if (Math.abs(t - band.at) < 1e-4) return;
      const [a, b] = D.band, p = band.g.attributes.position.array, n = band.g.attributes.turned.array, q = a.map((c, i) => c.map((v, k) => b[i][k] + (v - b[i][k]) * t));
      q.forEach(([x, z], i) => {
        const [x0, z0] = q[Math.max(i - 1, 0)], [x1, z1] = q[Math.min(i + 1, q.length - 1)], l = Math.hypot(x1 - x0, z1 - z0), mx = (z0 - z1) / l, mz = (x1 - x0) / l;
        EDGE.forEach(([y, m], k) => {
          const o = i * 8 + k, [fy, fm] = FACE[k >> 1];
          p.set([x + m * mx * 0.0005, y * 0.0054, z + m * mz * 0.0005], o * 3);
          n.set([Math.round(fm * mx * 127), fy * 127, Math.round(fm * mz * 127)], o * 4);
        });
      });
      band.g.attributes.position.needsUpdate = band.g.attributes.turned.needsUpdate = true; band.at = t;
    }
    function outline(m) {                                                  // the leaf's shape as a small picture, for its shadow
      const c = document.createElement('canvas'), x = c.getContext('2d'), [cx, cy, , w, deg] = D.leaf, cs = Math.cos(deg * rad), sn = Math.sin(deg * rad);
      c.width = c.height = MASK; x.fillStyle = '#000'; x.fillRect(0, 0, MASK, MASK); x.fillStyle = x.strokeStyle = '#fff'; x.lineWidth = 0.7;
      for (let i = 0; i < m.idx.length; i += 3) {
        if (m.turned[m.idx[i] * 4 + 3] !== 127) continue;
        x.beginPath();
        for (let k = 0; k < 3; k++) { const q = m.idx[i + k] * 3, dx = m.p[q] - cx, dy = m.p[q + 1] - cy; x[k ? 'lineTo' : 'moveTo'](((cs * dx + sn * dy) / w + 0.5) * MASK, ((cs * dy - sn * dx) / w + 0.5) * MASK); }
        x.fill(); x.stroke();
      }
      const t = new T.CanvasTexture(c); t.flipY = false;
      return t;
    }
    // before anything is downloaded: can this browser draw it at all? The drawing takes ten values per corner, and an old WebGL two extras
    function context() {
      const want = { alpha: true, antialias: true, premultipliedAlpha: false, depth: true, stencil: true }, c = canvas.getContext('webgl2', want) || canvas.getContext('webgl', want);
      if (!c || c.isContextLost() || c.getParameter(c.MAX_VERTEX_ATTRIBS) < 10) throw new Error('WebGL');
      const two = window.WebGL2RenderingContext && c instanceof WebGL2RenderingContext;
      if (!two && !['EXT_shader_texture_lod', 'OES_standard_derivatives'].every((n) => c.getExtension(n))) throw new Error('WebGL');
      return c;
    }
    function drawn() {                                                     // after the first picture: did it work? The scanner fills the middle
      const c = gl.getContext(), dot = new Uint8Array(4);
      if (c.isContextLost() || !gl.info.programs.every((p) => c.getProgramParameter(p.program, c.LINK_STATUS))) return false;
      if (!canvas.clientWidth) return true;                                // not laid out yet, so nothing was drawn
      c.readPixels(canvas.width >> 1, canvas.height >> 1, 1, 1, c.RGBA, c.UNSIGNED_BYTE, dot);
      return dot[3] > 0;
    }
    async function load() {
      const ctx = context();
      const [buf, img, bump, art, tone] = await Promise.all([bytes(D.base + 'scanner.bin'), ...['leaf.webp', 'leaf-bump.webp', 'boards.webp', 'curve.png'].map(picture), lib()]);
      T = window.THREE;
      gl = new T.WebGLRenderer({ canvas, context: ctx, antialias: true, alpha: true, premultipliedAlpha: false });
      gl.setClearColor(0, 0);
      const tex = (i, sharp) => { const x = new T.Texture(i); x.needsUpdate = true; if (sharp) { x.generateMipmaps = false; x.minFilter = T.LinearFilter; } else x.anisotropy = 8; return x; };
      const parts = [...points(buf), strip()], [leafMap, relief, boardMap, curve] = [tex(img), tex(bump), tex(art), tex(tone, true)], mask = outline(parts.find((m) => m.name === 'leaf'));
      const v3 = (a) => new T.Vector3(...a), M = [], [lx, ly, lz, across, deg] = D.leaf;
      D.mats.forEach(([r, g, b, rough, metal, shiny, glow]) => M.push(new T.Vector4(r, g, b, rough), new T.Vector4(metal, shiny, glow, 0)));
      U = {
        toScreen: { value: new T.Matrix4() }, eye: { value: new T.Vector3() }, up: { value: 1 }, mats: { value: M },
        leafOn: { value: 0 }, leafNear: { value: 0 }, leafAt: { value: new T.Vector4(lx, ly, lz, across) }, leafTurn: { value: new T.Vector2(Math.cos(deg * rad), Math.sin(deg * rad)) },
        lampAt: { value: D.lamps.map((l) => v3(l)) }, lampTo: { value: D.lamps.map((l) => v3(l.slice(3))) }, lampIs: { value: D.lamps.map((l) => v3(l.slice(6))) }, lampR: { value: D.lamps.map((l) => l[9]) },
        curve: { value: curve }, mask: { value: mask }, relief: { value: relief },
      };
      const home = { value: new T.Matrix4() }, jawAt = { value: new T.Matrix4() }, slide = { value: new T.Matrix4() };
      scene = new T.Scene();
      parts.forEach((m) => {
        const kind = m.name === 'board' ? 'BOARD' : m.name === 'leaf' ? 'LEAF' : m.name.endsWith('glass') ? 'GLASS' : 'PLAIN', see = kind === 'GLASS', g = new T.BufferGeometry();
        g.setAttribute('position', new T.BufferAttribute(m.p, 3)); g.setAttribute('turned', new T.BufferAttribute(m.turned, 4, true));
        ['la', 'lb', 'lc', 'ld', 'sa', 'sb', 'sc', 'sd'].forEach((n, i) => g.setAttribute(n, new T.BufferAttribute(m.light[i], 4, true)));
        g.setIndex(new T.BufferAttribute(m.idx, 1));
        const mat = new T.ShaderMaterial({
          uniforms: { ...U, part: m.name.startsWith('jaw') ? jawAt : kind === 'LEAF' ? slide : home, map: { value: kind === 'BOARD' ? boardMap : leafMap } }, vertexShader: VERT, fragmentShader: FRAG,
          defines: { [kind]: 1, MATS: D.mats.length, CURVE: D.curve[0].toFixed(1), REACH: D.curve[1].toFixed(1), MASK: MASK.toFixed(1), BACK: `vec2(${D.boards[0]})`, FRONT: `vec2(${D.boards[1]})` },
          extensions: { shaderTextureLOD: true, derivatives: true }, transparent: see, depthWrite: !see, side: kind === 'LEAF' || kind === 'PLAIN' ? T.DoubleSide : T.FrontSide, toneMapped: false,
        });
        const o = new T.Mesh(g, mat);
        o.frustumCulled = false; o.renderOrder = see ? 3 : kind === 'LEAF' ? 2 : 0;
        if (kind === 'LEAF') {
          const nv = m.p.length / 3, stem = (i) => m.turned[i * 4 + 3] !== 127, loose = Float32Array.from({ length: nv }, (_, i) => m.p[i * 3 + 2]);
          leaf = { g, o, at: 0, sum: new Float32Array(nv * 3), tri: m.idx.filter((_, i) => !stem(m.idx[i - i % 3])), loose, flat: loose.map((z, i) => (stem(i) ? z + D.leaf[6] : flatZ(m.p[i * 3], m.p[i * 3 + 1], z))) };
        }
        if (m.name === 'band') band = { g, at: -1 };
        scene.add(o);
      });
      const f = v3(D.view).multiplyScalar(-1), r = new T.Vector3().crossVectors(f, new T.Vector3(0, 0, 1)).normalize();
      V = { f, r, u: new T.Vector3().crossVectors(r, f), q: new T.Quaternion(), a: new T.Vector3(), b: new T.Vector3(), turn: new T.Matrix4(), back: new T.Matrix4(), v: new T.Vector3(), jawAt, slide,
        stand: new T.Matrix4().makeRotationX(90 * rad).multiply(new T.Matrix4().makeTranslation(...D.axis.map((v) => -v))) };
      cam = new T.PerspectiveCamera(2 * Math.atan(D.sensor / 2 / D.lens * 1000 / 1024) / rad, 1.024, 0.05, 3);
      // a phone may drop the graphics memory while the page is in the background: the picture shows until the model is back
      canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); live = false; box.classList.remove('is-live'); bar.classList.remove('is-on'); expose(false); unplace(); });
      canvas.addEventListener('webglcontextrestored', () => {
        try { live = true; view.draw(); place(spots, 0); box.classList.add('is-live'); bar.classList.add('is-on'); expose(true); go(); } catch (_) { live = false; }
      });
    }
    function draw(dt = 0) {
      const w = canvas.clientWidth, h = canvas.clientHeight;
      if (!w || !h) return false;
      // drawn twice as fine as an ordinary screen shows it, or its thin edges turn into dotted lines; coarser where that is too slow
      slow = dt ? slow * 0.92 + dt * 0.08 : 0;
      if (slow > 0.023 && fine > 1) { fine -= 0.5; slow = 0; }
      const pr = fine;
      if (gl.getPixelRatio() !== pr) gl.setPixelRatio(pr);
      if (canvas.width !== Math.floor(w * pr) || canvas.height !== Math.floor(h * pr)) gl.setSize(w, h, false);
      cam.aspect = w / h; cam.updateProjectionMatrix();
      // the leaf comes in from the right, then the jaw shuts and presses it flat
      const t = 1 - jaw, there = 1 - (1 - Math.min(1, t / 0.52)) ** 2.2, away = (1 - there) * D.away, deg = D.open * (1 - ease(clamp((t - 0.44) / 0.56, 0, 1))), held = 1 - ease(Math.min(1, deg / 10));
      U.up.value = deg / D.open; press(held); bend(U.up.value);
      V.slide.value.makeTranslation(away, -0.1 * away, 0.05 * away);
      U.leafAt.value.set(D.leaf[0] + away, D.leaf[1] - 0.1 * away, D.leaf[2] + 0.05 * away + 0.006 * (1 - held), D.leaf[3]);
      leaf.o.visible = there > 0.001; U.leafOn.value = leaf.o.visible ? 1 : 0; U.leafNear.value = there * there;
      // the scanner turns, the lamps and the camera stand still; everything is worked out as seen from the scanner
      V.turn.makeRotationZ((az + D.first) * rad).multiply(V.stand); V.back.copy(V.turn).invert();
      V.jawAt.value.makeRotationY(-deg * rad); V.v.set(...D.pin).applyMatrix4(V.jawAt.value); V.jawAt.value.setPosition(D.pin[0] - V.v.x, D.pin[1] - V.v.y, D.pin[2] - V.v.z);
      D.lamps.forEach((l, i) => { U.lampAt.value[i].set(l[0], l[1], l[2]).applyMatrix4(V.back); U.lampTo.value[i].set(l[3], l[4], l[5]).transformDirection(V.back); });
      const n = D.path.length, uu = ((az / 360) % 1 + 1) % 1 * n, i = Math.floor(uu) % n, e = uu - Math.floor(uu);
      const [d, ox, oy] = D.path[i].map((v, k) => v + (D.path[(i + 1) % n][k] - v) * e);
      V.q.setFromAxisAngle(V.r, -tilt * rad);
      const at = V.a.copy(V.f).multiplyScalar(-d).applyQuaternion(V.q), above = V.b.copy(V.u).applyQuaternion(V.q);
      cam.position.copy(at).addScaledVector(V.r, ox).addScaledVector(above, oy);
      cam.up.copy(above); cam.lookAt(V.v.copy(cam.position).sub(at)); cam.updateMatrixWorld();
      U.toScreen.value.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse).multiply(V.turn);
      U.eye.value.copy(cam.position).applyMatrix4(V.back);
      gl.render(scene, cam);
      const table = D.seen[jaw <= 0.5 ? 'closed' : 'open'], row = table[Math.round(uu / n * table.length) % table.length];
      spots = D.pins.map((c, k) => {
        const [see, which] = row[k], [inJaw, x, y, z, side] = c[which];
        V.v.set(x, y, z); if (inJaw) V.v.applyMatrix4(V.jawAt.value);
        if (side) V.v.addScaledVector(V.a.copy(V.r).transformDirection(V.back), side);     // beside its part, as the picture shows it
        V.v.applyMatrix4(U.toScreen.value);
        return [(V.v.x + 1) * 50, (1 - V.v.y) * 50, see, which];
      });
      return false;
    }
    return { anyAngle: true, draw, drawn, spots: () => spots, need() {}, load };
  })();

  // ---- the pins: each follows its part, one that is hidden fades out, one that moves to another spot on its part glides there
  const home = pins.map((p) => [p.style.getPropertyValue('--x'), p.style.getPropertyValue('--y')]), on = pins.map(() => null);
  function place(list, dt) {
    let more = false;
    pins.forEach((p, i) => {
      const q = list[i];
      if (!q) return;
      const [x, y, there, spot] = q, was = on[i], see = there && (i < 2 || jaw === 0 || jaw === 1) ? 1 : 0;   // only the jaw's and the hinge's stay on while the leaf sweeps past
      const o = { spot, see, dx: 0, dy: 0 };
      if (was && was.see && see && !reduce) {
        if (was.spot !== spot) { o.dx = was.x - x; o.dy = was.y - y; } else { o.dx = was.dx; o.dy = was.dy; }
        const k = Math.exp(-dt * 11);
        o.dx *= k; o.dy *= k;
        if (Math.abs(o.dx) + Math.abs(o.dy) < 0.2) o.dx = o.dy = 0; else more = true;
      }
      o.x = +x + o.dx; o.y = +y + o.dy; on[i] = o;
      p.style.setProperty('--x', o.x.toFixed(2) + '%'); p.style.setProperty('--y', o.y.toFixed(2) + '%');
      p.classList.toggle('sx-off', !see);
      p.tabIndex = see ? 0 : -1;
      if (see || p === document.activeElement) p.removeAttribute('aria-hidden'); else p.setAttribute('aria-hidden', 'true');
    });
    return more;
  }
  function unplace() {                                                     // back to where they stand on the picture without JS
    pins.forEach((p, i) => { on[i] = null; p.style.setProperty('--x', home[i][0]); p.style.setProperty('--y', home[i][1]); p.classList.remove('sx-off'); p.removeAttribute('aria-hidden'); p.tabIndex = 0; });
  }
  const label = () => { btn.textContent = jawGoal() > 0.5 ? 'Close it on a leaf' : 'Open the jaw'; };
  const jawGoal = () => { const j = [...plan].reverse().find((s) => 'jaw' in s); return j ? j.jaw : jaw; };
  const go = () => { if (!raf && live && visible) raf = requestAnimationFrame(frame); };

  function frame(now) {
    raf = 0;
    if (!live || !visible) { last = 0; return; }
    const dt = last ? Math.min((now - last) / 1000, 0.05) : 0;
    last = now;
    const s = plan[0], wait = view.hold && view.hold();                    // the pictures of the moving jaw are still on their way
    if (s && !held && !wait) {
      if ('jaw' in s && s.jaw === jaw) plan.shift();
      else if ('jaw' in s && (view.anyAngle || (jaw > 0 && jaw < 1) || Math.abs(near(az - faced())) < 0.6)) {
        const was = faced(), by = reduce ? 1 : dt / CLOSING;
        jaw = s.jaw > jaw ? Math.min(s.jaw, jaw + by) : Math.max(s.jaw, jaw - by);
        az = view.anyAngle ? az + faced() - was : faced();                 // somebody may have turned the live model halfway
        if (jaw === s.jaw) plan.shift();
      } else if ('jaw' in s) plan.unshift({ turn: faced() });              // pictures of the moving jaw start at one angle only
      if ('turn' in s && reduce) { az = s.turn; tilt = 0; plan.shift(); }  // there at once
      else if ('turn' in s) {                                              // to that angle, and level again
        const left = near(s.turn - az), k = 1 - Math.exp(-dt * 5.5);
        az += Math.abs(left) < 0.4 ? left : left * k + Math.sign(left) * Math.min(Math.abs(left), 14 * dt);
        tilt = Math.abs(tilt) < 0.2 ? 0 : tilt * (1 - k);
        if (!tilt && Math.abs(near(s.turn - az)) < 0.4) { az = s.turn; plan.shift(); }
      }
    } else if (!held && !s) {
      if (sway >= 0) {                                                     // once, when it first comes into view: a small turn and back
        const was = sway; sway = Math.min(1, sway + dt / 2.6);
        const f = (u) => 20 * Math.sin(Math.PI * u) ** 2;
        az += f(sway) - f(was);
        if (sway >= 1) sway = -1;
      }
      if (Math.abs(spin) > 2) { az += spin * dt; spin *= Math.exp(-dt * 3.4); } else spin = 0;
    }
    az = near(az);
    const more = view.draw(dt), gliding = place(view.spots(), dt);
    if (more || gliding || plan.length || held || spin || sway >= 0) go(); else last = 0;
  }
  function still() { sway = -1; spin = 0; plan = plan.filter((s) => 'jaw' in s); }
  const show = () => {                                                     // turn to the chosen part, opened up if it sits inside
    still();
    if (!plan.length && jaw === 1 && !tilt && Math.abs(near(az - AIM[step])) < 0.4) return go();   // it is showing already
    if (INSIDE[step] && jawGoal() < 0.5) { view.need(1); plan = [{ jaw: 1 }, { turn: AIM[step] }]; } else plan = [...plan, { turn: AIM[step] }];
    label(); go();
  };

  // ---- a finger, the mouse, the arrow keys, the button, the list of parts
  // A finger turns it once it has gone 10 px, more sideways than up or down; anything else belongs to the page. That also holds
  // when it starts on a number: a short tap there still chooses the part.
  let id = null, sx = 0, sy = 0, px = 0, py = 0, pt = 0, quiet = 0;
  const busy = () => !view.anyAngle && jaw > 0 && jaw < 1;
  box.addEventListener('pointerdown', (e) => {
    if (!live || held || !e.isPrimary || (e.pointerType === 'mouse' && e.button)) return;
    id = e.pointerId; sx = e.clientX; sy = e.clientY; spin = 0;
  });
  box.addEventListener('pointermove', (e) => {
    if (e.pointerId !== id) return;
    if (!held) {
      const x = Math.abs(e.clientX - sx), y = Math.abs(e.clientY - sy), mouse = e.pointerType === 'mouse';
      if (!live || (mouse && !e.buttons)) { id = null; return; }
      if (busy()) { sx = e.clientX; sy = e.clientY; return; }
      if (mouse ? (view.anyAngle ? Math.hypot(x, y) : x) < 4 : x < 10 || x <= y) return;
      held = true; still(); if (!view.anyAngle) plan = [];
      hint.classList.add('is-done');
      canvas.setPointerCapture(id);
      px = e.clientX; py = e.clientY; pt = e.timeStamp;
      label(); box.classList.add('is-held'); go();
      return;
    }
    const dx = (e.clientX - px) * 230 / Math.max(260, canvas.clientWidth), dt = Math.max(8, e.timeStamp - pt) / 1000;
    az += dx; spin = 0.6 * spin + 0.4 * clamp(dx / dt, -420, 420);
    if (view.anyAngle && e.pointerType === 'mouse') tilt = clamp(tilt + (e.clientY - py) * 0.12, -TILT, TILT);
    px = e.clientX; py = e.clientY; pt = e.timeStamp; go();
  });
  const release = (e) => {
    if (e.pointerId !== id) return;
    id = null;
    if (!held) return;                                                     // a tap, or a swipe that scrolls the page: nothing happened here
    held = false; quiet = e.timeStamp + 120; box.classList.remove('is-held');
    if (e.type === 'pointercancel' || e.timeStamp - pt > 90 || reduce || plan.length) spin = 0;
    go();
  };
  box.addEventListener('pointerup', release);
  box.addEventListener('pointercancel', release);
  box.addEventListener('click', (e) => { if (e.timeStamp < quiet) { e.stopPropagation(); e.preventDefault(); } }, true);   // the end of a drag is not a tap on a number
  canvas.addEventListener('keydown', (e) => {
    const d = { ArrowLeft: -15, ArrowRight: 15 }[e.key];
    if (!live || !d || e.ctrlKey || e.metaKey || e.altKey || busy()) return;
    e.preventDefault(); still(); hint.classList.add('is-done'); plan = plan.concat({ turn: near(az + d) }); go();
  });
  btn.addEventListener('click', () => {
    if (!live) return;
    const to = jawGoal() > 0.5 ? 0 : 1;
    const round = to ? az < -70 && az > -165 : Math.abs(az - SHUT) > 20;    // from there one would not see the jaw open, or hardly see the leaf
    still(); plan = view.anyAngle && round ? [{ turn: faced() }, { jaw: to }] : [{ jaw: to }];
    view.need(to); label(); go();
  });
  // a tap on a row, a number, a dot or Next writes the part into data-step, also when that part was chosen already: then the
  // scanner turns back to it
  new MutationObserver(() => {
    step = Number(section.dataset.step || 0);
    if (live) show();
  }).observe(section, { attributes: true, attributeFilter: ['data-step'] });

  // ---- load when it is near the screen, draw only while it is on it
  let part = 0;                                                            // how much of it is on the screen
  const greet = () => { if (part > 0.6 && live && !seen) { seen = true; if (!reduce && !step && !plan.length) sway = 0; } };
  const start = new IntersectionObserver((es) => {
    if (!es.some((e) => e.isIntersecting)) return;
    start.disconnect();
    view.load().then(() => {
      live = true; view.draw();
      if (view.drawn && !view.drawn()) throw new Error('nothing drawn');
      place(view.spots(), 0);
      box.classList.add('is-live'); bar.classList.add('is-on');
      expose(true); label();
      if (step) show();                                                    // somebody chose a part before it was here
      greet(); go();
    }).catch(() => { live = false; bar.classList.add('is-off'); });          // the picture stays, without the button
  }, { rootMargin: '500px 0px' });
  start.observe(box);
  new IntersectionObserver((es) => {
    es.forEach((e) => { visible = e.isIntersecting; part = e.intersectionRatio; });
    greet(); last = 0; go();
  }, { threshold: [0, 0.65] }).observe(canvas);
  window.addEventListener('resize', () => { if (live) { view.draw(); place(view.spots(), 0); go(); } });
})();
