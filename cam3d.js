// 3D-Kamera (ohne Bibliothek, WebGL – die Grafikkarte zeichnet, deshalb auch am Handy flüssig): sitzt im Hero, dreht sich beim Scrollen einmal um sich selbst,
// stellt sich frontal und zoomt durchs Objektiv ins Showreel. Alles hängt am Scroll-Fortschritt
// (kein Timer): wer stoppt, sieht ein Standbild. Gezeichnet wird nur, wenn sich etwas ändert.
(() => {
  const wrap = document.getElementById('camWrap');
  const canvas = document.getElementById('cam3d');
  if (!wrap || !canvas || !canvas.getContext) return;

  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) { wrap.classList.add('is-static'); return; }

  const frame = document.getElementById('camFrame');
  const video = document.getElementById('showreelVideo');
  const hud = document.getElementById('camHud');
  const tcEl = document.getElementById('camTc');
  const fEl = document.getElementById('camF');
  const small = window.matchMedia('(max-width: 820px)').matches;

  // ---------- Modell ----------
  const V = [];   // Punkte [x, y, z]
  const F = [];   // Flächen { v: [Indizes], mat, edge, bias }
  const add = (x, y, z) => V.push([x, y, z]) - 1;
  const face = (v, mat, edge, bias) => F.push({ v, mat, edge: edge || 0, bias: bias || 0 });

  const box = (cx, cy, cz, w, h, d, mat, edge) => {
    const x0 = cx - w / 2, x1 = cx + w / 2, y0 = cy - h / 2, y1 = cy + h / 2, z0 = cz - d / 2, z1 = cz + d / 2;
    const p = [add(x0, y0, z0), add(x1, y0, z0), add(x1, y1, z0), add(x0, y1, z0), add(x0, y0, z1), add(x1, y0, z1), add(x1, y1, z1), add(x0, y1, z1)];
    [[4, 5, 6, 7], [1, 0, 3, 2], [5, 1, 2, 6], [0, 4, 7, 3], [7, 6, 2, 3], [0, 1, 5, 4]].forEach(q => face(q.map(i => p[i]), mat, edge));
  };
  // Zylinder entlang z (axis 'z') oder y (axis 'y'); a0 → a1 entlang der Achse
  const cyl = (cx, cy, cz, r, a0, a1, seg, mat, o = {}) => {
    const ring = (a) => { const out = []; for (let i = 0; i < seg; i++) { const t = (i / seg) * Math.PI * 2, c = Math.cos(t) * r, s = Math.sin(t) * r; out.push(o.axis === 'y' ? add(cx + s, a, cz + c) : add(cx + c, cy + s, a)); } return out; };
    const A = ring(a0), B = ring(a1);
    for (let i = 0; i < seg; i++) { const j = (i + 1) % seg; face(o.inside ? [A[j], A[i], B[i], B[j]] : [A[i], A[j], B[j], B[i]], mat, o.knurl && i % 2 === 0 ? 2 : 0); }
    if (!o.open) { face(B.slice(), o.capMat || mat, o.capEdge === undefined ? 1 : o.capEdge, o.bias); face(A.slice().reverse(), mat, 1); }
    return { A, B };
  };
  const disc = (z, r, seg, mat, edge, bias) => { const p = []; for (let i = 0; i < seg; i++) { const t = (i / seg) * Math.PI * 2; p.push(add(Math.cos(t) * r, Math.sin(t) * r, z)); } face(p, mat, edge, bias); };
  const annulus = (z, r0, r1, seg, mat) => { const a = [], b = []; for (let i = 0; i < seg; i++) { const t = (i / seg) * Math.PI * 2, c = Math.cos(t), s = Math.sin(t); a.push(add(c * r0, s * r0, z)); b.push(add(c * r1, s * r1, z)); } for (let i = 0; i < seg; i++) { const j = (i + 1) % seg; face([a[i], b[i], b[j], a[j]], mat, 0); } };

  // Handy: halb so viele Flächen am Objektiv, 1x-Auflösung, kein Lichtschein – sonst ruckelt das Scrollen
  const SEG = small ? 30 : 44;
  const GLASS_Z = 2.02, GLASS_R = 0.54, PIVOT_Z = 0.9;
  // Gehäuse: spiegellose Vollformat-Kamera (flacher Body, Griff links von vorn, Sucherbuckel mittig), ohne Marke
  box(-0.15, 0, 0, 2.2, 1.25, 0.6, 'body', 1);
  box(-1.0, -0.03, 0.5, 0.5, 1.15, 0.5, 'body', 1);          // Griff
  box(0, 0.8, -0.02, 0.72, 0.34, 0.6, 'body', 1);            // Sucherbuckel
  box(0, 0.78, -0.4, 0.5, 0.36, 0.16, 'dark', 1);            // Augenmuschel
  box(0, 0.99, 0.05, 0.34, 0.05, 0.3, 'dark', 1);            // Blitzschuh
  box(-0.1, -0.02, -0.33, 1.3, 0.85, 0.06, 'dark', 1);       // Display hinten
  cyl(-0.62, 0, -0.05, 0.17, 0.625, 0.75, 18, 'dark', { axis: 'y', knurl: 1 });  // Moduswahlrad
  cyl(-1.02, 0, -0.08, 0.15, 0.625, 0.72, 18, 'dark', { axis: 'y', knurl: 1 });  // Einstellrad
  cyl(0.62, 0, -0.05, 0.14, 0.625, 0.71, 16, 'dark', { axis: 'y', knurl: 1 });
  cyl(-1.0, 0, 0.56, 0.1, 0.545, 0.6, 14, 'gold', { axis: 'y' });                 // Auslöser
  cyl(0, 0, 0, 0.68, 0.3, 0.7, SEG, 'dark');                                      // Bajonett
  // Rig: Käfig, Topgriff, Monitor, Mikro, Rohre, Schärfezieher, Kompendium
  box(-1.36, 0.1, 0, 0.07, 1.75, 0.2, 'dark', 1);
  box(1.02, 0.1, 0, 0.07, 1.75, 0.2, 'dark', 1);
  box(-0.17, -0.72, 0, 2.45, 0.09, 0.5, 'dark', 1);
  box(-0.17, 1.06, 0, 2.45, 0.08, 0.2, 'dark', 1);
  box(0.6, 1.2, -0.35, 0.1, 0.2, 0.1, 'dark', 1);            // Topgriff
  box(0.6, 1.2, 0.5, 0.1, 0.2, 0.1, 'dark', 1);
  box(0.6, 1.36, 0.08, 0.17, 0.14, 1.25, 'body', 1);
  box(-0.5, 1.16, -0.1, 0.1, 0.14, 0.1, 'dark', 1);          // Monitor
  box(-0.5, 1.56, -0.14, 1.05, 0.66, 0.08, 'dark', 1);
  box(-0.5, 1.56, -0.185, 0.92, 0.54, 0.01, 'body', 1);
  box(-1.15, 1.17, 0.3, 0.1, 0.14, 0.14, 'dark', 1);         // Richtmikro
  cyl(-1.15, 1.3, 0, 0.075, -0.25, 1.25, 12, 'body');
  box(0, -0.86, 0.1, 0.9, 0.18, 0.3, 'dark', 1);             // Rohrhalter
  cyl(-0.3, -0.9, 0, 0.05, -0.35, 2.5, 10, 'body');
  cyl(0.3, -0.9, 0, 0.05, -0.35, 2.5, 10, 'body');
  box(0.82, -0.62, 1.52, 0.16, 0.6, 0.16, 'dark', 1);        // Schärfezieher
  cyl(0.74, -0.2, 0, 0.14, 1.46, 1.58, 14, 'gold');
  box(0, 0.78, 2.5, 1.85, 0.07, 0.5, 'dark', 1);             // Kompendium
  box(0, -0.78, 2.5, 1.85, 0.07, 0.5, 'dark', 1);
  box(-0.9, 0, 2.5, 0.07, 1.5, 0.5, 'dark', 1);
  box(0.9, 0, 2.5, 0.07, 1.5, 0.5, 'dark', 1);
  box(0, 0.98, 2.95, 1.85, 0.04, 0.7, 'body', 1);            // Lichtklappe
  box(0, -0.84, 2.3, 0.5, 0.1, 0.12, 'dark', 1);
  // Objektiv
  cyl(0, 0, 0, 0.66, 0.7, 0.84, SEG, 'body');
  cyl(0, 0, 0, 0.56, 0.84, 1.36, SEG, 'dark');
  cyl(0, 0, 0, 0.615, 1.36, 1.78, SEG, 'dark', { knurl: 1 });                    // Fokusring
  cyl(0, 0, 0, 0.628, 1.78, 1.83, SEG, 'gold');                                   // Goldring
  cyl(0, 0, 0, 0.7, 1.83, 2.24, SEG, 'body', { open: 1 });                        // Frontring außen
  cyl(0, 0, 0, GLASS_R, GLASS_Z, 2.24, SEG, 'dark', { open: 1, inside: 1 });      // Frontring innen
  annulus(2.24, GLASS_R, 0.7, SEG, 'body');
  disc(GLASS_Z, GLASS_R, SEG, 'glass', 1, 0);
  disc(GLASS_Z, 0.4, SEG, 'glass2', 1, 0.001);
  disc(GLASS_Z, 0.24, SEG, 'iris', 1, 0.002);
  V.forEach(p => { p[2] -= PIVOT_Z; });
  const glassC = [0, 0, GLASS_Z - PIVOT_Z];

  // ---------- Darstellung (WebGL) ----------
  const MAT = {
    body: [[14, 14, 32], [58, 60, 106]],
    dark: [[8, 8, 20], [36, 38, 72]],
    gold: [[122, 88, 36], [242, 198, 122]],
  };
  const EYE = 9;
  let W = 1, H = 1, dpr = 1;
  const makeGL = () => {
  const GLOPT = { alpha: true, antialias: true, premultipliedAlpha: true, depth: true };
  const gl = canvas.getContext('webgl', GLOPT) || canvas.getContext('experimental-webgl', GLOPT);
  if (!gl) return null;
  const STRIDE = 13;   // Ort 3, Normale 3, Farbe dunkel 3, Farbe hell 3, Art 1
  const buf = [];
  const push = (p, n, lo, hi, t) => buf.push(p[0], p[1], p[2], n[0], n[1], n[2], lo[0], lo[1], lo[2], hi[0], hi[1], hi[2], t);
  // Lichtschein hinter der Kamera (ein Rechteck, Verlauf rechnet die Grafikkarte)
  [[-1, -1], [1, -1], [1, 1], [-1, -1], [1, 1], [-1, 1]].forEach(q => push([q[0], q[1], 0], [0, 0, 1], [0, 0, 0], [0, 0, 0], 4));
  const nGlow = 6;
  const c255 = (c) => [c[0] / 255, c[1] / 255, c[2] / 255];
  const lineBuf = [];
  F.forEach(fc => {
    const f = fc.v, a = V[f[0]], b = V[f[1]], c = V[f[2]];
    const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
    let n = [uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx]; const nl = Math.hypot(n[0], n[1], n[2]) || 1; n = n.map(x => x / nl);
    const special = fc.mat === 'glass' ? 1 : fc.mat === 'glass2' ? 2 : fc.mat === 'iris' ? 3 : 0;
    const m = special ? [[0, 0, 0], [0, 0, 0]] : MAT[fc.mat];
    const lo = c255(m[0]), hi = c255(m[1]);
    const P3 = f.map(i => [V[i][0] + n[0] * fc.bias * 4, V[i][1] + n[1] * fc.bias * 4, V[i][2] + n[2] * fc.bias * 4]);
    for (let k = 1; k < f.length - 1; k++) { push(P3[0], n, lo, hi, special); push(P3[k], n, lo, hi, special); push(P3[k + 1], n, lo, hi, special); }
    // Kanten: wie vorher helle Linie an Gehäusekanten, Gold am Glasrand
    let lc = null, la = 0;
    if (fc.mat === 'glass') { lc = [231, 172, 85]; la = 0.55; }
    else if (special) { lc = [166, 171, 212]; la = 0.22; }
    else if (fc.edge === 1) { if (fc.mat === 'gold') { lc = [242, 198, 122]; la = 0.8; } else { lc = [166, 171, 212]; la = 0.42; } }
    else if (fc.edge === 2) { lc = [166, 171, 212]; la = 0.16; }
    if (lc) { const col = c255(lc); for (let k = 0; k < f.length; k++) { const p = P3[k], q = P3[(k + 1) % f.length]; lineBuf.push(p[0], p[1], p[2], n[0], n[1], n[2], col[0], col[1], col[2], la, 0, 0, 5, q[0], q[1], q[2], n[0], n[1], n[2], col[0], col[1], col[2], la, 0, 0, 5); } }
  });
  const nTri = buf.length / STRIDE - nGlow;
  const nLine = lineBuf.length / STRIDE;
  const data = new Float32Array(buf.concat(lineBuf));

  const VS = `
attribute vec3 aP, aN, aLo, aHi; attribute float aT;
uniform vec4 uRot, uView; uniform vec2 uRes, uOff; uniform float uGr;
varying vec3 vCol; varying float vT, vA;
vec3 rot(vec3 v) { float x = v.x * uRot.x + v.z * uRot.y; float z = -v.x * uRot.y + v.z * uRot.x; return vec3(x, v.y * uRot.z - z * uRot.w, v.y * uRot.w + z * uRot.z); }
void main() {
  vT = aT; vA = aHi.x; vCol = aLo;
  if (aT > 3.5 && aT < 4.5) {
    vec2 px = uView.xy + aP.xy * uGr;
    gl_Position = vec4(px.x / uRes.x * 2.0 - 1.0, 1.0 - px.y / uRes.y * 2.0, 0.99, 1.0); return;
  }
  vec3 p = rot(aP), n = rot(aN);
  float k = ${EYE.toFixed(1)} / (${EYE.toFixed(1)} - p.z) * uView.z;
  vec2 px = uView.xy + vec2(p.x, -p.y) * k;
  vec4 pos = vec4(px.x / uRes.x * 2.0 - 1.0, 1.0 - px.y / uRes.y * 2.0, -p.z / 12.0, 1.0);
  if (aT > 4.5) {
    if (dot(n, vec3(0.0, 0.0, ${EYE.toFixed(1)}) - p) <= 0.0) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }
    pos.xy += uOff; pos.z -= 0.0015;
  } else if (aT < 0.5) {
    float lit = max(0.0, dot(normalize(n), vec3(-0.4443, 0.7109, 0.5430)));
    vCol = mix(aLo, aHi, 0.12 + 0.88 * lit);
  }
  gl_Position = pos;
}`;
  const FS = `
precision mediump float;
uniform vec3 uGlass; uniform vec3 uGlow;
varying vec3 vCol; varying float vT, vA;
void main() {
  if (vT < 0.5) { gl_FragColor = vec4(vCol, 1.0); return; }
  if (vT > 4.5) { gl_FragColor = vec4(vCol * vA, vA); return; }
  if (vT > 3.5) {
    float d = clamp(distance(gl_FragCoord.xy, uGlow.xy) / uGlow.z, 0.0, 1.0);
    vec4 a = vec4(0.906, 0.675, 0.333, 0.13), b = vec4(0.353, 0.361, 0.627, 0.07), c = vec4(0.353, 0.361, 0.627, 0.0);
    vec4 g = d < 0.5 ? mix(a, b, d * 2.0) : mix(b, c, d * 2.0 - 1.0);
    gl_FragColor = vec4(g.rgb * g.a, g.a); return;
  }
  if (vT > 2.5) { gl_FragColor = vec4(0.020, 0.020, 0.051, 1.0); return; }
  float r = uGlass.z;
  float d = clamp(distance(gl_FragCoord.xy, uGlass.xy + vec2(-0.35, 0.4) * r) / (r * 1.3), 0.0, 1.0);
  vec3 col;
  if (vT < 1.5) { vec3 a = vec3(0.290, 0.305, 0.500), b = vec3(0.102, 0.106, 0.235), c = vec3(0.035, 0.035, 0.082); col = d < 0.45 ? mix(a, b, d / 0.45) : mix(b, c, (d - 0.45) / 0.55); }
  else { vec3 a = vec3(0.400, 0.340, 0.270), b = vec3(0.078, 0.082, 0.180), c = vec3(0.027, 0.027, 0.071); col = d < 0.5 ? mix(a, b, d * 2.0) : mix(b, c, d * 2.0 - 1.0); }
  gl_FragColor = vec4(col, 1.0);
}`;
  let U = null;
  const initGL = () => {
    const sh = (type, src) => { const o = gl.createShader(type); gl.shaderSource(o, src); gl.compileShader(o); return o; };
    const prog = gl.createProgram();
    gl.attachShader(prog, sh(gl.VERTEX_SHADER, VS)); gl.attachShader(prog, sh(gl.FRAGMENT_SHADER, FS)); gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) return false;
    gl.useProgram(prog);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
    [['aP', 3, 0], ['aN', 3, 3], ['aLo', 3, 6], ['aHi', 3, 9], ['aT', 1, 12]].forEach(a => { const l = gl.getAttribLocation(prog, a[0]); gl.enableVertexAttribArray(l); gl.vertexAttribPointer(l, a[1], gl.FLOAT, false, STRIDE * 4, a[2] * 4); });
    U = {}; ['uRot', 'uView', 'uRes', 'uOff', 'uGr', 'uGlass', 'uGlow'].forEach(n => { U[n] = gl.getUniformLocation(prog, n); });
    gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL); gl.enable(gl.CULL_FACE); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.clearColor(0, 0, 0, 0);
    return true;
  };
  if (!initGL()) return null;
  canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); U = null; });
  canvas.addEventListener('webglcontextrestored', () => { if (initGL()) { lastKey = ''; kick(); } });
  canvas.style.willChange = 'opacity';

  let lastAlpha = '';
  const draw = (st) => {
    if (!U) return;
    const al = st.alpha.toFixed(3);
    if (al !== lastAlpha) { lastAlpha = al; canvas.style.opacity = al; }
    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    if (st.alpha <= 0.001) return;
    const cy_ = Math.cos(st.ry), sy_ = Math.sin(st.ry), cx_ = Math.cos(st.rx), sx_ = Math.sin(st.rx);
    gl.uniform4f(U.uRot, cy_, sy_, cx_, sx_);
    gl.uniform4f(U.uView, st.x, st.y, st.s, 0);
    gl.uniform2f(U.uRes, W, H);
    gl.uniform2f(U.uOff, 0, 0);
    // Mittelpunkt des Frontglases auf dem Bildschirm (für den Glasverlauf)
    const gz = -glassC[0] * sy_ + glassC[2] * cy_, gx = glassC[0] * cy_ + glassC[2] * sy_, gy = -gz * sx_, gz2 = gz * cx_;
    const gk = EYE / (EYE - gz2) * st.s;
    gl.uniform3f(U.uGlass, (st.x + gx * gk) * dpr, (H - (st.y - gy * gk)) * dpr, st.glassR * dpr);
    const gr = st.s * 3.4;
    gl.uniform1f(U.uGr, gr); gl.uniform3f(U.uGlow, st.x * dpr, (H - st.y) * dpr, gr * dpr);
    gl.depthMask(false); gl.disable(gl.CULL_FACE);
    if (!small) gl.drawArrays(gl.TRIANGLES, 0, nGlow);
    gl.depthMask(true); gl.enable(gl.CULL_FACE);
    gl.drawArrays(gl.TRIANGLES, nGlow, nTri);
    gl.depthMask(false);
    // Linien sind in WebGL nur 1 Gerätepixel breit: auf scharfen Displays leicht versetzt doppelt zeichnen
    const ox = 2 / canvas.width, oy = 2 / canvas.height;
    const passes = dpr > 1.4 ? [[0, 0], [ox * 0.7, oy * 0.7]] : [[0, 0]];
    passes.forEach(o => { gl.uniform2f(U.uOff, o[0], o[1]); gl.drawArrays(gl.LINES, nGlow + nTri, nLine); });
    gl.depthMask(true);
  };
  return draw;
  };
  // Rechner: Canvas 2D wie bisher (läuft dort ruhig). Handy: WebGL, weil der Prozessor dort zu langsam malt.
  const make2D = () => {
  const ctx = canvas.getContext('2d');
  const L = (() => { const v = [-0.45, 0.72, 0.55], n = Math.hypot(...v); return v.map(c => c / n); })();
  const P = V.map(() => [0, 0, 0]);      // gedreht
  const S = V.map(() => [0, 0]);         // Bildschirm
  const order = F.map((_, i) => i);
  const depth = new Float32Array(F.length);

  const project = (p, cx, cy, sc, out) => { const k = EYE / (EYE - p[2]) * sc; out[0] = cx + p[0] * k; out[1] = cy - p[1] * k; };

  const draw = (st) => {
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, W, H);
    if (st.alpha <= 0.001) return;
    const cy_ = Math.cos(st.ry), sy_ = Math.sin(st.ry), cx_ = Math.cos(st.rx), sx_ = Math.sin(st.rx);
    for (let i = 0; i < V.length; i++) {
      const v = V[i], x = v[0] * cy_ + v[2] * sy_, z = -v[0] * sy_ + v[2] * cy_, y = v[1] * cx_ - z * sx_, z2 = v[1] * sx_ + z * cx_;
      const p = P[i]; p[0] = x; p[1] = y; p[2] = z2;
      project(p, st.x, st.y, st.s, S[i]);
    }
    // Lichtschein hinter der Kamera
    ctx.globalAlpha = st.alpha;
    {
    const gr = st.s * 3.4, g = ctx.createRadialGradient(st.x, st.y, 0, st.x, st.y, gr);
    g.addColorStop(0, 'rgba(231,172,85,.13)'); g.addColorStop(0.5, 'rgba(90,92,160,.07)'); g.addColorStop(1, 'rgba(90,92,160,0)');
    ctx.fillStyle = g; ctx.fillRect(st.x - gr, st.y - gr, gr * 2, gr * 2);
    }

    for (let i = 0; i < F.length; i++) { const f = F[i].v; let d = 0; for (let k = 0; k < f.length; k++) d += P[f[k]][2]; depth[i] = d / f.length + F[i].bias; }
    order.sort((a, b) => depth[a] - depth[b]);
    ctx.lineJoin = 'round';
    for (let n = 0; n < order.length; n++) {
      const fc = F[order[n]], f = fc.v;
      // Rückseiten weglassen (Umlaufsinn auf dem Bildschirm)
      let area = 0;
      for (let k = 0; k < f.length; k++) { const a = S[f[k]], b = S[f[(k + 1) % f.length]]; area += a[0] * b[1] - b[0] * a[1]; }
      if (area > 0) continue;
      ctx.beginPath();
      ctx.moveTo(S[f[0]][0], S[f[0]][1]);
      for (let k = 1; k < f.length; k++) ctx.lineTo(S[f[k]][0], S[f[k]][1]);
      ctx.closePath();
      let fill, stroke;
      if (fc.mat === 'glass' || fc.mat === 'glass2' || fc.mat === 'iris') {
        const c = [0, 0]; project([glassC[0] * cy_ + glassC[2] * sy_, -(-glassC[0] * sy_ + glassC[2] * cy_) * sx_, (-glassC[0] * sy_ + glassC[2] * cy_) * cx_], st.x, st.y, st.s, c);
        const r = st.glassR;
        if (fc.mat === 'iris') fill = '#05050d';
        else {
          const gg = ctx.createRadialGradient(c[0] - r * 0.35, c[1] - r * 0.4, r * 0.05, c[0], c[1], r * 1.05);
          if (fc.mat === 'glass') { gg.addColorStop(0, 'rgba(120,126,210,.55)'); gg.addColorStop(0.45, '#1a1b3c'); gg.addColorStop(1, '#090915'); }
          else { gg.addColorStop(0, 'rgba(242,198,122,.38)'); gg.addColorStop(0.5, '#14152e'); gg.addColorStop(1, '#070712'); }
          fill = gg;
        }
        stroke = fc.mat === 'glass' ? 'rgba(231,172,85,.55)' : 'rgba(166,171,212,.22)';
      } else {
        const a = P[f[0]], b = P[f[1]], c = P[f[2]];
        const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
        let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx; const nl = Math.hypot(nx, ny, nz) || 1;
        const lit = Math.max(0, (nx * L[0] + ny * L[1] + nz * L[2]) / nl);
        const t = 0.12 + 0.88 * lit, m = MAT[fc.mat];
        fill = `rgb(${Math.round(m[0][0] + (m[1][0] - m[0][0]) * t)},${Math.round(m[0][1] + (m[1][1] - m[0][1]) * t)},${Math.round(m[0][2] + (m[1][2] - m[0][2]) * t)})`;
        stroke = fc.edge === 1 ? (fc.mat === 'gold' ? 'rgba(242,198,122,.8)' : 'rgba(166,171,212,.42)') : fc.edge === 2 ? 'rgba(166,171,212,.16)' : fill;
      }
      ctx.fillStyle = fill; ctx.fill();
      ctx.lineWidth = fc.edge === 1 ? 1.1 : 0.8; ctx.strokeStyle = stroke; ctx.stroke();
    }
    ctx.globalAlpha = 1;
  };
  return draw;
  };
  const draw = small ? makeGL() : make2D();
  if (!draw) { wrap.classList.add('is-static'); return; }

  // ---------- Ablauf ----------
  const clamp = (v) => Math.min(1, Math.max(0, v));
  const span = (p, a, b) => clamp((p - a) / (b - a));
  const ease = (t) => t * t * (3 - 2 * t);
  const lerp = (a, b, t) => a + (b - a) * t;
  let lastTc = '', lastF = '';
  let frameDiag = 1e9, lastClip = '', BOX = 1, SDRAW = 1, lastRot = '';
  let pS = -1;
  let wrapTop = 0, travel = 1, mx = 0, my = 0, tmx = 0, tmy = 0, raf = 0, lastKey = '', loaded = false;

  const measure = () => {
    const r = canvas.parentElement;
    W = r.clientWidth; H = r.clientHeight;
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    const cw = Math.round(W * dpr), ch = Math.round(H * dpr);
    if (canvas.width !== cw || canvas.height !== ch) { canvas.width = cw; canvas.height = ch; lastKey = ''; lastRot = ''; }
    let t = 0; for (let n = wrap; n; n = n.offsetParent) t += n.offsetTop;
    frameDiag = Math.hypot(frame.offsetWidth, frame.offsetHeight) / 2 + 2;
    wrapTop = t; travel = Math.max(1, wrap.offsetHeight - H);
  };

  const state = { x: 0, y: 0, s: 1, rx: 0, ry: 0, alpha: 1, glassR: 1 };
  const tick = () => {
    raf = 0;
    mx += (tmx - mx) * 0.08; my += (tmy - my) * 0.08;
    const y = window.scrollY - wrapTop;
    if (y > travel + H) return;                // Bühne ist vorbei
    const pT = clamp(y / travel);
    if (!small || pS < 0 || Math.abs(pT - pS) < 0.0004) pS = pT; else pS += (pT - pS) * 0.4;
    const p = pS;
    const m = Math.min(W, H);
    const turn = ease(span(p, 0.02, 0.58)), move = ease(span(p, 0, 0.34)), zoomT = span(p, 0.6, 0.92);
    const free = 1 - span(p, 0.4, 0.58);                        // Maus wirkt nur, solange die Kamera frei steht
    state.ry = lerp(-0.72, -Math.PI * 2, turn) + mx * 0.16 * free;
    state.rx = lerp(0.2, 0, ease(span(p, 0.3, 0.58))) + Math.sin(turn * Math.PI) * 0.16 - my * 0.09 * free;
    state.x = lerp(W * (small ? 0.5 : 0.8), W * 0.5, move);
    state.y = lerp(H * (small ? 0.24 : 0.3), H * 0.52, move);
    const zoom = Math.exp(3.3 * zoomT * zoomT);
    state.s = lerp(m * (small ? 0.06 : 0.066), m * (small ? 0.14 : 0.095), ease(span(p, 0, 0.5))) * zoom;
    state.alpha = 1 - span(p, 0.84, 0.93);
    state.glassR = GLASS_R * EYE / (EYE - glassC[2]) * state.s;

    const key = `${W}|${p.toFixed(4)}|${mx.toFixed(3)}|${my.toFixed(3)}`;
    if (key !== lastKey) {
      lastKey = key;
      draw(state);
      // Showreel erscheint im Glas und wächst mit dem Zoom auf volle Größe
      // Handy: keine Kreis-Maske auf dem laufenden Video (teuer), das Video blendet beim Zoom weich ein
      const show = small ? span(p, 0.72, 0.86) : span(p, 0.57, 0.65);
      const fr = Math.min(state.glassR * 0.97, 3000);
      frame.style.opacity = show.toFixed(3);
      const cp = small ? 'none' : show > 0 ? (fr > frameDiag ? 'none' : `circle(${Math.round(fr)}px at 50% 50%)`) : 'circle(0px at 50% 50%)';
      if (cp !== lastClip) { lastClip = cp; frame.style.clipPath = cp; }
      frame.classList.toggle('is-open', p > 0.9);
      hud.style.opacity = (span(p, 0.1, 0.2) * (1 - span(p, 0.86, 0.93))).toFixed(3);
      const fr25 = Math.round(p * 900), ff = fr25 % 25, ss = Math.floor(fr25 / 25) % 60;
      const tc = `00:00:${String(ss).padStart(2, '0')}:${String(ff).padStart(2, '0')}`;
      if (tc !== lastTc) { lastTc = tc; tcEl.textContent = tc; }
      const stops = ['f/16', 'f/11', 'f/8', 'f/5.6', 'f/4', 'f/2.8', 'f/2', 'f/1.4'];
      const fs = stops[Math.min(stops.length - 1, Math.floor(span(p, 0.1, 0.85) * stops.length))];
      if (fEl && fs !== lastF) { lastF = fs; fEl.textContent = fs; }
      // Video erst holen, wenn es gleich gebraucht wird
      if (p > (small ? 0.3 : 0.22) && !loaded) { loaded = true; video.poster = video.dataset.poster; video.preload = 'auto'; video.src = (small && video.dataset.srcMobile) || video.dataset.src; }
      if (loaded) { const on = p > (small ? 0.66 : 0.5) && y < travel + H * 0.8; if (on && video.paused) video.play().catch(() => {}); else if (!on && !video.paused) video.pause(); }
    }
    if (Math.abs(tmx - mx) > 0.002 || Math.abs(tmy - my) > 0.002 || pS !== pT) kick();
  };
  const kick = () => { if (!raf) raf = requestAnimationFrame(tick); };

  window.addEventListener('scroll', kick, { passive: true });
  window.addEventListener('resize', () => { measure(); kick(); });
  if ('ResizeObserver' in window) new ResizeObserver(() => { measure(); kick(); }).observe(document.body);
  if (window.matchMedia('(hover: hover) and (pointer: fine)').matches) {
    window.addEventListener('pointermove', (e) => {
      if (window.scrollY - wrapTop > travel) return;
      tmx = (e.clientX / window.innerWidth) * 2 - 1; tmy = (e.clientY / window.innerHeight) * 2 - 1; kick();
    }, { passive: true });
  }
  measure(); kick();

  // Arbeiten: Karten neigen sich leicht zur Maus (nur mit echter Maus)
  if (window.matchMedia('(hover: hover) and (pointer: fine)').matches) {
    document.querySelectorAll('.film').forEach(card => {
      card.addEventListener('pointermove', (e) => {
        const r = card.getBoundingClientRect();
        card.style.setProperty('--tx', (((e.clientX - r.left) / r.width) * 2 - 1).toFixed(3));
        card.style.setProperty('--ty', (((e.clientY - r.top) / r.height) * 2 - 1).toFixed(3));
      });
      card.addEventListener('pointerleave', () => { card.style.setProperty('--tx', 0); card.style.setProperty('--ty', 0); });
    });
  }
})();
