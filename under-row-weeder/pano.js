/* The full view of the weeder's two planned cameras: both pictures joined into one that a visitor can look around in.
   Every point of the picture is a direction. Well to the right it is seen from the right camera's own lens, to the left from the left one's; in the middle the eye slides from one lens
   to the other and what lies there is taken to be on the ground, so the grass runs on without a step. Each side shows its own camera only; dark is what neither camera sees.
   One looks around in it: by the buttons, by tapping or dragging the picture, with the arrow keys, or, where the visitor chooses it, by turning around with the phone. The small picture beside it is all of it at once, as a long strip.
   The films are the cameras' own Blender renders; their first picture is the still. The right camera's film is the one of the viewer above.
   No library. Without WebGL2 a still picture stays. Reduced motion: nothing moves by itself, and nothing drives until Play is pressed.
   Concept render: planned, not built. */
function pano(root, again) {
  const fresh = root.cloneNode(true), $ = (s) => root.querySelector(s), $$ = (s) => [...root.querySelectorAll(s)];
  const base = root.dataset.pano, other = root.dataset.panoRight;
  const motion = window.matchMedia('(prefers-reduced-motion: reduce)'), off = new AbortController(), eyes = [], touch = window.matchMedia('(pointer: coarse)').matches;
  const RAD = Math.PI / 180, clamp = (v, a, b) => Math.min(b, Math.max(a, v)), smooth = (u) => { u = clamp(u, 0, 1); return u * u * (3 - 2 * u); }, mix = (a, b, u) => a + (b - a) * u;
  const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], sub = (a, b) => a.map((v, i) => v - b[i]), unit = (a) => { const n = Math.hypot(...a); return a.map((v) => v / n); };
  const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const stage = $('[data-pn-stage]'), main = $('[data-pn-main]'), map = $('[data-pn-map]'), hole = $('[data-pn-hole]'), canvas = $('canvas'), playBtn = $('[data-pn-play]'), bar = $('[data-pn-bar]'), home = $('[data-pn-home]'), dialog = $('dialog');
  const how = $('[data-pn-how]'), ways = $$('[data-pn-way]'), spots = $('[data-pn-spots]'), views = $$('[data-pn-view]'), aheadBtn = $('[data-pn-ahead]'), fullBtn = $('[data-pn-full]'), sayBox = $('[data-pn-say]');
  const WIDE = [18 * RAD, 21 * RAD], FILM = 8, ROW = 2.44, REACH = 6.3;      // from here on to the side it is the lens itself, behind and in front (before the row begins, or its posts would bend); the film's length (s); from one row to the next (m); how far ahead it is shown (m)

  const VERT = `#version 300 es
  out vec2 q; void main() { vec2 p = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2); q = p * 2. - 1.; gl_Position = vec4(q, 0., 1.); }`;
  const FRAG = `#version 300 es
  precision highp float; precision highp int; precision highp sampler2D;
  const float PI = 3.14159265;
  const vec3 MINT = vec3(.373, .890, .631), NIGHT = vec3(.027, .063, .047);
  uniform sampler2D stillL, stillR, filmL, filmR, shade;
  uniform float soil, F, still, marks, px, rowGap, far; uniform int strip; uniform vec2 wide; uniform float flatter, join, tuck, reach;
  uniform vec2 halfPic, went; uniform vec3 lensL, lensR, trunk, post, nose; uniform mat3 camL, camR, eye; uniform vec4 look, frame;      // look: half the width and height of what is shown, and its middle; frame: on the map, how much of it the view beside it shows
  in vec2 q; out vec4 ink;
  vec2 sph(vec3 d) { return vec2(atan(-d.y, d.x) / (2. * PI) + .5, .5 - asin(clamp(d.z, -1., 1.)) / PI); }
  vec3 way(vec2 p) {                                     // the direction at that place of the picture
    p = look.zw + p * look.xy;
    if (strip == 1) return vec3(cos(p.x) / cosh(p.y), -sin(p.x) / cosh(p.y), tanh(p.y));
    float n = dot(p, p) / ((1. + flatter) * (1. + flatter)), c = (sqrt(1. + n - n * flatter * flatter) - n * flatter) / (1. + n);      // between a photo (0: posts stay straight, the edges stretch) and a round lens (1)
    p *= (flatter + c) / (1. + flatter);
    return eye[2] * c + eye[0] * p.x + eye[1] * p.y;
  }
  vec3 into(vec3 v, mat3 m) {                            // where a point falls in a camera's picture (0..1), and how far inside it (its px, corners a little round)
    vec3 k = v * m; float n = max(length(k.xy), 1e-5); vec2 s = k.xy / n * atan(n, k.z) * F, e = abs(s) - (halfPic - 30.);
    return vec3(.5 + .5 * s.x / halfPic.x, .5 - .5 * s.y / halfPic.y, 30. - length(max(e, 0.)) - min(max(e.x, e.y), 0.));
  }
  vec2 ring(vec2 g, vec3 row, float w, float r) { float x = row.x + floor((g.x + w - row.x) / row.y + .5) * row.y - w; return vec2(length(g - vec2(x, row.z)) - r, x); }
  vec3 taps(sampler2D t, vec2 at) {                      // sharp where the picture is squeezed one way only: four spots of half the size
    vec2 x = dFdx(at), y = dFdy(at), a = .125 * x + .375 * y, b = .375 * x - .125 * y; x *= .5; y *= .5;
    return .25 * (textureGrad(t, at + a, x, y) + textureGrad(t, at - a, x, y) + textureGrad(t, at + b, x, y) + textureGrad(t, at - b, x, y)).rgb;
  }
  float least(float a, float b) { float k = 16. * px, h = max(k - abs(a - b), 0.) / k; return min(a, b) - h * h * k * .25; }      // the smaller one, without a kink where they meet
  void main() {
    vec3 d = way(q);
    float t0 = 1. / min(d.z, -.02), tall = lensL.z - soil, side = mix(wide.x, wide.y, smoothstep(-1.2, .3, -d.x * t0));
    float a = atan(-d.y, max(-d.z, 1e-4)), k = smoothstep(0., side, abs(a)) * sign(a), mid = .5 * (lensL.y + lensR.y);
    vec3 O = mix(lensL, lensR, .5 + .5 * k), P = O - d * max(tall * t0, -60.);
    float near = 1. - smoothstep(reach, reach + .6, P.x - lensL.x), band = mix(.05, .006, near), off = P.y - mid - near * join, w = smoothstep(-band, band, -off), by = near * tuck * (1. - smoothstep(0., .35, abs(off)));      // close to the tractor its front stands above the ground and would show twice: there the join is sharp, and the grass on both sides of it closes over what is left of that
    vec3 l = into(P + vec3(0., by, 0.) - lensL, camL), r = into(P - vec3(0., by, 0.) - lensR, camR);
    float deep = mix(l.z / max(fwidth(l.z), 1e-4), r.z / max(fwidth(r.z), 1e-4), w);
    vec3 c = vec3(0.);
    if (still < 1.) c = mix(taps(filmL, l.xy), taps(filmR, r.xy), w);
    if (still > 0.) c = mix(c, mix(taps(stillL, l.xy), taps(stillR, r.xy), w), still);
    // rings on the ground round every trunk and post of both rows, as in the viewer above
    vec2 g = vec2(P.x, w < .5 ? P.y - rowGap : P.y); float on = w < .5 ? went.x : went.y;
    vec2 u = ring(g, trunk, on, .20), v = ring(g, post, on, .21), n = abs(u.x) < abs(v.x) ? u : v;
    float fine = fwidth(n.x) + 1e-5, fat = px * (strip == 1 ? .55 : .9), line = 1. - smoothstep(fat, fat + 1., abs(n.x) / fine);
    vec3 from = normalize(P - (w < .5 ? lensL : lensR)); vec2 hid = textureLod(shade, sph(from), 0.).rg;
    float here = marks * (1. - smoothstep(.2, .6, w < .5 ? hid.y : hid.x)) * step(d.z, -.02) * smoothstep(-.95, -.45, n.y + (w < .5 ? 2. : 0.)) * (1. - smoothstep(5.4, 6.2, n.y)) * step(abs(P.y - mid), rowGap);
    c = mix(c, mix(MINT, vec3(1.), .25), line * here); c = mix(c, MINT, (1. - smoothstep(-fine, 0., n.x)) * here * .14);
    // the edge of what they see; the tractor's own nose counts as dark
    vec2 t = vec2(P.x - nose.x, P.y - mid); float own = (t.x < 0. ? abs(t.y) : length(t)) - nose.y;
    float ahead = far - (P.x - lensL.x), in1 = min(least(deep, own / max(fwidth(own), 1e-5) + 1e3 * (1. - near)), ahead / max(fwidth(ahead), 1e-5));
    if (d.z > -.03 || ahead < -1.5) in1 = -99.;
    vec3 o = mix(NIGHT, c, clamp(in1 + .5, 0., 1.));
    o = mix(o, MINT, (1. - smoothstep(px * .9, px * .9 + 1., abs(in1 + px * .9))) * .95);
    if (frame.x > 0.) {                                  // the map: what the view beside it shows, in a white frame
      float z = flatter + dot(d, eye[2]); vec2 e = abs((1. + flatter) * vec2(dot(d, eye[0]), dot(d, eye[1])) / max(z, .3)) - frame.xy; float b = max(e.x, e.y) + 20. * max(0., .5 - z), fb = max(fwidth(b), 1e-4);      // what lies behind the viewer is outside
      o = mix(o, o * .5, clamp(b / fb + .5, 0., 1.)); o = mix(o, vec3(1.), 1. - smoothstep(px * .8, px * .8 + 1., abs(b) / fb));
    }
    ink = vec4(o, 1.);
  }`;

  const gl = again < 4 && canvas.getContext('webgl2', { antialias: false, alpha: true, powerPreference: 'high-performance' });
  if (!gl) { canvas.remove(); return; }
  const prog = gl.createProgram();
  for (const [t, s] of [[gl.VERTEX_SHADER, VERT], [gl.FRAGMENT_SHADER, FRAG]]) {
    const o = gl.createShader(t);
    gl.shaderSource(o, s); gl.compileShader(o);
    if (!gl.getShaderParameter(o, gl.COMPILE_STATUS) && !gl.isContextLost()) throw new Error(gl.getShaderInfoLog(o));
    gl.attachShader(prog, o);
  }
  gl.linkProgram(prog);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS) && !gl.isContextLost()) throw new Error(gl.getProgramInfoLog(prog));
  gl.useProgram(prog); gl.bindVertexArray(gl.createVertexArray());
  const at = {}, u = (n) => (n in at ? at[n] : (at[n] = gl.getUniformLocation(prog, n)));
  const texture = (mips, wrap) => {
    const t = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, t);
    [[gl.TEXTURE_WRAP_S, wrap ? gl.REPEAT : gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_MIN_FILTER, mips ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR]].forEach(([k, v]) => gl.texParameteri(gl.TEXTURE_2D, k, v));
    return t;
  };
  const blank = texture(false, false);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([12, 24, 18, 0]));
  async function load(url, mips, wrap) {
    const r = await fetch(url);
    if (!r.ok) throw new Error(url);
    const bmp = await createImageBitmap(await r.blob(), { colorSpaceConversion: 'none', premultiplyAlpha: 'none' }), t = texture(mips, wrap);
    gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl.NONE);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, bmp);
    if (mips) gl.generateMipmap(gl.TEXTURE_2D);
    bmp.close();
    return t;
  }

  // ---------------------------------------------------------------- the scene
  let D = null, dead = false, B = null, T = null, mid = 0, half = 0, tall = 0;     // B: how the two cameras lie; mid: the tractor's middle; half: from there to a lens; tall: how high the lenses are
  const basis = (f) => { const r = unit([f[1], -f[0], 0]); return [r, cross(r, f), f]; };                // which way a picture lies: its right, its up, straight in
  const facing = (yaw, down) => [Math.cos(down * RAD) * Math.cos(yaw * RAD), -Math.cos(down * RAD) * Math.sin(yaw * RAD), -Math.sin(down * RAD)];
  const slide = (a, x) => smooth(Math.abs(a) / mix(WIDE[0], WIDE[1], smooth((x + 1.2) / 1.5))) * Math.sign(a);      // x: how far ahead of the lens, in lens heights
  function wayTo(P) {                                                      // the direction in which a point of the scene lies in the joined picture (the other way round than the shader)
    const right = P[1] < mid, C = D.lens[right ? 0 : 1], g = P[2] > D.soil ? C.map((c, i) => c + (P[i] - c) * (C[2] - D.soil) / (C[2] - P[2])) : P, s = mid - g[1], x = (g[0] - C[0]) / tall;
    let a = -89 * RAD, b = 89 * RAD;
    for (let i = 0; i < 40; i++) { const m = (a + b) / 2; if (half * slide(m, x) + tall * Math.tan(m) < s) a = m; else b = m; }
    return unit(sub(g, [C[0], mid - half * slide(a, x), C[2]]));
  }
  // ---------------------------------------------------------------- what is shown: the view (which way, how much), and the strip in the small picture (from where to where, in the shader's own measure)
  const TOP = .16, FLOOR = -1.95, AHEAD = () => ({ yaw: 0, down: W > H * 1.25 ? 40 : 34 }), LOW = 20, HIGH = 82;
  const VIEWS = { left: () => ({ yaw: -66, down: 48 }), ahead: AHEAD, right: () => ({ yaw: 66, down: 48 }), tool: () => ({ yaw: W > H * 1.25 ? 130 : 142, down: 42 }) };      // the buttons
  const SET = { flat: .15, fov: 98, nose: [-.15, .13], join: -.07, tuck: .05, reach: .9 };                               // flat: see way() in the shader; nose: from how far ahead of the lenses the tractor's front counts as dark, and half its width; join: how far left of the middle the pictures meet close to it, where the post of the kit stands to the right, tuck: by how much the grass closes over it, reach: how far ahead of the lenses that goes on (m)
  let view = null, W = 1, H = 1, box = null, dpr = 1, raf = 0, dirty = false;                             // W, H: the part of the stage with the main picture; box: where that and the map lie in it
  const stripIn = (w, h) => { const y = (TOP - FLOOR) / 2, x = Math.min(y * w / h, 179 * RAD); return { w: x, h: x * h / w, x: 0, y: (TOP + FLOOR) / 2 }; };      // all of it, in a box that size
  const plane = (d, E) => { const z = SET.flat + dot(d, E[2]); return z < .12 ? null : [0, 1].map((i) => (1 + SET.flat) * dot(d, E[i]) / z); };
  function close(yaw, down) { const t = (W > H * 1.25 ? SET.fov : W > H * .85 ? 84 : 94) * RAD / 2, s = (1 + SET.flat) * Math.sin(t) / (SET.flat + Math.cos(t)), w = W >= H ? s : s * W / H; return { yaw, down, w, h: w * H / W }; }
  const axes = () => view.E || basis(facing(view.yaw, view.down));
  const spot = (d) => {                                                     // a direction -> the place on the main picture (css px), or nothing
    const p = plane(d, axes());
    return p && [(p[0] / view.w * .5 + .5) * W, (.5 - p[1] / view.h * .5) * H];
  };
  const onStrip = (S, x, y) => { const m = S.y + (1 - 2 * y) * S.h; return { yaw: (S.x + (2 * x - 1) * S.w) / RAD, down: -Math.asin(Math.tanh(m)) / RAD }; };      // and back: which way a place of the strip lies
  function aim(x, y) {                                                      // and which way a place of the main picture lies: the shader's way() again
    const F = SET.flat, E = axes(), p = [(2 * x - 1) * view.w, (1 - 2 * y) * view.h], n = (p[0] * p[0] + p[1] * p[1]) / ((1 + F) * (1 + F)), c = (Math.sqrt(1 + n - n * F * F) - n * F) / (1 + n), k = (F + c) / (1 + F);
    const d = E[2].map((v, i) => v * c + k * (E[0][i] * p[0] + E[1][i] * p[1]));
    return { yaw: Math.atan2(-d[1], d[0]) / RAD, down: -Math.asin(clamp(d[2], -1, 1)) / RAD };
  }

  // ---------------------------------------------------------------- the two films
  const films = {};                                                         // want = it should be running; fresh = it has shown a picture since the last start
  let still = 1;
  function film(name) {
    const had = films[name];
    if (had && !had.broken) return had;
    if (had) had.v.remove();
    const v = document.createElement('video'), o = films[name] = { v, tex: had ? had.tex : texture(true, false), t: 0, fresh: false };
    v.muted = v.playsInline = v.loop = true; v.preload = 'auto'; v.setAttribute('muted', ''); v.setAttribute('playsinline', ''); v.setAttribute('aria-hidden', 'true'); v.tabIndex = -1; v.className = 'rc-film';
    root.prepend(v);                                                        // in the page, or an iPhone stops feeding it to the picture
    const files = (v.canPlayType('video/webm; codecs="av01.0.08M.08"') === 'probably' ? ['webm', 'mp4'] : ['mp4']).map((type) => `${name === 'left' ? `${base}/left` : other}.${type}`);
    v.addEventListener('error', () => { if (dead || films[name] !== o) return; if (files.length) { v.src = files.shift(); prime(o); } else { o.broken = true; if (o.want) trouble(new Error(`${name}: the film broke off`), run); } });
    v.addEventListener('pause', () => { if (o.want && v.paused && !document.hidden) pause(); });                     // not by us: a phone can stop one of the two by itself. Then both stop
    v.addEventListener('waiting', () => setTimeout(() => { if (o.want && !busy && !dead && !v.paused && v.readyState < 3) play(); }, 800));      // the line is too slow for one of them: both wait for it
    v.src = files.shift();
    const take = (t) => {                                                   // the picture and its time go together, so the rings never run ahead of what is shown
      if (v.readyState < 2 || dead) return false;
      gl.activeTexture(gl.TEXTURE0 + 7); gl.bindTexture(gl.TEXTURE_2D, o.tex);
      gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl.BROWSER_DEFAULT_WEBGL);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, v); gl.generateMipmap(gl.TEXTURE_2D);
      if (!o.sound && gl.getError()) return false;                          // the graphics did not take it
      o.sound = true; o.t = t; o.fresh = true;
      if (name === 'right') keep();
      wake();
      return true;
    };
    const calls = 'requestVideoFrameCallback' in v;                          // the browser says when there is a new picture; where it can't or doesn't, we look for one ourselves
    let was = -1, last = 0, looking = false;
    if (calls) { const each = (_, m) => { if (take(m.mediaTime)) last = performance.now(); v.requestVideoFrameCallback(each); }; v.requestVideoFrameCallback(each); }
    const look = () => {
      if (dead || v.paused) { looking = false; return; }
      if (v.currentTime !== was && (!calls || performance.now() - last > 400)) { was = v.currentTime; take(was); }
      requestAnimationFrame(look);
    };
    v.addEventListener('playing', () => { if (!looking) { looking = true; look(); } });
    return o;
  }
  const prime = (o) => o.v.play().then(() => { if (!o.want) o.v.pause(); }).catch(() => {});       // inside the visitor's tap: a phone loads a film only once it was asked to play
  const ready = (o, my) => new Promise((ok, no) => { const t0 = performance.now(); (function look() { if (dead || my !== run) no(new Error('over')); else if (o.v.readyState >= 3) ok(); else if (o.broken || performance.now() - t0 > 30000) no(new Error('no film')); else setTimeout(look, 40); })(); });
  function keep() {                                                         // the left film in step with the right one: a little faster or slower, or a jump when far apart
    const a = films.right, b = films.left;
    if (!b || !b.want || b.v.paused || b.v.seeking) return;
    const d = ((b.v.currentTime - a.v.currentTime + 1.5 * FILM) % FILM) - FILM / 2;
    if (Math.abs(d) > .5) { b.v.currentTime = a.v.currentTime; b.v.playbackRate = 1; } else b.v.playbackRate = Math.abs(d) < .03 ? 1 : 1 - clamp(d, -.2, .2);
  }

  // ---------------------------------------------------------------- one picture
  const tags = Object.fromEntries($$('[data-pn-tag]').map((el) => [el.dataset.pnTag, el]));
  let solid = [], taken = [];                                                // what a sign must not lie on: the button, the label, the small picture; and the signs already there
  const free = (l, t, r, b) => ![...solid, ...taken].some((s) => l < s[2] && r > s[0] && t < s[3] && b > s[1]);
  const around = () => { const a = main.getBoundingClientRect(); solid = [playBtn, $('.wd-concept'), map].map((el) => el.getBoundingClientRect()).filter((r) => r.width).map((r) => [r.left - a.left - 5, r.top - a.top - 5, r.right - a.left + 5, r.bottom - a.top + 5]); };
  function put(el, p, dx, dy, pin, room = 4) {                                        // a sign by a point of the picture; pin: a line goes down to the thing it names
    const w = el.offsetWidth, h = el.offsetHeight, left = p ? clamp(p[0] - w / 2 + dx, 8, W - w - 8) : 0, top = p ? clamp(p[1] - h / 2 + dy, 8, H - h - 8) : 0;
    const show = p && p[0] > room && p[0] < W - room && p[1] > room && p[1] < H - room && free(left, top, left + w, top + h);
    el.style.opacity = show ? 1 : 0;
    if (!show) return;
    taken.push([left - 6, top - 4, left + w + 6, top + h + 4]); if (pin) taken.push([p[0] - 7, top, p[0] + 7, p[1] + 7]);
    el.style.transform = `translate(${left.toFixed(1)}px,${top.toFixed(1)}px)`;
    if (pin) { el.style.setProperty('--x', `${clamp(p[0] - left, 7, w - 7).toFixed(1)}px`); el.style.setProperty('--y', `${Math.max(0, p[1] - top - h).toFixed(1)}px`); }
  }
  const PLACES = [[57, 19], [50, 26], [60, 28], [42, 23], [30, 13], [150, 16], [138, 13], [155, 21], [166, 14], [33, 9], [27, 16], [167, 8], [25, 15], [23, 12], [172, 10], [174, 12]], DARK = PLACES.length;      // where the dark above each camera's picture has room for its name (degrees to the side, and down)
  PLACES.push([166, 30], [160, 34], [150, 34], [140, 42], [120, 48], [70, 50], [100, 60]);         // and if none of those is in view: on the picture itself
  function names() {                                                        // a name stays in one place as long as that is in view; both names at the same height where they can be
    const two = [tags.left, tags.right], w = Math.max(...two.map((el) => el.offsetWidth)) / 2 + 8, h = tags.left.offsetHeight / 2 + 8;
    const at = [-1, 1].map((side) => PLACES.map(([a, d]) => { const p = spot(facing(side * a, d)); return p && p[0] > w && p[0] < W - w && p[1] > h && p[1] < H - h && free(p[0] - w, p[1] - h, p[0] + w, p[1] + h) ? p : null; }));
    const both = (n) => n < DARK && at[0][n] && at[1][n], same = two[0].at === two[1].at && both(two[0].at) ? two[0].at : PLACES.findIndex((_, n) => both(n));
    two.forEach((el, i) => {
      if (same >= 0) el.at = same; else if (!at[i][el.at] || el.at >= DARK) el.at = at[i].findIndex(Boolean);
      el.classList.toggle('is-bare', el.at < DARK);
      put(el, at[i][el.at], 0, 0);
    });
  }
  let on = false;                                                            // is any of it on the screen
  function wake() { dirty = true; if (!raf && !dead && on) raf = requestAnimationFrame(() => { raf = 0; if (dirty) draw(); }); }
  function measure() {
    const a = stage.getBoundingClientRect(), l = stage.clientLeft, t = stage.clientTop, rect = (el) => { const r = el.getBoundingClientRect(); return [r.left - a.left - l, r.top - a.top - t, r.width, r.height]; };
    const w0 = Math.max(1, stage.clientWidth), h0 = Math.max(1, stage.clientHeight);
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    box = { all: [w0, h0], main: rect(main), map: rect(hole) };
    [W, H] = [Math.max(1, box.main[2]), Math.max(1, box.main[3])];
    around();
    const w = Math.round(w0 * dpr), h = Math.round(h0 * dpr);
    if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
  }
  function draw() {
    dirty = false;
    if (dead || !T || !view) return;
    const E = axes(), start = D.length * (D.frame - 1) / D.frames, went = ['left', 'right'].map((n) => start + (films[n] && still < 1 ? films[n].t / FILM * D.length : 0));
    for (const [n, v] of [['soil', D.soil], ['F', D.f], ['still', still], ['marks', 1], ['px', dpr], ['rowGap', ROW], ['far', REACH], ['flatter', SET.flat], ['join', SET.join], ['tuck', SET.tuck], ['reach', SET.reach]]) gl.uniform1f(u(n), v);
    gl.uniform2fv(u('wide'), WIDE); gl.uniform2fv(u('halfPic'), D.half); gl.uniform2fv(u('went'), went);
    gl.uniform3fv(u('lensL'), D.lens[1]); gl.uniform3fv(u('lensR'), D.lens[0]); gl.uniform3fv(u('trunk'), D.trunks); gl.uniform3fv(u('post'), D.posts); gl.uniform3fv(u('nose'), [D.lens[0][0] + SET.nose[0], SET.nose[1], 0]);
    gl.uniformMatrix3fv(u('camL'), false, B[1].flat()); gl.uniformMatrix3fv(u('camR'), false, B[0].flat()); gl.uniformMatrix3fv(u('eye'), false, E.flat());
    [['stillL', T.stillL], ['stillR', T.stillR], ['filmL', films.left && films.left.tex], ['filmR', films.right && films.right.tex], ['shade', T.shade]].forEach(([n, t], i) => { gl.activeTexture(gl.TEXTURE0 + i); gl.bindTexture(gl.TEXTURE_2D, t || blank); gl.uniform1i(u(n), i); });
    gl.activeTexture(gl.TEXTURE0 + 7);
    gl.disable(gl.SCISSOR_TEST); gl.clearColor(.027, .063, .047, 1); gl.clear(gl.COLOR_BUFFER_BIT); gl.enable(gl.SCISSOR_TEST);
    const paint = ([x, y, w, h], S, frame) => {
      const r = [Math.round(x * dpr), Math.round((box.all[1] - y - h) * dpr), Math.round(w * dpr), Math.round(h * dpr)];
      gl.viewport(...r); gl.scissor(...r);
      gl.uniform1i(u('strip'), S ? 1 : 0); gl.uniform4fv(u('look'), S ? [S.w, S.h, S.x, S.y] : [view.w, view.h, 0, 0]); gl.uniform4fv(u('frame'), frame ? [view.w, view.h, 0, 0] : [0, 0, 0, 0]);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    };
    paint(box.main); if (box.map[2] > 0) paint(box.map, stripIn(box.map[2], box.map[3]), true);
    const x = D.lens[0][0], small = Math.min(1, W / 1000), ground = (a, y, z) => spot(wayTo([x + a, mid + y, z]));
    taken = [];
    put(tags.tool, spot(wayTo([D.tool[0], D.tool[1], D.tool[2] + .25])), 0, -40 - 26 * small, true, 26);
    names();
    put(tags.front, ground(1.6, 0, D.soil), 0, 0);
    views.forEach((el) => { const v = VIEWS[el.dataset.pnView](), on = Math.abs(((view.yaw - v.yaw) % 360 + 540) % 360 - 180) < 16 && Math.abs(view.down - v.down) < 14; if (el.getAttribute('aria-pressed') !== String(on)) el.setAttribute('aria-pressed', on); });
  }

  // ---------------------------------------------------------------- moving the view
  let job = 0, glide = 0;
  const over = (my) => { if (my !== job || dead) throw new Error('over'); };
  const during = (ms, f, my) => new Promise((ok, no) => {                   // f goes from 0 to 1; stops when something newer has started
    const t0 = performance.now();
    (function step(now) {
      if (my !== job || dead) { no(new Error('over')); return; }
      const v = ms ? clamp((now - t0) / ms, 0, 1) : 1;
      f(v); wake();
      if (v < 1) requestAnimationFrame(step); else ok();
    })(t0);
  });
  const quiet = (e) => { if (e.message !== 'over') throw e; };
  async function go(to, ms, my) {
    const a = { ...view }, turn = ((to.yaw - a.yaw) % 360 + 540) % 360 - 180;
    await during(motion.matches ? 0 : ms, (v) => { const e = motion.matches ? 1 : smooth(v); view = close(a.yaw + turn * e, mix(a.down, to.down, e)); }, my);
  }
  const fills = !!dialog.showModal;                                          // an old browser can't fill the screen
  function buttons(why) {                                                   // which of them make sense now, and what the line of text says; why: a way of looking that didn't work out
    how.hidden = !touch || !canSense; spots.hidden = asked; aheadBtn.hidden = !asked; fullBtn.hidden = dialog.open || !fills;
    ways.forEach((el) => { el.setAttribute('aria-pressed', (el.dataset.pnWay === 'phone') === asked); });
    const t = why || (asked ? sayBox.dataset.phone : touch ? sayBox.dataset.touch : sayBox.dataset.mouse);
    if (sayBox.textContent !== t) sayBox.textContent = t;
  }
  function lookAt(yaw, down, ms = 900) { if (!view) return; const my = ++job; glide = 0; touring = false; busyView = true; go({ yaw, down: clamp(down, LOW, HIGH) }, ms, my).catch(quiet).finally(() => { if (my === job) busyView = false; }); }

  // by hand
  let drag = null;
  const per = () => 2 * view.w / W / RAD, place = (e, el) => { const r = el.getBoundingClientRect(); return [(e.clientX - r.left) / r.width, (e.clientY - r.top) / r.height]; };      // per: degrees for one pixel, in the middle of the picture
  function turn(dx, dy) {
    if (sensing) heading += dx * per();                                     // the picture goes with the finger, as it does without the phone
    else view = close(view.yaw - dx * per() / Math.max(.4, Math.cos(view.down * RAD)), clamp(view.down - dy * per(), LOW, HIGH));
    wake();
  }
  canvas.addEventListener('pointerdown', (e) => { if (!view || e.pointerType === 'mouse' && e.button) return; glide = 0; drag = { x: e.clientX, y: e.clientY, t: performance.now(), v: [0, 0] }; canvas.setPointerCapture(e.pointerId); });
  canvas.addEventListener('pointermove', (e) => {
    if (!drag) return;
    const dx = e.clientX - drag.x, dy = e.clientY - drag.y, finger = e.pointerType === 'touch' && !dialog.open;                 // a finger moving up and down scrolls the page, unless the viewer fills the screen
    if (!drag.on) {
      if (finger ? Math.abs(dx) < 6 || Math.abs(dx) < Math.abs(dy) : Math.hypot(dx, dy) < 4) return;
      drag.on = true; job++; touring = busyView = false;
    }
    turn(dx, finger ? 0 : dy);
    const now = performance.now(), dt = Math.max(8, now - drag.t);
    drag = { on: true, x: e.clientX, y: e.clientY, t: now, v: [mix(drag.v[0], dx / dt, .5), mix(drag.v[1], finger ? 0 : dy / dt, .5)] };
  });
  canvas.addEventListener('pointerup', (e) => {
    const d = drag; drag = null;
    if (!d) return;
    if (!d.on) { if (!sensing) { const p = aim(...place(e, main)); lookAt(p.yaw, p.down); } return; }      // a tap: look there
    if (motion.matches || performance.now() - d.t > 80 || Math.hypot(...d.v) < .05) return;
    let [vx, vy] = d.v, last = performance.now();                           // it runs on a little
    const my = glide = Math.random();
    (function run(now) { const dt = Math.min(40, now - last); last = now; if (glide !== my || dead) return; turn(vx * dt, vy * dt); vx *= Math.exp(-dt / 260); vy *= Math.exp(-dt / 260); if (Math.hypot(vx, vy) > .01) requestAnimationFrame(run); })(last);
  });
  let held = null;                                                          // the small picture: a tap or a drag looks there; there too a finger moving up or down scrolls the page
  const jump = (e, ms) => { const p = onStrip(stripIn(box.map[2], box.map[3]), ...place(e, hole)); if (sensing) { heading += view.yaw - p.yaw; return; } lookAt(p.yaw, p.down, ms); };
  hole.addEventListener('pointerdown', (e) => {
    if (!view || e.pointerType === 'mouse' && e.button) return;
    e.preventDefault(); held = { x: e.clientX, y: e.clientY, on: e.pointerType === 'mouse' }; hole.setPointerCapture(e.pointerId);
    if (held.on) jump(e, 500);
  });
  hole.addEventListener('pointermove', (e) => {
    if (!held) return;
    const dx = e.clientX - held.x, dy = e.clientY - held.y;
    if (held.on ? !dx && !dy : dialog.open ? Math.hypot(dx, dy) < 4 : Math.abs(dx) < 6 || Math.abs(dx) < Math.abs(dy)) return;
    held = { x: e.clientX, y: e.clientY, on: true }; jump(e, 0);
  });
  hole.addEventListener('pointerup', (e) => { if (held && !held.on) jump(e, 500); held = null; });
  hole.addEventListener('pointercancel', () => { held = null; });
  canvas.addEventListener('pointercancel', () => { drag = null; });
  canvas.addEventListener('keydown', (e) => {
    const s = { ArrowLeft: [-8, 0], ArrowRight: [8, 0], ArrowUp: [0, -6], ArrowDown: [0, 6] }[e.key];
    if (!s || !view) return;
    e.preventDefault(); job++; touring = busyView = false; glide = 0;
    view = close(view.yaw + s[0], clamp(view.down + s[1], LOW, HIGH)); wake();
  });

  // by moving the phone. Which way it points comes as three angles; from them the way its back looks, its right and its up, turned so that the way it pointed at the start is straight ahead
  const canSense = typeof DeviceOrientationEvent !== 'undefined';
  let sensing = false, heading = 0, mark = false, asked = false, busyView = false;
  function onPhone(e) {
    if (e.alpha == null || dead) return;
    if (!sensing) { if (!asked) return; sensing = true; mark = true; job++; touring = busyView = false; }
    const [a, b, c, o] = [e.alpha, e.beta, e.gamma, (window.screen.orientation && window.screen.orientation.angle) || 0].map((v) => v * RAD), [ca, sa, cb, sb, cg, sg] = [Math.cos(a), Math.sin(a), Math.cos(b), Math.sin(b), Math.cos(c), Math.sin(c)];
    const X = [ca * cg - sa * sb * sg, sa * cg + ca * sb * sg, -cb * sg], Y = [-sa * cb, ca * cb, sb], Z = [ca * sg + sa * sb * cg, sa * sg - ca * sb * cg, cb * cg];      // the phone's own right, top and front, seen from the ground (east, north, up)
    const f = Z.map((v) => -v), r = X.map((v, i) => v * Math.cos(o) - Y[i] * Math.sin(o)), up = X.map((v, i) => v * Math.sin(o) + Y[i] * Math.cos(o));
    if (mark) { const g = Math.abs(f[2]) > .94 ? up : f; heading = Math.atan2(g[0], g[1]) / RAD; mark = false; }
    if (busyView || !on) return;
    const h = heading * RAD, here = (v) => [v[0] * Math.sin(h) + v[1] * Math.cos(h), -v[0] * Math.cos(h) + v[1] * Math.sin(h), v[2]];
    const E = [here(r), here(up), here(f)];
    view = { ...close(Math.atan2(-E[2][1], E[2][0]) / RAD, -Math.asin(clamp(E[2][2], -1, 1)) / RAD), E };
    wake();
  }
  async function startSensing() {                                           // called first thing in the tap: an iPhone asks for permission here
    if (asked) return;
    try { if (typeof DeviceOrientationEvent.requestPermission === 'function' && await DeviceOrientationEvent.requestPermission() !== 'granted') throw 0; } catch { if (!dead) buttons(sayBox.dataset.denied); return; }
    if (asked || dead) return;                                              // while the phone was asking
    asked = true; window.addEventListener('deviceorientation', onPhone); buttons();
    setTimeout(() => { if (asked && !sensing && !dead) stopSensing(sayBox.dataset.none); }, 2000);      // a tablet or an older phone may have nothing to tell
  }
  function stopSensing(why) { asked = sensing = false; window.removeEventListener('deviceorientation', onPhone); if (view && view.E) { view = close(view.yaw, clamp(view.down, LOW, HIGH)); wake(); } buttons(why); }

  // ---------------------------------------------------------------- filling the screen
  function open() { if (dialog.open) return; $('[data-pn-in]').append(stage, bar); dialog.showModal(); document.documentElement.classList.add('pn-lock'); buttons(); fit(); }
  dialog.addEventListener('close', () => {
    home.append(stage, bar); document.documentElement.classList.remove('pn-lock');
    if (dead) return;
    buttons(); fit(); fullBtn.focus({ preventScroll: true });
  });
  $('[data-pn-close]').addEventListener('click', () => dialog.close());
  function fit() { if (!view) return; measure(); const E = view.E; view = close(view.yaw, view.down); if (E) view.E = E; draw(); }      // the stage has a new size: the same view in it

  // ---------------------------------------------------------------- driving
  let want = false, busy = false, seen = false, begun = false, touring = false, toured = false, run = 0, calm = 0;
  const show = () => { playBtn.textContent = !want ? 'Play the render' : busy ? 'Starting…' : 'Pause'; playBtn.classList.toggle('is-on', want && !busy); playBtn.classList.toggle('is-wait', want && busy); if (view) { around(); wake(); } };
  const rest = () => Object.values(films).forEach((o) => { o.want = false; o.v.pause(); });
  const soon = (p) => Promise.race([p, new Promise((_, no) => setTimeout(() => no(new Error('no film')), 8000))]);
  async function play() {
    const my = ++run;
    want = true; busy = false; rest(); show();
    document.dispatchEvent(new CustomEvent('rc-play', { detail: root }));    // the viewer above stops
    const two = [film('right'), film('left')], slow = setTimeout(() => { if (my === run) { busy = true; show(); } }, 250), gone = () => { if (my !== run || dead) throw new Error('over'); };
    try {
      two.forEach((o) => { if (still > 0) o.fresh = false; if (o.v.readyState < 3) prime(o); });      // neither runs before both can
      await Promise.all(two.map((o) => ready(o, my))); gone();
      if (still > 0) two.forEach((o) => { if (o.v.currentTime > .3) o.v.currentTime = 0; });
      two.forEach((o) => { o.want = true; });
      await soon(Promise.all(two.map((o) => o.v.play()))); gone();
      for (const t0 = performance.now(); !two.every((o) => o.fresh) && performance.now() - t0 < 4000;) { await new Promise((r) => setTimeout(r, 10)); gone(); }
      if (!two.every((o) => o.fresh)) throw new Error('no picture');         // the still stays rather than a black picture
      clearTimeout(slow); busy = false; show();
      const from = still, t0 = performance.now();
      while (still > 0) { still = Math.max(0, from - (performance.now() - t0) / 180); wake(); await new Promise((r) => requestAnimationFrame(r)); gone(); }
      if (!toured && !motion.matches && !sensing && job === calm) tour().catch(quiet);
    } catch (e) { clearTimeout(slow); trouble(e, my); }
  }
  function trouble(e, my) {                                                 // my: the start it belongs to. One that was given up has no say any more
    if (dead || my !== run || e.message === 'over') return;
    console.warn('full view:', e.message);
    run++; want = busy = false; if (touring) { job++; touring = false; }
    rest(); still = 1; wake(); show();                                      // the still comes back; the next press starts a film that broke off anew
  }
  async function tour() {                                                   // the first time, if nobody has touched it yet: along the row on the right back to the tool, and round by the left row to the front again
    const my = ++job;
    toured = touring = true;
    try {
      await during(1600, () => {}, my);
      await go({ yaw: 62, down: 50 }, 2800, my);
      await go(VIEWS.tool(), 3200, my); await during(1600, () => {}, my);
      await go({ yaw: 236, down: 52 }, 2800, my); await go({ yaw: 298, down: 50 }, 2200, my);
      await go(AHEAD(), 2400, my);
      view = close(0, AHEAD().down);
    } finally { if (my === job) touring = false; }
  }
  function pause() { run++; want = busy = false; if (touring) { job++; touring = false; } rest(); if (still > 0 && still < 1) { still = 0; wake(); } show(); }
  playBtn.addEventListener('click', () => (want ? pause() : play()));
  document.addEventListener('rc-play', (e) => { if (e.detail !== root && want) pause(); }, { signal: off.signal });
  ways.forEach((el) => el.addEventListener('click', () => (el.dataset.pnWay === 'phone' ? startSensing() : stopSensing())));
  views.forEach((el) => el.addEventListener('click', () => { const v = VIEWS[el.dataset.pnView](); lookAt(v.yaw, v.down); }));
  aheadBtn.addEventListener('click', () => { mark = true; });
  fullBtn.addEventListener('click', open);

  // ---------------------------------------------------------------- start: when it comes near the screen
  canvas.addEventListener('webglcontextlost', () => {                       // a phone takes the graphics away from a page that was long out of sight: the still comes back, then it starts afresh
    if (dead) return;
    end(); root.replaceWith(fresh);
    if (again < 4) setTimeout(() => startPano(fresh, again + 1), 700);
  });
  function end() {                                                          // nothing of it stays behind
    stopSensing(); dead = true; job++; run++; rest(); off.abort(); eyes.forEach((o) => o.disconnect());
    if (dialog.open) dialog.close();
    document.documentElement.classList.remove('pn-lock');
    Object.values(films).forEach((o) => { o.v.removeAttribute('src'); o.v.load(); });
    const x = gl.getExtension('WEBGL_lose_context'); if (x) x.loseContext();
  }
  async function begin() {
    D = await (await fetch(root.dataset.panoScene)).json();
    mid = (D.lens[0][1] + D.lens[1][1]) / 2; half = (D.lens[1][1] - D.lens[0][1]) / 2; tall = D.lens[0][2] - D.soil;
    B = [basis(D.look.ang), basis([D.look.ang[0], -D.look.ang[1], D.look.ang[2]])];
    const [stillL, stillR, shade] = await Promise.all([load(`${base}/left.webp`, true), load(`${base}/right.webp`, true), load(root.dataset.panoShade, false, true)]);
    if (dead) return;
    T = { stillL, stillR, shade };
    buttons(); measure(); view = close(0, AHEAD().down); draw();
    if (gl.getError() && !gl.isContextLost()) throw new Error('the graphics refuse it');
    const size = new ResizeObserver(() => { if (!dead) fit(); }); size.observe(stage); eyes.push(size);
    root.classList.add('is-live'); canvas.tabIndex = 0; canvas.removeAttribute('aria-hidden'); bar.hidden = playBtn.hidden = false; show(); document.fonts.ready.then(wake);
  }
  let part = 0;                                                             // how much of the stage is on the screen
  function sight() {
    const was = seen;
    on = part > 0 && !document.hidden; seen = part >= .15 && !document.hidden;
    if (dead) return;
    if (on && dirty) wake();
    if (seen && !was && want) play();
    if (seen || !was) return;
    glide = 0;                                                              // out of sight, or behind another page, nothing runs and nothing is drawn; it goes on when it comes back
    if (touring) { job++; touring = toured = false; calm = job; }
    if (want) { run++; busy = false; rest(); }
  }
  const watch = new IntersectionObserver((es) => { const e = es[es.length - 1]; part = e.isIntersecting ? e.intersectionRatio : 0; sight(); }, { threshold: [0, .15] });
  watch.observe(stage); document.addEventListener('visibilitychange', sight, { signal: off.signal });
  motion.addEventListener('change', () => { if (!motion.matches) return; glide = 0; if (touring) { job++; touring = false; } }, { signal: off.signal });      // from now on nothing moves by itself
  const near = new IntersectionObserver((es) => { if (begun || dead || !es.some((e) => e.isIntersecting)) return; begun = true; near.disconnect(); begin().catch((err) => { console.warn('full view:', err.message); if (!dead) { end(); canvas.remove(); } }); }, { rootMargin: '500px 0px' });
  eyes.push(watch, near);
  near.observe(root);
}
const startPano = (el, again) => { try { pano(el, again); } catch (e) { console.warn('full view:', e.message); el.querySelectorAll('canvas').forEach((c) => c.remove()); } };      // graphics that can't do it: the still stays
document.querySelectorAll('[data-pano]').forEach((el) => startPano(el, 0));
