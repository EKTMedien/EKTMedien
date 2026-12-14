// 3D-Kamera (ohne Bibliothek, Canvas 2D): sitzt im Hero, dreht sich beim Scrollen einmal um sich selbst,
// stellt sich frontal und zoomt durchs Objektiv ins Showreel. Alles hängt am Scroll-Fortschritt
// (kein Timer): wer stoppt, sieht ein Standbild. Gezeichnet wird nur, wenn sich etwas ändert.
(() => {
  const wrap = document.getElementById('camWrap');
  const canvas = document.getElementById('cam3d');
  if (!wrap || !canvas || !canvas.getContext) return;
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) { wrap.classList.add('is-static'); return; }

  const ctx = canvas.getContext('2d');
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

  // ---------- Darstellung ----------
  const MAT = {
    body: [[14, 14, 32], [58, 60, 106]],
    dark: [[8, 8, 20], [36, 38, 72]],
    gold: [[122, 88, 36], [242, 198, 122]],
  };
  const L = (() => { const v = [-0.45, 0.72, 0.55], n = Math.hypot(...v); return v.map(c => c / n); })();
  const EYE = 9;
  let W = 1, H = 1, dpr = 1;
  const P = V.map(() => [0, 0, 0]);      // gedreht
  const S = V.map(() => [0, 0]);         // Bildschirm
  const order = F.map((_, i) => i);
  const depth = new Float32Array(F.length);

  const project = (p, cx, cy, sc, out) => { const k = EYE / (EYE - p[2]) * sc; out[0] = cx + p[0] * k; out[1] = cy - p[1] * k; };

  const draw = (st) => {
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, small ? BOX : W, small ? BOX : H);
    if (st.alpha <= 0.001) return;
    const cy_ = Math.cos(st.ry), sy_ = Math.sin(st.ry), cx_ = Math.cos(st.rx), sx_ = Math.sin(st.rx);
    for (let i = 0; i < V.length; i++) {
      const v = V[i], x = v[0] * cy_ + v[2] * sy_, z = -v[0] * sy_ + v[2] * cy_, y = v[1] * cx_ - z * sx_, z2 = v[1] * sx_ + z * cx_;
      const p = P[i]; p[0] = x; p[1] = y; p[2] = z2;
      project(p, st.x, st.y, st.s, S[i]);
    }
    // Lichtschein hinter der Kamera
    ctx.globalAlpha = st.alpha;
    if (!small) {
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

  // ---------- Ablauf ----------
  const clamp = (v) => Math.min(1, Math.max(0, v));
  const span = (p, a, b) => clamp((p - a) / (b - a));
  const ease = (t) => t * t * (3 - 2 * t);
  const lerp = (a, b, t) => a + (b - a) * t;
  let lastTc = '', lastF = '';
  let frameDiag = 1e9, lastClip = '', BOX = 1, SDRAW = 1, lastRot = '';
  let wrapTop = 0, travel = 1, mx = 0, my = 0, tmx = 0, tmy = 0, raf = 0, lastKey = '', loaded = false;

  const measure = () => {
    const r = canvas.parentElement;
    W = r.clientWidth; H = r.clientHeight;
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    // Handy: die Kamera wird scharf in ein kleines Feld gezeichnet (nur wenn sie sich dreht). Position, Größe und
    // Zoom laufen danach als CSS-Transform über die Grafikkarte, ohne neu zu zeichnen.
    if (small) {
      SDRAW = Math.min(W, H) * 0.16; BOX = Math.ceil(SDRAW * 7.4);
      const cs = canvas.style; cs.right = cs.bottom = 'auto'; cs.left = cs.top = '0'; cs.width = cs.height = BOX + 'px'; cs.transformOrigin = '50% 50%'; cs.willChange = 'transform, opacity';
      lastKey = '';
    }
    const cw = Math.round((small ? BOX : W) * dpr), ch = Math.round((small ? BOX : H) * dpr);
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
    const p = clamp(y / travel);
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
      if (small) {
        const rot = Math.round(state.ry * 110) + '|' + Math.round(state.rx * 110);   // ~0,5°-Schritte
        if (rot !== lastRot) { lastRot = rot; draw({ x: BOX / 2, y: BOX / 2, s: SDRAW, rx: state.rx, ry: state.ry, alpha: 1, glassR: GLASS_R * EYE / (EYE - glassC[2]) * SDRAW }); }
        canvas.style.transform = `translate3d(${(state.x - BOX / 2).toFixed(1)}px,${(state.y - BOX / 2).toFixed(1)}px,0) scale(${(state.s / SDRAW).toFixed(4)})`;
        canvas.style.opacity = state.alpha.toFixed(3);
      } else draw(state);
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
    if (Math.abs(tmx - mx) > 0.002 || Math.abs(tmy - my) > 0.002) kick();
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
