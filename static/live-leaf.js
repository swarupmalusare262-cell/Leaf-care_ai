/* LeafCare AI - interactive 3D leaf stage (three.js r150, WebGL).
   Procedural leaf: shaped mesh, painted albedo + vein bump maps, PBR material with sheen/clearcoat,
   image-based lighting, soft shadows, refractive water droplets, drifting pollen, wind sway.
   API: LeafStage.set('idle' | 'scanning' | 'healthy' | 'sick') */
(function () {
  'use strict';
  const wrap = document.getElementById('stageWrap');
  const canvas = document.getElementById('stage');
  const labelEl = document.getElementById('stageStateText');
  const api = { set() {} };
  window.LeafStage = api;

  const fail = () => { if (wrap) { wrap.classList.remove('is-ready'); wrap.classList.add('no-3d'); wrap.removeAttribute('tabindex'); } if (labelEl) labelEl.textContent = '3D unavailable · scanning remains available'; };
  if (!wrap || !canvas || typeof THREE === 'undefined') { fail(); return; }

  const smallScreen = () => Math.min(window.innerWidth, window.innerHeight) < 700;
  const mobile = smallScreen();
  let renderer;
  try {
    renderer = new THREE.WebGLRenderer({ canvas, antialias: !mobile, alpha: true, powerPreference: mobile ? 'low-power' : 'high-performance' });
  } catch (e) { fail(); return; }

  // Use the same model at lower resolution on smaller devices.
  const reduced = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, mobile ? 1.25 : 2));
  renderer.outputEncoding = THREE.sRGBEncoding;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.1;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.setClearColor(0x000000, 0);

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(32, 1, 0.1, 50);
  camera.position.set(0, 0, 7.2);

  /* ---------- Leaf shape ---------- */
  const L = 2.7, W = 1.05;
  const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
  function halfWidth(v) {
    const b = Math.pow(Math.max(0, Math.sin(Math.PI * Math.pow(clamp(v, 0, 1), 0.72))), 0.8);
    return W * b * (1 - 0.18 * v);
  }
  function surface(u, v, out) {
    const w = halfWidth(v);
    const tooth = 0.03 * Math.abs(Math.sin(v * 34)) * Math.pow(Math.abs(u), 8);
    const x = u * w * (1 + tooth);
    const y = (v - 0.5) * L;
    const z = -0.30 * x * x - 0.42 * v * v * v
            + 0.022 * Math.sin(x * 8 + v * 6) * Math.pow(Math.abs(u), 1.5);
    return out.set(x, y, z);
  }

  const NU = mobile ? 32 : 48, NV = mobile ? 72 : 120;
  const basePos = [];
  const geo = new THREE.BufferGeometry();
  (function build() {
    const pos = [], uv = [], idx = [], p = new THREE.Vector3();
    for (let j = 0; j <= NV; j++) {
      const v = j / NV;
      for (let i = 0; i <= NU; i++) {
        const u = (i / NU) * 2 - 1;
        surface(u, v, p);
        pos.push(p.x, p.y, p.z);
        uv.push(u * 0.5 + 0.5, v);
      }
    }
    for (let j = 0; j < NV; j++) for (let i = 0; i < NU; i++) {
      const a = j * (NU + 1) + i, b = a + 1, c = a + NU + 1, d = c + 1;
      idx.push(a, b, c, b, d, c);
    }
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    geo.setIndex(idx);
    geo.computeVertexNormals();
    basePos.push(...pos);
  })();

  /* ---------- Painted textures ---------- */
  function rng(seed) {
    let a = seed >>> 0;
    return () => {
      a |= 0; a = a + 0x6D2B79F5 | 0;
      let t = Math.imul(a ^ a >>> 15, 1 | a);
      t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
      return ((t ^ t >>> 14) >>> 0) / 4294967296;
    };
  }
  const S = mobile ? 512 : 1024;

  function drawVeins(ctx, mode) {
    const col = mode === 'color';
    const r = rng(7);
    ctx.lineCap = 'round';
    // lateral veins, curving toward the tip
    for (let k = 0; k < 13; k++) {
      const v = 0.05 + k * 0.067;
      const yb = (1 - v) * S;
      for (const side of [-1, 1]) {
        const ex = S / 2 + side * S * 0.5;
        const ey = yb - S * (0.2 - k * 0.004);
        const cx = S / 2 + side * S * 0.28, cy = yb - S * 0.02;
        ctx.strokeStyle = col ? 'rgba(196,224,134,0.8)' : 'rgba(25,25,25,0.85)';
        ctx.lineWidth = 6 - k * 0.22;
        ctx.beginPath(); ctx.moveTo(S / 2, yb); ctx.quadraticCurveTo(cx, cy, ex, ey); ctx.stroke();
        // secondary veins branching off each lateral
        for (let b = 1; b < 6; b++) {
          const t = b / 6;
          const px = (1 - t) * (1 - t) * (S / 2) + 2 * (1 - t) * t * cx + t * t * ex;
          const py = (1 - t) * (1 - t) * yb + 2 * (1 - t) * t * cy + t * t * ey;
          const len = S * (0.05 + r() * 0.05);
          for (const dir of [-1, 1]) {
            ctx.strokeStyle = col ? 'rgba(180,212,120,0.45)' : 'rgba(40,40,40,0.6)';
            ctx.lineWidth = 2.2;
            ctx.beginPath(); ctx.moveTo(px, py);
            ctx.quadraticCurveTo(px + side * len * 0.4, py - dir * len * 0.7 - len * 0.2,
                                 px + side * len * 0.8, py - dir * len * 1.2 - len * 0.5);
            ctx.stroke();
          }
        }
      }
    }
    // fine vein network
    for (let i = 0; i < 1100; i++) {
      const x = r() * S, y = r() * S, a = r() * Math.PI * 2, l = 14 + r() * 30;
      ctx.strokeStyle = col ? 'rgba(168,204,108,0.14)' : 'rgba(40,40,40,0.18)';
      ctx.lineWidth = 1.1;
      ctx.beginPath(); ctx.moveTo(x, y);
      ctx.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l); ctx.stroke();
    }
    // midrib, tapered
    ctx.fillStyle = col ? 'rgba(214,234,156,0.95)' : 'rgba(18,18,18,0.95)';
    ctx.beginPath(); ctx.moveTo(S / 2 - 9, S); ctx.lineTo(S / 2 + 9, S);
    ctx.lineTo(S / 2 + 1.5, 0); ctx.lineTo(S / 2 - 1.5, 0); ctx.closePath(); ctx.fill();
  }

  function paintBase() {
    const c = document.createElement('canvas'); c.width = c.height = S;
    const x = c.getContext('2d'), r = rng(21);
    const g = x.createLinearGradient(0, S, 0, 0);
    g.addColorStop(0, '#2a6428'); g.addColorStop(0.5, '#3d8834'); g.addColorStop(1, '#4e9b3c');
    x.fillStyle = g; x.fillRect(0, 0, S, S);
    const palette = ['#2f7a2e', '#4a9a3a', '#5aa944', '#2a6a2b', '#6bb04a'];
    for (let i = 0; i < 2600; i++) {
      x.globalAlpha = 0.05 + r() * 0.06;
      x.fillStyle = palette[(r() * palette.length) | 0];
      x.beginPath(); x.arc(r() * S, r() * S, 6 + r() * 40, 0, 7); x.fill();
    }
    x.globalAlpha = 1;
    drawVeins(x, 'color');
    // tiny speckle for surface grain
    for (let i = 0; i < 9000; i++) {
      x.fillStyle = r() > 0.5 ? 'rgba(255,255,255,0.035)' : 'rgba(0,0,0,0.05)';
      x.fillRect(r() * S, r() * S, 2, 2);
    }
    return c;
  }
  function paintBump() {
    const c = document.createElement('canvas'); c.width = c.height = S;
    const x = c.getContext('2d'), r = rng(5);
    x.fillStyle = '#8c8c8c'; x.fillRect(0, 0, S, S);
    for (let i = 0; i < 1800; i++) {
      x.globalAlpha = 0.05;
      x.fillStyle = r() > 0.5 ? '#ffffff' : '#000000';
      x.beginPath(); x.arc(r() * S, r() * S, 5 + r() * 24, 0, 7); x.fill();
    }
    x.globalAlpha = 1;
    drawVeins(x, 'bump');
    return c;
  }
  function drawLesions(ctx, k, seed) {
    if (k <= 0.002) return;
    const r = rng(seed);
    ctx.save();
    ctx.globalAlpha = 0.24 * k; ctx.fillStyle = '#c8b83a'; ctx.fillRect(0, 0, S, S);
    ctx.restore();
    for (let i = 0; i < 11; i++) {
      const v = 0.14 + r() * 0.7, u = (r() * 2 - 1) * 0.72;
      const x = (u * 0.5 + 0.5) * S, y = (1 - v) * S;
      const R = (26 + r() * 52) * k * (S / 1024);
      const sx = clamp(L / (2 * halfWidth(v)), 1, 3);
      ctx.save(); ctx.translate(x, y); ctx.scale(sx, 1);
      let g = ctx.createRadialGradient(0, 0, R * 0.6, 0, 0, R * 2.4);
      g.addColorStop(0, 'rgba(216,198,52,0.78)'); g.addColorStop(1, 'rgba(216,198,52,0)');
      ctx.fillStyle = g; ctx.beginPath(); ctx.arc(0, 0, R * 2.4, 0, 7); ctx.fill();
      ctx.beginPath();
      const pts = 16;
      for (let j = 0; j <= pts; j++) {
        const a = j / pts * Math.PI * 2, rad = R * (0.78 + r() * 0.42);
        const px = Math.cos(a) * rad, py = Math.sin(a) * rad;
        j ? ctx.lineTo(px, py) : ctx.moveTo(px, py);
      }
      ctx.closePath();
      g = ctx.createRadialGradient(0, 0, 0, 0, 0, R * 1.1);
      g.addColorStop(0, '#2a190b'); g.addColorStop(0.7, '#5a3714'); g.addColorStop(1, '#7b4d1c');
      ctx.fillStyle = g; ctx.fill();
      ctx.strokeStyle = 'rgba(30,16,6,0.55)'; ctx.lineWidth = Math.max(1, R * 0.1);
      for (const f of [0.35, 0.62]) { ctx.beginPath(); ctx.arc(0, 0, R * f, 0, 7); ctx.stroke(); }
      ctx.restore();
    }
  }

  const baseCanvas = paintBase();
  const texCanvas = document.createElement('canvas'); texCanvas.width = texCanvas.height = S;
  const texCtx = texCanvas.getContext('2d');
  function repaint(k, seed) {
    texCtx.globalAlpha = 1;
    texCtx.drawImage(baseCanvas, 0, 0);
    drawLesions(texCtx, k, seed);
    tex.needsUpdate = true;
  }
  const maxAniso = renderer.capabilities.getMaxAnisotropy();
  const tex = new THREE.CanvasTexture(texCanvas);
  tex.encoding = THREE.sRGBEncoding; tex.anisotropy = maxAniso;
  const bump = new THREE.CanvasTexture(paintBump()); bump.anisotropy = maxAniso;

  const leafMat = new THREE.MeshPhysicalMaterial({
    map: tex, bumpMap: bump, bumpScale: 2.2,
    roughness: 0.46, metalness: 0, clearcoat: 0.28, clearcoatRoughness: 0.35,
    sheen: 0.5, sheenColor: new THREE.Color(0xbfe58f), sheenRoughness: 0.5,
    emissive: new THREE.Color(0x1d4a12), emissiveIntensity: 0.12,
    side: THREE.DoubleSide, envMapIntensity: 1
  });
  const leaf = new THREE.Mesh(geo, leafMat);
  leaf.castShadow = true;

  /* ---------- Environment lighting (procedural studio) ---------- */
  (function env() {
    const es = new THREE.Scene();
    const sg = new THREE.SphereGeometry(10, 48, 24), cols = [], p = sg.attributes.position;
    const top = new THREE.Color(0.55, 0.78, 1.1), mid = new THREE.Color(1.0, 0.94, 0.82), bot = new THREE.Color(0.1, 0.24, 0.1);
    const c = new THREE.Color();
    for (let i = 0; i < p.count; i++) {
      const y = p.getY(i) / 10;
      if (y > 0) c.copy(mid).lerp(top, Math.pow(y, 0.7)); else c.copy(mid).lerp(bot, Math.pow(-y, 0.6));
      cols.push(c.r, c.g, c.b);
    }
    sg.setAttribute('color', new THREE.Float32BufferAttribute(cols, 3));
    es.add(new THREE.Mesh(sg, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide })));
    const box = (w, h, rgb, pos) => {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }));
      m.material.color.setRGB(rgb[0], rgb[1], rgb[2]); m.position.set(...pos); m.lookAt(0, 0, 0); es.add(m);
    };
    box(6, 4, [9, 8.6, 7.8], [4, 5, 4]);
    box(4, 6, [2.2, 3, 4], [-6, 2, -3]);
    const pm = new THREE.PMREMGenerator(renderer);
    scene.environment = pm.fromScene(es, 0.03).texture;
    pm.dispose();
  })();

  const key = new THREE.DirectionalLight(0xfff0da, 2.4);
  key.position.set(3, 3.5, 5); key.castShadow = true;
  key.shadow.mapSize.set(mobile ? 512 : 1024, mobile ? 512 : 1024);
  Object.assign(key.shadow.camera, { left: -4, right: 4, top: 4, bottom: -4, near: 1, far: 16 });
  key.shadow.bias = -0.0004; key.shadow.radius = 5;
  const rim = new THREE.DirectionalLight(0x9fd0ff, 1.5); rim.position.set(-4, 2, -3);
  scene.add(key, rim, new THREE.HemisphereLight(0xdff3ff, 0x1c3b1a, 0.35));

  const backdrop = new THREE.Mesh(new THREE.PlaneGeometry(16, 12), new THREE.ShadowMaterial({ opacity: 0.38 }));
  backdrop.position.z = -1.5; backdrop.receiveShadow = true;
  scene.add(backdrop);

  /* ---------- Stem, droplets ---------- */
  const stemMat = new THREE.MeshStandardMaterial({ color: 0x5f9a3e, roughness: 0.55 });
  const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.05, 0.75, 16), stemMat);
  stem.position.set(0, -L / 2 - 0.3, -0.04); stem.rotation.x = -0.12; stem.castShadow = true;

  const pivot = new THREE.Group();   // rotates the whole plant part
  const inner = new THREE.Group();   // offsets so rotation is about the leaf's middle
  inner.position.y = 0.2;
  inner.add(leaf, stem); pivot.add(inner); scene.add(pivot);

  const dropMat = new THREE.MeshPhysicalMaterial({
    color: 0xffffff, transmission: 1, thickness: 0.3, ior: 1.33, roughness: 0.02,
    metalness: 0, clearcoat: 1, clearcoatRoughness: 0, envMapIntensity: 2
  });
  const drops = [], dr = rng(99);
  (function makeDrops() {
    const geoD = new THREE.SphereGeometry(1, 32, 24), p = new THREE.Vector3();
    const a = new THREE.Vector3(), b = new THREE.Vector3(), e = 0.01;
    for (let i = 0; i < 7; i++) {
      const u = (dr() * 2 - 1) * 0.65, v = 0.2 + dr() * 0.62;
      surface(u, v, p);
      surface(u + e, v, a); a.sub(p); surface(u, v + e, b); b.sub(p);
      const n = a.cross(b).normalize();
      const rad = 0.035 + dr() * 0.065;
      const m = new THREE.Mesh(geoD, dropMat);
      m.scale.set(rad, rad, rad * 0.55);
      m.position.copy(p).addScaledVector(n, rad * 0.3);
      m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), n);
      m.userData = { s: rad, ph: dr() * 6 };
      leaf.add(m); drops.push(m);
    }
  })();

  /* ---------- Scan beam ---------- */
  const beam = new THREE.Mesh(new THREE.PlaneGeometry(1, 0.045),
    new THREE.MeshBasicMaterial({ color: 0x7dffa8, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }));
  const glow = new THREE.Mesh(new THREE.PlaneGeometry(1, 0.4),
    new THREE.MeshBasicMaterial({ color: 0x7dffa8, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }));
  const scanLight = new THREE.PointLight(0x7dffa8, 0, 4, 2);
  leaf.add(beam, glow, scanLight);

  /* ---------- Pollen / dust ---------- */
  const N = 110, pp = new Float32Array(N * 3), pr = rng(3), pph = [];
  for (let i = 0; i < N; i++) {
    pp[i * 3] = (pr() - 0.5) * 7; pp[i * 3 + 1] = (pr() - 0.5) * 4.6; pp[i * 3 + 2] = (pr() - 0.5) * 3.4;
    pph.push(pr() * 6.28);
  }
  const pGeo = new THREE.BufferGeometry();
  pGeo.setAttribute('position', new THREE.BufferAttribute(pp, 3));
  const sprite = (() => {
    const c = document.createElement('canvas'); c.width = c.height = 64;
    const x = c.getContext('2d'), g = x.createRadialGradient(32, 32, 0, 32, 32, 32);
    g.addColorStop(0, 'rgba(255,255,230,1)'); g.addColorStop(0.4, 'rgba(255,255,220,0.35)'); g.addColorStop(1, 'rgba(255,255,220,0)');
    x.fillStyle = g; x.fillRect(0, 0, 64, 64);
    return new THREE.CanvasTexture(c);
  })();
  const points = new THREE.Points(pGeo, new THREE.PointsMaterial({
    size: 0.075, map: sprite, transparent: true, opacity: 0.55, depthWrite: false, blending: THREE.AdditiveBlending, color: 0xe4f7c8
  }));
  scene.add(points);

  /* ---------- State ---------- */
  const STATES = {
    idle:     'Ready. Drag the leaf to turn it, tap it to shake off the droplets.',
    scanning: 'Scanning. Waiting for the model…',
    healthy:  'Result: the model found no disease on your leaf.',
    sick:     'Result: the model flagged a disease. The spots shown are illustrative.'
  };
  const translations = {
    en: {idle:'Drag or use arrow keys · illustration only',scanning:'Screening in progress · illustration only',healthy:'Screening suggests healthy · illustration only',sick:'Screening flagged a concern · illustration only'},
    hi: {idle:'खींचें या तीर कुंजियाँ दबाएँ · केवल चित्रण',scanning:'जाँच जारी है · केवल चित्रण',healthy:'जाँच में स्वस्थ संकेत · केवल चित्रण',sick:'जाँच में समस्या का संकेत · केवल चित्रण'},
    mr: {idle:'फिरवण्यासाठी ड्रॅग करा किंवा बाण वापरा · केवळ प्रतिकृती',scanning:'तपासणी सुरू आहे · केवळ प्रतिकृती',healthy:'तपासणीत निरोगी संकेत · केवळ प्रतिकृती',sick:'तपासणीत समस्या आढळली · केवळ प्रतिकृती'}
  };
  function translateState(s) { const lang = document.getElementById('languagePicker')?.value || document.documentElement.lang; return (translations[lang] || translations.en)[s]; }
  let state = 'idle', lesionTarget = 0, lesionNow = 0, seed = 11, beamAmt = 0, flutter = 0;
  repaint(0, seed);
  api.set = function (s) {
    if (!STATES[s]) return;
    state = s;
    if (s === 'sick') { seed = (Math.random() * 1e9) | 0; lesionTarget = 1; }
    else if (s === 'healthy' || s === 'idle') lesionTarget = 0;
    if (labelEl) labelEl.textContent = translateState(s);
    wrap.dataset.state = s;
    // State is scoped to this stage, leaving the existing workspace unchanged.
    kick();
  };

  /* ---------- Interaction ---------- */
  const user = { yaw: 0, pitch: 0, vy: 0, vp: 0 };
  const mouse = { x: 0, y: 0, tx: 0, ty: 0 };
  let dragging = false, lastX = 0, lastY = 0, downX = 0, downY = 0, downT = 0, lastInput = 0;
  wrap.addEventListener('pointerdown', e => {
    dragging = true; lastX = downX = e.clientX; lastY = downY = e.clientY; downT = performance.now();
    try { wrap.setPointerCapture(e.pointerId); } catch (_) {}
    wrap.classList.add('grabbing'); kick();
  });
  wrap.addEventListener('pointermove', e => {
    const r = wrap.getBoundingClientRect();
    if (e.pointerType === 'mouse') {
      mouse.tx = ((e.clientX - r.left) / r.width - 0.5) * 2;
      mouse.ty = ((e.clientY - r.top) / r.height - 0.5) * 2;
    }
    if (!dragging) return;
    const dx = e.clientX - lastX, dy = e.clientY - lastY;
    lastX = e.clientX; lastY = e.clientY;
    user.yaw = clamp(user.yaw + dx * 0.008, -2.2, 2.2);
    user.pitch = clamp(user.pitch + dy * 0.006, -0.9, 0.9);
    user.vy = dx * 0.002; user.vp = dy * 0.0015;
    lastInput = performance.now();
  });
  const end = e => {
    if (!dragging) return;
    dragging = false; wrap.classList.remove('grabbing'); lastInput = performance.now();
    const moved = Math.hypot(e.clientX - downX, e.clientY - downY);
    if (moved < 6 && performance.now() - downT < 400) { flutter = 1; user.vy += (Math.random() - 0.5) * 0.05; }
    kick();
  };
  wrap.addEventListener('pointerup', end);
  wrap.addEventListener('pointercancel', end);
  wrap.addEventListener('pointerleave', () => { mouse.tx = mouse.ty = 0; });
  wrap.addEventListener('keydown', e => {
    const step = 0.18;
    if (e.key === 'ArrowLeft') user.yaw -= step;
    else if (e.key === 'ArrowRight') user.yaw += step;
    else if (e.key === 'ArrowUp') user.pitch -= step * 0.7;
    else if (e.key === 'ArrowDown') user.pitch += step * 0.7;
    else if (e.key === 'Enter' || e.key === ' ') flutter = 1;
    else return;
    user.yaw = clamp(user.yaw, -2.2, 2.2); user.pitch = clamp(user.pitch, -0.9, 0.9);
    lastInput = performance.now(); e.preventDefault(); kick();
  });

  function resize() {
    const w = wrap.clientWidth, h = wrap.clientHeight;
    if (!w || !h) return;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.position.z = w / h < 0.9 ? 8.6 : 7.2;
    camera.updateProjectionMatrix();
  }
  if ('ResizeObserver' in window) new ResizeObserver(resize).observe(wrap); else window.addEventListener('resize', resize);
  resize();

  /* ---------- Loop ---------- */
  const clock = new THREE.Clock();
  const home = { x: -0.22, y: -0.42 };
  const tmp = new THREE.Vector3();
  let raf = 0, visible = true, idleFrames = 0;
  const pos = geo.attributes.position;

  function frame() {
    raf = requestAnimationFrame(frame);
    const dt = Math.min(clock.getDelta(), 0.05), t = clock.elapsedTime;
    const amp = reduced ? 0 : 1;

    // user inertia, then spring back after a pause
    if (!dragging) {
      user.yaw += user.vy; user.pitch += user.vp; user.vy *= 0.93; user.vp *= 0.93;
      if (performance.now() - lastInput > 2600) { const k = 1 - Math.pow(0.35, dt); user.yaw -= user.yaw * k; user.pitch -= user.pitch * k; }
    }
    mouse.x += (mouse.tx - mouse.x) * 0.06; mouse.y += (mouse.ty - mouse.y) * 0.06;
    const facing = state === 'scanning' ? 0.25 : 1;
    pivot.rotation.order = 'YXZ';
    pivot.rotation.y = home.y * facing + user.yaw + Math.sin(t * 0.45) * 0.1 * amp + mouse.x * 0.18;
    pivot.rotation.x = home.x + user.pitch + Math.sin(t * 0.6 + 1) * 0.04 * amp + mouse.y * 0.1;
    pivot.rotation.z = (Math.sin(t * 0.9) * 0.035 + Math.sin(t * 1.7 + 1) * 0.015) * amp * (1 + flutter * 2);
    pivot.position.y = Math.sin(t * 0.8) * 0.04 * amp;

    // flutter: ripple the blade
    flutter *= Math.pow(0.12, dt);
    if (flutter < 0.003) flutter = 0;
    const fa = (0.012 * amp + flutter * 0.05);
    if (fa > 0.0005) {
      for (let j = 0; j <= NV; j++) {
        const v = j / NV;
        for (let i = 0; i <= NU; i++) {
          const u = (i / NU) * 2 - 1, k = (j * (NU + 1) + i) * 3;
          pos.array[k + 2] = basePos[k + 2] + Math.sin(t * 4 + v * 7 + u * 3) * fa * Math.pow(Math.abs(u), 1.3) * v;
        }
      }
      pos.needsUpdate = true; geo.computeVertexNormals();
    }

    // droplets wobble
    for (const d of drops) {
      const w = 1 + Math.sin(t * 22 + d.userData.ph) * 0.12 * flutter;
      d.scale.set(d.userData.s * w, d.userData.s / w, d.userData.s * 0.55);
    }

    // scan beam
    const scanning = state === 'scanning';
    beamAmt += ((scanning ? 1 : 0) - beamAmt) * Math.min(1, dt * 5);
    if (beamAmt > 0.01) {
      const ph = (t * 0.45) % 2, v = 1 - Math.abs(ph - 1) * 0.94 - 0.03;
      surface(0, clamp(v, 0, 1), tmp);
      const wd = halfWidth(clamp(v, 0, 1)) * 2.2 + 0.05;
      beam.position.set(0, tmp.y, tmp.z + 0.05); glow.position.copy(beam.position);
      beam.scale.x = glow.scale.x = wd;
      beam.material.opacity = 0.95 * beamAmt; glow.material.opacity = 0.22 * beamAmt;
      scanLight.position.set(0, tmp.y, 0.6); scanLight.intensity = 7 * beamAmt;
    } else { beam.material.opacity = glow.material.opacity = 0; scanLight.intensity = 0; }

    // lesions fade in/out
    const diff = lesionTarget - lesionNow;
    if (Math.abs(diff) > 0.004) {
      lesionNow += diff * Math.min(1, dt * 1.8);
      repaint(lesionNow, seed);
      leafMat.color.setRGB(1, 1 - lesionNow * 0.02, 1 - lesionNow * 0.3);
    } else if (diff !== 0) { lesionNow = lesionTarget; repaint(lesionNow, seed); }

    // pollen drift
    if (amp) {
      for (let i = 0; i < N; i++) {
        pp[i * 3] += Math.sin(t * 0.3 + pph[i]) * 0.0015;
        pp[i * 3 + 1] += 0.003 + Math.sin(t * 0.5 + pph[i]) * 0.0008;
        if (pp[i * 3 + 1] > 2.4) pp[i * 3 + 1] = -2.4;
      }
      pGeo.attributes.position.needsUpdate = true;
    }
    points.rotation.y = pivot.rotation.y * 0.15;

    try { renderer.render(scene, camera); wrap.classList.add('is-ready'); } catch (_) { stop(); fail(); return; }

    // in reduced-motion mode, stop looping once everything has settled
    if (reduced && !dragging && !scanning && flutter === 0 && Math.abs(diff) <= 0.004 &&
        Math.abs(user.vy) < 1e-4 && Math.abs(user.yaw) < 1e-3 && Math.abs(user.pitch) < 1e-3) {
      if (++idleFrames > 30) stop();
    } else idleFrames = 0;
  }
  function start() { if (!raf && visible && !document.hidden) { clock.getDelta(); raf = requestAnimationFrame(frame); } }
  function stop() { cancelAnimationFrame(raf); raf = 0; }
  function kick() { idleFrames = 0; start(); }

  if ('IntersectionObserver' in window)
    new IntersectionObserver(es => { visible = es[0].isIntersecting; visible ? start() : stop(); }).observe(wrap);
  document.addEventListener('visibilitychange', () => document.hidden ? stop() : start());
  canvas.addEventListener('webglcontextlost', e => { e.preventDefault(); stop(); wrap.classList.remove('is-ready'); });
  canvas.addEventListener('webglcontextrestored', start);
  start();
})();

