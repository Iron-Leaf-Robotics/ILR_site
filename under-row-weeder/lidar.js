/* LiDAR block: a short film that turns into something a visitor can turn. Every dot is a point our cart's LiDAR measured, in metres
   inside the block only. The film is drawn live: one row from the side while the scan plane cuts through it, then up and out while the
   other rows fill in. Where it ends, dragging starts.
   data-lp="low":   it ends low between two rows, looking down them.
   data-lp="whole": it ends above the whole block.
   After the film: drag to turn, + to go closer, - to step back, "Reset view" to go back to where the film ended, "Reset video" to see
   the film again. The file loads when the picture is near the screen. Without WebGL, or if anything fails, the still picture stays.
   Reduced motion: no film unless "Reset video" is pressed. Up-and-down swipes always scroll the page and leave the block as it was. */
(() => {
  const root = document.querySelector('[data-lp]');
  if (!root) return;
  const whole = root.dataset.lp === 'whole';
  const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const canvas = root.querySelector('.lp-canvas'), hint = root.querySelector('.lp-hint');
  const playBtn = root.querySelector('[data-lp-play]'), home = root.querySelector('[data-lp-home]'), filmBtn = root.querySelector('[data-lp-film]'), zoomBox = root.querySelector('.lp-zoom'), bar = root.querySelector('.lp-bar');
  if (!canvas || !['fetch', 'IntersectionObserver', 'DecompressionStream', 'WebGLRenderingContext'].every((n) => n in window)) return;
  if (bar) bar.hidden = false;                                              // keeps the buttons' room from now on, so nothing below moves when they show

  // ---- the block
  const B = {"count":463813,"counts":[32183,26884,24440,26457,27682,16959,32330,27108,24234,26461,27485,16986,32500,27218,24144,26258,27544,16940],"step":0.006,"origin":[2.0,-19.5,-0.4],"box":[[2.0,-19.5,-0.4],[64.0,5.5,3.57]],"back":-3.5,"side":4.5,"passes":[{"slope":-0.00858,"y0":1.539,"dir":1,"x0":3.08,"end":62.47,"span":[0.0,62.47],"height":1.5,"tilt":18.74,"ahead":4.67,"points":97013},{"slope":-0.01783,"y0":-1.657,"dir":-1,"x0":65.2,"end":56.32,"span":[0.0,56.32],"height":1.5,"tilt":18.74,"ahead":4.67,"points":81210},{"slope":-0.03727,"y0":-5.876,"dir":1,"x0":8.94,"end":54.61,"span":[0.0,54.61],"height":1.5,"tilt":18.41,"ahead":4.75,"points":72818},{"slope":-0.00451,"y0":-11.502,"dir":-1,"x0":63.21,"end":71.66,"span":[0.0,65.19],"height":1.5,"tilt":18.41,"ahead":4.75,"points":79176},{"slope":-0.01913,"y0":-15.175,"dir":1,"x0":-6.47,"end":68.38,"span":[3.94,68.38],"height":1.5,"tilt":18.41,"ahead":4.75,"points":82711},{"slope":-0.02037,"y0":-18.178,"dir":-1,"x0":62.72,"end":69.21,"span":[0.0,64.79],"height":1.5,"tilt":18.41,"ahead":4.75,"points":50885}]};
  const N = B.passes.length, LEVELS = B.counts.length / N;
  const FOC = 0.9, LIVE = [0.35, 0.9], X = [10, 63.2], Y = [-19.3, 5.2];   // the block without its ragged row ends
  const STOPS = [0.3, 0.45, 0.67, 1, 1.35, 1.82], WIDE = 1.82, BASE = whole ? WIDE : 1;     // where + and - stop, from the closest view over the low one (1) to the whole block; BASE is where the film ends

  // ---- small maths
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
  const smooth = (u) => { u = clamp(u, 0, 1); return u * u * u * (u * (6 * u - 15) + 10); };
  const mix = (a, b, e) => a.map((v, i) => v + (b[i] - v) * e);
  const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
  const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const unit = (a) => { const l = Math.hypot(...a) || 1; return a.map((v) => v / l); };
  function viewProj(pos, tgt, aspect) {
    const f = unit(sub(tgt, pos)), r = unit(cross(f, [0, 0, 1])), u = cross(r, f), n = 0.3, z = 400;
    const sx = 2 * FOC / aspect, sy = 2 * FOC, a = (z + n) / (n - z), b = 2 * z * n / (n - z);
    const v = [r, u, f.map((q) => -q)].map((q) => [...q, -dot(q, pos)]);     // rows of the view matrix
    const rows = [v[0].map((q) => q * sx), v[1].map((q) => q * sy), v[2].map((q, i) => q * a + (i === 3 ? b : 0)), v[2].map((q) => -q)];
    const m = new Float32Array(16);
    for (let c = 0; c < 4; c++) for (let q = 0; q < 4; q++) m[c * 4 + q] = rows[q][c];
    return m;
  }

  // ---- the film (times in seconds, metres inside the block)
  const SIDE = 5.4, RISE = 5, SWEPT = 3.4, FILL = [SIDE + 1.6, 2.4, 0.6];  // the row from the side; the way up; by when the first row is done; the other rows: start, how long each takes, how far apart
  const FULL = FILL[0] + (N - 2) * FILL[2] + FILL[1], DOWN = [FULL - 0.5, 3.6], END = whole ? FULL + 0.5 : DOWN[0] + DOWN[1];
  const cartX = (t) => 24 + 2.4 * t;
  const lineY = (x) => B.passes[0].slope * x + B.passes[0].y0;
  const sideAt = (t) => { const x = cartX(t), y = lineY(x); return [[x - 1.5, y + 7.8, 4.6], [x + 0.8, y - 1.5, 0.3]]; };
  function filmPose(t, aspect) {
    const a = sideAt(t);
    if (t <= SIDE) return a;
    const e = smooth((t - SIDE) / RISE), b = turnPose(aspect, whole ? WIDE : WIDE ** (1 - smooth((t - DOWN[0]) / DOWN[1])), true);
    return [mix(a[0], b[0], e), mix(a[1], b[1], e)];
  }
  function filmCuts(t) {                                                    // per pass: how far its cut is, line width, strength, brightness ahead of it
    return B.passes.map((p, j) => {
      if (j === 0) {
        const s = p.dir * (cartX(Math.min(t, SIDE)) - p.x0), u = clamp(t - SIDE, 0, SWEPT), acc = Math.max(2 * (p.end - s - 2.4 * SWEPT) / (SWEPT * SWEPT), 0);
        return u >= SWEPT ? [1e4, 1, 0, 0] : [Math.min(s + 2.4 * u + 0.5 * acc * u * u, p.end), LIVE[0] + (LIVE[1] - LIVE[0]) * smooth(u / SWEPT), smooth((SWEPT - u) / 0.3), 0];
      }
      const s0 = FILL[0] + (j - 1) * FILL[2], u = (t - s0) / FILL[1];
      if (u < 0) return [-1e4, 1, 0, 0];
      if (u >= 1) return [1e4, 1, 0, 0];
      return [p.span[0] + (p.span[1] - p.span[0]) * u, LIVE[1], smooth((t - s0) / 0.3) * smooth((s0 + FILL[1] - t) / 0.3), 0];
    });
  }
  // How far back to stand and where to look so the whole block just fits the picture, from any side and height. It comes straight
  // from the block's corners. soft() is a max (k > 0) or min (k < 0) without a kink, so nothing jerks where another corner takes over.
  const CORNERS = X.flatMap((x) => Y.flatMap((y) => [0, 2.6].map((z) => [x, y, z])));
  const soft = (a, k) => Math.log(a.reduce((s, v) => s + Math.exp(k * v), 0)) / k;
  function fit(aspect, az, el) {
    const f = [-Math.cos(el) * Math.cos(az), -Math.cos(el) * Math.sin(az), -Math.sin(el)], r = unit(cross(f, [0, 0, 1])), u = cross(r, f);
    const half = (aspect < 1.3 ? [0.97 * aspect, 0.80] : [0.95 * aspect, 0.82]).map((v) => v / (2 * FOC));               // half the picture, less a margin
    const far = CORNERS.map((c) => dot(c, f)), across = [r, u].map((q) => CORNERS.map((c) => dot(c, q)));
    const at = soft(across.map((q, k) => (soft(q.map((v, i) => half[k] * far[i] - v), -1) + soft(q.map((v, i) => half[k] * far[i] + v), -1)) / (2 * half[k])), -1);   // as near as all corners allow
    const [x, y] = across.map((q) => {                                      // and the block in the middle of the picture
      let lo = Math.min(...q), hi = Math.max(...q);
      for (let n = 0; n < 24; n++) {
        const c = (lo + hi) / 2, seen = q.map((v, i) => (v - c) / (far[i] - at));
        if (soft(seen, 30) + soft(seen, -30) > 0) lo = c; else hi = c;
      }
      return lo;
    });
    const eye = f.map((v, i) => v * at + r[i] * x + u[i] * y), d = eye[2] / Math.sin(el);
    return [d, eye[0] + f[0] * d, eye[1] + f[1] * d];
  }
  // The start, between two rows and looking down them, and where + goes from there: down into the lane, then up to the trees of one row.
  // Each line: the point looked at (m), how far from it, how high above level and from which side (radians).
  const VIEWS = [[30, -6, -0.5, 17, 0.27, 3.24], [35.5, -5.1, 1.7, 9.3, -0.02, 3.48], [38.6, -4.6, 1.8, 6.7, -0.04, 3.61], [41, -4.2, 1.9, 5.1, -0.06, 3.72]];
  const SWAY = 0.17, LOWEST = 1.2, FLAT = 0.3, TOP = 1.48;                               // the camera stays this high above the ground (m), looks at the whole block from no lower than this, and never quite straight down
  const between = (rows, u) => { const i = Math.min(Math.floor(u), rows.length - 2); return mix(rows[i], rows[i + 1], u - i); };
  function turnPose(aspect, far = zoom, film = false) {                     // the visitor's drag is part of the angle, so the whole block stays framed; the film goes through the same views without it
    const [yw, pt, ln] = film ? [0, 0, 0] : [yaw, pitch, lean];
    const out = clamp(Math.log(far) / Math.log(WIDE), 0, 1), close = clamp(Math.log(far) / Math.log(STOPS[0]), 0, 1);   // 0 at the start; 1 at the whole block, and at the closest
    const [x, y, z, near, own, side] = between(VIEWS, close * (VIEWS.length - 1)), high = (aspect < 1.3 ? 46 : 34) * Math.PI / 180, low = Math.asin((LOWEST - z) / near);
    const az = side + yw + (0.40 - 0.2 * close) * Math.sin(ln * SWAY), up = own + (high - own) * out, el = film ? up : tilt(up, low + (FLAT - low) * out, TOP);
    let g = [x, y, z], d = near;
    if (out) {                                                              // blends all the way, so nothing jumps at any angle
      const [D, gx, gy] = fit(aspect, az, clamp(high + pt, FLAT, TOP));
      g = mix(g, [gx, gy, 0], out); d *= (D / d) ** out;
    }
    return [[g[0] + d * Math.cos(el) * Math.cos(az), g[1] + d * Math.cos(el) * Math.sin(az), g[2] + d * Math.sin(el)], g];
  }
  const RUN = { pass: 2, from: 2, to: 54, time: 15, gap: 1.5 };             // after the film: the scan plane goes down the middle row, again and again
  function turnCuts(t) {                                                    // ahead of it that pass is dimmer, until it has been measured
    return B.passes.map((p, j) => {
      const q = t % (RUN.time + RUN.gap);
      if (j !== RUN.pass || q > RUN.time) return [1e4, 1, 0, 1];
      return [RUN.from + (RUN.to - RUN.from) * q / RUN.time, LIVE[1], smooth(q / 0.6) * smooth((RUN.time - q) / 0.6), 1 - 0.6 * smooth(q / 1.6)];
    });
  }

  // ---- drawing
  let gl = null, P = null, S = null, buf = null, quad = null, points = null, levels = LEVELS;
  const DOTS_V = `precision highp float;
attribute vec4 a; uniform mat4 uPV; uniform vec3 uOrg; uniform vec4 uLine[${N}], uCut[${N}]; uniform float uTan[${N}];
uniform float uStep, uPx, uK, uFar, uFade; varying vec3 vC; varying float vS;
const vec3 LO=vec3(44.,118.,84.)/255., HI=vec3(125.,237.,181.)/255., GR=vec3(138.,131.,120.)/255., LV=vec3(241.,246.,243.)/255., BG=vec3(7.,16.,12.)/255.;
float s3(float a,float b,float x){x=clamp((x-a)/(b-a),0.,1.);return x*x*(3.-2.*x);}
void main(){
  vec3 p=uOrg+a.xyz*uStep; float g=mod(a.w,2.); int k=int(floor(a.w*.5+.01)); vec4 L=uLine[k]; vec4 C=uCut[k];
  float s=L.z*((p.x-L.w)+L.x*(p.y-L.x*p.x-L.y))-(${B.passes[0].height.toFixed(2)}-p.z)*uTan[k];   // where the cart was when it measured this dot
  float b=s<=C.x?1.:C.w;
  b*=s3(${X[0].toFixed(1)},${(X[0] + 3).toFixed(1)},p.x)*s3(${X[1].toFixed(1)},${(X[1] - 2).toFixed(1)},p.x)*s3(${Y[0].toFixed(1)},${(Y[0] + 0.8).toFixed(1)},p.y)*s3(${Y[1].toFixed(1)},${(Y[1] - 0.8).toFixed(1)},p.y);
  if(b<=.02){gl_Position=vec4(2.,2.,2.,1.);gl_PointSize=1.;vC=BG;vS=1.;return;}
  float lv=(s<=C.x&&s>C.x-C.y)?(1.-(C.x-s)/C.y)*C.z:0.;
  gl_Position=uPV*vec4(p,1.); float w=gl_Position.w; lv*=s3(3.,10.,w);                      // near the eye the plane is clear, so what it lights up is too
  vS=clamp(.035*uPx/w,1.3*uK,(g>.5?3.:3.6)*uK); gl_PointSize=vS+1.;
  float fog=clamp(1.-(w-.6*uFar)/(1.6*uFar+25.),.55,1.);
  vec3 c=BG+((g>.5?GR:mix(LO,HI,clamp(p.z/3.2,0.,1.)))*fog-BG)*b;
  c=mix(c,LV,.85*lv); if(g>.5)c=BG+(c-BG)*.85; vC=mix(BG,c,uFade);
}`;
  const DOTS_F = `precision mediump float;varying vec3 vC;varying float vS;uniform float uSoft;                 // round dots with soft edges
void main(){float a=clamp(vS*.5+.5-length(gl_PointCoord-.5)*(vS+1.),0.,1.);if(a<uSoft)discard;gl_FragColor=vec4(vC,a);}`;
  const SHEET_V = `precision highp float;attribute vec2 q;uniform mat4 uPV;uniform vec3 uC,uU,uV;uniform vec2 uR;varying vec2 vUV;varying vec2 vXY;varying float vW;
void main(){float u=mix(${B.back.toFixed(2)},uR.x,q.x),v=(q.y*2.-1.)*${B.side.toFixed(2)};vec3 p=uC+uU*u+uV*v;vUV=vec2(u,v);vXY=p.xy;gl_Position=uPV*vec4(p,1.);vW=gl_Position.w;}`;
  const SHEET_F = `precision highp float;varying vec2 vUV;varying vec2 vXY;varying float vW;uniform vec2 uR;
float s5(float u){u=clamp(u,0.,1.);return u*u*u*(u*(6.*u-15.)+10.);}
void main(){float r=vUV.y/${B.side.toFixed(2)},fv=pow(clamp(1.-r*r,0.,1.),1.5);
  float fu=s5((vUV.x-(${B.back.toFixed(2)}))/1.5)*s5((uR.x-vUV.x)/.4+.25);
  float e=min(min(vXY.x-(${X[0].toFixed(1)}),${X[1].toFixed(1)}-vXY.x),min(vXY.y-(${Y[0].toFixed(1)}),${Y[1].toFixed(1)}-vXY.y));
  gl_FragColor=vec4(vec3(150.,80.,255.)/255.*.30*uR.y*fv*fu*s5(1.+e/1.5)*s5((vW-2.)/7.),1.);}`;     // clear near the eye, or it fills the picture as it runs past
  function program(v, f, names) {
    const p = gl.createProgram();
    for (const [type, src] of [[gl.VERTEX_SHADER, v], [gl.FRAGMENT_SHADER, f]]) {
      const s = gl.createShader(type);
      gl.shaderSource(s, src); gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s) || 'shader');
      gl.attachShader(p, s);
    }
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error('link');
    const u = {};
    names.forEach((n) => { u[n] = gl.getUniformLocation(p, n); });
    return { p, u };
  }
  function setup() {
    P = program(DOTS_V, DOTS_F, ['uPV', 'uOrg', 'uLine', 'uCut', 'uTan', 'uStep', 'uPx', 'uK', 'uFar', 'uFade', 'uSoft']);
    S = program(SHEET_V, SHEET_F, ['uPV', 'uC', 'uU', 'uV', 'uR']);
    P.a = gl.getAttribLocation(P.p, 'a'); S.a = gl.getAttribLocation(S.p, 'q');
    buf = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, buf); gl.bufferData(gl.ARRAY_BUFFER, points, gl.STATIC_DRAW);
    quad = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, quad);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([0, 0, 1, 0, 0, 1, 1, 1]), gl.STATIC_DRAW);
    gl.useProgram(P.p);
    gl.uniform3fv(P.u.uOrg, B.origin); gl.uniform1f(P.u.uStep, B.step);
    gl.uniform4fv(P.u.uLine, B.passes.flatMap((p) => [p.slope, p.y0, p.dir, p.x0]));
    gl.uniform1fv(P.u.uTan, B.passes.map((p) => 1 / Math.tan(p.tilt * Math.PI / 180)));
    gl.uniform1f(P.u.uSoft, gl.getParameter(gl.SAMPLES) > 0 ? 0.12 : 0.5);
  }
  function decode(raw) {
    const b = new Uint8Array(raw), out = new Uint16Array(B.count * 4);
    let at = 0, o = 0;
    B.counts.forEach((n, i) => {
      for (let k = 0; k < 3; k++) {
        for (let j = 0, v = 0, w = o * 4 + k; j < n; j++, w += 4) {
          const z = b[at + j] | (b[at + n + j] << 8);
          v += (z >> 1) ^ -(z & 1);
          out[w] = v;
        }
        at += 2 * n;
      }
      for (let j = 0, w = o * 4 + 3; j < n; j++, w += 4) out[w] = b[at + j] | ((i % N) << 1);
      at += n; o += n;
    });
    if (at !== b.length) throw new Error('block file');
    return out;
  }

  // ---- what the visitor is doing
  if (root.dataset.lpLevels) levels = Number(root.dataset.lpLevels);        // for checks
  let film = !reduce && root.dataset.lpFrom !== 'end', t = 0, scan = 0, playing = !reduce, visible = false, begun = false, live = false, raf = 0, last = 0;
  let lean = 0, back = null;                                                // the clock of its slow swing from side to side; on its way back to the start: how far along (0 to 1), and the turn, tilt, distance and swing it left from
  let again = false, held = false, wait = 0, yaw = 0, pitch = 0, zoom = BASE, zoomTo = BASE, vYaw = 0, dirty = true, slow = 0, frames = 0;
  let reach = [0, 0], turned = [0, 0];                                      // how far it can be tilted from here; how far it has been turned in all
  // The camera's height above level: its own plus the visitor's tilt. The tilt stops where the camera does, so dragging back works at once.
  function tilt(own, low, high) { reach = [low - own, high - own]; pitch = clamp(pitch, ...reach); return own + pitch; }

  function pose(aspect) {
    if (!film) return turnPose(aspect);
    const [pos, tgt] = filmPose(t, aspect), v = sub(pos, tgt), r = Math.hypot(...v);        // a drag during the film turns it about what the camera looks at; let go and the film carries on
    const az = Math.atan2(v[1], v[0]) + yaw, el = tilt(Math.asin(v[2] / r), 0.05, 1.5);
    return [[tgt[0] + r * Math.cos(el) * Math.cos(az), tgt[1] + r * Math.cos(el) * Math.sin(az), tgt[2] + r * Math.sin(el)], tgt];
  }
  function draw() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2.5), w = Math.round(canvas.clientWidth * dpr), h = Math.round(canvas.clientHeight * dpr);
    if (!w || !h) return;
    if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
    const aspect = w / h, [pos, tgt] = pose(aspect), pv = viewProj(pos, tgt, aspect), cuts = film ? filmCuts(t) : turnCuts(scan);
    const fade = film && again ? smooth(t / 0.5) : 1;
    gl.viewport(0, 0, w, h);
    gl.clearColor(7 / 255, 16 / 255, 12 / 255, 1); gl.enable(gl.DEPTH_TEST); gl.depthMask(true); gl.disable(gl.BLEND);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.useProgram(P.p); gl.bindBuffer(gl.ARRAY_BUFFER, buf); gl.enableVertexAttribArray(P.a); gl.vertexAttribPointer(P.a, 4, gl.UNSIGNED_SHORT, false, 0, 0);
    gl.uniformMatrix4fv(P.u.uPV, false, pv);
    gl.uniform4fv(P.u.uCut, cuts.flat());
    const fat = Math.sqrt(LEVELS / levels);                                 // fewer dots are drawn larger, so the block stays as solid
    gl.uniform1f(P.u.uPx, FOC * h * fat); gl.uniform1f(P.u.uK, clamp(h / 720, 0.8, 2.2) * fat); gl.uniform1f(P.u.uFar, Math.hypot(...sub(tgt, pos)));
    gl.uniform1f(P.u.uFade, fade);
    gl.enable(gl.SAMPLE_ALPHA_TO_COVERAGE);
    gl.drawArrays(gl.POINTS, 0, B.counts.slice(0, levels * N).reduce((a, c) => a + c, 0));
    gl.disable(gl.SAMPLE_ALPHA_TO_COVERAGE);
    gl.useProgram(S.p); gl.bindBuffer(gl.ARRAY_BUFFER, quad); gl.enableVertexAttribArray(S.a); gl.vertexAttribPointer(S.a, 2, gl.FLOAT, false, 0, 0);
    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE); gl.depthMask(false); gl.uniformMatrix4fv(S.u.uPV, false, pv);
    cuts.forEach((c, k) => {
      if (c[2] <= 0) return;
      const p = B.passes[k], n = Math.hypot(1, p.slope), f = [p.dir / n, p.dir * p.slope / n], tl = p.tilt * Math.PI / 180;
      const x = p.x0 + p.dir * clamp(c[0], 0, p.end);
      gl.uniform3f(S.u.uC, x, p.slope * x + p.y0, p.height);
      gl.uniform3f(S.u.uU, Math.cos(tl) * f[0], Math.cos(tl) * f[1], -Math.sin(tl));
      gl.uniform3f(S.u.uV, -f[1], f[0], 0); gl.uniform2f(S.u.uR, p.ahead, c[2] * fade);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    });
  }
  const away = () => Math.abs(yaw) > 0.12 || Math.abs(pitch) > 0.1 || Math.abs(Math.log(zoom / BASE)) > 0.05;
  const controls = () => {                                                  // during the film only Pause; after it the hint, + and - and "Reset video"; "Reset view" once the view has changed
    if (hint) hint.hidden = film;
    if (zoomBox) zoomBox.hidden = film;
    if (filmBtn) filmBtn.hidden = film;
    if (home) home.hidden = film || !away();
  };
  function handOver() {                                                     // the film's last picture is the first one a visitor turns
    film = false; scan = lean = 0;
    if (reduce) { playing = false; label(); }
    controls();
  }
  function frame(now) {
    raf = 0;
    if (!visible || !live) { last = 0; return; }
    const dt = last ? Math.min((now - last) / 1000, 0.1) : 0;
    if (last && playing && begun && frames++ > 4) {                                  // a slow phone draws a third or two of the dots
      slow = slow * 0.9 + (now - last) * 0.1;
      if (frames > 40 && slow > 38 && levels > 1 && !root.dataset.lpFull) { levels--; frames = 0; slow = 0; }
    }
    last = now;
    if (back) {                                                             // "Reset view" glides too
      back[0] = reduce ? 1 : Math.min(1, back[0] + dt / 1.4);
      const k = 1 - smooth(back[0]);
      yaw = back[1] * k; pitch = back[2] * k; zoom = zoomTo = BASE * (back[3] / BASE) ** k; lean = back[4] * k;
      if (back[0] === 1) { back = null; ends(); }
    }
    if (zoom !== zoomTo) {                                                  // + and - glide
      const r = Math.log(zoomTo / zoom);
      zoom = reduce || Math.abs(r) < 0.004 ? zoomTo : zoom * Math.exp(r * (1 - Math.exp(-dt * 5)));
    }
    if (playing && !film) scan += dt;                                       // the scan runs on while somebody looks around
    if (!held) {
      if (Math.abs(vYaw) > 0.02) { yaw += vYaw * dt; vYaw *= Math.exp(-dt * 3.2); } else vYaw = 0;
      if (wait > 0) wait -= dt;
      else if (playing && begun) {
        if (!film) lean += dt;
        else {
          const k = Math.exp(-dt / 0.7);
          yaw *= k; pitch *= k;
          if (Math.abs(yaw) + Math.abs(pitch) < 0.004) yaw = pitch = 0;
          t = Math.min(t + dt, END);
          if (t === END && !yaw && !pitch) handOver();
        }
      }
    }
    draw(); dirty = false;
    if (home && !film && home.hidden === away()) home.hidden = !home.hidden;
    if ((playing && begun) || held || wait > 0 || vYaw || zoom !== zoomTo || back) go(); else last = 0;
  }
  const go = () => { if (!raf && visible && live) raf = requestAnimationFrame(frame); };
  const LIMIT = [STOPS[0], STOPS[STOPS.length - 1]];
  const zooms = [...root.querySelectorAll('[data-lp-zoom]')];
  const ends = () => zooms.forEach((b) => b.setAttribute('aria-disabled', String(zoomTo === LIMIT[b.dataset.lpZoom === 'in' ? 0 : 1])));
  const zoomBy = (f) => { if (!film) zoom = zoomTo = clamp(zoom * f, ...LIMIT); ends(); };        // two fingers: any distance, from what is on the screen now
  const zoomStep = (closer) => {                                            // a press: on to the next stop, never a step too small to see
    if (film) return;
    zoomTo = (closer ? STOPS.filter((z) => z < zoomTo * 0.93).pop() : STOPS.find((z) => z > zoomTo * 1.07)) || LIMIT[closer ? 0 : 1]; ends();
  };
  const touched = () => { dirty = true; back = null; wait = film ? 2 : 1.2; go(); };
  const turnBy = (dx, dy) => {
    const was = pitch;
    yaw -= dx; if (yaw > Math.PI) yaw -= 2 * Math.PI; if (yaw < -Math.PI) yaw += 2 * Math.PI;
    pitch = clamp(pitch + dy, ...reach);
    turned = [turned[0] + dx, turned[1] + pitch - was];
    if (hint && Math.hypot(...turned) > 0.1) hint.classList.add('is-done'); // the hint has done its job once the block has really been turned (about 6 degrees)
  };

  // ---- fingers, mouse, keys, buttons
  // A finger on the picture is often only scrolling the page. So it takes hold of the block once it has gone 10 px and more sideways than
  // up or down (two fingers: once they have moved 10 px apart or together); until then nothing here changes. The mouse takes hold at once.
  const fingers = new Map(), perPx = () => 3.4 / Math.max(canvas.clientWidth, 320);
  let pinch = 0, trail = [];                                                // how far apart two fingers are; where the hand was, with the time
  const apart = () => { const [a, b] = [...fingers.values()]; return b ? Math.hypot(a[0] - b[0], a[1] - b[1]) : 0; };
  const hold = () => { held = true; back = null; vYaw = 0; root.classList.add('is-held'); go(); };
  canvas.addEventListener('pointerdown', (e) => {
    if (!live || (e.pointerType === 'mouse' && e.button)) return;
    fingers.set(e.pointerId, [e.clientX, e.clientY, e.clientX, e.clientY]);
    canvas.setPointerCapture(e.pointerId);
    pinch = apart(); trail = [];
    if (e.pointerType === 'mouse') hold();
  });
  canvas.addEventListener('pointermove', (e) => {
    const f = fingers.get(e.pointerId);
    if (!f) return;
    const dx = e.clientX - f[0], dy = e.clientY - f[1], x = Math.abs(e.clientX - f[2]), y = Math.abs(e.clientY - f[3]);
    f[0] = e.clientX; f[1] = e.clientY;
    const gap = apart(), k = perPx();
    if (!held) {
      if ((x < 10 || x <= y) && Math.abs(gap - pinch) < 10) return;
      hold(); pinch = gap; return;                                          // the turn starts from here, so taking hold does not jerk
    }
    if (gap) { zoomBy(Math.max(pinch, 1) / Math.max(gap, 1)); pinch = gap; turnBy(dx * k * 0.5, dy * k * 0.5); }
    else { turnBy(dx * k, dy * k); trail = [...trail.slice(-30), [performance.now(), e.clientX]]; }
    touched();
  });
  const release = (e) => {
    if (!fingers.delete(e.pointerId)) return;
    const now = performance.now(), from = trail.find((q) => now - q[0] < 100);
    pinch = 0; trail = [];
    if (fingers.size || !held) return;
    held = false; root.classList.remove('is-held');
    // it spins on with the speed of the last tenth of a second; held still before letting go, it stays where it was put
    const v = from && e.type === 'pointerup' && !reduce ? (from[1] - e.clientX) * perPx() * 1000 / Math.max(now - from[0], 16) : 0;
    vYaw = Math.abs(v) < 0.3 ? 0 : clamp(v, -2.5, 2.5);
    go();
  };
  canvas.addEventListener('pointerup', release);
  canvas.addEventListener('pointercancel', release);
  canvas.addEventListener('touchmove', (e) => { if (held && e.cancelable) e.preventDefault(); }, { passive: false });    // a finger that turns the block must not scroll the page too
  canvas.addEventListener('wheel', (e) => {                                 // a plain wheel scrolls the page; pinch on a trackpad zooms
    if (!live || !e.ctrlKey || film) return;                                // the film cannot zoom, so there the page does
    e.preventDefault(); zoomBy(Math.exp(e.deltaY * 0.01)); touched();
  }, { passive: false });
  canvas.addEventListener('keydown', (e) => {
    const m = { ArrowLeft: [-0.16, 0], ArrowRight: [0.16, 0], ArrowUp: [0, 0.1], ArrowDown: [0, -0.1] }[e.key];
    if (!live || e.ctrlKey || e.metaKey || e.altKey) return;
    if (m) turnBy(-m[0], m[1]);
    else if (!film && (e.key === '+' || e.key === '=')) zoomStep(true);
    else if (!film && e.key === '-') zoomStep(false);
    else return;
    e.preventDefault(); touched();
  });
  zooms.forEach((b) => b.addEventListener('click', () => { zoomStep(b.dataset.lpZoom === 'in'); touched(); }));
  const label = () => { playBtn.textContent = playing ? 'Pause' : 'Play'; };
  if (playBtn) playBtn.addEventListener('click', () => { playing = !playing; begun = true; wait = 0; label(); last = 0; go(); });
  if (home) home.addEventListener('click', (e) => { back = [0, yaw, pitch, zoom, Math.asin(Math.sin(lean * SWAY)) / SWAY]; vYaw = 0; wait = 0; last = 0; if (!e.detail) canvas.focus({ preventScroll: true }); go(); });   // pressed with a key: the button goes away, so the focus moves on to the picture

  if (filmBtn) filmBtn.addEventListener('click', (e) => {
    film = again = playing = begun = true; t = yaw = pitch = vYaw = wait = last = 0; zoom = zoomTo = BASE; back = null;
    ends(); controls(); label(); if (!e.detail) canvas.focus({ preventScroll: true }); go();
  });

  // ---- load it when it is near, draw it only while it is on screen
  const expose = (yes) => {                                                 // the keyboard and screen readers find it only while it can be seen
    if (yes) { canvas.removeAttribute('aria-hidden'); canvas.tabIndex = 0; return; }
    canvas.blur(); canvas.setAttribute('aria-hidden', 'true'); canvas.removeAttribute('tabindex');
  };
  const show = () => { live = true; draw(); root.classList.add('is-live'); expose(true); if (bar) bar.hidden = false; go(); };
  async function load() {
    gl = canvas.getContext('webgl', { antialias: true, alpha: false });
    if (!gl) throw new Error('no WebGL');                                   // before the download, while the block is still below the screen
    const res = await fetch(root.dataset.lpSrc);
    if (!res.ok) throw new Error('block file ' + res.status);
    let raw = await res.arrayBuffer();
    const head = new Uint8Array(raw, 0, 2);
    if (head[0] === 0x1f && head[1] === 0x8b) raw = await new Response(new Blob([raw]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
    points = decode(raw);
    setup();
    if (playBtn) label();
    ends(); controls();
    show();
  }
  // a phone short of memory can take the 3D away: the still comes back and the buttons go, until it gives the 3D back
  canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); live = false; root.classList.remove('is-live'); expose(false); });
  canvas.addEventListener('webglcontextrestored', () => { try { if (points) { setup(); show(); } } catch (_) { /* the still picture stays */ } });
  window.addEventListener('resize', () => { dirty = true; if (live) { draw(); go(); } });
  const near = new IntersectionObserver((es) => {
    if (!es.some((e) => e.isIntersecting)) return;
    near.disconnect();
    load().catch(() => { live = false; if (bar) bar.hidden = true; });      // the still stays, and the buttons' room is given back
  }, { rootMargin: '600px 0px' });
  near.observe(root);
  // the film starts once half of it is on the screen, so nobody misses the row
  new IntersectionObserver((es) => {
    es.forEach((e) => { visible = e.intersectionRatio >= 0.05; begun = begun || e.intersectionRatio >= 0.5; });
    last = 0; if (visible && dirty && live) draw(); go();
  }, { threshold: [0.05, 0.5] }).observe(canvas);
})();
