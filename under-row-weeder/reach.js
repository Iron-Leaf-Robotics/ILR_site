/* What the weeder's two planned cameras would cover: ahead of the tractor and a long way down its side.
   Two linked pictures of one drive: the tractor from ahead, with the ground its cameras cover lit up, and the right-hand camera's own picture.
   Play: the cameras face forward, then turn outward and down; the light runs back along the tractor to the tool; the tractor drives, and one vine is followed in both pictures.
   The switch turns them back; dragging the camera's picture turns them by hand, and the light goes along.
   The films are Blender renders; their first picture is the still. The light, its edge and the rings are worked out here for every point of the picture,
   from where the cameras stand and which way they look, through the same lens, so the lit ground is what the camera's picture shows.
   No library. Without WebGL2 the still pictures stay and the switch changes them. Reduced motion: the cameras change over at once and nothing drives until Play is pressed.
   Concept render: planned, not built. */
function reach(root, again) {
  const base = root.dataset.reach, $ = (s) => root.querySelector(s), $$ = (s) => [...root.querySelectorAll(s)];
  $('.rc-switch').hidden = false;                                          // from here on it does something
  const fresh = root.cloneNode(true), motion = window.matchMedia('(prefers-reduced-motion: reduce)');      // motion.matches: the visitor wants nothing to move by itself; that can change while the page is open
  const off = new AbortController(), eyes = [];                            // ends what listens outside this block; what watches it
  const RAD = Math.PI / 180, clamp = (v, a, b) => Math.min(b, Math.max(a, v)), smooth = (u) => { u = clamp(u, 0, 1); return u * u * (3 - 2 * u); };
  const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], sub = (a, b) => a.map((v, i) => v - b[i]);
  const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const boxOut = $('[data-rc-out]'), boxOwn = $('[data-rc-lens]'), playBtn = $('[data-rc-play]'), hint = $('.rc-hint'), sayBox = $('[data-rc-say]');
  const buttons = $$('[data-rc-set]'), stills = $$('.rc-still');
  const say = { fwd: sayBox.dataset.fwd, ang: sayBox.textContent, own: sayBox.dataset.own };
  const alts = stills.map((i) => ({ ang: i.alt, fwd: i.dataset.altFwd, own: i.dataset.altOwn }));
  const press = (name) => {                                                // which way the cameras look now: the switch, the line under it and what a screen reader hears about the two pictures
    buttons.forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.rcSet === name)));
    if (sayBox.textContent !== say[name]) sayBox.textContent = say[name];
    stills.forEach((i, k) => { i.alt = alts[k][name]; });
  };

  // ---------------------------------------------------------------- shaders
  const HEAD = `#version 300 es
  precision highp float; precision highp int; precision highp sampler2D;
  const float PI = 3.14159265;
  const vec3 MINT = vec3(.373, .890, .631);
  uniform float soil, went, F, follow, px, still, marks; uniform vec2 halfPic, span, crop; uniform vec3 trunk, post;
  uniform sampler2D film, shade;
  in vec2 q; out vec4 ink;
  vec2 sph(vec3 d) { return vec2(atan(-d.y, d.x) / (2. * PI) + .5, .5 - asin(clamp(d.z, -1., 1.)) / PI); }
  float seenAt(float x) { return smoothstep(span.x - .10, span.x + .10, x) * (1. - smoothstep(min(span.y - .9, 5.4), min(span.y, 7.4), x)); }
  vec2 ring(vec2 g, vec3 row, float r) {                 // how far from the nearest ring's line (m), and where its trunk stands (m ahead of the tool)
    float x = row.x + floor((g.x + went - row.x) / row.y + .5) * row.y - went;
    return vec2(length(g - vec2(x, row.z)) - r, x);
  }
  `;
  const FLAT_V = `#version 300 es
  out vec2 q; void main() { vec2 p = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2); q = p * 2. - 1.; gl_Position = vec4(q, 0., 1.); }`;

  const OUT_F = `${HEAD}
  uniform sampler2D photo, heads; uniform vec3 eye, right, up, ahead, lensR, lensL, headBox[2]; uniform vec2 tanHalf, shift; uniform mat3 camR, camL; uniform float headStep, toolSeen, sideSeen;
  uniform vec4 seg[5], way; uniform vec3 how[5]; uniform float wayAt; uniform vec2 beam[6], lane;                   // lines on the picture: from, to (canvas px), how solid at either end, how wide; the two arrows on the ground: back from..to, forward from..to (m); the two beams (canvas px); between which lines along the row the ground can be seen (m): beyond them the leaves hide it
  float arrow(vec2 g, float a, float b) {                // how far from an arrow lying beside the row (m; below 0 inside)
    float l = abs(b - a), u = (g.x - a) * sign(b - a), v = abs(g.y - wayAt);
    return min(max(v - .035, max(-u, u - l + .3)), max(v - .5 * (l - u), l - .32 - u));
  }
  vec4 headAt(vec2 j) { return j.x < 0. || j.x > 1. || j.y < 0. || j.y > 1. ? vec4(0.) : textureLod(heads, vec2(j.x, (headStep + clamp(j.y, .01, .99)) / headBox[0].z), 0.); }
  float cross2(vec2 a, vec2 b) { return a.x * b.y - a.y * b.x; }
  float haze(vec2 a, vec2 b, vec2 c) {                   // a camera's beam: from the lens to both ends of the row it sees; strongest at the lens
    vec2 p = gl_FragCoord.xy - a; b -= a; c -= a;
    float all = cross2(b, c), u = cross2(p, c) / all, v = cross2(b, p) / all, t = u + v;
    return u < 0. || v < 0. || t > 1. ? 0. : mix(.26, .04, sqrt(t));
  }
  float edge(vec3 v, mat3 m) {                           // how far inside the camera's picture that point falls (its px); below 0 outside
    vec3 k = v * m;
    float n = length(k.xy), th = atan(n, k.z);
    vec2 s = abs(k.xy / max(n, 1e-5) * th * F) - (halfPic - 90.);
    return 90. - length(max(s, 0.)) - min(max(s.x, s.y), 0.);
  }
  vec3 pic(vec2 at) { return still >= 1. ? textureLod(photo, at, 0.).rgb : still <= 0. ? textureLod(film, at, 0.).rgb : mix(textureLod(film, at, 0.).rgb, textureLod(photo, at, 0.).rgb, still); }
  void main() {
    vec2 uv = vec2(q.x, -q.y) * crop * .5 + .5 + shift, p = vec2(uv.x, 1. - uv.y) * 2. - 1.;
    vec3 d = normalize(ahead + p.x * tanHalf.x * right + p.y * tanHalf.y * up);
    float eps = .5 / 1440., low = 2. / 3. + max(uv.y / 3., eps);
    vec2 t = vec2(uv.x, uv.y * 2. / 3.), e = vec2(dFdx(t.x), dFdy(t.y)) * .25, top = vec2(1., 2. / 3. - eps);
    vec3 c = .25 * (pic(min(t + e, top)) + pic(min(t - e, top)) + pic(min(t + vec2(e.x, -e.y), top)) + pic(min(t + vec2(-e.x, e.y), top)));   // the picture; under it, half size, where the tractor and the tool are
    float body = smoothstep(.45, .98, pic(vec2(min(uv.x * .5, .4985), low)).g), tool = smoothstep(.15, .85, pic(vec2(max(.5 + uv.x * .5, .5015), low)).g);
    vec3 g = eye + d * ((soil - eye.z) / d.z), vR = g - lensR, vL = g - lensL;
    float eR = edge(vR, camR), eL = edge(vL, camL), h2 = clamp(.5 + (eR - eL) / 280., 0., 1.), e2 = mix(eL, eR, h2) + 140. * h2 * (1. - h2), w2 = max(fwidth(e2), 1e-3);      // both cameras' ground as one shape, without a notch where they meet
    float d1 = e2 / w2, d2 = (g.y - lane.x) / fwidth(g.y), k2 = 22. * px, h3 = clamp(.5 + .5 * (d2 - d1) / k2, 0., 1.), deep = mix(d2, d1, h3) - k2 * h3 * (1. - h3);                       // how far inside the light (canvas px)
    float iR = clamp(eR / w2 + .5, 0., 1.), iL = clamp(eL / w2 + .5, 0., 1.), in2 = clamp(deep + .5, 0., 1.) * (1. - smoothstep(lane.y - .2, lane.y + .4, g.y));
    float sR = 1. - textureLod(shade, sph(normalize(vR)), 2.5).r, sL = 1. - textureLod(shade, sph(normalize(vL)), 2.5).g;                                          // what the tractor hides, with a soft edge
    float under = (1. - smoothstep(.6, .9, abs(g.y - .5 * (lensR.y + lensL.y)))) * smoothstep(-2.9, -2.5, g.x) * (1. - smoothstep(1.8, 2.1, g.x));      // the ground under the tractor
    float hid = max(iR, iL) - max(iR * sR, iL * sL), far = 1. - smoothstep(5.2, 8.6, min(length(vR.xy), length(vL.xy)));
    float lit = in2 * (1. - .30 * hid) * mix(.12, 1., far);
    float along = eye.x + d.x * (trunk.z - eye.y) / d.y;
    lit = mix(lit, mix(.22, .95, seenAt(along) * smoothstep(-1.4, -.4, along)), under);                                                                                            // in front of the tractor hang the row's leaves: lit where the row's foot is, as far as the tool
    float grey = dot(c, vec3(.3, .59, .11));
    vec3 dark = mix(vec3(grey), c, .50) * vec3(.36, .43, .40), o = mix(dark, c * 1.06 + MINT * .03, lit);
    float close = smoothstep(-.10, .20, g.y) * (1. - smoothstep(2.4, 2.7, g.y)) * (1. - smoothstep(1.8, 2.3, g.x)), off1 = deep / (1.1 * px), rim = exp(-off1 * off1) * (1. - close) * (1. - smoothstep(lane.y - .9, lane.y - .3, g.y));      // no edge between the row and the tractor
    o = mix(o, MINT, rim * .85 * mix(.10, 1., far));
    vec2 a = ring(g.xy, trunk, .20), b = ring(g.xy, post, .21), n = abs(a.x) < abs(b.x) ? a : b;                 // rings on the ground round every trunk and post of the row
    float w = fwidth(n.x) + 1e-5, me = 1. - smoothstep(.2, .3, abs(n.y - follow)), fat = px * mix(.9, 1.6, me), here = smoothstep(-.95, -.45, n.y);
    float line = 1. - smoothstep(fat, fat + 1., abs(n.x) / w), in1 = 1. - smoothstep(-w, 0., n.x);
    float on = seenAt(n.y) * here * marks, lost = (1. - seenAt(n.y)) * here * (1. - smoothstep(3.5, 5., n.y)) * marks;
    o = mix(o, mix(MINT, vec3(1.), .30 + .6 * me), line * on);
    o = mix(o, vec3(.80, .84, .82), line * lost * mix(.45, .95, me));
    o = mix(o, MINT, in1 * on * mix(.16, .42, me));
    float way1 = min(way.x > way.y - .4 ? 9. : arrow(g.xy, way.y, way.x), way.w < way.z + .4 ? 9. : arrow(g.xy, way.z, way.w)), sharp = fwidth(way1) + 1e-5;
    o = mix(o, vec3(.03, .07, .05), (1. - smoothstep(0., .07, way1)) * .45 * marks); o = mix(o, vec3(.97, 1., .98), (1. - smoothstep(-.5 * sharp, .5 * sharp, way1)) * .94 * marks);
    o = mix(o, c * mix(.66, .97, sideSeen), body); o = mix(o, c * mix(.55, 1.08, toolSeen), tool);                    // the tractor and the tool: darker as long as no camera looks at them
    o = mix(o, mix(MINT, vec3(1.), .35), max(haze(beam[0], beam[1], beam[2]), haze(beam[3], beam[4], beam[5]) * (1. - body)));
    for (int i = 0; i < 5; i++) {                        // the edges of the beams, and the line to the vine that is followed
      if (how[i].z <= 0.) continue;
      vec2 u = gl_FragCoord.xy - seg[i].xy, v = seg[i].zw - seg[i].xy;
      float t = clamp(dot(u, v) / dot(v, v), 0., 1.), off = length(u - v * t), fat = .5 * px * how[i].z, on1 = mix(how[i].x, how[i].y, t) * (i > 2 ? 1. - body : 1.);
      o = mix(o, vec3(.03, .07, .05), (1. - smoothstep(fat, fat + 2.5 * px, off)) * on1 * .4);
      o = mix(o, mix(MINT, vec3(1.), .45), (1. - smoothstep(fat, fat + 1.1, off)) * on1);
    }
    vec2 h = (uv - headBox[0].xy) / (headBox[1].xy - headBox[0].xy), hw = vec2(dFdx(h.x), dFdy(h.y));                  // the cameras themselves, turned as their view is, with a light outline
    if (all(greaterThan(h, vec2(-.1))) && all(lessThan(h, vec2(1.1)))) {
      vec4 k = vec4(0.); float halo = 0.;
      for (int i = 0; i < 16; i++) k += headAt(h + hw * (vec2(i & 3, i >> 2) / 4. - .375)) / 16.;
      for (int i = 0; i < 16; i++) { float t = float(i) * PI / 8.; halo += headAt(h + hw * vec2(cos(t), sin(t)) * 1.5 * px).a / 16.; }
      o = mix(o, mix(MINT, vec3(1.), .45), smoothstep(.02, .30, halo) * (1. - k.a)); o = o * (1. - k.a) + k.rgb;
    }
    ink = vec4(o, 1.);
  }`;

  const OWN_F = `${HEAD}
  uniform sampler2D ball; uniform vec3 lens; uniform vec4 part; uniform mat3 cam; uniform float wide;
  void main() {
    vec2 p = q * crop * halfPic;
    float n = max(length(p), 1e-4), th = n / F;
    vec3 d = cam * vec3(p / n * sin(th), cos(th));
    vec2 t = vec2(q.x, -q.y) * crop * .5 + .5, e = vec2(dFdx(t.x), dFdy(t.y)) * .25;
    vec3 c = still < 1. ? .25 * (textureLod(film, t + e, 0.) + textureLod(film, t - e, 0.) + textureLod(film, t + vec2(e.x, -e.y), 0.) + textureLod(film, t + vec2(-e.x, e.y), 0.)).rgb : vec3(0.);
    if (still > 0.) {                                    // everything round the camera: how sharp comes from the angle one pixel covers
      vec2 s = (sph(d) - part.xy) / (part.zw - part.xy);
      float fine = log2(max(1., 2. * crop.x * halfPic.x / wide / F / (PI * (part.w - part.y) / float(textureSize(ball, 0).y))));
      c = mix(c, textureLod(ball, s, fine).rgb, still);
    }
    vec3 g = lens + d * ((soil - lens.z) / min(d.z, -.02));                          // the ground there, and the rings on it
    vec2 a = ring(g.xy, trunk, .20), b = ring(g.xy, post, .21), k = abs(a.x) < abs(b.x) ? a : b;
    float w = fwidth(k.x) + 1e-5, me = 1. - smoothstep(.2, .3, abs(k.y - follow)), fat = px * mix(.9, 1.6, me), line = 1. - smoothstep(fat, fat + 1., abs(k.x) / w);
    float free = (1. - smoothstep(.2, .6, textureLod(shade, sph(d), 0.).r)) * step(d.z, -.02), here = smoothstep(-.95, -.45, k.y) * seenAt(k.y) * marks * max(me, 1. - smoothstep(4., 4.8, k.y));
    c = mix(c, mix(MINT, vec3(1.), .30 + .6 * me), line * here * free * step(abs(g.y - trunk.z), .6));
    c = mix(c, MINT, (1. - smoothstep(-w, 0., k.x)) * here * free * mix(.10, .30, me));
    ink = vec4(c, 1.);
  }`;

  // ---------------------------------------------------------------- a drawn picture: canvas, program, textures
  function pane(el, frag) {
    const canvas = el.querySelector('canvas'), gl = canvas.getContext('webgl2', { antialias: false, alpha: true, powerPreference: 'high-performance' });      // alpha: false left a black box where one canvas lies on another (Edge, 2026-12-28)
    if (!gl || gl.getParameter(gl.MAX_TEXTURE_SIZE) < 4096) return null;     // the pictures it needs are up to 3712 px wide
    const p = gl.createProgram();
    for (const [t, s] of [[gl.VERTEX_SHADER, FLAT_V], [gl.FRAGMENT_SHADER, frag]]) {
      const o = gl.createShader(t);
      gl.shaderSource(o, s); gl.compileShader(o);
      if (!gl.getShaderParameter(o, gl.COMPILE_STATUS) && !gl.isContextLost()) throw new Error(gl.getShaderInfoLog(o));
      gl.attachShader(p, o);
    }
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS) && !gl.isContextLost()) throw new Error(gl.getProgramInfoLog(p));
    gl.useProgram(p);
    gl.bindVertexArray(gl.createVertexArray());
    const at = {}, u = (n) => (n in at ? at[n] : (at[n] = gl.getUniformLocation(p, n)));
    const texture = (mips, wrap) => {
      const t = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, t);
      [[gl.TEXTURE_WRAP_S, wrap ? gl.REPEAT : gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_MIN_FILTER, mips ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR]].forEach(([k, v]) => gl.texParameteri(gl.TEXTURE_2D, k, v));
      return t;
    };
    const blank = texture(false, false);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([12, 24, 18, 0]));
    return { el, canvas, gl, u, texture, size: [1, 1],
      async load(name, { mips = false, wrap = false } = {}) {
        const r = await fetch(`${base}/${name}`);
        if (!r.ok) throw new Error(name);
        const bmp = await createImageBitmap(await r.blob(), { colorSpaceConversion: 'none', premultiplyAlpha: 'none' }), t = texture(mips, wrap);
        gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl.NONE);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, bmp);
        if (mips) gl.generateMipmap(gl.TEXTURE_2D);
        bmp.close();
        return t;
      },
      bind(list) { list.forEach(([n, t], i) => { gl.activeTexture(gl.TEXTURE0 + i); gl.bindTexture(gl.TEXTURE_2D, t || blank); gl.uniform1i(u(n), i); }); gl.activeTexture(gl.TEXTURE0 + 7); },
      measure() {
        const k = Math.min(window.devicePixelRatio || 1, 2), w = Math.max(1, Math.round(el.clientWidth * k)), h = Math.max(1, Math.round(el.clientHeight * k));
        if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
        this.size = [w, h];
      },
    };
  }

  let out = null, own = null;
  try { out = again < 4 ? pane(boxOut, OUT_F) : null; own = out && pane(boxOwn, OWN_F); } catch (e) { console.warn('camera viewer:', e.message); }
  const free = () => [out, own].forEach((p) => { const x = p && p.gl.getExtension('WEBGL_lose_context'); if (x) x.loseContext(); });      // the graphics' memory back
  const swap = (name) => { press(name); stills.forEach((i) => { i.src = i.dataset[name]; }); };
  const plain = () => {                                                    // no graphics, or a file is missing: the two stills of each picture, changed over by the switch
    $$('canvas').forEach((c) => c.remove());
    buttons.forEach((b) => b.addEventListener('click', () => swap(b.dataset.rcSet)));
  };
  if (!own) { free(); plain(); return; }

  // ---------------------------------------------------------------- the cameras
  let D = null, dead = false, mode = 'ang', pose = { yaw: 0, down: 0 };
  const basis = (yaw, down, side) => {                                     // which way a camera's picture lies: its right, its up, straight in
    const y = yaw * RAD, t = down * RAD, f = [Math.cos(t) * Math.cos(y), -side * Math.cos(t) * Math.sin(y), -Math.sin(t)], r = [-side * Math.sin(y), -Math.cos(y), 0];
    return [r, cross(r, f), f];
  };
  const into = (B, v) => {                                                 // where a point falls in a camera's picture (its px from the middle)
    const x = dot(v, B[0]), y = dot(v, B[1]), n = Math.hypot(x, y) || 1e-6, th = Math.atan2(n, dot(v, B[2]));
    return [x / n * th * D.f, y / n * th * D.f];
  };
  function rowSpan(B, y) {                                                 // the part of the row's foot (or of a line beside it, at y) the right camera sees, from..to (m ahead of the tool)
    let a = 99, b = -99;
    for (let x = -6; x < 14; x += .04) {
      const [u, v] = into(B, [x - D.lens[0][0], y - D.lens[0][1], D.soil - D.lens[0][2]]), s = Math.abs(u) - D.half[0] + 90, t = Math.abs(v) - D.half[1] + 90;
      if (Math.hypot(Math.max(s, 0), Math.max(t, 0)) + Math.min(Math.max(s, t), 0) < 90) { a = Math.min(a, x); b = Math.max(b, x); }      // the same soft corners as the light (edge, above)
    }
    return [a, b];
  }

  // ---------------------------------------------------------------- the films. Their first picture is the still, so every drive starts there
  const T = {}, films = {};                                                // a film: want = it should be running; fresh = it has shown a picture since the last start
  let start = 0, travel = 0, laps = 0, lastT = 0, target = 0;              // how far the tractor has come (m); where the followed vine stands on the same line
  let still = 1, marks = 1, stand = true, dirty = false, raf = 0, ran = 'ang';      // stand: the rings are where the still picture has its vines; ran: the film the camera's picture showed last
  const FILM = 8;
  function film(name) {
    const had = films[name];
    if (had && !had.broken) return had;
    if (had) had.v.remove();
    const p = name === 'out' ? out : own, { gl } = p, v = document.createElement('video'), o = films[name] = { v, tex: had ? had.tex : p.texture(false, false), t: 0, fresh: false };
    v.muted = v.playsInline = v.loop = true; v.preload = 'auto'; v.setAttribute('muted', ''); v.setAttribute('playsinline', ''); v.setAttribute('aria-hidden', 'true'); v.tabIndex = -1; v.className = 'rc-film';
    p.el.prepend(v);                                                       // in the page, or an iPhone stops feeding it to the picture
    const files = (v.canPlayType('video/webm; codecs="av01.0.08M.08"') === 'probably' ? ['webm', 'mp4'] : ['mp4']).map((type) => `${base}/${name}.${type}`);
    v.addEventListener('error', () => { if (dead || films[name] !== o) return; if (files.length) { v.src = files.shift(); prime(o); } else { o.broken = true; if (o.want) trouble(new Error(`${name}: the film broke off`), job); } });
    v.addEventListener('pause', () => { if (o.want && v.paused && !document.hidden) pause(); });                    // not by us: a phone can stop one of the two by itself. Then both stop
    v.addEventListener('waiting', () => setTimeout(() => { if (o.want && !busy && !dead && !v.paused && v.readyState < 3) play(); }, 800));      // the line is too slow for one of them: both wait for it
    v.src = files.shift();
    const take = (t) => {                                                  // the picture and its time go together, so the rings never run ahead of what is shown
      if (v.readyState < 2 || dead) return false;
      gl.activeTexture(gl.TEXTURE0 + 7); gl.bindTexture(gl.TEXTURE_2D, o.tex);
      gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl.BROWSER_DEFAULT_WEBGL);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, v);
      if (!o.sound && gl.getError()) return false;                         // the graphics did not take it
      o.sound = true; o.t = t; o.fresh = true;
      if (name === 'out') { if (t < lastT - FILM / 2) laps++; lastT = t; keep(); }
      wake();
      return true;
    };
    const calls = 'requestVideoFrameCallback' in v;                         // the browser says when there is a new picture; where it can't or doesn't, we look for one ourselves
    let was = -1, last = 0, looking = false;
    if (calls) { const each = (_, m) => { if (take(m.mediaTime)) last = performance.now(); v.requestVideoFrameCallback(each); }; v.requestVideoFrameCallback(each); }
    const look = () => {
      if (dead || v.paused) { looking = false; return; }
      if (v.currentTime !== was && (!calls || performance.now() - last > 400)) { was = v.currentTime; take(was); }
      requestAnimationFrame(look);
    };
    v.addEventListener('playing', () => { if (!looking) { looking = true; look(); } });
    v.addEventListener('seeked', () => { if (v.paused) take(Math.floor(v.currentTime * 24 + .01) / 24); });          // a jump while it stands still
    return o;
  }
  const prime = (o) => o.v.play().then(() => { if (!o.want) o.v.pause(); }).catch(() => {});      // inside the visitor's tap: a phone loads a film only once it was asked to play
  const ready = (o, my) => new Promise((ok, no) => { const t0 = performance.now(); (function look() { if (dead || my !== job) no(new Error('over')); else if (o.v.readyState >= 3) ok(); else if (o.broken || performance.now() - t0 > 30000) no(new Error('no film')); else setTimeout(look, 40); })(); });
  const zero = (o) => new Promise((ok) => { if (o.v.currentTime < .02 && !o.v.seeking) { ok(); return; } o.v.addEventListener('seeked', ok, { once: true }); setTimeout(ok, 1500); o.v.currentTime = 0; });
  function keep() {                                                        // both films in step: a little faster or slower, or a jump when far apart
    const a = films.out, b = films[mode];
    if (!b || !b.want || b.v.paused || b.v.seeking) return;
    const d = ((b.v.currentTime - a.v.currentTime + 1.5 * FILM) % FILM) - FILM / 2;
    if (Math.abs(d) > .5) { b.v.currentTime = a.v.currentTime; b.v.playbackRate = 1; } else b.v.playbackRate = Math.abs(d) < .05 ? 1 : 1 - clamp(d, -.2, .2);
  }

  // ---------------------------------------------------------------- one picture of each
  const tags = Object.fromEntries($$('[data-rc-tag]').map((el) => [el.dataset.rcTag, el]));
  const flag = boxOut.querySelector('.wd-concept'), note = boxOwn.querySelector('.wd-concept');
  const put = (el, [x, y], [ax, ay], [dx, dy], show, [W, H], pin, clear) => {      // a sign by a point of the picture: which spot of the sign goes there, how far off (px). Never cut off at the edge. pin: the thing it names, a line goes down to it. clear: the label at the top or the bottom that it must not lie on
    if (!el) return;
    el.style.opacity = show ? 1 : 0;
    if (!show) return;
    const w = el.offsetWidth, h = el.offsetHeight, left = clamp(x - ax * w + dx, 8, W - w - 8);
    let top = clamp(y - ay * h + dy, 8, H - h - 8);
    if (clear && clear.offsetWidth && left < clear.offsetLeft + clear.offsetWidth + 5 && left + w > clear.offsetLeft - 5) top = clear.offsetTop > H / 2 ? Math.min(top, clear.offsetTop - h - 5) : Math.max(top, clear.offsetTop + clear.offsetHeight + 5);
    el.style.transform = `translate(${left.toFixed(1)}px,${top.toFixed(1)}px)`;
    if (pin) { el.style.setProperty('--x', `${clamp(pin[0] - left, 7, w - 7).toFixed(1)}px`); el.style.setProperty('--y', `${Math.max(0, pin[1] - top - h).toFixed(1)}px`); }
  };
  const vines = (went) => {                                                // where the row's trunks and posts are now (m ahead of the tool)
    const list = [];
    for (const [post, [x0, step]] of [[0, D.trunks], [1, D.posts]]) for (let k = Math.ceil((went - .95 - x0) / step); x0 + k * step - went < 7.4; k++) list.push({ x: x0 + k * step - went, post });
    return list;
  };
  const cover = (p, w, h) => { const a = p.size[0] / p.size[1], b = w / h; return a > b ? [1, b / a] : [a / b, 1]; };
  function wake() { dirty = true; if (!raf && !dead) raf = requestAnimationFrame(() => { raf = 0; if (dirty) draw(); }); }

  function draw() {
    dirty = false;
    if (dead || !T.photo) return;
    const R = basis(pose.yaw, pose.down, 1), L = basis(pose.yaw, pose.down, -1), span = rowSpan(R, D.trunks[2]);
    travel = stand || !films.out ? start : start + D.length * (laps * FILM + films.out.t) / FILM;
    if (mode !== 'own') ran = mode;                                        // by hand there is no film: the last one stays until its picture has melted away (it was a dark blink before)
    const lensFilm = films[ran], late = !stand && lensFilm && films.out ? ((lensFilm.t - films.out.t + 1.5 * FILM) % FILM) - FILM / 2 : 0, wentOwn = travel + D.length * late / FILM;
    const same = (p, went, follow) => {
      const { gl, u } = p;
      for (const [n, v] of [['soil', D.soil], ['went', went], ['F', D.f], ['follow', follow], ['px', p.size[0] / p.el.clientWidth], ['still', still], ['marks', marks]]) gl.uniform1f(u(n), v);
      gl.uniform2fv(u('halfPic'), D.half); gl.uniform2fv(u('span'), span); gl.uniform3fv(u('trunk'), D.trunks); gl.uniform3fv(u('post'), D.posts);
      gl.viewport(0, 0, p.canvas.width, p.canvas.height);
    };
    // from ahead
    let { gl, u } = out;
    const V = D.view, crop = cover(out, ...V.size), shift = [0, (1 - crop[1]) * (clamp(V.high + (.75 - crop[1]) * 1.4, V.high, .5) - .5)], k1 = out.size[0] / out.el.clientWidth;
    const spot = (p) => {                                                  // a point of the scene in the canvas, from its lower left corner (canvas px)
      const v = sub(p, V.eye), z = dot(v, V.ahead), x = dot(v, V.right) / z / V.tan[0] * .5, y = -dot(v, V.up) / z / V.tan[1] * .5;
      return [((x - shift[0]) / crop[0] + .5) * out.size[0], (.5 - (y - shift[1]) / crop[1]) * out.size[1]];
    };
    const within = ([x, y], by) => x > by * k1 && x < out.size[0] - by * k1 && y > by * k1 && y < out.size[1] - by * k1;
    if (target - travel < -.6) { const next = vines(travel).filter((v) => !v.post && v.x > 2 && v.x < 5.6 && within(spot([v.x, D.trunks[2], D.soil]), 26)).pop(); if (next) target = next.x + travel; }      // the next vine to follow: the furthest one that is in the picture
    const follow = target - travel, inView = (P, B, lens) => { const [x, y] = into(B, sub(P, lens)); return clamp(Math.min(D.half[0] - Math.abs(x), D.half[1] - Math.abs(y)) / 60, 0, 1); };
    const inside = (x) => smooth((x - span[0] + .1) / .2) * (1 - smooth((x - Math.min(span[1] - .9, 5.4)) / 2)) * smooth((x + .95) / .5);
    same(out, travel, follow);
    out.bind([['film', films.out && films.out.tex], ['photo', T.photo], ['shade', T.shadeOut], ['heads', T.heads]]);
    for (const [n, v] of [['eye', V.eye], ['right', V.right], ['up', V.up], ['ahead', V.ahead], ['lensR', D.lens[0]], ['lensL', D.lens[1]]]) gl.uniform3fv(u(n), v);
    gl.uniform2fv(u('tanHalf'), V.tan); gl.uniform2fv(u('crop'), crop); gl.uniform2fv(u('shift'), shift);
    gl.uniformMatrix3fv(u('camR'), false, R.flat()); gl.uniformMatrix3fv(u('camL'), false, L.flat());
    const seg = new Float32Array(20), how = new Float32Array(15), beam = new Float32Array(12);
    let n = 0;
    const line = (a, b, on0, on1, wide) => { seg.set([...spot(a), ...spot(b)], n * 4); how.set([on0, on1, wide], n++ * 3); };
    line(D.lens[0], [follow, D.trunks[2], D.soil], .6, 1, 2.2 * inside(follow) * marks);
    [D.trunks[2], D.lens[0][1] + D.lens[1][1] - D.trunks[2]].forEach((y, i) => {      // from each lens to both ends of the row it sees
      const ends = [span[0], Math.min(span[1], 7)].map((x) => [x, y, D.soil]);
      beam.set([D.lens[i], ...ends].flatMap(spot), i * 6);
      for (const e of ends) line(D.lens[i], e, .95, .35, 1.6);
    });
    gl.uniform4fv(u('seg'), seg); gl.uniform3fv(u('how'), how); gl.uniform2fv(u('beam'), beam); gl.uniform2fv(u('lane'), D.lane);
    const reach = rowSpan(R, D.signs.way), [back, front] = D.signs.ends, way = [Math.max(back[1], reach[0] + .12), back[0], Math.max(front[0], reach[0] + .12), front[1]];
    while (way[3] > way[2] && !within(spot([way[3], D.signs.way, D.soil]), 34)) way[3] -= .1;             // not beyond the picture's edge
    gl.uniform4fv(u('way'), way); gl.uniform1f(u('wayAt'), D.signs.way);
    gl.uniform3fv(u('headBox'), [D.heads.box[0], D.heads.box[1], D.heads.steps, D.heads.box[2], D.heads.box[3], 0]);
    gl.uniform1f(u('toolSeen'), inView(D.tool, R, D.lens[0])); gl.uniform1f(u('sideSeen'), smooth((D.lens[0][0] - .2 - span[0]) / 2));
    gl.uniform1f(u('headStep'), Math.round(clamp((pose.yaw / D.look.ang[0] + (pose.down - D.look.fwd[1]) / (D.look.ang[1] - D.look.fwd[1])) / 2, 0, 1) * (D.heads.steps - 1)));
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    // its own picture
    ({ gl, u } = own);
    const cut = cover(own, ...D.half), followOwn = target - wentOwn;
    same(own, wentOwn, followOwn);
    own.bind([['film', lensFilm && lensFilm.tex], ['shade', T.shadeOwn], ['ball', T.ball]]);
    gl.uniform3fv(u('lens'), D.lens[0]); gl.uniform4fv(u('part'), D.part); gl.uniformMatrix3fv(u('cam'), false, R.flat()); gl.uniform2fv(u('crop'), cut); gl.uniform1f(u('wide'), own.size[0]);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    // the signs. None of them may lie on a ring or on the tool
    const A = [out.el.clientWidth, out.el.clientHeight], B = [own.el.clientWidth, own.el.clientHeight], half = [.5, .5], none = [0, 0], G = D.signs;
    const one = (P) => { const [x, y] = spot(P); return [x / k1, (out.size[1] - y) / k1]; }, two = (P) => { const [x, y] = into(R, sub(P, D.lens[0])); return [(x / D.half[0] / cut[0] * .5 + .5) * B[0], (.5 - y / D.half[1] / cut[1] * .5) * B[1]]; };
    const at = one([follow, D.trunks[2], D.soil]), left = one([follow - .16, D.trunks[2] - .12, D.soil]), tool2 = two(D.tool), beside = (a, b, k) => one([a + (b - a) * k, G.way - .1, D.soil]);
    const gone = marks > .5 && inside(follow) < .4 && way[1] - way[0] < .95 && follow > -.6 && follow < 5.9 && Math.min(at[0], A[0] - at[0], at[1], A[1] - at[1]) > 14;
    const slim = A[0] < 480, lens1 = one(D.lens[0]), lens2 = one(D.lens[1]), tool1 = one([D.tool[0], D.tool[1], G.tool[0]]);       // slim: a phone, where the signs need other places
    boxOut.classList.toggle('is-slim', slim);
    put(tags.cam, lens1, [1, 1], [16, -16], 1, A, lens1, flag);
    put(tags.cam2, lens2, [.5, 1], [0, -16], 1, A, lens2, flag);
    put(tags.tool, one([D.tool[0], D.tool[1], G.tool[1]]), [1, 1], [16, -7], 1, A, tool1);
    put(tags.front, beside(way[2], way[3], slim ? .36 : .5), [1, 0], [-8, 2], marks > .5 && way[3] - way[2] > .45, A);
    put(tags.side, beside(way[1], way[0], .45), [1, 0], [-8, 2], marks > .5 && way[1] - way[0] > .45, A);
    put(tags.lost, left, [1, .5], [-9, 4], gone, A);
    put(tags.front2, two(G.front), half, none, pose.yaw > 30 && pose.down > 50, B, null, note);
    put(tags.tool2, tool2, [1, 1], [.04 * B[0] + 11, -.42 * B[1]], tool2[0] > 0 && tool2[0] < B[0] && tool2[1] > 0 && tool2[1] < B[1], B, [tool2[0] + .04 * B[0], tool2[1] - .02 * B[1]], note);
    put(tags.post, two(G.post), half, none, mode === 'fwd' && pose.yaw < 4, B, null, note);
  }

  // ---------------------------------------------------------------- what happens when
  let job = 0, want = false, busy = false, told = false, telling = false, seen = false, begun = false;      // want: the visitor pressed Play; telling, told: the turn from facing forward to angled
  const over = (my) => { if (my !== job || dead) throw new Error('over'); };
  const during = (ms, f, my) => new Promise((ok, no) => {                  // f goes from 0 to 1; stops when something newer has started
    const t0 = performance.now();
    (function step(now) {
      if (my !== job || dead) { no(new Error('over')); return; }
      const u = ms ? clamp((now - t0) / ms, 0, 1) : 1;
      f(u); wake();
      if (u < 1) requestAnimationFrame(step); else ok();
    })(t0);
  });
  const show = () => { playBtn.textContent = !want ? 'Play the render' : busy ? 'Starting…' : 'Pause'; playBtn.classList.toggle('is-on', want && !busy); playBtn.classList.toggle('is-wait', want && busy); };
  const rest = () => Object.values(films).forEach((o) => { o.want = false; o.v.pause(); });
  const follow0 = () => { target = start + vines(start).filter((v) => !v.post).map((v) => v.x).sort((a, b) => Math.abs(a - .4) - Math.abs(b - .4))[0]; };
  async function back(my, ms = 240) {                                      // from the drive to the still moment: the rings go out, the picture melts, the rings come on
    rest();
    const from = still, lit = marks;
    if (from < 1) await during(ms, (u) => { still = from + (1 - from) * u; marks = u < .5 ? lit * (1 - 2 * u) : 2 * u - 1; if (u >= .5 && !stand) { stand = true; follow0(); } }, my);
    stand = true; still = marks = 1;
  }
  const away = (name) => Math.abs(pose.yaw - D.look[name][0]) + Math.abs(pose.down - D.look[name][1]) > .01;
  async function turnTo(name, my, ms) {
    const from = { ...pose }, [yaw, down] = D.look[name];
    mode = name; press(name);
    await during(motion.matches || !away(name) ? 0 : ms, (u) => { const e = motion.matches ? 1 : smooth(u); pose = { yaw: from.yaw + (yaw - from.yaw) * e, down: from.down + (down - from.down) * e }; }, my);
  }
  const soon = (p) => Promise.race([p, new Promise((_, no) => setTimeout(() => no(new Error('no film')), 8000))]);
  async function both(a, b, my, first) {                                   // the two films together, from their start or from where they are; the button says so when that takes a while
    const slow = setTimeout(() => { if (my === job) { busy = true; show(); } }, 250);
    try {
      await Promise.all([ready(a, my), ready(b, my)]); over(my);
      if (first) { await Promise.all([zero(a), zero(b)]); over(my); laps = lastT = a.t = b.t = 0; a.fresh = b.fresh = false; }
      a.want = b.want = true; a.v.playbackRate = b.v.playbackRate = 1;
      await soon(Promise.all([a.v.play(), b.v.play()])); over(my);
      for (const t0 = performance.now(); !(a.fresh && b.fresh) && performance.now() - t0 < 4000;) { await new Promise((r) => setTimeout(r, 10)); over(my); }
      if (!(a.fresh && b.fresh)) throw new Error('no picture');            // the still stays rather than a black picture
    } finally { clearTimeout(slow); if (busy && my === job) { busy = false; show(); } }
  }
  async function drive(my) {
    await both(film('out'), film(mode), my, true);
    stand = false; told = true;
    await during(160, (u) => { still = 1 - u; }, my);
  }
  const trouble = (e, my) => {                                             // my: the start it belongs to. One that was given up has no say any more
    if (dead || my !== job || e.message === 'over') return;
    console.warn('camera viewer:', e.message);
    const now = ++job;
    want = busy = false; show();
    back(now).catch(() => {});                                             // the still comes back; the next press starts a film that broke off anew
  };
  async function play() {
    const my = ++job, on = films[mode];
    want = true; busy = false; show();
    document.dispatchEvent(new CustomEvent('rc-play', { detail: root }));    // the full view below stops
    try {
      if (still < 1 && !stand && on && !on.broken && !films.out.broken) {  // it was only paused, or one of the two was late
        still = 0; marks = 1; rest();
        await both(films.out, on, my);
        return;
      }
      const story = (telling || !told && mode === 'ang') && !motion.matches, to = mode === 'fwd' && !story ? 'fwd' : 'ang';
      for (const n of ['out', to]) if (!films[n] || films[n].broken) prime(film(n));
      if (story) {                                                         // the first time: facing forward, a moment to look, then outward and down
        telling = true;
        await turnTo('fwd', my, 900);
        await during(2300, () => {}, my);
        await turnTo('ang', my, 1600);
        await during(350, () => {}, my);
      } else await turnTo(to, my, 700);                                    // also when they look there already: turned by hand and back, they are still "by hand", and there is no film of that
      telling = false;
      await drive(my);
    } catch (e) { trouble(e, my); }
  }
  function pause() {
    job++; want = busy = false; rest(); show();
    if (still > 0 && still < 1) { still = stand ? 1 : 0; marks = 1; wake(); }                                       // never stop halfway between the two pictures
    if (mode !== 'own' && T.photo && away(mode)) turnTo(mode, job, 400).catch(() => {});                            // nor halfway through a turn, or the button would not say where the cameras look
  }
  async function choose(name) {                                            // the switch: always from the still moment, so that only the cameras move
    if (dead || name === mode && !telling) return;
    if (!T.photo) { mode = name; swap(name); return; }                     // still loading
    const my = ++job;
    telling = busy = false; show();
    if (want && (!films[name] || films[name].broken)) prime(film(name));
    try { await back(my); await turnTo(name, my, 1300); if (want) await drive(my); } catch (e) { trouble(e, my); }
  }
  playBtn.addEventListener('click', () => (want ? pause() : play()));
  document.addEventListener('rc-play', (e) => { if (e.detail !== root && want) pause(); }, { signal: off.signal });
  buttons.forEach((b) => b.addEventListener('click', () => choose(b.dataset.rcSet)));

  // turning the camera by hand: its picture follows the finger, the light on the ground goes along
  let drag = null;
  const LIMIT = [[-15, 100], [2, 86]];
  function byHand(dYaw, dDown) {
    if (mode !== 'own') { const my = ++job; want = busy = telling = false; show(); mode = 'own'; press('own'); back(my, 140).catch((e) => trouble(e, my)); }
    pose = { yaw: clamp(pose.yaw + dYaw, ...LIMIT[0]), down: clamp(pose.down + dDown, ...LIMIT[1]) };
    wake();
  }
  own.canvas.addEventListener('pointerdown', (e) => { if (e.pointerType === 'mouse' && e.button) return; drag = { x: e.clientX, y: e.clientY }; own.canvas.setPointerCapture(e.pointerId); });
  own.canvas.addEventListener('pointermove', (e) => {
    if (!drag || !T.photo) return;
    const dx = e.clientX - drag.x, dy = e.clientY - drag.y, touch = e.pointerType === 'touch';
    if (!drag.on && (touch ? Math.abs(dx) < 6 || Math.abs(dx) < Math.abs(dy) : Math.hypot(dx, dy) < 4)) return;
    const per = 2 * cover(own, ...D.half)[0] * D.half[0] / own.el.clientWidth / D.f / RAD;
    byHand(-dx * per, touch ? 0 : -dy * per);
    drag = { x: e.clientX, y: e.clientY, on: true };
  });
  for (const n of ['pointerup', 'pointercancel']) own.canvas.addEventListener(n, () => { drag = null; });
  own.canvas.addEventListener('keydown', (e) => {
    const s = { ArrowLeft: [-6, 0], ArrowRight: [6, 0], ArrowUp: [0, -5], ArrowDown: [0, 5] }[e.key];
    if (s && T.photo) { e.preventDefault(); byHand(...s); }
  });

  // ---------------------------------------------------------------- start: when it comes near the screen
  const end = () => { dead = true; job++; rest(); off.abort(); eyes.forEach((o) => o.disconnect()); Object.values(films).forEach((o) => { o.v.removeAttribute('src'); o.v.load(); }); free(); };      // nothing of it stays behind
  const lost = () => {                                                     // a phone takes the graphics away from a page that was long out of sight: the stills come back, then it starts afresh
    if (dead) return;
    end(); root.replaceWith(fresh);
    if (again < 4) setTimeout(() => reach(fresh, again + 1), 700);
  };
  for (const p of [out, own]) p.canvas.addEventListener('webglcontextlost', lost);
  async function begin() {
    D = await (await fetch(`${base}/reach.json`)).json();
    start = travel = D.length * (D.frame - 1) / D.frames;
    for (const [name, f] of Object.entries(D.look)) D.look[name] = [Math.atan2(-f[1], f[0]) / RAD, -Math.asin(f[2]) / RAD];       // from the way they look to how far they are turned out and tipped down
    out.measure();
    const [photo, shadeOut, heads, shadeOwn, ball] = await Promise.all([out.load(D.large && out.size[0] > 1280 ? 'outside-large.webp' : 'outside.webp'), out.load('shade.webp', { wrap: true, mips: true }), out.load('heads.webp'), own.load('shade.webp', { wrap: true }), own.load('round.webp', { mips: true })]);
    if (dead) return;
    Object.assign(T, { photo, shadeOut, heads, shadeOwn, ball });
    pose = { yaw: D.look[mode][0], down: D.look[mode][1] };
    follow0();
    out.measure(); own.measure(); draw();
    if ([out, own].some((p) => p.gl.getError() && !p.gl.isContextLost())) throw new Error('the graphics refuse it');
    const size = new ResizeObserver(() => { if (dead) return; out.measure(); own.measure(); draw(); }); size.observe(root); eyes.push(size);
    root.classList.add('is-live'); own.canvas.tabIndex = 0; own.canvas.removeAttribute('aria-hidden');
    playBtn.hidden = !D.films; if (hint) hint.hidden = false;
    show(); document.fonts.ready.then(wake);
  }
  const sight = () => { if (dead || !want) return; if (seen && !document.hidden) play(); else { job++; busy = false; rest(); } };      // out of sight, or behind another page, nothing runs; it goes on when it comes back
  const watch = new IntersectionObserver((es) => es.forEach((e) => { seen = e.isIntersecting; sight(); }), { threshold: .15 });
  watch.observe(boxOut); document.addEventListener('visibilitychange', sight, { signal: off.signal });
  const near = new IntersectionObserver((es) => { if (begun || dead || !es.some((e) => e.isIntersecting)) return; begun = true; near.disconnect(); begin().catch((err) => { console.warn('camera viewer:', err.message); if (!dead) { end(); plain(); } }); }, { rootMargin: '500px 0px' });
  eyes.push(watch, near);
  near.observe(root);
}
document.querySelectorAll('[data-reach]').forEach((el) => { try { reach(el, 0); } catch (e) { console.error(e); } });
