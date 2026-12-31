// 3D-Kamera im Hero (WebGL, ohne Bibliothek). Beim Laden geht das Studiolicht an, beim Scrollen dreht sie sich einmal,
// stellt sich frontal, die Blende öffnet und die Fahrt geht durchs Objektiv ins Showreel.
//
// Warum das nicht hakt: Die Kamera klebt nicht am Scrollrad. Das Scrollen gibt nur ein Ziel vor, eine gedämpfte Feder
// (nach echter Zeit gerechnet, also bei 60, 100 und 120 Hz gleich) fährt weich hinterher. Ein Mausrad springt in Rasten,
// die Kamera nicht. Zurück auf direkte Kopplung bauen = Ruckeln ist wieder da.
//
// Modell: assets/3d/kamera-v*.bin, gebaut mit EKT-MEDIEN/WEBSITE-KAMERA/kamera_bauen.py (Blender).
(() => {
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const finePointer = window.matchMedia('(hover: hover) and (pointer: fine)').matches;

  // Arbeiten: Karten neigen sich leicht zur Maus (nur mit echter Maus)
  if (finePointer && !reduced) {
    document.querySelectorAll('.film').forEach(card => {
      card.addEventListener('pointermove', (e) => {
        const r = card.getBoundingClientRect();
        card.style.setProperty('--tx', (((e.clientX - r.left) / r.width) * 2 - 1).toFixed(3));
        card.style.setProperty('--ty', (((e.clientY - r.top) / r.height) * 2 - 1).toFixed(3));
      });
      card.addEventListener('pointerleave', () => { card.style.setProperty('--tx', 0); card.style.setProperty('--ty', 0); });
    });
  }

  const wrap = document.getElementById('camWrap');
  const canvas = document.getElementById('cam3d');
  if (!wrap || !canvas) return;
  const layer = canvas.parentElement;
  const frame = document.getElementById('camFrame');
  const video = document.getElementById('showreelVideo');
  const hud = document.getElementById('camHud');
  const tcEl = document.getElementById('camTc');
  const small = window.matchMedia('(max-width: 820px)').matches;

  // Platz der Kamera im Hero: am Inhaltsraster ausgerichtet, ohne die Headline zu berühren (gilt für 3D und Standbild)
  const docPos = (el, k) => { let t = 0; for (let n = el; n; n = n.offsetParent) t += n[k]; return t; };
  const place = (W, H) => {
    const title = wrap.querySelector('.hero-title'), box = wrap.querySelector('.hero-bottom'), tTop = title ? docPos(title, 'offsetTop') - docPos(wrap, 'offsetTop') : H * .36;
    if (small && W < H) {                                           // Handy: genau in die freie Fläche über der Headline
      const top = 96; let room = tTop - top, x = W * .53;
      if (room < 130 && title) {                                    // sehr kleine Handys: neben das kurze erste Wort
        const lh = parseFloat(getComputedStyle(title).lineHeight) || 40; if (title.firstElementChild.offsetHeight > lh * 1.6) { room += lh * .9; x = W * .7; }
      }
      room = Math.max(84, room); return { s: Math.min(room / 3.75, W * .16), x, y: top + room * .49 };
    }
    const right = box ? docPos(box, 'offsetLeft') + box.offsetWidth : W * .95, wide = Math.min(1, Math.max(0, (W / H - 1.85) / .4));
    const s = Math.min(W, H) * (.082 + .02 * wide);
    return { s, x: right - 1.75 * s + Math.min(1.9 * s, .5 * Math.max(0, W - right - 64)), y: H * (.25 + .02 * wide) };
  };

  // ---------- Ruhige Variante ----------
  // Weniger Bewegung gewünscht, Datensparmodus, sehr schwaches Gerät oder kein WebGL: Kamera als Standbild im Hero,
  // Showreel steht ganz normal darunter und startet per Klick.
  const STILL = [4.479, -0.498, 0.166];                          // Breite und Mitte des Standbilds in Kamera-Einheiten
  let dead = false;
  const goStatic = () => {
    if (dead) return; dead = true;
    wrap.classList.add('is-static');
    layer.removeAttribute('aria-hidden');
    const img = new Image(); img.className = 'cam-still'; img.alt = ''; img.decoding = 'async'; img.src = 'assets/3d/kamera-still-v1.webp';
    layer.prepend(img);
    const put = () => { const q = place(wrap.clientWidth, window.innerHeight); img.style.cssText = `left:${(q.x + STILL[1] * q.s).toFixed(1)}px;top:${(q.y + STILL[2] * q.s).toFixed(1)}px;width:${(STILL[0] * q.s).toFixed(1)}px`; };
    put(); window.addEventListener('resize', put); if (document.fonts) document.fonts.ready.then(put);
    video.poster = video.dataset.poster; video.controls = true; video.preload = 'none';
    video.src = (small && video.dataset.srcMobile) || video.dataset.src;
  };
  const weak = (navigator.connection && navigator.connection.saveData) || (navigator.deviceMemory && (navigator.deviceMemory <= 2 || navigator.hardwareConcurrency <= 2));   // iPhones melden keinen Speicher und zu wenige Kerne, deshalb nur zusammen
  if (reduced || weak || !('DecompressionStream' in window)) { goStatic(); return; }
  const GLOPT = { alpha: true, antialias: true, premultipliedAlpha: true, depth: true, failIfMajorPerformanceCaveat: true };
  const gl = canvas.getContext('webgl', GLOPT);
  if (!gl) { goStatic(); return; }

  // ---------- Shader ----------
  // Kennungen wie in kamera_bauen.py: [Farbe r, g, b, Rauheit], [Metall, Körnung, Kantenabrieb, Glanz im Streiflicht]
  const MATS = [
    [.030, .031, .036, .40, .35, .25, .55, 0],   // 0 eloxiertes Alu
    [.017, .017, .020, .74, .00, .90, .00, .10], // 1 Gummi, Belederung
    [.830, .560, .235, .27, 1.0, .20, .00, 0],   // 2 Gold
    [.026, .026, .031, .52, .00, .35, .20, 0],   // 3 Kunststoff
    [0, 0, 0, .05, 0, 0, 0, 0],                  // 4 Glas
    [0, 0, 0, .18, 0, 0, 0, 0],                  // 5 Bildschirm
    [.020, .020, .023, 1.0, .00, 1.0, .00, .55], // 6 Schaumstoff
    [.720, .690, .600, .85, .00, .55, .00, .05], // 7 Tape
    [.620, .620, .600, .70, .00, .00, .00, 0],   // 8 Gravur
    [.420, .420, .430, .30, 1.0, .20, .00, 0],   // 9 Stahl
    [.420, .020, .016, .40, .00, .00, .00, 0],   // 10 REC
    [.190, .092, .043, .46, .00, .60, .00, .04], // 11 Holz
    [.004, .004, .005, .90, .00, .00, .00, 0],   // 12 mattes Schwarz
    [.600, .585, .540, .45, .00, .20, .00, 0],   // 13 Delrin
  ];
  const VS = `
precision highp float;
attribute vec3 aP; attribute vec3 aN; attribute vec2 aK;
uniform mat3 uM; uniform vec4 uCam, uPart; uniform vec2 uRes; uniform vec4 uA[14], uB[14];
varying vec3 vP, vN, vV, vAlb; varying vec4 vPar; varying vec3 vK;
vec2 rot(vec2 v, float a) { float c = cos(a), s = sin(a); return vec2(v.x * c - v.y * s, v.x * s + v.y * c); }
void main() {
  float k = aK.y, wear = step(63.5, k); k -= wear * 64.0;
  float part = floor(k / 16.0 + .01), mat = k - part * 16.0;
  vec3 p = aP / ${'${SC}'}, n = aN; vP = p;
  if (part > 2.5) { p.yz = rot(p.yz - vec2(-.42, 1.46), uPart.z) + vec2(-.42, 1.46); n.yz = rot(n.yz, uPart.z); }
  else if (part > 1.5) { p.xy = rot(p.xy - vec2(.905, -.20), uPart.y) + vec2(.905, -.20); n.xy = rot(n.xy, uPart.y); }
  else if (part > .5) { p.xy = rot(p.xy, uPart.x); n.xy = rot(n.xy, uPart.x); }
  p.z -= .9;
  vec3 w = uM * p; vN = uM * n;
  float d = uCam.w - w.z; vV = vec3(-w.xy, d);
  int i = int(mat + .5); vec4 a = uA[i], b = uB[i];
  vAlb = a.rgb; vPar = vec4(a.a, b.xyz); vK = vec3(aK.x / 255.0, mat, wear + b.w * .5);
  const float N = .05, Fa = 24.0;
  gl_Position = vec4((uCam.xy / uRes * 2.0 - 1.0) * vec2(1.0, -1.0) * d + w.xy * uCam.z * 2.0 / uRes, (d * (Fa + N) - 2.0 * Fa * N) / (Fa - N), d);
}`;
  const FS = `
precision highp float;
uniform mat3 uM; uniform vec3 uEye, uKeyDir; uniform vec4 uLight, uLens, uMisc; uniform sampler2D uNoise, uShot;
varying vec3 vP, vN, vV, vAlb; varying vec4 vPar; varying vec3 vK;
// Softbox: rechteckige Leuchtfläche, die sich je nach Rauheit scharf oder weich spiegelt
float soft(vec3 r, vec3 L, vec2 h, float b) {
  float t = dot(r, L); if (t < .02) return 0.0;
  vec3 U = normalize(vec3(L.z, 0.0, -L.x)), W = cross(L, U);
  vec2 q = abs(vec2(dot(r, U), dot(r, W))) / t; vec2 e = 1.0 - smoothstep(h - b * .6, h + b, q);
  return e.x * e.y * (1.25 - .75 * min(1.0, dot(q / h, q / h) * .5)) / (1.0 + 2.2 * b);
}
const vec3 WARM = vec3(1.0, .84, .62), COOL = vec3(.42, .47, 1.0), GOLD = vec3(1.0, .66, .30);
const vec3 LS = vec3(-.9037, .2582, -.3410), LR = vec3(.7071, .3536, -.6124);
vec3 env(vec3 r, float b) {
  vec3 c = mix(vec3(.010, .011, .020), vec3(.030, .033, .070), smoothstep(-.4, .9, r.y));
  c += WARM * uLight.x * 4.6 * soft(r, uKeyDir, vec2(.42, .30), b);
  c += COOL * uLight.y * 4.2 * soft(r, LS, vec2(.20, 1.10), b);
  c += GOLD * uLight.y * 3.4 * soft(r, LR, vec2(.14, .80), b);
  c += COOL * uLight.y * .55 * soft(r, vec3(-.45, .12, .885), vec2(.12, .75), b);
  return c;
}
vec3 film(vec3 x) { x = max(x, 0.0); return pow(clamp(x * (2.51 * x + .03) / (x * (2.43 * x + .59) + .14), 0.0, 1.0), vec3(.4545)); }
void main() {
  vec3 N = normalize(vN), V = normalize(vV); float mat = vK.y;
  float grainPx = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(.06711056, .00583715)))) - .5;

  if (mat > 3.5 && mat < 4.5) {                                   // ---------- Objektiv
    vec2 q0 = vP.xy; float r0 = length(q0);
    vec3 dir = normalize(vP - vec3(0, 0, .9) - uEye); vec2 slope = dir.xy / max(-dir.z, .12);
    float deep = uLens.z;                                         // 1 = tiefes Objektiv, 0 = flach (Durchfahrt)
    float hI = .62 * deep, rTube = mix(.55, .37, deep);
    vec3 col = vec3(0.0); float hole = 0.0;
    vec2 qi = q0 + slope * hI; float ri = length(qi);
    if (ri > rTube) {                                             // Tubuswand mit Streulicht-Rillen
      float h = clamp((r0 - .55) / max(1e-3, (r0 - .55) - (ri - rTube)), 0.0, 1.0);
      float ring = .5 + .5 * sin(h * 58.0); vec2 qw = normalize(q0 + slope * hI * h);
      vec3 nw = uM * vec3(-qw, .35);
      col = vec3(.012, .012, .017) * (.35 + ring) * (1.0 - .7 * h) * (.4 + 3.2 * uLight.x * max(0.0, dot(nw, uKeyDir)) + 1.6 * uLight.y * max(0.0, dot(nw, LS)));
    } else {                                                      // Blende mit neun Lamellen
      float a = atan(qi.y, qi.x) + uLens.x * .9, sec = 6.2831853 / 9.0, f = mod(a, sec) - sec * .5;
      float poly = ri * mix(cos(f), 1.0, smoothstep(.75, 1.0, uLens.x)), open = mix(.055, rTube * 1.02, uLens.x);
      float px = uMisc.w; hole = 1.0 - smoothstep(open - px, open + px, poly);
      float id = floor(a / sec), blade = .55 + .45 * sin(id * 2.4 + f * 5.0);
      vec3 bl = vec3(.020, .021, .027) * (.5 + 1.5 * blade) * (.5 + 1.6 * uLight.x) + vec3(.05, .05, .07) * smoothstep(px * 2.5, 0.0, abs(f) * ri) * .5;
      bl *= smoothstep(rTube, rTube * .8, ri) * .7 + .3;
      vec3 inside = mix(vec3(.004, .005, .010), vec3(.10, .062, .028) * uLight.x, exp(-ri * ri * 30.0) * .55);
      vec2 q2 = q0 + slope * 1.1 * deep; inside += vec3(.05, .07, .16) * uLight.y * smoothstep(.05, .0, abs(length(q2 - vec2(.03, -.02)) - .17)) * .35;
      col = mix(bl, inside, hole);
    }
    // Vergütung: drei Linsenflächen spiegeln die Softboxen unterschiedlich groß und farbig
    vec3 refl = vec3(0.0); float rr = clamp(r0 / .55, 0.0, 1.0);
    vec3 n1 = normalize(uM * vec3(q0 * 1.5, 1.0)), n2 = normalize(uM * vec3(-q0 * 2.6, 1.0)), n3 = normalize(uM * vec3(q0 * 4.2, 1.0));
    float fr = .045 + .95 * pow(1.0 - max(0.0, dot(n1, V)), 5.0);
    refl += env(reflect(-V, n1), .05) * vec3(.92, .88, 1.10) * fr * 1.25;
    refl += env(reflect(-V, n2), .13) * vec3(.22, .62, .60) * .020;
    refl += env(reflect(-V, n3), .10) * vec3(1.0, .50, .42) * .020;
    vec4 dust = texture2D(uNoise, q0 * 1.7 + .31);                // ein paar Staubkörner, nicht klinisch rein
    refl += vec3(.9, .85, .75) * smoothstep(.93, 1.0, dust.r) * smoothstep(.55, .9, dust.g) * .05 * uLight.x;
    refl *= uLens.w;
    float edge = smoothstep(.55, .50, r0), see = uLens.y * hole;  // see = Showreel liegt als echtes Video hinter dieser Öffnung
    float vig = smoothstep(rTube * .55, rTube, ri) * .62 * deep;
    vec3 c = film((col * edge + refl) * uMisc.x) + grainPx / 200.0;
    float al = mix(1.0, vig, see);
    gl_FragColor = vec4(mix(c, film(refl * uMisc.x), see) , clamp(max(al, see * dot(refl, vec3(.33))), 0.0, 1.0)); return;
  }
  if (mat > 4.5 && mat < 5.5) {                                   // ---------- Displays zeigen das EKT-Logo
    bool top = vP.y > .9; vec2 c = top ? vec2(-.62, 1.695) : vec2(-.12, -.08), h = top ? vec2(.57, .3325) : vec2(.57, .37);
    vec2 u = (vP.xy - c) / h; if (top) u = vec2(u.x + u.y * .016, u.y - u.x * .048); u.x = -u.x;
    vec3 s = texture2D(uShot, vec2(u.x * .5 + .5, .5 - u.y * h.y / .57 / 1.32)).rgb; s = s * s * uMisc.y;   // Bild liegt quadratisch vor, Seitenverhältnis 1 : 0,66
    vec2 g = abs(u); float ln = step(.80, max(g.x, g.y)) * (1.0 - step(.815, max(g.x, g.y))) * step(.55, min(g.x, g.y));
    s += ln * .5; s += vec3(1.0, .08, .05) * smoothstep(.05, .035, length((u - vec2(-.72, .68)) * vec2(1.0, .6))) * uMisc.z;
    vec3 R = reflect(-V, N); s = s * .95 * smoothstep(.05, .5, dot(N, V)) + env(R, .06) * (.04 + .6 * pow(1.0 - max(0.0, dot(N, V)), 5.0));
    gl_FragColor = vec4(film(s * uMisc.x), 1.0); return;
  }

  // ---------- Gehäuse, Rig, Tubus
  vec3 an = abs(N * uM); vec2 uv; vec3 T, B;                      // Projektion entlang der größten Achse (im Objektraum)
  if (an.z > an.x && an.z > an.y) { uv = vP.xy; T = uM[0]; B = uM[1]; } else if (an.x > an.y) { uv = vP.zy; T = uM[2]; B = uM[1]; } else { uv = vP.xz; T = uM[0]; B = uM[2]; }
  vec4 nz = texture2D(uNoise, uv * 2.3), n2 = texture2D(uNoise, uv * .37 + .17);
  float rough = vPar.x, metal = vPar.y, bump = vPar.z; vec3 alb = vAlb;
  if (mat > 10.5 && mat < 11.5) { float g = texture2D(uNoise, vec2(vP.x * 1.6 + vP.y * 1.1, vP.z * .16)).g; g = g * .7 + .3 * texture2D(uNoise, vec2((vP.x + vP.y) * 5.0, vP.z * .3)).r; alb *= .45 + 1.35 * smoothstep(.25, .75, g); rough += (g - .5) * .2; }
  N = normalize(N + (T * (nz.b - .5) + B * (nz.a - .5)) * bump * .9);
  rough = clamp(rough + (n2.g - .5) * .34 + (nz.r - .5) * .12, .08, 1.0);                                            // Fingerabdrücke, Mattstellen
  alb *= .88 + .24 * nz.r;
  float isEdge = step(.99, vK.z), sheen = (vK.z - isEdge) * 2.0;
  float worn = isEdge * vPar.w * smoothstep(.42, .72, n2.g * .75 + nz.r * .35);                                      // Kanten vom Benutzen blank
  alb = mix(alb, vec3(.30, .30, .315), worn); metal = mix(metal, 1.0, worn); rough = mix(rough, .33, worn);
  float ao = vK.x; ao = ao * ao * (1.5 - .5 * ao);
  float nv = max(dot(N, V), .001);
  vec3 F0 = mix(vec3(.042), alb * mix(1.0, 1.25, metal), metal); F0 = max(F0, vec3(.042));
  vec3 F = F0 + (max(vec3(1.0 - rough), F0) - F0) * pow(1.0 - nv, 5.0);
  vec3 R = reflect(-V, N);
  float kd = max(0.0, dot(N, uKeyDir) * .88 + .12), sd = max(0.0, dot(N, LS)), rd = max(0.0, dot(N, LR));
  vec3 dif = WARM * uLight.x * 2.5 * kd + COOL * uLight.y * 1.15 * sd + GOLD * uLight.y * .9 * rd + mix(vec3(.05, .05, .08), vec3(.15, .16, .30), N.y * .5 + .5) * (.35 + .65 * uLight.x);
  float so = clamp(ao * 1.25 + (nv + ao) * .12 - .1, 0.0, 1.0);
  vec3 c = alb * (1.0 - metal) * dif * ao + env(R, .05 + rough * rough * 1.5) * F * so * (1.0 + .5 * metal);
  c += sheen * pow(1.0 - nv, 3.0) * (COOL * .05 * uLight.y + WARM * .05 * uLight.x) * ao;
  if (mat > 9.5 && mat < 10.5) c += vec3(1.0, .07, .04) * 1.6 * uMisc.z;                                             // REC-Licht
  c = film(c * uMisc.x); gl_FragColor = vec4(c + grainPx / 170.0 + (nz.r - .5) * .006, 1.0);
}`;
  // Lichtschein hinter der Kamera, füllt die ganze Fläche
  const VS2 = `attribute vec2 aQ; varying vec2 vQ; uniform vec4 uG; void main() { vQ = (aQ - uG.xy) / uG.zw; gl_Position = vec4(aQ, .999, 1.0); }`;
  const FS2 = `precision highp float; varying vec2 vQ; uniform vec3 uI; void main() { float d = clamp(1.0 - length(vQ), 0.0, 1.0); d = d * d * (3.0 - 2.0 * d);
  float n = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(.06711056, .00583715)))) - .5;
  vec3 c = vec3(.30, .31, .60) * d * .17 * uI.y + vec3(.90, .62, .28) * d * d * d * .13 * uI.x; float a = max(c.r, max(c.g, c.b)); c = max(c + n / 255.0 * step(.002, a), 0.0); gl_FragColor = mix(vec4(c, a), vec4(vec3(.0392, .0392, .0902) * (1.0 - a) + c, 1.0), uI.z); }`;

  let prog = null, halo = null, U = {}, U2 = {}, vbo, ibo, qbo, nIdx = 0, geo = null, texNoise, texShot, shotOK = 0;
  const compile = (vs, fs, attribs) => {
    const o = gl.createProgram();
    [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]].forEach(([t, src]) => { const s = gl.createShader(t); gl.shaderSource(s, src); gl.compileShader(s); gl.attachShader(o, s); });
    attribs.forEach((a, i) => gl.bindAttribLocation(o, i, a)); gl.linkProgram(o); return o;
  };
  const uniforms = (o, list) => { const r = {}; list.forEach(n => { r[n] = gl.getUniformLocation(o, n); }); return r; };

  // Kachelbares Rauschen einmal rechnen: r fein · g weich (Fingerabdrücke) · b/a Neigung der Belederung
  const makeNoise = () => {
    const S = 256, rnd = (() => { let s = 1337; return () => (s = (s * 16807) % 2147483647) / 2147483647; })();
    const lattice = (n) => { const g = new Float32Array(n * n).map(rnd); return (x, y) => { x *= n; y *= n; const xi = Math.floor(x), yi = Math.floor(y); let fx = x - xi, fy = y - yi; fx *= fx * (3 - 2 * fx); fy *= fy * (3 - 2 * fy); const a = g[(yi % n) * n + xi % n], b = g[(yi % n) * n + (xi + 1) % n], c = g[((yi + 1) % n) * n + xi % n], d = g[((yi + 1) % n) * n + (xi + 1) % n]; return a + (b - a) * fx + (c - a) * fy + (a - b - c + d) * fx * fy; }; };
    const a = lattice(8), b = lattice(16), c = lattice(48), d = lattice(96); const H = new Float32Array(S * S), px = new Uint8Array(S * S * 4);
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) H[y * S + x] = Math.abs(c(x / S, y / S) - .5) * 1.4 + d(x / S, y / S) * .35;
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
      const i = y * S + x, k = i * 4;
      px[k] = 255 * (rnd() * .55 + d(x / S, y / S) * .45); px[k + 1] = 255 * Math.min(1, Math.max(0, (a(x / S, y / S) * .6 + b(x / S, y / S) * .4 - .5) * 1.5 + .5));
      px[k + 2] = 128 + 230 * (H[y * S + (x + 1) % S] - H[i]); px[k + 3] = 128 + 230 * (H[((y + 1) % S) * S + x] - H[i]);
    }
    return px;
  };
  let noisePx = null;
  const setupGL = () => {
    prog = compile(VS.replace('${SC}', geo.sc.toFixed(1)), FS, ['aP', 'aN', 'aK']); halo = compile(VS2, FS2, ['aQ']);
    vbo = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, vbo); gl.bufferData(gl.ARRAY_BUFFER, geo.v, gl.STATIC_DRAW);
    ibo = gl.createBuffer(); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ibo); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, geo.i, gl.STATIC_DRAW); nIdx = geo.i.length;
    qbo = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, qbo); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
    texNoise = gl.createTexture(); gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, texNoise);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 256, 256, 0, gl.RGBA, gl.UNSIGNED_BYTE, noisePx = noisePx || makeNoise()); gl.generateMipmap(gl.TEXTURE_2D); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    texShot = gl.createTexture(); gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, texShot); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, 1, 1, 0, gl.RGB, gl.UNSIGNED_BYTE, new Uint8Array([20, 22, 40]));
    [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T].forEach(w => gl.texParameteri(gl.TEXTURE_2D, w, gl.CLAMP_TO_EDGE)); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  };
  const linkDone = () => {
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS) || !gl.getProgramParameter(halo, gl.LINK_STATUS)) return false;
    U = uniforms(prog, ['uM', 'uCam', 'uPart', 'uRes', 'uA', 'uB', 'uEye', 'uKeyDir', 'uLight', 'uLens', 'uMisc', 'uNoise', 'uShot']); U2 = uniforms(halo, ['uG', 'uI']);
    gl.useProgram(prog); gl.uniform4fv(U.uA, MATS.flatMap(m => m.slice(0, 4))); gl.uniform4fv(U.uB, MATS.flatMap(m => m.slice(4))); gl.uniform1i(U.uNoise, 0); gl.uniform1i(U.uShot, 1);
    gl.enable(gl.DEPTH_TEST); gl.enable(gl.CULL_FACE); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); gl.clearColor(0, 0, 0, 0);
    return true;
  };

  // ---------- Modell laden (Spalten mit Differenzen → ein kompakter Puffer mit 12 Byte pro Punkt) ----------
  const loadModel = async () => {
    const res = await fetch('assets/3d/kamera-v1.bin'); if (!res.ok) throw new Error('Modell ' + res.status);
    let buf = await res.arrayBuffer(); const head = new Uint8Array(buf, 0, 2);
    if (head[0] === 0x1f && head[1] === 0x8b) buf = await new Response(new Blob([buf]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
    const src = new Uint8Array(buf), dv = new DataView(buf), nv = dv.getUint32(4, true), ni = dv.getUint32(8, true), sc = dv.getUint32(12, true);
    const v = new ArrayBuffer(nv * 12), s16 = new Int16Array(v), u8 = new Uint8Array(v), idx = new Uint16Array(ni); let o = 16;
    for (let c = 0; c < 3; c++, o += nv * 2) for (let i = 0, a = 0; i < nv; i++) { a = (a + (src[o + i] | src[o + nv + i] << 8)) & 65535; s16[i * 6 + c] = a; }
    for (let i = 0, top = 0; i < ni; i++) { const d = src[o + i] | src[o + ni + i] << 8; idx[i] = top - d; if (!d) top++; }   // 0 = nächster neuer Punkt
    o += ni * 2;
    [8, 9, 10, 6, 7].forEach(off => { for (let i = 0, a = 0; i < nv; i++) { a = (a + src[o + i]) & 255; u8[i * 12 + off] = a; } o += nv; });
    return { v, i: idx, sc };
  };

  // ---------- Ablauf ----------
  const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
  const span = (p, a, b) => clamp((p - a) / (b - a));
  const ease = (t) => t * t * (3 - 2 * t);
  const lerp = (a, b, t) => a + (b - a) * t;
  const PIVOT = .9, LENS_Z = 1.985 - PIVOT, LENS_R = .55, DIST = 10;

  let W = 1, H = 1, dpr = 1, wrapTop = 0, travel = 1, heroX = 0, heroY = 0, heroS = 1, midS = 1, frameH = 1, full = 1;
  let scrollY_ = window.scrollY, target = 0, p = 0, vel = 0, bank = 0, tmx = 0, tmy = 0, mx = 0, my = 0;
  let raf = 0, last = 0, time = 0, introT = -1, inView = true, running = false, lastTc = '', videoSet = false, hidden = false;
  const css = {};                                                   // zuletzt gesetzte Styles, damit nur Änderungen geschrieben werden
  const setStyle = (el, key, prop, val) => { if (css[key] !== val) { css[key] = val; el.style[prop] = val; } };

  // Auflösung passt sich an: wird ein Gerät nicht fertig, sinkt sie eine Stufe, statt dass Bilder ausfallen
  let level = 0; const LEVELS = [1, .75, .55];
  const sizeCanvas = () => {
    const cap = small ? 2 : Math.min(2, Math.sqrt(6.2e6 / (W * H)));
    dpr = Math.max(.6, Math.min(window.devicePixelRatio || 1, cap) * LEVELS[level]);
    const cw = Math.round(W * dpr), ch = Math.round(H * dpr);
    if (canvas.width !== cw || canvas.height !== ch) { canvas.width = cw; canvas.height = ch; }
  };
  const measure = () => {
    W = layer.clientWidth; H = layer.clientHeight; wrapTop = docPos(wrap, 'offsetTop'); travel = Math.max(1, wrap.offsetHeight - H); frameH = frame.offsetHeight || 1;
    const q = place(W, H); heroS = q.s; heroX = q.x; heroY = q.y;
    midS = Math.min(H * .155, W * (small ? .165 : .19)); full = Math.min(small ? 2.4 : 1.9, Math.max(1, H / frameH, W / (frame.offsetWidth || W)) * 1.03);
    sizeCanvas(); onScroll();
  };
  const onScroll = () => { scrollY_ = window.scrollY; target = clamp((scrollY_ - wrapTop) / travel); wake(); };

  // Bildzeiten beobachten und Auflösung anpassen. Bringt eine Stufe weniger nichts, liegt es nicht an der Grafikkarte
  // (z. B. Stromsparmodus am iPhone: immer 30 Bilder) → volle Schärfe zurück und Ruhe.
  let sum = 0, seen = 0, before = 0, watching = true;
  const watch = (dt) => {
    if (!watching || introT < .5 || dt > .25) return;
    sum += dt; if (++seen < 40) return;
    const avg = sum / seen; sum = seen = 0;
    if (before && avg > before * .88) { watching = false; if (avg > .055 && scrollY_ < 8 && p < .01) { stop(); goStatic(); return; } level--; sizeCanvas(); return; }
    before = 0;
    if (avg > .0215 && level < LEVELS.length - 1) { before = avg; level++; sizeCanvas(); }
  };

  const M9 = new Float32Array(9), pose = { ry: 0, zoom: 0 };
  const draw = () => {
    // Zeitlicher Einstieg: erst Kantenlicht, dann geht die Softbox an, die Kamera dreht sich in Position
    const it = introT, k = 1 - Math.pow(1 - clamp(it / 2.1), 4), rim = ease(clamp(it / .7));
    const on = clamp((it - .38) / .5), key = on <= 0 ? 0 : on < 1 ? ease(on) * (1 + .5 * Math.sin(on * Math.PI)) : 1 + .1 * Math.exp(-(it - .88) * 3);
    const tr = span(p, .015, .56), turn = lerp(tr, ease(tr), .78), move = ease(span(p, 0, .34));
    const zt = span(p, .585, .9), z = zt * zt * (1.6 - .6 * zt * zt), free = 1 - span(p, .42, .57), calm = 1 - ease(span(p, .5, .62));
    // Aus der Hand: kleine, unregelmäßige Atmung statt Stativ
    const t = time, hx = Math.sin(t * .83) * .6 + Math.sin(t * 1.97 + 1.3) * .3 + Math.sin(t * 3.7 + .4) * .1, hy = Math.sin(t * .71 + 2) * .6 + Math.sin(t * 1.63) * .3 + Math.sin(t * 4.1 + 2.2) * .1;
    const ry = lerp(-.70, -Math.PI * 2, turn) - (1 - k) * 1.15 + mx * .2 * free + hx * .02 * calm;
    const rx = lerp(.17, 0, ease(span(p, .32, .56))) + Math.sin(turn * Math.PI) * .13 - my * .11 * free + hy * .014 * calm + (1 - k) * .16;
    const rz = clamp(-bank * .085, -.075, .075) * calm + hy * .006 * calm;
    const s = lerp(heroS, midS, ease(span(p, .02, .46))) * lerp(.9, 1, k), front = ease(span(p, .34, .56));
    const x = lerp(heroX, W * .5, move) + hy * 2 * calm, y = lerp(heroY, H * .5, move) + lerp(.36, 0, front) * s + hx * 2.5 * calm + (1 - k) * 26;
    // Fahrt durchs Objektiv: echte Kamerafahrt (nah fliegt schneller vorbei als fern), kein bloßes Vergrößern
    const F = s * DIST, d0 = DIST - LENS_Z, rEnd = Math.hypot(W, H) * .5 * 1.12, d1 = Math.min(d0, F * LENS_R / rEnd);
    const D = LENS_Z + d0 * Math.pow(d1 / d0, z);
    const cy = Math.cos(ry), sy = Math.sin(ry), cx = Math.cos(rx), sx = Math.sin(rx), cz = Math.cos(rz), sz = Math.sin(rz);
    // M = Rz · Rx · Ry (Spalten)
    const a = [cy, sx * sy, -cx * sy], b = [0, cx, sx], c = [sy, -sx * cy, cx * cy];
    [a, b, c].forEach((q, i) => { M9[i * 3] = q[0] * cz - q[1] * sz; M9[i * 3 + 1] = q[0] * sz + q[1] * cz; M9[i * 3 + 2] = q[2]; });
    pose.ry = ry; pose.zoom = Math.log((DIST - LENS_Z) / (D - LENS_Z));

    const iris = ease(span(p, .47, .64)), see = ease(span(p, .5, .58)), deep = 1 - ease(span(p, .60, .74));
    gl.viewport(0, 0, canvas.width, canvas.height); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    const glow = (1 - z) * rim, gr = s * 4.6;
    if (glow > .01 || see > 0) {
      gl.useProgram(halo); gl.depthMask(false); gl.enable(gl.BLEND); gl.disable(gl.CULL_FACE); gl.bindBuffer(gl.ARRAY_BUFFER, qbo); gl.enableVertexAttribArray(0); gl.disableVertexAttribArray(1); gl.disableVertexAttribArray(2); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
      gl.uniform4f(U2.uG, x / W * 2 - 1, 1 - y / H * 2, gr * 2 / W, gr * 2 / H); gl.uniform3f(U2.uI, key * glow, glow, see > 0 ? 1 : 0); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      gl.depthMask(true); gl.disable(gl.BLEND); gl.enable(gl.CULL_FACE);
    }
    gl.useProgram(prog); gl.bindBuffer(gl.ARRAY_BUFFER, vbo); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ibo);
    for (let i = 0; i < 3; i++) gl.enableVertexAttribArray(i);
    gl.vertexAttribPointer(0, 3, gl.SHORT, false, 12, 0); gl.vertexAttribPointer(1, 3, gl.BYTE, true, 12, 8); gl.vertexAttribPointer(2, 2, gl.UNSIGNED_BYTE, false, 12, 6);
    gl.uniformMatrix3fv(U.uM, false, M9); gl.uniform4f(U.uCam, x, y, F, D); gl.uniform2f(U.uRes, W, H);
    gl.uniform3f(U.uEye, M9[2] * D, M9[5] * D, M9[8] * D);
    const focus = turn * 2.4 + z * 1.2; gl.uniform4f(U.uPart, focus * .75, -focus * 2.9, focus * 2.9, 0);   // Schärfe wird mitgezogen: Rad → Zahnrad → Fokusring
    const la = .72 + (1 - k) * -1.5 + mx * .35, le = .62 - my * .18, ll = Math.cos(le); gl.uniform3f(U.uKeyDir, Math.sin(la) * ll, Math.sin(le), Math.cos(la) * ll);
    gl.uniform4f(U.uLight, key, rim, 0, 0); gl.uniform4f(U.uLens, iris, see, deep, 1 - ease(span(p, .72, .84)));
    gl.uniform4f(U.uMisc, 1.5, shotOK * rim, it > 1.1 ? (Math.sin((t - 1.1) * 3.2) > -.35 ? 1 : .12) : 0, (D - LENS_Z) / (F * dpr));
    gl.drawElements(gl.TRIANGLES, nIdx, gl.UNSIGNED_SHORT, 0);

    // Handy: Kamera tritt zurück, solange der Hero-Text über sie hinwegläuft
    if (small) setStyle(canvas, 'co', 'opacity', (1 - .72 * ease(span(p, .03, .1)) * (1 - ease(span(p, .27, .4)))).toFixed(3));

    // Showreel: liegt als normales Video unter der Zeichenfläche, das Objektiv ist die Öffnung dafür (keine Maske nötig).
    // Es wächst mit dem Glas mit, füllt beim Durchflug den Bildschirm und rastet dann weich in seinen Rahmen ein.
    const kL = F / (D - LENS_Z * M9[8]), lx = x + M9[6] * LENS_Z * kL, ly = y - M9[7] * LENS_Z * kL;
    const ratio = LENS_R * lerp(.72, 1, iris) * kL * 2.16 / frameH / full, sc = lerp(full * ratio / Math.pow(1 + Math.pow(ratio, 6), 1 / 6), 1, ease(span(p, .835, .95)));
    setStyle(frame, 'fo', 'opacity', see > 0 ? '1' : '0');
    if (see > 0) setStyle(frame, 'ft', 'transform', `translate3d(${(lx - W / 2).toFixed(1)}px,${(ly - H / 2).toFixed(1)}px,0) scale(${sc.toFixed(4)})`);
    return see;
  };

  const tick = (now) => {
    raf = 0; if (!running) return;
    const raw = last ? (now - last) / 1000 : 1 / 60; last = now; const dt = clamp(raw, .001, .05);
    time += dt; introT += dt; watch(raw);
    // Gedämpfte Feder ohne Überschwingen (exakt gelöst, darum unabhängig von der Bildrate).
    // Finger: straffer, das Scrollen ist dort schon weich. Mausrad: weicher, fängt die Rasten auf.
    const w = finePointer ? 8.5 : 17, dx = p - target, q = (vel + w * dx) * dt, e = Math.exp(-w * dt);
    vel = (vel - w * q) * e; p = target + (dx + q) * e; if (Math.abs(p - target) < 1e-5 && Math.abs(vel) < 1e-5) { p = target; vel = 0; }
    const lag = 1 - Math.exp(-dt * 5); mx += (tmx - mx) * lag; my += (tmy - my) * lag; bank += (vel - bank) * (1 - Math.exp(-dt * 6));

    if (p > .955) { if (!hidden) { hidden = true; gl.clear(gl.COLOR_BUFFER_BIT); setStyle(canvas, 'cv', 'visibility', 'hidden'); setStyle(frame, 'fo', 'opacity', '1'); setStyle(frame, 'ft', 'transform', 'translate3d(0px,0px,0) scale(1)'); } }
    else { if (hidden) { hidden = false; setStyle(canvas, 'cv', 'visibility', ''); } draw(); }

    frame.classList.toggle('is-open', p > .9);
    setStyle(hud, 'ho', 'opacity', (ease(span(p, .34, .44)) * (1 - span(p, .8, .88))).toFixed(3));
    const fr = Math.round(p * 900), tc = `00:00:${String(Math.floor(fr / 25) % 60).padStart(2, '0')}:${String(fr % 25).padStart(2, '0')}`;
    if (tc !== lastTc) { lastTc = tc; tcEl.textContent = tc; }
    // Video erst holen, wenn es gleich gebraucht wird, und schon anlaufen lassen, bevor die Blende aufgeht
    if (!videoSet && p > .2) { videoSet = true; video.poster = video.dataset.poster; video.preload = 'auto'; video.src = (small && video.dataset.srcMobile) || video.dataset.src; }
    if (videoSet) { const play = p > .44; if (play && video.paused) video.play().catch(() => {}); else if (!play && !video.paused) video.pause(); }

    if (hidden && p === target) { last = 0; return; }               // Showreel steht: nichts mehr zu zeichnen
    raf = requestAnimationFrame(tick);
  };
  const wake = () => { if (running && !raf) { last = 0; raf = requestAnimationFrame(tick); } };
  const stop = () => { running = false; if (raf) cancelAnimationFrame(raf); raf = 0; };
  const start = () => { if (!geo || dead || !inView || document.hidden || running) return; running = true; wake(); };

  window.addEventListener('scroll', onScroll, { passive: true });
  window.addEventListener('resize', measure);
  if ('ResizeObserver' in window) new ResizeObserver(measure).observe(document.body);
  if (finePointer) window.addEventListener('pointermove', (e) => { if (!inView) return; tmx = (e.clientX / W) * 2 - 1; tmy = (e.clientY / H) * 2 - 1; }, { passive: true });
  document.documentElement.addEventListener('pointerleave', () => { tmx = tmy = 0; });
  document.addEventListener('visibilitychange', () => (document.hidden ? stop() : start()));
  new IntersectionObserver(([en]) => { inView = en.isIntersecting; if (inView) start(); else { stop(); if (videoSet) video.pause(); } }).observe(wrap);
  canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); stop(); });
  canvas.addEventListener('webglcontextrestored', () => { setupGL(); if (linkDone()) { loadShot(); start(); } });

  // EKT-Logo auf den Displays der Kamera (512 x 512, mit Zwischengrößen, damit es klein nicht flimmert)
  const loadShot = () => {
    const im = new Image(); im.decoding = 'async';
    im.onload = () => { if (dead) return; gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, texShot); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, im); gl.generateMipmap(gl.TEXTURE_2D); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); shotOK = 1; };
    im.src = 'assets/3d/display-ekt-v1.webp';
  };

  const ready = new Promise(r => { const el = document.documentElement; if (el.classList.contains('is-ready')) return r(); new MutationObserver((_, o) => { if (el.classList.contains('is-ready')) { o.disconnect(); r(); } }).observe(el, { attributes: true, attributeFilter: ['class'] }); });
  measure();
  loadModel().then(async (g) => {
    geo = g; setupGL();
    // Shader im Hintergrund übersetzen lassen, damit der Seitenaufbau nicht stehen bleibt
    const par = gl.getExtension('KHR_parallel_shader_compile');
    if (par) for (let i = 0; i < 200 && !(gl.getProgramParameter(prog, par.COMPLETION_STATUS_KHR) && gl.getProgramParameter(halo, par.COMPLETION_STATUS_KHR)); i++) await new Promise(r => setTimeout(r, 16));
    if (!linkDone()) throw new Error(gl.getAttachedShaders(prog).map(q => gl.getShaderInfoLog(q)).join(' ') || 'Shader');
    loadShot(); await ready;
    measure(); p = target; vel = 0;                                 // mitten auf der Seite neu geladen: direkt richtig stehen
    introT = p > .02 ? 9 : 0; draw(); start();
  }).catch((e) => { console.warn('Kamera:', e.message); goStatic(); });

  window.__cam = Object.assign(pose, { hero: () => [heroX, heroY, heroS, dpr] });
})();
