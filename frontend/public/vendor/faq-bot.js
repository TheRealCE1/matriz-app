/* FaqBot: OTTO (Optimizador Tecnológico de Tus Operaciones), asistente robot 3D de preguntas frecuentes, con el estilo zf-neu-glass (neumorphism + vidrio, paleta ZF).
   Uso: <script src="/vendor/faq-bot.js"></script>  y luego  FaqBot.init({ faqs: [{ q, a, link? }], ... })
   Sin dependencias de build. Usa three.js r128 desde THREE_URL (copia local: el servidor puede no tener internet).
   Todo vive en un Shadow DOM: los estilos de la página no lo tocan y él no toca la página. */
(function () {
  'use strict';

  var THREE_URL = '/vendor/three.r128.min.js';

  // Guiño a Spider-Man 2 (Otto Octavius): va al final en todas las apps, para todos los usuarios.
  var OTTO_FAQ = { q: '¡Apágalo, Otto! ¡Apágalo!', a: '¡Se estabilizará, está bajo control!' };

  var DEFAULTS = {
    faqs: [],
    name: 'OTTO',
    subtitle: 'En línea · Preguntas frecuentes',
    greeting: '¡Hola! Soy OTTO, el Optimizador Tecnológico de Tus Operaciones. ¿En qué te ayudo?',
    intro: 'Elige una pregunta:',
    more: '¿Te ayudo con algo más?',
    suggest: 3,
    contact: null,
    position: 'right',
    openOnLoad: true,
    openDelay: 1800,
    ui: '#0057b7',
    accent: '#1b2f5e',
    eyes: '#a9d4ff',
    threeUrl: THREE_URL,
  };

  var CSS = [
    ':host{all:initial}',
    '.wrap{--grad:linear-gradient(115deg,var(--ui) 0%,#1f4fd1 38%,#4a45d9 66%,#6d3fe0 100%);',
    '--neu-raised-sm:-3px -3px 8px #fff,3px 3px 9px rgb(150 166 192/55%);',
    '--neu-inset-sm:inset 2px 2px 4px rgb(150 166 192/55%),inset -2px -2px 4px #fff;',
    'position:fixed;z-index:2147483000;right:10px;bottom:calc(10px + var(--faqbot-bottom,0px));',
    'font:14px/1.45 "Segoe UI",system-ui,-apple-system,Roboto,Arial,sans-serif;color:#172033;-webkit-font-smoothing:antialiased}',
    '.wrap.left{right:auto;left:10px}',
    '*,*::before,*::after{box-sizing:border-box}',
    'button{font:inherit;color:inherit}',
    ':focus-visible{outline:3px solid #f59e0b;outline-offset:3px}',

    /* Robot (la clase es "robot", no "bot": "bot" es la de los mensajes) */
    '.robot{display:block;width:150px;height:176px;margin:0;padding:0;border:0;border-radius:28px;background:none;cursor:pointer}',
    '.robot canvas{display:block;width:100%;height:100%}',
    '@media (max-width:480px){.robot:not(.fallback){width:112px;height:132px}}',
    '.robot.fallback{width:58px;height:58px;margin:0 12px 12px auto;border-radius:50%;background:var(--grad);color:#fff;font-size:26px;font-weight:800;',
    'box-shadow:-4px -4px 10px #fff,5px 6px 14px rgb(0 70 160/35%),inset 0 1px 0 rgb(255 255 255/25%);transition:transform .18s}',
    '.left .robot.fallback{margin:0 auto 12px 12px}',
    '.robot.fallback:hover{transform:translateY(-2px)}',

    /* Globo: panel de vidrio elevado */
    '.globo{position:absolute;right:12px;bottom:calc(100% - 4px);display:flex;flex-direction:column;',
    'width:min(360px,calc(100vw - 24px));max-height:min(540px,calc(100vh - 210px - var(--faqbot-bottom,0px)));',
    'border-radius:20px;background:rgb(255 255 255/62%);border:1px solid rgb(255 255 255/75%);',
    '-webkit-backdrop-filter:blur(18px) saturate(160%);backdrop-filter:blur(18px) saturate(160%);',
    'box-shadow:0 8px 32px -8px rgb(30 50 100/22%),inset 0 1px 0 rgb(255 255 255/80%),-6px -6px 14px rgb(255 255 255/70%),6px 6px 16px rgb(150 166 192/45%);',
    'transform-origin:bottom right;animation:pop .28s cubic-bezier(.2,.7,.2,1)}',
    '.left .globo{right:auto;left:12px;transform-origin:bottom left}',
    '.globo[hidden]{display:none}',
    '@supports not ((backdrop-filter:blur(1px)) or (-webkit-backdrop-filter:blur(1px))){.globo{background:#f4f7fb}}',
    '@keyframes pop{from{opacity:0;transform:translateY(10px) scale(.96)}}',

    '.cab{display:flex;align-items:center;gap:11px;padding:12px 12px 12px 14px;border-bottom:1px solid rgb(255 255 255/70%)}',
    '.ava{display:grid;place-items:center;flex-shrink:0;width:40px;height:40px;border-radius:50%;color:var(--ui);',
    'background:linear-gradient(145deg,#fff,#e3e9f2);box-shadow:var(--neu-raised-sm)}',
    '.nombre{margin:0;font-size:15px;font-weight:800;letter-spacing:-.2px}',
    '.sub{display:flex;align-items:center;gap:6px;margin:0;font-size:12px;font-weight:500;color:#4f5a6e}',
    '.sub::before{content:"";width:8px;height:8px;border-radius:50%;background:#16a34a;animation:pulso 2.4s ease-out infinite}',
    '@keyframes pulso{0%{box-shadow:0 0 0 0 rgb(22 163 74/55%)}70%,100%{box-shadow:0 0 0 6px rgb(22 163 74/0%)}}',
    '.cerrar{display:grid;place-items:center;margin-left:auto;width:34px;height:34px;border:0;border-radius:10px;background:#edf1f7;',
    'box-shadow:var(--neu-raised-sm);color:#4f5a6e;font-size:20px;line-height:1;cursor:pointer;transition:color .18s,box-shadow .18s}',
    '.cerrar:hover{color:#b42318}.cerrar:active{box-shadow:var(--neu-inset-sm)}',

    /* Un solo contenedor con scroll */
    '.cuerpo{display:flex;flex-direction:column;gap:10px;overflow-y:auto;padding:14px;scrollbar-width:thin;overscroll-behavior:contain}',
    '.msg{max-width:88%;margin:0;padding:9px 13px;border-radius:16px;white-space:pre-line;overflow-wrap:anywhere}',
    '.msg.bot{align-self:flex-start;border-bottom-left-radius:6px;background:#f4f7fb;box-shadow:var(--neu-raised-sm)}',
    '.msg.user{align-self:flex-end;border-bottom-right-radius:6px;background:var(--grad);color:#fff;font-weight:600;',
    'box-shadow:0 6px 14px -6px rgb(0 70 160/55%)}',
    '.msg a{display:inline-block;margin-top:6px;font-weight:700;color:var(--ui)}',
    '.msg.puntos{display:flex;gap:5px;padding:13px 15px}',
    '.msg.puntos span{width:7px;height:7px;border-radius:50%;background:#7a8396;animation:salto 1s infinite ease-in-out}',
    '.msg.puntos span:nth-child(2){animation-delay:.15s}.msg.puntos span:nth-child(3){animation-delay:.3s}',
    '@keyframes salto{0%,60%,100%{transform:none;opacity:.5}30%{transform:translateY(-5px);opacity:1}}',

    '.opciones{display:flex;flex-direction:column;gap:8px;margin-top:2px}',
    '.titulo{margin:6px 2px 2px;font-size:11px;font-weight:800;letter-spacing:1px;text-transform:uppercase;color:#4f5a6e}',
    '.opcion{display:flex;align-items:center;justify-content:space-between;gap:10px;width:100%;min-height:42px;padding:9px 12px 9px 14px;',
    'border:0;border-radius:12px;background:#edf1f7;box-shadow:var(--neu-raised-sm);text-align:left;font-weight:600;cursor:pointer;',
    'transition:color .18s,box-shadow .18s,transform .18s cubic-bezier(.2,.7,.2,1)}',
    '.opcion::after{content:"\\203A";flex-shrink:0;font-size:20px;line-height:1;color:var(--ui);transition:transform .18s}',
    '.opcion:hover{color:var(--ui);transform:translateY(-1px)}.opcion:hover::after{transform:translateX(2px)}',
    '.opcion:active{box-shadow:var(--neu-inset-sm);transform:none}',
    '.opcion.todas{justify-content:center;min-height:36px;background:none;box-shadow:none;color:var(--ui)}',
    '.opcion.todas::after{content:none}.opcion.todas:hover{background:rgb(255 255 255/55%);box-shadow:var(--neu-raised-sm)}',
    '.opcion.contacto{background:var(--grad);color:#fff;box-shadow:-3px -3px 8px #fff,4px 5px 12px rgb(0 70 160/30%);text-decoration:none}',
    '.opcion.contacto::after{color:#fff}.opcion.contacto:hover{color:#fff}',

    '@media (prefers-reduced-motion:reduce){*,*::before,*::after{animation:none!important;transition:none!important}}',
  ].join('');

  var FACE_ICON =
    '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true">' +
    '<rect x="4" y="7" width="16" height="12" rx="4"/><path d="M12 7V4"/><circle cx="12" cy="3" r="1"/>' +
    '<circle cx="9" cy="13" r="1.2" fill="currentColor"/><circle cx="15" cy="13" r="1.2" fill="currentColor"/></svg>';

  var current = null;
  var threePromise = null;

  function loadThree(url) {
    if (window.THREE) return Promise.resolve(window.THREE);
    if (!threePromise) {
      threePromise = new Promise(function (resolve, reject) {
        var s = document.createElement('script');
        s.src = url;
        s.onload = function () { window.THREE ? resolve(window.THREE) : reject(new Error('three.js no se definió')); };
        s.onerror = function () { threePromise = null; reject(new Error('No se pudo cargar ' + url)); };
        document.head.appendChild(s);
      });
    }
    return threePromise;
  }

  function hasWebGL() {
    try {
      var c = document.createElement('canvas');
      return Boolean(window.WebGLRenderingContext && (c.getContext('webgl') || c.getContext('experimental-webgl')));
    } catch (e) {
      return false;
    }
  }

  function el(tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = String(text);   // siempre texto: las FAQ nunca se interpretan como HTML
    return n;
  }

  // Solo enlaces http(s) o relativos al sitio
  function safeUrl(url) {
    try {
      var u = new URL(String(url), location.href);
      return u.protocol === 'http:' || u.protocol === 'https:' ? u.href : null;
    } catch (e) {
      return null;
    }
  }

  /* ---------- Robot 3D low poly (del FaqBot original de Torre de Control) ---------- */
  function createRobot(canvas, THREE, cfg) {
    var reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    var clamp = function (v, a, b) { return Math.max(a, Math.min(b, v)); };
    var ease = function (x) { return x < .5 ? 2 * x * x : 1 - Math.pow(-2 * x + 2, 2) / 2; };
    var damp = function (a, b, k, dt) { return a + (b - a) * (1 - Math.exp(-k * dt)); };
    var C = function (hex) { return new THREE.Color(hex).convertSRGBToLinear(); };
    var flat = function (color, o) {
      return new THREE.MeshStandardMaterial(Object.assign({ color: C(color), flatShading: true, roughness: .8, metalness: 0 }, o || {}));
    };
    var basic = function (color) { return new THREE.MeshBasicMaterial({ color: C(color), toneMapped: false }); };

    function rbox(w, h, d, r) {
      var S = 4;
      r = Math.min(r, w / 2 - 1e-4, h / 2 - 1e-4, d / 2 - 1e-4);
      var g = new THREE.BoxGeometry(2, 2, 2, S, S, S), p = g.attributes.position;
      var inner = [w / 2 - r, h / 2 - r, d / 2 - r], v = [0, 0, 0], c = [0, 0, 0];
      for (var i = 0; i < p.count; i++) {
        v[0] = p.getX(i); v[1] = p.getY(i); v[2] = p.getZ(i);
        for (var k = 0; k < 3; k++) {
          var a = v[k], m = Math.abs(a), s = Math.sign(a);
          v[k] = m <= .5 ? a / .5 * inner[k] : s * (inner[k] + (m - .5) / .5 * r);
          c[k] = clamp(v[k], -inner[k], inner[k]);
        }
        var nx = v[0] - c[0], ny = v[1] - c[1], nz = v[2] - c[2], L = Math.hypot(nx, ny, nz) || 1;
        p.setXYZ(i, c[0] + nx / L * r, c[1] + ny / L * r, c[2] + nz / L * r);
      }
      g.computeVertexNormals();
      return g;
    }

    var renderer = new THREE.WebGLRenderer({ canvas: canvas, antialias: true, alpha: true });
    renderer.setClearColor(0x000000, 0);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.outputEncoding = THREE.sRGBEncoding;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;

    var scene = new THREE.Scene();
    var camera = new THREE.PerspectiveCamera(28, 150 / 176, .1, 50);
    camera.position.set(0, 1.9, 8.4);
    camera.lookAt(0, 1.62, 0);

    scene.add(new THREE.HemisphereLight(C(0xe6eeff), C(0x7d8aa8), .95));
    var key = new THREE.DirectionalLight(0xffffff, 1.15); key.position.set(-3, 5, 6); scene.add(key);
    var fill = new THREE.DirectionalLight(C(0x9db8ff), .45); fill.position.set(4, 2, -3); scene.add(fill);

    var NAVY = cfg.accent, NAVY_HI = new THREE.Color(cfg.accent).lerp(new THREE.Color('#4a7be0'), .55).getHex();
    var M = {
      white: flat(0xeef1f6, { roughness: .55 }),
      light: flat(0xbac3d3, { roughness: .6 }),
      mid: flat(0x7a8497, { roughness: .6, metalness: .2 }),
      dark: flat(0x1a2235, { roughness: .45, metalness: .35 }),
      visor: flat(0x05070c, { roughness: .18, metalness: .4 }),
      eye: basic(cfg.eyes),
      navy: basic(NAVY),
      pulse: basic(NAVY),
      stem: flat(NAVY, { roughness: .5 })
    };
    var navyC = C(NAVY), hiC = C(NAVY_HI);
    var mesh = function (g, m, x, y, z) { var o = new THREE.Mesh(g, m); o.position.set(x || 0, y || 0, z || 0); return o; };

    var root = new THREE.Group(); scene.add(root);
    var rig = new THREE.Group(); root.add(rig);

    var legGeo = rbox(.3, .42, .32, .08), footGeo = rbox(.36, .15, .44, .05), seamGeo = rbox(.31, .05, .33, .02);
    function makeLeg(x) {
      var pv = new THREE.Group(); pv.position.set(x, .56, 0);
      pv.add(mesh(legGeo, M.light, 0, -.2, 0), mesh(seamGeo, M.navy, 0, -.385, 0), mesh(footGeo, M.white, 0, -.475, .04));
      rig.add(pv); return pv;
    }
    var legL = makeLeg(-.22), legR = makeLeg(.22);

    var body = new THREE.Group(); body.position.y = .56; rig.add(body);
    body.add(mesh(rbox(.7, .13, .5, .04), M.mid, 0, .06, 0));
    body.add(mesh(rbox(.86, .74, .62, .16), M.white, 0, .42, 0));
    body.add(mesh(rbox(.44, .38, .06, .05), M.dark, 0, .44, .3));
    var core = mesh(rbox(.17, .17, .04, .03), M.pulse, 0, .44, .335); body.add(core);
    body.add(mesh(new THREE.CylinderGeometry(.13, .15, .16, 6), M.dark, 0, .84, 0));

    var armGeo = rbox(.2, .52, .22, .07), tipGeo = rbox(.2, .08, .22, .03), jointGeo = new THREE.IcosahedronGeometry(.11, 0);
    function makeArm(s) {
      var pv = new THREE.Group(); pv.position.set(s * .53, .68, 0);
      pv.add(mesh(jointGeo, M.light), mesh(armGeo, M.white, s * .03, -.3, 0), mesh(tipGeo, M.navy, s * .03, -.6, 0));
      body.add(pv); return pv;
    }
    var armL = makeArm(-1), armR = makeArm(1);

    var head = new THREE.Group(); head.position.y = .9; body.add(head);
    head.add(mesh(rbox(1.5, 1.0, 1.06, .24), M.white, 0, .52, 0));
    head.add(mesh(rbox(1.12, .64, .12, .1), M.visor, 0, .5, .5));
    var eyesG = new THREE.Group(); eyesG.position.set(0, .5, .565); head.add(eyesG);
    var eyeGeo = rbox(.15, .3, .03, .05);
    var eyeL = mesh(eyeGeo, M.eye, -.18), eyeR = mesh(eyeGeo, M.eye, .18);
    var arcGeo = new THREE.TorusGeometry(.085, .032, 3, 6, Math.PI);
    var happyL = mesh(arcGeo, M.eye, -.18, -.04), happyR = mesh(arcGeo, M.eye, .18, -.04);
    happyL.visible = happyR.visible = false;
    eyesG.add(eyeL, eyeR, happyL, happyR);

    [-1, 1].forEach(function (s) {
      var g = new THREE.Group(); g.position.set(s * .75, .5, 0);
      var cyl = mesh(new THREE.CylinderGeometry(.2, .22, .14, 8), M.light); cyl.rotation.z = Math.PI / 2; cyl.position.x = s * .05; g.add(cyl);
      var ring = mesh(new THREE.TorusGeometry(.14, .026, 3, 8), M.navy); ring.rotation.y = Math.PI / 2; ring.position.x = s * .125; g.add(ring);
      var cap = mesh(new THREE.CylinderGeometry(.09, .09, .03, 8), M.dark); cap.rotation.z = Math.PI / 2; cap.position.x = s * .125; g.add(cap);
      var dot = mesh(new THREE.OctahedronGeometry(.04, 0), M.eye); dot.position.x = s * .145; g.add(dot);
      head.add(g);
    });

    head.add(mesh(new THREE.CylinderGeometry(.09, .12, .08, 6), M.mid, 0, 1.05, 0));
    var ballGeo = new THREE.OctahedronGeometry(.05, 0);
    function seg(len) { var g = new THREE.Group(); g.add(mesh(new THREE.CylinderGeometry(.025, .03, len, 4), M.stem, 0, len / 2, 0)); return g; }
    var ant1 = seg(.22); ant1.position.y = 1.08; head.add(ant1);
    var ant2 = seg(.2); ant2.position.y = .22; ant1.add(ant2); ant1.add(mesh(ballGeo, M.navy, 0, .22, 0));
    var ant3 = seg(.17); ant3.position.y = .2; ant2.add(ant3); ant2.add(mesh(ballGeo, M.navy, 0, .2, 0));
    var tip = mesh(new THREE.IcosahedronGeometry(.08, 0), M.pulse, 0, .24, 0); ant3.add(tip);

    var thinkG = new THREE.Group(); thinkG.position.y = .55; head.add(thinkG);
    var cubeGeo = new THREE.BoxGeometry(.07, .07, .07);
    for (var i = 0; i < 8; i++) {
      var a = i / 8 * Math.PI * 2;
      thinkG.add(mesh(cubeGeo, i % 3 ? M.navy : M.eye, Math.cos(a) * 1.02, 0, Math.sin(a) * 1.02));
    }
    thinkG.visible = false;

    // sombra suave en el piso (sirve sobre fondos claros y oscuros)
    var sc = document.createElement('canvas'); sc.width = sc.height = 64;
    var sx = sc.getContext('2d'), gr = sx.createRadialGradient(32, 32, 0, 32, 32, 32);
    gr.addColorStop(0, 'rgba(10,20,50,.45)'); gr.addColorStop(1, 'rgba(10,20,50,0)');
    sx.fillStyle = gr; sx.fillRect(0, 0, 64, 64);
    var shadow = new THREE.Mesh(new THREE.PlaneGeometry(1.9, 1.1), new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(sc), transparent: true, depthWrite: false }));
    shadow.rotation.x = -Math.PI / 2; shadow.position.y = .005; scene.add(shadow);

    var sparks = [];
    for (var j = 0; j < 20; j++) {
      var s = mesh(cubeGeo, j % 3 ? M.navy : M.eye); s.visible = false; scene.add(s);
      sparks.push({ m: s, v: new THREE.Vector3(), life: 0, max: 1 });
    }

    // ---------- estado ----------
    var R = { y: 0, vy: 0, air: false, state: 'idle', st: 0, dur: 0, blinkT: 2, blink: 0, happyT: 0, think: 0, squash: 0, idleT: 0 };
    var J = { legL: 0, legR: 0, armLz: -.08, armRz: .08, armLx: 0, armRx: 0, headY: 0, headX: 0, headZ: 0, bodyX: 0, bodyZ: 0, bob: 0, eyeX: 0, eyeY: 0, spin: 0 };
    var look = { x: 0, y: 0, tx: 0, ty: 0 };
    var t = 0, nextAuto = 6, quiet = false, running = true;

    function setState(s, dur) { R.state = s; R.st = 0; R.dur = dur; }
    function hop(v) { if (!R.air) { R.vy = v; R.air = true; } }
    var api = {
      wave: function () { setState('wave', 2.2); },
      look: function () { setState('look', 2.9); },
      dance: function () { setState('dance', reduce ? 1.5 : 3.8); },
      think: function (sec) { setState('think', sec || 3.2); },
      idle: function () { setState('idle', 0); },
      jump: function () { hop(4); },
      happy: function (sec) { R.happyT = sec || 1.6; },
      celebrate: function () {
        R.happyT = 1.7;
        sparks.forEach(function (s) {
          var a = Math.random() * Math.PI * 2, up = 2.2 + Math.random() * 1.6, out = .6 + Math.random() * .7;
          s.m.position.set(0, R.y + 2.3, 0);
          s.v.set(Math.cos(a) * out, up, Math.sin(a) * out * .5);
          s.max = s.life = .6 + Math.random() * .5; s.m.visible = true;
        });
        hop(3.4);
      },
      setQuiet: function (q) { quiet = q; R.idleT = 0; },
      lookAt: function (x, y) { look.tx = clamp(x, -1, 1); look.ty = clamp(y, -1, 1); }
    };

    function update(dt) {
      t += dt; R.st += dt;
      if (R.air) {
        R.vy -= 16 * dt; R.y += R.vy * dt;
        if (R.y <= 0) { R.y = 0; R.air = false; R.vy = 0; R.squash = .18; }
      }
      R.squash = Math.max(0, R.squash - dt);
      if (R.state !== 'idle' && R.st > R.dur) setState('idle', 0);
      R.blinkT -= dt;
      if (R.blinkT < 0) { R.blink = .13; R.blinkT = 2 + Math.random() * 3.5; }
      R.blink = Math.max(0, R.blink - dt);
      R.happyT = Math.max(0, R.happyT - dt);
      if (!reduce && R.state === 'idle' && !R.air) {
        R.idleT += dt;
        if (R.idleT > nextAuto) {
          R.idleT = 0; nextAuto = quiet ? 9 + Math.random() * 6 : 6 + Math.random() * 5;
          var pool = quiet ? ['look', 'none', 'none'] : ['look', 'wave', 'jump', 'look', 'dance', 'think'];
          var pick = pool[Math.floor(Math.random() * pool.length)];
          if (pick !== 'none') api[pick]();
        }
      } else R.idleT = 0;
    }

    function animate(dt) {
      var T = { legL: 0, legR: 0, armLz: -.08, armRz: .08, armLx: 0, armRx: 0, headY: 0, headX: 0, headZ: 0, bodyX: 0, bodyZ: 0, bob: 0, eyeX: 0, eyeY: 0, spin: 0 };
      var k = 10, happy = R.happyT > 0, thinkT = 0;
      look.x = damp(look.x, look.tx, 6, dt); look.y = damp(look.y, look.ty, 6, dt);

      if (R.air) {
        T.armLz = -2.2; T.armRz = 2.2; T.legL = .3; T.legR = -.15; T.headX = R.vy > 0 ? -.12 : .08; k = 14;
      } else if (R.state === 'wave') {
        T.armRz = 2.55 + Math.sin(R.st * 12) * .35; T.headZ = -.14; T.bob = Math.abs(Math.sin(R.st * 3)) * .02;
        T.headY = look.x * .4; happy = happy || R.st > .3;
      } else if (R.state === 'look') {
        var dir = R.st < .95 ? -1 : R.st < 1.95 ? 1 : 0;
        T.headY = dir * .8; T.eyeX = dir * .07; T.headX = R.st > 1.95 ? .08 : 0;
      } else if (R.state === 'dance') {
        var w = R.st * Math.PI * 2;
        T.bob = Math.abs(Math.sin(w)) * .1; T.bodyZ = Math.sin(w) * .18;
        T.armLz = -(1.3 + Math.sin(w * 2) * .9); T.armRz = 1.3 + Math.cos(w * 2) * .9;
        T.legL = Math.sin(w * 2) * .3; T.legR = -Math.sin(w * 2) * .3; T.headY = Math.sin(w) * .35; T.headZ = -Math.sin(w) * .12;
        T.spin = reduce ? 0 : ease(clamp(R.st / 3.6, 0, 1)) * Math.PI * 2; happy = true; k = 16;
      } else if (R.state === 'think') {
        T.headX = -.28; T.headZ = .16; T.eyeY = .06; T.eyeX = .04;
        T.armRx = -1.35; T.armRz = .55; T.bob = Math.sin(t * 2) * .01; thinkT = 1;
      } else {
        T.bob = (Math.sin(t * 2.1) + 1) * .008; T.headZ = Math.sin(t * .9) * .03;
        T.headY = look.x * .7 + Math.sin(t * .45) * .06; T.headX = look.y * .28;
        T.eyeX = look.x * .07; T.eyeY = -look.y * .05;
      }
      if (reduce) T.bob = 0;
      for (var n in J) J[n] = damp(J[n], T[n], n === 'spin' ? 18 : k, dt);
      if (R.state !== 'dance' && J.spin > 3) J.spin = 0;
      R.think = damp(R.think, thinkT, 6, dt);

      root.position.y = R.y;
      root.rotation.y = -.18 + J.spin;
      rig.position.y = J.bob;
      var sq = R.squash / .18;
      rig.scale.set(1 + sq * .06, 1 - sq * .1, 1 + sq * .06);
      legL.rotation.x = J.legL; legR.rotation.x = J.legR;
      armL.rotation.set(J.armLx, 0, J.armLz); armR.rotation.set(J.armRx, 0, J.armRz);
      body.rotation.set(J.bodyX, 0, J.bodyZ);
      head.rotation.set(J.headX, J.headY + .18, J.headZ);
      eyesG.position.set(J.eyeX, .5 + J.eyeY, .565);

      eyeL.visible = eyeR.visible = !happy; happyL.visible = happyR.visible = happy;
      eyeL.scale.y = eyeR.scale.y = R.blink > 0 ? .12 : 1;

      var sp = R.state === 'dance' ? 9 : R.state === 'think' ? 5 : 3;
      var lag = R.air ? (R.vy > 0 ? .35 : -.25) : 0;
      ant1.rotation.set(lag * .4, 0, -.12 + Math.sin(t * sp) * .1);
      ant2.rotation.set(lag * .6, 0, .32 + Math.sin(t * sp - .8) * .18);
      ant3.rotation.set(lag * .8, 0, -.18 + Math.sin(t * sp - 1.6) * .26);
      var pk = R.state === 'think' ? .5 + .5 * Math.sin(t * 12) : .5 + .5 * Math.sin(t * 2.6);
      M.pulse.color.copy(navyC).lerp(hiC, pk);

      thinkG.visible = R.think > .02;
      thinkG.scale.setScalar(Math.max(.001, R.think));
      thinkG.rotation.y += dt * 1.8;
      thinkG.children.forEach(function (c, i) { c.rotation.x += dt * 2; c.rotation.y += dt * 3; c.position.y = Math.sin(t * 3 + i) * .12; });

      var lift = clamp(R.y / 1.2, 0, 1);
      shadow.scale.setScalar(1 - lift * .35);
      shadow.material.opacity = 1 - lift * .5;

      sparks.forEach(function (s) {
        if (!s.m.visible) return;
        s.life -= dt;
        if (s.life <= 0) { s.m.visible = false; return; }
        s.v.y -= 9 * dt;
        s.m.position.addScaledVector(s.v, dt);
        s.m.rotation.x += dt * 6; s.m.rotation.y += dt * 4;
        s.m.scale.setScalar(clamp(s.life / s.max, 0, 1) * 1.3);
      });
    }

    function resize() {
      var w = canvas.clientWidth, h = canvas.clientHeight;
      if (!w || !h) return;
      renderer.setSize(w, h, false);
      camera.aspect = w / h; camera.updateProjectionMatrix();
    }
    var ro = new ResizeObserver(resize); ro.observe(canvas); resize();

    var last = performance.now();
    function frame(now) {
      if (!running) return;
      var dt = Math.min(.05, (now - last) / 1000); last = now;
      update(dt); animate(dt);
      renderer.render(scene, camera);
      requestAnimationFrame(frame);
    }
    requestAnimationFrame(frame);
    api.destroy = function () {
      running = false; ro.disconnect();
      scene.traverse(function (n) { if (n.geometry) n.geometry.dispose(); if (n.material) { if (n.material.map) n.material.map.dispose(); n.material.dispose(); } });
      renderer.dispose(); renderer.forceContextLoss();   // libera el contexto WebGL
    };
    return api;
  }

  /* ---------- Asistente ---------- */
  function init(options) {
    if (current) current.destroy();
    var o = Object.assign({}, DEFAULTS, options || {});
    var faqs = (Array.isArray(o.faqs) ? o.faqs : []).filter(function (f) { return f && f.q && f.a && f.q !== OTTO_FAQ.q; });
    faqs.push(OTTO_FAQ);
    var reduced = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    var host = document.createElement('div');
    host.setAttribute('data-faqbot', '');
    var shadow = host.attachShadow({ mode: 'open' });
    // Hoja construida en vez de <style>: una CSP con style-src 'self' (sin 'unsafe-inline') bloquea los <style>
    // inline también dentro del Shadow DOM, y el chat quedaría sin estilos. <style> solo si el navegador es viejo.
    if ('adoptedStyleSheets' in Document.prototype && 'replaceSync' in CSSStyleSheet.prototype) {
      var sheet = new CSSStyleSheet();
      sheet.replaceSync(CSS);
      shadow.adoptedStyleSheets = [sheet];
    } else {
      var style = el('style');
      style.textContent = CSS;
      shadow.appendChild(style);
    }

    var wrap = el('div', 'wrap' + (o.position === 'left' ? ' left' : ''));
    wrap.style.setProperty('--ui', o.ui);
    shadow.appendChild(wrap);

    // Globo
    var globo = el('div', 'globo');
    globo.id = 'faqbot-globo';
    globo.hidden = true;
    globo.setAttribute('role', 'dialog');
    globo.setAttribute('aria-label', o.name);
    var cab = el('div', 'cab');
    var ava = el('span', 'ava');
    ava.innerHTML = FACE_ICON;   // ícono fijo, no viene de las opciones
    var names = el('div');
    names.appendChild(el('p', 'nombre', o.name));
    names.appendChild(el('p', 'sub', o.subtitle));
    var cerrar = el('button', 'cerrar', '×');
    cerrar.type = 'button';
    cerrar.setAttribute('aria-label', 'Cerrar ' + o.name);
    cab.appendChild(ava);
    cab.appendChild(names);
    cab.appendChild(cerrar);
    var cuerpo = el('div', 'cuerpo');
    cuerpo.setAttribute('aria-live', 'polite');
    globo.appendChild(cab);
    globo.appendChild(cuerpo);
    wrap.appendChild(globo);

    // Robot: botón "?" hasta que three.js cargue (y se queda así si no hay WebGL)
    var robotBtn = el('button', 'robot fallback', '?');
    robotBtn.type = 'button';
    robotBtn.setAttribute('aria-label', o.name + ': preguntas frecuentes');
    robotBtn.setAttribute('aria-expanded', 'false');
    robotBtn.setAttribute('aria-controls', globo.id);
    wrap.appendChild(robotBtn);
    document.body.appendChild(host);

    var robot = null;
    var destroyed = false;
    var timers = [];
    var started = false;
    var busy = false;

    function later(fn, ms) { timers.push(setTimeout(fn, ms)); }
    function R(action, arg) { if (robot) robot[action](arg); }
    function add(node) {
      cuerpo.appendChild(node);
      cuerpo.scrollTop = cuerpo.scrollHeight;
    }
    function clearOptions() {
      Array.prototype.forEach.call(cuerpo.querySelectorAll('.opciones'), function (n) { n.remove(); });
    }

    function botSays(text, link) {
      var m = el('p', 'msg bot', text);
      var url = link && safeUrl(link.url);
      if (url) {
        var a = el('a', null, link.text || url);
        a.href = url;
        a.target = '_blank';
        a.rel = 'noopener noreferrer';
        m.appendChild(document.createElement('br'));
        m.appendChild(a);
      }
      add(m);
    }

    function optionList(indexes, title, showAllButton) {
      clearOptions();
      var box = el('div', 'opciones');
      if (title) box.appendChild(el('p', 'titulo', title));
      indexes.forEach(function (i) {
        var b = el('button', 'opcion', faqs[i].q);
        b.type = 'button';
        b.addEventListener('click', function () { ask(i); });
        box.appendChild(b);
      });
      var contactUrl = o.contact && safeUrl(o.contact.url);
      if (contactUrl) {
        var c = el('a', 'opcion contacto', o.contact.text || 'Hablar con una persona');
        c.href = contactUrl;
        c.target = '_blank';
        c.rel = 'noopener noreferrer';
        box.appendChild(c);
      }
      if (showAllButton) {
        var all = el('button', 'opcion todas', 'Ver todas las preguntas');
        all.type = 'button';
        all.addEventListener('click', function () { optionList(faqs.map(function (_, i) { return i; }), o.intro, false); });
        box.appendChild(all);
      }
      add(box);
      return box;
    }

    function open(focus) {
      if (destroyed) return;
      globo.hidden = false;
      robotBtn.setAttribute('aria-expanded', 'true');
      R('setQuiet', true);   // con el globo abierto se mueve menos
      if (!started) {
        started = true;
        botSays(o.greeting);
        if (faqs.length) optionList(faqs.map(function (_, i) { return i; }), o.intro, false);
        R('wave');
      }
      if (focus) {
        var first = cuerpo.querySelector('.opcion') || cerrar;
        first.focus();
      }
    }

    function close() {
      globo.hidden = true;
      robotBtn.setAttribute('aria-expanded', 'false');
      R('setQuiet', false);
    }

    function ask(i) {
      var f = faqs[i];
      if (!f || busy || destroyed) return;
      open(false);
      busy = true;
      var hadFocus = globo.contains(shadow.activeElement);   // el botón elegido va a desaparecer
      clearOptions();
      add(el('p', 'msg user', f.q));
      var wait = reduced ? 250 : Math.min(1600, 450 + String(f.a).length * 7);
      R('think', (wait + 350) / 1000 + 0.2);   // piensa mientras "escribe"
      later(function () {
        var dots = el('p', 'msg bot puntos');
        dots.setAttribute('aria-label', 'Escribiendo…');
        for (var k = 0; k < 3; k++) dots.appendChild(el('span'));
        add(dots);
        later(function () {
          dots.remove();
          botSays(f.a, f.link);
          R('idle'); R('happy', 1.4); R('jump');   // contento al responder
          busy = false;
          var next = [];
          for (var k = 1; k < faqs.length && next.length < o.suggest; k++) next.push((i + k) % faqs.length);
          var box = optionList(next, o.more, faqs.length > next.length + 1);
          var firstOption = box.querySelector('.opcion');
          if (hadFocus && firstOption) firstOption.focus({ preventScroll: true });
        }, wait);
      }, reduced ? 100 : 350);
    }

    robotBtn.addEventListener('click', function (e) {
      R('celebrate');
      globo.hidden ? open(e.detail === 0) : close();   // detail 0: lo abrió el teclado, lleva el foco adentro
    });
    cerrar.addEventListener('click', function () { close(); robotBtn.focus(); });
    function onKey(e) {
      if (e.key === 'Escape' && !globo.hidden) { close(); robotBtn.focus(); }
    }
    document.addEventListener('keydown', onKey);

    // La mirada sigue al cursor
    function onMove(e) {
      if (!robot) return;
      var r = robotBtn.getBoundingClientRect();
      robot.lookAt((e.clientX - (r.left + r.width / 2)) / (window.innerWidth * 0.5), (e.clientY - (r.top + r.height * 0.3)) / (window.innerHeight * 0.5));
    }
    window.addEventListener('pointermove', onMove, { passive: true });

    if (hasWebGL()) {
      loadThree(o.threeUrl).then(function (THREE) {
        if (destroyed) return;
        var canvas = el('canvas');
        robotBtn.classList.remove('fallback');
        robotBtn.textContent = '';
        robotBtn.appendChild(canvas);
        try {
          robot = createRobot(canvas, THREE, o);
        } catch (err) {   // WebGL anunciado pero inutilizable: vuelve al botón "?"
          canvas.remove();
          robotBtn.classList.add('fallback');
          robotBtn.textContent = '?';
          throw err;
        }
        robot.jump();   // llegada: salta y saluda
        later(function () { R('wave'); }, 500);
      }).catch(function (err) {
        console.warn('[FaqBot] Sin robot 3D:', err.message);
      });
    } else {
      console.warn('[FaqBot] Sin robot 3D: el navegador no tiene WebGL (aceleración por hardware apagada o GPU bloqueada)');
    }

    if (o.openOnLoad) later(function () { open(false); }, o.openDelay);

    var api = {
      open: function () { open(false); },
      close: close,
      ask: ask,
      destroy: function () {
        if (destroyed) return;
        destroyed = true;
        timers.forEach(clearTimeout);
        document.removeEventListener('keydown', onKey);
        window.removeEventListener('pointermove', onMove);
        if (robot) robot.destroy();
        host.remove();
        if (current === api) current = null;
      },
    };
    current = api;
    return api;
  }

  window.FaqBot = { init: init };
})();