/* Connect to existing authenticated scanner without changing any API, history,
 * crop identification, error handling, or account controls. */
(() => {
  const picker = document.getElementById('languagePicker');
  const words = {
    en: ['AI PLANT HEALTH SCREENING','A closer look at your leaf.','Upload a clear photo below. The interactive botanical model illustrates the screening process, not your actual plant.'],
    hi: ['एआई पौध स्वास्थ्य जाँच','अपने पत्ते को करीब से देखें।','नीचे साफ़ फोटो अपलोड करें। त्रिआयामी मॉडल केवल जाँच को दर्शाता है, आपके असली पौधे को नहीं।'],
    mr: ['एआय वनस्पती आरोग्य तपासणी','आपल्या पानाकडे जवळून पाहा.','खाली स्पष्ट फोटो अपलोड करा. त्रिमितीय प्रतिकृती केवळ तपासणी दर्शवते, तुमचे खरे रोप नाही.']
  };
  let lastState = '';
  function sync(force=false) {
    const lang = picker?.value || 'en';
    const labels = words[lang] || words.en;
    ['kicker','heading','description'].forEach((key,i) => {
      const element = document.querySelector('[data-live-leaf="'+key+'"]');
      if (element && element.textContent !== labels[i]) element.textContent = labels[i];
    });
    const loading = document.getElementById('analysisLoading'), content = document.getElementById('resultContent');
    const health = document.getElementById('healthStatus');
    let state = 'idle';
    if (loading && !loading.hidden) state = 'scanning';
    else if (content && !content.hidden && health) {
      // Only known status classes/text are interpreted; uncertain results stay neutral.
      const value = health.textContent.trim().toLowerCase();
      const classes = health.className.toLowerCase();
      if (/^(healthy|स्वस्थ|निरोगी)$/.test(value) || /(^|\s)healthy(\s|$)/.test(classes)) state = 'healthy';
      else if (/needs attention|ध्यान देने|लक्ष देणे/.test(value) || /(^|\s)attention(\s|$)/.test(classes)) state = 'sick';
    }
    if (state !== lastState || force) { lastState = state; window.LeafStage?.set(state); }
  }
  const nodes = ['analysisLoading','resultContent','healthStatus','analysisError'].map(id=>document.getElementById(id)).filter(Boolean);
  if (nodes.length && typeof MutationObserver !== 'undefined') {
    const observer = new MutationObserver(()=>sync());
    nodes.forEach(node=>observer.observe(node,{attributes:true,attributeFilter:['hidden','class'],childList:true,subtree:true,characterData:true}));
  }
  picker?.addEventListener('change',()=>sync(true));
  document.addEventListener('leafcare:languagechange',()=>sync(true));
  sync(true);
})();
