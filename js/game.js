/* ===================================================================
   WILD RUSH - game logic
   Menus, shop, saving, input, player physics, enemies, camera.
   Tweak numbers in the CONFIG block to change how the game feels.
   =================================================================== */
(function () {
  'use strict';
  var G = window.G, PI = Math.PI, A = G.audio;
  var $ = function (id) { return document.getElementById(id); };
  function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }
  function lerp(a, b, t) { return a + (b - a) * t; }
  function damp(dt, k) { return 1 - Math.exp(-dt * k); }
  function ease(t) { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); }
  function pick(a) { return a[Math.floor(Math.random() * a.length)]; }
  var LANE_X = [-G.LANE, 0, G.LANE];

  /* ---------------- CONFIG: change these to tune the game ---------------- */
  var CONFIG = {
    startSpeed: 17,        // metres per second at the start
    maxSpeed: 41,          // top speed
    speedGain: 0.21,       // how fast it speeds up (per second)
    gravity: 34,
    jumpSpeed: 11.6,
    slideTime: 0.75,
    baseMagnet: 6,         // seconds (upgradeable in the shop)
    scorePerCoin: 5,       // each coin is worth this many score points
    cupEvery: 30,          // a special cupcake appears every N seconds
    cupTime: 10,           // how long a cupcake power lasts (seconds)
    speedBoost: 1.35,      // purple cupcake: run speed multiplier (coins are also x2)
    bikeJump: 1.6          // blue cupcake: motorbike jump is this much higher
  };

  /* ---------------- SAVE DATA (stored in the browser, nothing is uploaded) ---------------- */
  var SAVE_KEY = 'wildrush_save_v1';
  function defSave() {
    return { money: 0, best: 0, char: 0, runs: 0, hats: { none: true }, outfits: { '0:0': true, '1:0': true, '2:0': true },
      equip: [{ hat: 'none', outfit: 0 }, { hat: 'none', outfit: 0 }, { hat: 'none', outfit: 0 }],
      up: { magnet: 0, coin: 0, shield: 0 }, core: 0, missions: [{ k: 'pk', g: 30 }, { k: 'dist', g: 500 }, { k: 'cup', g: 1 }], set: { sfx: true, music: true, quality: null } };
  }
  function merge(d, s) { for (var k in s) { if (s[k] && typeof s[k] === 'object' && !Array.isArray(s[k]) && d[k] && typeof d[k] === 'object') merge(d[k], s[k]); else d[k] = s[k]; } }
  function loadSave() {
    var d = defSave();
    try { var raw = localStorage.getItem(SAVE_KEY); if (raw) merge(d, JSON.parse(raw)); } catch (e) { }
    if (!Array.isArray(d.equip) || d.equip.length < 3) d.equip = defSave().equip;
    d.char = clamp(d.char | 0, 0, 2);
    return d;
  }
  var save = loadSave();
  function writeSave() { try { localStorage.setItem(SAVE_KEY, JSON.stringify(save)); } catch (e) { } }

  /* ---------------- DATA CORE + MISSIONS ---------------- */
  // Packets you collect are uploaded to the Data Core after every run. The core levels up and pays bonus credits.
  var MDEF = {
    pk:   { t: function (n) { return 'Collect ' + n + ' data packets in one run'; }, v: function () { return R.coinPts; }, g: [30, 50, 80, 120, 180, 260], r: function (g) { return g * 2; } },
    dist: { t: function (n) { return 'Run ' + n + ' m in one run'; }, v: function () { return Math.floor(R.dist); }, g: [500, 900, 1400, 2000, 3000], r: function (g) { return Math.round(g / 10); } },
    cup:  { t: function (n) { return 'Grab ' + n + ' cupcake' + (n > 1 ? 's' : '') + ' in one run'; }, v: function () { return R.cups || 0; }, g: [1, 2, 3, 4], r: function (g) { return g * 60; } }
  };
  function coreInfo() { var t = save.core || 0, L = 0, n = 100; while (t >= n) { t -= n; L++; n = 100 + 60 * L; } return { L: L, cur: t, need: n }; }
  function renderCore() {
    var box = $('core-box'); if (!box) return; var c = coreInfo();
    var h = '<div class="core-top"><span>DATA CORE &middot; Level ' + c.L + '</span><span>' + c.cur + ' / ' + c.need + '</span></div><div class="core-bar"><i style="width:' + Math.round(c.cur / c.need * 100) + '%"></i></div>';
    save.missions.forEach(function (m) { var d = MDEF[m.k]; h += '<div class="mis">&#9654; ' + d.t(m.g) + ' <b>+' + d.r(m.g) + '</b></div>'; });
    box.innerHTML = h;
  }
  function coreReport() {
    var lines = [], before = coreInfo().L;
    save.core = (save.core || 0) + R.coinPts;
    lines.push('<b>+' + R.coinPts + '</b> data packets uploaded to the Data Core');
    var after = coreInfo().L;
    if (after > before) { var bonus = 100 * after; save.money += bonus; lines.push('CORE LEVEL ' + after + '! Bonus <b>+' + bonus + '</b> credits'); }
    save.missions.forEach(function (m, i) {
      var d = MDEF[m.k];
      if (d.v() >= m.g) {
        var rw = d.r(m.g); save.money += rw; lines.push('Mission complete: ' + d.t(m.g) + ' <b>+' + rw + '</b>');
        var nx = d.g.filter(function (x) { return x > m.g; })[0] || Math.round(m.g * 1.25); save.missions[i] = { k: m.k, g: nx };
      }
    });
    return lines.join('<br>');
  }

  /* ---------------- RENDERER / SCENE ---------------- */
  var canvas = $('game'), renderer;
  try { renderer = new THREE.WebGLRenderer({ canvas: canvas, antialias: true, powerPreference: 'high-performance' }); }
  catch (e) { $('nogl').classList.add('show'); $('scr-loading').classList.remove('active'); return; }
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  var scene = new THREE.Scene(); scene.fog = new THREE.Fog(0x57b4ff, 60, 340);
  var camera = new THREE.PerspectiveCamera(60, 1, 0.3, 700);
  var hemi = new THREE.HemisphereLight(0xffffff, 0x7bbf6a, 1.5); scene.add(hemi);
  var rimC = new THREE.DirectionalLight(0x35e0ff, 2.6); rimC.position.set(-12, 6, -14); scene.add(rimC);   // neon rim lights: cyan and pink
  var rimP = new THREE.DirectionalLight(0xff4fd0, 2.3); rimP.position.set(12, 5, -14); scene.add(rimP);
  var sun = new THREE.DirectionalLight(0xfff6d6, 2.5); sun.position.set(10, 25, 10); sun.castShadow = true;
  sun.shadow.mapSize.set(1024, 1024);
  var sc = sun.shadow.camera; sc.left = -14; sc.right = 14; sc.top = 16; sc.bottom = -16; sc.near = 1; sc.far = 70;
  sun.shadow.bias = -0.0006; sun.shadow.normalBias = 0.03;
  scene.add(sun); scene.add(sun.target);
  var world = new G.World(scene, camera, { hemi: hemi, sun: sun }); world.cupEvery = CONFIG.cupEvery;

  var isTouch = window.matchMedia && matchMedia('(pointer:coarse)').matches;
  if (save.set.quality === null) save.set.quality = isTouch ? 'low' : 'high';
  function applyQuality() {
    var hi = save.set.quality === 'high', dpr = window.devicePixelRatio || 1;
    renderer.setPixelRatio(hi ? Math.min(dpr, 2) : Math.min(dpr, 1.25));
    renderer.shadowMap.enabled = hi; sun.castShadow = hi; world.setQuality(hi);
    resize();
    scene.traverse(function (o) { if (o.material) (Array.isArray(o.material) ? o.material : [o.material]).forEach(function (m) { m.needsUpdate = true; }); });
  }
  function resize() {
    var w = window.innerWidth, h = window.innerHeight;
    renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix();
  }
  window.addEventListener('resize', resize);

  /* ---------------- STAGE: the characters shown in menus ---------------- */
  var stage = new THREE.Group(); scene.add(stage);
  var models = [], podiums = [], sel = save.char;
  function buildModel(i) {
    if (models[i]) { stage.remove(models[i].root); G.disposeTree(models[i].root); }
    var eq = save.equip[i], m = G.buildCharacter(i, eq.outfit, eq.hat);
    m.root.userData.index = i; m.T = { x: 0, y: 0, z: 0, s: 1, ry: 0, vis: false, state: 'idle' };
    if (models[i]) { m.root.position.copy(models[i].root.position); m.root.scale.copy(models[i].root.scale); m.root.rotation.y = models[i].root.rotation.y; m.root.visible = models[i].root.visible; }
    stage.add(m.root); models[i] = m; return m;
  }
  for (var ci = 0; ci < 3; ci++) {
    buildModel(ci);
    var pod = new THREE.Group();
    pod.add(G.mk(new THREE.CylinderGeometry(0.85, 0.95, 0.22, 24), parseInt(G.CHARS[ci].color.slice(1), 16), { outline: 0.05 }));
    var pr = new THREE.Mesh(new THREE.TorusGeometry(0.8, 0.045, 6, 28), G.basic(0xffffff)); pr.rotation.x = PI / 2; pr.position.y = 0.12; pod.add(pr);
    pod.position.y = -0.11; pod.visible = false; stage.add(pod); podiums.push(pod);
  }

  /* ---------------- STATE ---------------- */
  var mode = 'loading', prevMode = 'menu', time = 0, ambZ = 0, ambSpeed = 0;
  var R = null, P = null, EN = null, IN = null;     // run, player, enemies, intro
  var OP = { t: -0.35, done: false }, ease = function (x) { x = Math.max(0, Math.min(1, x)); return x * x * (3 - 2 * x); };
  var shake = 0, snapCam = true, camX = 0, lastTheme = 0, lastBump = 0;
  var camPos = new THREE.Vector3(4, 1.75, 2.7), camLook = new THREE.Vector3(0, 1, 0), camFov = 50, offX = 0, offY = 0;
  var warnMesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ color: 0xff2a4a, transparent: true, opacity: 0.4, depthWrite: false }));
  warnMesh.rotation.x = -PI / 2; warnMesh.visible = false; scene.add(warnMesh);

  /* ---------------- UI helpers ---------------- */
  function show(ids) { var els = document.querySelectorAll('.screen'); for (var i = 0; i < els.length; i++) els[i].classList.toggle('active', ids.indexOf(els[i].id) >= 0); }
  var toastT = 0;
  function toast(txt, ms) { var t = $('toast'); t.textContent = txt; t.classList.add('show'); clearTimeout(toastT); toastT = setTimeout(function () { t.classList.remove('show'); }, ms || 1400); }
  function banner(txt) { var b = $('banner'); b.textContent = txt; b.classList.remove('show'); void b.offsetWidth; b.classList.add('show'); }
  function withFade(fn) { var f = $('fade'); f.classList.add('on'); setTimeout(function () { fn(); setTimeout(function () { f.classList.remove('on'); }, 60); }, 240); }
  function vibrate(p) { try { if (navigator.vibrate) navigator.vibrate(p); } catch (e) { } }
  function refreshMoney() {
    $('menu-money').textContent = save.money; $('menu-best').textContent = save.best;
    renderCore();
    var els = document.querySelectorAll('.money-val'); for (var i = 0; i < els.length; i++) els[i].textContent = save.money;
  }
  function click() { A.unlock(); A.sfx.click(); }

  /* =====================================================================
     SHOWCASE (menu / select / shop) – camera + character placement
     ===================================================================== */
  var SEL_SPACING = 2.4;
  function layoutModels(dt, snap) {
    var asp = camera.aspect, i, m, T, k = snap ? 1 : damp(dt, 7);
    SEL_SPACING = asp > 1.3 ? 2.5 : asp > 0.8 ? 2.0 : 1.35;
    for (i = 0; i < 3; i++) {
      m = models[i]; T = m.T;
      if (mode === 'opening') {
        T.vis = OP.t > 3.1 + i * 0.28; T.x = (i - 1) * SEL_SPACING; T.z = 0; T.s = 1.0; T.ry = (1 - i) * 0.3 + Math.sin(time * 1.4 + i) * 0.12; T.state = 'wave';
      } else if (mode === 'select') {
        var s = i === sel; T.vis = true; T.x = (i - 1) * SEL_SPACING; T.z = s ? 0.7 : 0; T.s = s ? 1.12 : 0.88;
        T.ry = s ? Math.sin(time * 1.3) * 0.25 : (1 - i) * 0.35; T.state = s ? 'wave' : 'idle';
      } else {
        T.vis = i === sel; T.x = 0; T.z = 0; T.s = mode === 'menu' ? 1.15 : 1.35;
        T.ry = mode === 'menu' ? PI - 0.5 : 0.5 + Math.sin(time * 0.7) * 0.4; T.state = mode === 'menu' ? 'run' : 'wave';
      }
      if (T.vis && !m.root.visible) { m.root.position.set(T.x, 0, T.z); m.root.scale.setScalar(mode === 'opening' ? 0.1 : T.s); m.root.rotation.y = T.ry; }
      m.root.visible = T.vis;
      podiums[i].visible = T.vis && mode === 'select';
      if (!T.vis) continue;
      m.root.position.x += (T.x - m.root.position.x) * k; m.root.position.z += (T.z - m.root.position.z) * k;
      m.root.scale.setScalar(m.root.scale.x + (T.s - m.root.scale.x) * k);
      m.root.rotation.y += (T.ry - m.root.rotation.y) * k;
      podiums[i].position.x = m.root.position.x; podiums[i].position.z = m.root.position.z;
      podiums[i].scale.setScalar(m.root.scale.x);
      if (dt > 0) m.update(dt, T.state, 12.5);
    }
  }
  function showcaseCamera(dt) {
    var asp = camera.aspect, wide = asp > 1.05, pos = new THREE.Vector3(), look = new THREE.Vector3(), fov = 50, ox = 0, oy = 0;
    if (mode === 'opening') {
      var f2 = Math.max(6.8, (2.5 + 1.1) / (Math.tan(52 * PI / 360) * asp)), p1 = ease(OP.t / 3.4), p2 = ease((OP.t - 3.0) / 3.4), L = function (a, b, k) { return a + (b - a) * k; };
      var cx = [0, 34, 30, 0, 12, -140, 62], cy = [0, 4.5, 16, 0, 9, -100, 60], cz = [0, 1.9, f2, 0, 0.95, 0, 52];
      pos.set(L(L(cx[0], cy[0], p1), cz[0], p2), L(L(cx[1], cy[1], p1), cz[1], p2), L(L(cx[2], cy[2], p1), cz[2], p2));
      look.set(0, L(L(cx[4], cy[4], p1), cz[4], p2), L(L(cx[5], cy[5], p1), cz[5], p2));
      fov = L(L(cx[6], cy[6], p1), cz[6], p2); oy = 0.2 * p2; ox = 0; snapCam = true;
    } else if (mode === 'menu') { pos.set(3.5, 1.5, -5.0); look.set(0, 0.95, 0); fov = 50; ox = wide ? 0.17 : 0; oy = wide ? 0 : 0.14; }
    else if (mode === 'select') {
      fov = 52; var dd = Math.max(6.8, (SEL_SPACING + 1.1) / (Math.tan(fov * PI / 360) * asp));
      pos.set(0, 1.9, dd); look.set(0, 0.95, 0); oy = wide ? 0.2 : 0.2;
    } else { pos.set(2.6, 1.6, 3.8); look.set(0, 1.0, 0); fov = 48; ox = wide ? -0.2 : 0; oy = wide ? 0 : 0.2; }
    pos.z += ambZ; look.z += ambZ;
    if (snapCam) { camPos.copy(pos); camLook.copy(look); camFov = fov; offX = ox; offY = oy; snapCam = false; }
    else { var k = damp(dt, 4); camPos.lerp(pos, k); camLook.lerp(look, k); camFov += (fov - camFov) * k; offX += (ox - offX) * k; offY += (oy - offY) * k; }
  }
  function updateOpening() {
    var cap = $('open-cap'), sub = $('open-sub'), a = OP.t < 3.1 ? 'WELCOME TO THE INTERNET' : 'MEET YOUR RUNNERS', b = OP.t < 3.1 ? 'A world made of light, speed and data' : 'Rocco  \u00b7  Zara  \u00b7  Mimi';
    if (cap.textContent !== a) { cap.textContent = a; sub.textContent = b; cap.classList.remove('show'); sub.classList.remove('show'); void cap.offsetWidth; }
    if (OP.t > 0.5) cap.classList.add('show'); if (OP.t > 1.1) sub.classList.add('show');
    if (OP.t > 6.6 && !OP.done) endOpening();
  }
  function endOpening() { if (OP.done) return; OP.done = true; withFade(function () { mode = 'menu'; show(['scr-menu']); snapCam = true; refreshMoney(); }); }
  function updateShowcase(dt) {
    if (mode === 'opening') { OP.t += dt; updateOpening(); }
    ambSpeed += ((mode === 'menu' ? 7 : mode === 'opening' ? (OP.t < 3.4 ? 16 : 0) : 0) - ambSpeed) * damp(dt, 2.5); ambZ -= ambSpeed * dt;
    stage.position.set(0, 0, ambZ);
    world.update(dt, ambZ, 0, ambSpeed, false, 0);
    layoutModels(dt, false); showcaseCamera(dt);
    applyCamera(0);
    sun.position.set(12, 28, ambZ + 10); sun.target.position.set(0, 0, ambZ - 4);
  }
  function applyCamera(sh) {
    camera.position.copy(camPos);
    if (sh > 0) camera.position.add(new THREE.Vector3((Math.random() - 0.5) * sh, (Math.random() - 0.5) * sh, (Math.random() - 0.5) * sh));
    camera.lookAt(camLook); camera.fov = camFov;
    var w = window.innerWidth, h = window.innerHeight;
    if (Math.abs(offX) > 0.001 || Math.abs(offY) > 0.001) camera.setViewOffset(w, h, -offX * w, offY * h, w, h); else camera.clearViewOffset();
    camera.updateProjectionMatrix();
  }

  /* =====================================================================
     RUN SETUP
     ===================================================================== */
  function runCam(outPos, outLook) {
    outPos.set(camX, 4.3 + P.y * 0.3, P.z + 7.6); outLook.set(camX, 1.3, P.z - 10);
  }
  function runFov() { return (camera.aspect < 1 ? 72 : 62) + ((R ? R.speed : 17) - 17) * 0.16; }

  function initRun() {
    var def = G.CHARS[save.char], eq = save.equip[save.char], m = models[save.char], wp = new THREE.Vector3();
    m.root.getWorldPosition(wp);
    P = { def: def, char: G.buildCharacter(save.char, eq.outfit, eq.hat), lane: 1, prevLane: 1, x: 0, tx: 0, y: 0, vy: 0, z: ambZ, onGround: true, sliding: false, slideT: 0,
      shield: save.up.shield > 0, godT: 0, speedT: 0, bikeT: 0, bike: null, magnetT: 0, magnetMax: CONFIG.baseMagnet + 2.5 * save.up.magnet, invuln: 0, stumbleT: 0, jumpBuf: 0, slideBuf: false,
      coinMul: (1 + 0.2 * save.up.coin) * (def.coin || 1), jumpMul: def.jump || 1, laneMul: def.lane || 1 };
    scene.add(P.char.root);
    P.bubble = new THREE.Mesh(new THREE.SphereGeometry(1.15, 20, 14), new THREE.MeshBasicMaterial({ color: 0x35c2ff, transparent: true, opacity: 0.28, depthWrite: false }));
    P.bubble.position.y = 0.95; P.char.root.add(P.bubble); P.bubble.visible = P.shield;
    R = { t: 0, dist: 0, startZ: ambZ, coinPts: 0, money: 0, score: 0, speed: ambSpeed, diff: 0, cause: '', bumpT: 0, slowT: 0, combo: 0, comboT: 0, dieT: 0, cams: 0, cupN: 0, cups: 0 };
    var types = G.ENEMY_TYPES.slice().sort(function () { return Math.random() - 0.5; });
    EN = { list: [G.buildEnemy(types[0]), G.buildEnemy(types[1])], x: [0, 0], gap: 18, gapT: 5, state: 'chase', stateT: 0, timer: 9, lead: 0, lockX: 0, second: false };
    EN.list.forEach(function (e) { scene.add(e.root); e.root.rotation.y = PI; });
    EN.list[1].root.visible = false;
    camX = 0;
    IN = { t: 0, speed0: ambSpeed, p0: wp.clone(), s0: m.root.scale.x, ry0: stage.rotation.y + m.root.rotation.y, cam0: camPos.clone().sub(new THREE.Vector3(0, 0, ambZ)), look0: camLook.clone().sub(new THREE.Vector3(0, 0, ambZ)), fov0: camFov, ox0: offX, oy0: offY, go: false };
    world.reset(P.z, false);
    stage.visible = false; podiums.forEach(function (p) { p.visible = false; });
    lastTheme = world.themeIdx; shake = 0; lastBump = 0;
    P.char.root.position.copy(wp); P.char.root.scale.setScalar(IN.s0); P.char.root.rotation.y = IN.ry0;
  }
  function cleanupRun() {
    if (P) { if (P.bike) { scene.remove(P.bike); G.disposeTree(P.bike); } scene.remove(P.char.root); G.disposeTree(P.char.root); P = null; }
    if (EN) { EN.list.forEach(function (e) { scene.remove(e.root); G.disposeTree(e.root); }); EN = null; }
    warnMesh.visible = false; $('warn').classList.remove('show');
    ['pw-magnet', 'pw-shield', 'pw-god', 'pw-fast', 'pw-bike'].forEach(function (id) { $(id).classList.remove('on'); });
    stage.visible = true; world.clear();
  }
  function resetToShowcase(m) {
    cleanupRun(); ambSpeed = 0; mode = m; world.reset(ambZ, true); stage.position.set(0, 0, ambZ);
    models.forEach(function (mm) { mm.root.visible = false; });
    layoutModels(0, true); snapCam = true;
  }

  function startPlay() {
    A.unlock(); initRun(); mode = 'intro'; show(['hud']);
    $('hud-score').textContent = '0'; $('hud-money').textContent = '0'; $('hud-dist').textContent = '0';
    banner('READY?'); A.sfx.tick(); A.duck(false);
  }

  /* =====================================================================
     INPUT
     ===================================================================== */
  function action(a) {
    if (mode !== 'play') return;
    var S = A.sfx;
    if (a === 'left' || a === 'right') {
      var nl = P.lane + (a === 'left' ? -1 : 1);
      if (nl < 0 || nl > 2) { S.bump(); camX += (a === 'left' ? -0.35 : 0.35); return; }
      P.prevLane = P.lane; P.lane = nl; P.tx = LANE_X[nl]; S.swoosh();
    } else if (a === 'jump') jump(); else if (a === 'slide') slide();
  }
  function jump() {
    if (P.onGround) {
      P.vy = CONFIG.jumpSpeed * P.jumpMul; P.onGround = false; P.sliding = false; A.sfx.jump();
      world.burst(P.x, 0.1, P.z + 0.3, 0xffffff, 5, 2.5, 0.1);
    } else P.jumpBuf = 0.14;
  }
  function slide() {
    if (P.onGround) { if (!P.sliding) A.sfx.slide(); P.sliding = true; P.slideT = CONFIG.slideTime; }
    else { P.vy = Math.min(P.vy, -24); P.slideBuf = true; }
  }
  document.addEventListener('keydown', function (e) {
    A.unlock();
    var c = e.code, used = true;
    if (c === 'ArrowLeft' || c === 'KeyA') action('left');
    else if (c === 'ArrowRight' || c === 'KeyD') action('right');
    else if (c === 'ArrowUp' || c === 'KeyW' || c === 'Space') action('jump');
    else if (c === 'ArrowDown' || c === 'KeyS') action('slide');
    else if (c === 'Escape' || c === 'KeyP') { if (mode === 'play') pauseGame(); else if (mode === 'pause') resumeGame(); }
    else if (c === 'Enter') { if (mode === 'opening') endOpening(); else if (mode === 'menu') { click(); startPlay(); } else if (mode === 'select') { click(); startPlay(); } else if (mode === 'over') $('btn-again').click(); else used = false; }
    else used = false;
    if (used && e.preventDefault) e.preventDefault();
  });
  var touch = null, ray = new THREE.Raycaster(), mouse = new THREE.Vector2();
  canvas.addEventListener('pointerdown', function (e) {
    A.unlock(); touch = { x: e.clientX, y: e.clientY };
    try { canvas.setPointerCapture(e.pointerId); } catch (er) { }
    if (mode === 'select') pickModel(e);
  });
  canvas.addEventListener('pointermove', function (e) {
    if (!touch || mode !== 'play') return;
    var dx = e.clientX - touch.x, dy = e.clientY - touch.y, th = Math.max(22, Math.min(window.innerWidth, window.innerHeight) * 0.04);
    if (Math.abs(dx) > th || Math.abs(dy) > th) {
      if (Math.abs(dx) > Math.abs(dy)) action(dx > 0 ? 'right' : 'left'); else action(dy < 0 ? 'jump' : 'slide');
      touch.x = e.clientX; touch.y = e.clientY;     // allows several swipes in one drag
    }
  });
  function endTouch() { touch = null; }
  canvas.addEventListener('pointerup', endTouch); canvas.addEventListener('pointercancel', endTouch);
  canvas.addEventListener('contextmenu', function (e) { e.preventDefault(); });
  function pickModel(e) {
    var r = canvas.getBoundingClientRect();
    mouse.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
    ray.setFromCamera(mouse, camera);
    var hits = ray.intersectObjects(models.map(function (m) { return m.root; }), true);
    if (hits.length) { var o = hits[0].object; while (o && o.userData.index === undefined) o = o.parent; if (o) setChar(o.userData.index); }
  }
  function pauseGame() { if (mode !== 'play') return; prevMode = mode; mode = 'pause'; show(['hud', 'scr-pause']); A.duck(true); }
  function resumeGame() { if (mode !== 'pause') return; mode = prevMode; show(['hud']); A.duck(false); }
  document.addEventListener('visibilitychange', function () { if (document.hidden) pauseGame(); });
  window.addEventListener('pagehide', writeSave);

  /* =====================================================================
     RUNNING
     ===================================================================== */
  function updateEnemyPositions(dt) {
    var i, e, tx;
    EN.gap += (EN.gapT - EN.gap) * damp(dt, EN.state === 'lunge' ? 22 : 4);
    for (i = 0; i < 2; i++) {
      e = EN.list[i]; if (!e.root.visible) continue;
      if (i === EN.lead && EN.state === 'telegraph') tx = EN.lockX;
      else tx = i === 0 ? P.x : clamp(P.x + Math.sin(time * 1.3) * 1.3, -G.LANE, G.LANE);
      var lungeNow = (i === EN.lead && EN.state === 'telegraph');
      EN.x[i] += (tx - EN.x[i]) * damp(dt, lungeNow ? 12 : (i === 0 ? 4.5 : 2.5));
      var gap = (i === EN.lead && (EN.state === 'lunge' || EN.state === 'recover' || EN.state === 'telegraph')) ? EN.gap : EN.gap + (i ? 2.7 : 0);
      if (i !== EN.lead) gap = EN.gap + (i ? 2.7 : 0) + (EN.state === 'lunge' ? 0 : 0);
      e.root.position.set(EN.x[i], 0, P.z + gap);
      var st = mode === 'dying' ? 'catch' : (i === EN.lead ? (EN.state === 'telegraph' ? 'telegraph' : EN.state === 'lunge' ? 'lunge' : 'run') : 'run');
      e.update(dt, st, 9 + (R ? R.speed : 17) * 0.22);
    }
  }
  function updateEnemies(dt) {
    var d = R.diff, base = lerp(5.4, 4.4, d) + (R.t < 4 ? (4 - R.t) / 4 * 12 : 0);
    if (R.bumpT > 0) base = 2.7;
    if (!EN.second && d > 0.3) { EN.second = true; EN.list[1].root.visible = true; EN.x[1] = P.x; toast('Another monster joins the chase!', 1800); A.sfx.roar(); }
    if (EN.state === 'chase') {
      EN.gapT = base; EN.timer -= dt;
      if (false && EN.timer <= 0) {
        EN.lead = EN.second && Math.random() < 0.5 ? 1 : 0;
        EN.lockX = LANE_X[Math.round(clamp(P.x / G.LANE + 1, 0, 2))];
        EN.state = 'telegraph'; EN.stateT = lerp(1.7, 1.2, d); A.sfx.roar(); vibrate(40);
      }
    } else if (EN.state === 'telegraph') {
      EN.gapT = base; EN.stateT -= dt;
      if (EN.stateT <= 0) { EN.state = 'lunge'; EN.stateT = 0.32; EN.gapT = 1.0; A.sfx.lunge(); }
    } else if (EN.state === 'lunge') {
      EN.stateT -= dt; EN.gapT = 1.0;
      if (EN.gap < 1.6 && P.invuln <= 0 && P.y < 1.15 && Math.abs(P.x - EN.x[EN.lead]) < 1.05) { caught(); }
      else if (EN.stateT <= 0) { EN.state = 'recover'; EN.stateT = 0.9; if (mode === 'play') { toast('Dodged!', 900); R.coinPts += 10; } }
    } else if (EN.state === 'recover') {
      EN.gapT = base; EN.stateT -= dt;
      if (EN.stateT <= 0) { EN.state = 'chase'; EN.timer = lerp(11, 5.5, d) + Math.random() * 3; }
    }
    var show = EN.state === 'telegraph';
    $('warn').classList.toggle('show', show);
    warnMesh.visible = show;
    if (show) {
      warnMesh.scale.set(2.1, EN.gap + 4, 1); warnMesh.position.set(EN.lockX, 0.08, P.z + (EN.gap + 4) / 2 - 1);
      warnMesh.material.opacity = 0.25 + 0.25 * Math.abs(Math.sin(time * 14));
    }
  }
  function caught() {
    if (P.godT > 0) { EN.state = 'recover'; EN.stateT = 1.0; world.burst(P.x, 1, P.z, 0xff5fb5, 16, 6); return; }
    if (P.shield) {
      P.shield = false; P.bubble.visible = false; P.invuln = 1.6; A.sfx.shieldPop(); shake = 0.4; toast('Shield blocked the monster!', 1400);
      world.burst(P.x, 1, P.z, 0x35c2ff, 16, 6); EN.state = 'recover'; EN.stateT = 1.0; return;
    }
    die('caught');
  }
  function onHit(h) {
    var ob = h.ob;
    if (P.godT > 0) { world.removeObstacle(ob); world.burst(P.x, 1, P.z - 0.5, 0xff5fb5, 14, 6); A.sfx.bump(); return; }
    if (P.invuln > 0) return;
    if (P.shield) {
      P.shield = false; P.bubble.visible = false; P.invuln = 1.4; world.removeObstacle(ob);
      world.burst(P.x, 1, P.z - 0.5, 0x35c2ff, 18, 6); A.sfx.shieldPop(); shake = 0.35; toast('Shield saved you!', 1300); vibrate(60); return;
    }
    if (h.side && R.bumpT <= 0) {            // you scraped the side of something: a bump, not game over
      R.bumpT = 6; R.slowT = 0.8; P.invuln = 0.5; P.lane = P.prevLane; P.tx = LANE_X[P.lane]; P.stumbleT = 0.55; shake = 0.5;
      A.sfx.bump(); vibrate(60); toast('Careful! Monsters are close!', 1500); world.burst(P.x, 0.6, P.z, 0xffffff, 8, 4);
      return;
    }
    die(h.side ? 'bump' : 'crash');
  }
  function die(cause) {
    if (mode !== 'play') return;
    mode = 'dying'; R.cause = cause; R.dieT = 0; shake = 0.8; P.sliding = false;
    A.sfx.crash(); vibrate([80, 40, 120]); A.duck(true);
    world.burst(P.x, 1, P.z, 0xffffff, 16, 7); world.burst(P.x, 1, P.z, 0xffc928, 12, 6);
    EN.state = 'chase'; EN.gapT = 1.7; $('warn').classList.remove('show'); warnMesh.visible = false;
    if (!EN.list[1].root.visible) EN.list[1].root.visible = false;
  }
  function buildBike() {
    var g = new THREE.Group(), M = function (c, e) { return G.mat(c, e ? { emissive: e } : undefined); };
    function mk(geo, mat, x, y, z, sx, sy, sz) { var m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); if (sx) m.scale.set(sx, sy, sz); g.add(m); return m; }
    var wheels = [];
    [-0.8, 0.8].forEach(function (z) {
      var w = new THREE.Group(); w.position.set(0, 0.4, z); g.add(w); wheels.push(w);
      var tire = new THREE.Mesh(new THREE.TorusGeometry(0.34, 0.12, 8, 18), M(0x1a1a2e)); tire.rotation.y = PI / 2; w.add(tire);
      var hub = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.16, 0.16, 10), M(0x9ff6ff, 0x1a6a7a)); hub.rotation.z = PI / 2; w.add(hub);
      var sp = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.6, 0.05), M(0xffffff)); w.add(sp);
    });
    mk(new THREE.BoxGeometry(0.34, 0.3, 1.5), M(0x2f7bff, 0x0e2f7a), 0, 0.62, 0);
    mk(new THREE.SphereGeometry(0.32, 12, 8), M(0x3fa9ff, 0x0e3f7a), 0, 0.88, -0.2, 1, 0.8, 1.5);
    mk(new THREE.BoxGeometry(0.36, 0.1, 0.55), M(0x222233), 0, 0.84, 0.35);
    mk(new THREE.CylinderGeometry(0.04, 0.04, 0.8, 6), M(0xcfd8dc), 0, 0.9, -0.62).rotation.z = PI / 2;
    mk(new THREE.BoxGeometry(0.1, 0.5, 0.1), M(0xcfd8dc), 0, 0.62, -0.7).rotation.x = -0.3;
    mk(new THREE.SphereGeometry(0.13, 10, 8), new THREE.MeshBasicMaterial({ color: 0xfff6a0 }), 0, 0.98, -0.78);
    mk(new THREE.BoxGeometry(0.34, 0.08, 1.6), new THREE.MeshBasicMaterial({ color: 0x35e0ff }), 0, 0.14, 0);
    mk(new THREE.CylinderGeometry(0.06, 0.06, 0.5, 8), M(0x9aa5b1), 0.22, 0.45, 0.85).rotation.x = PI / 2;
    g.userData.wheels = wheels; return g;
  }
  function startBike() {
    P.bikeT = CONFIG.cupTime; P.jumpMul = (P.def.jump || 1) * CONFIG.bikeJump;
    if (!P.bike) { P.bike = buildBike(); scene.add(P.bike); }
  }
  function stopBike() {
    P.bikeT = 0; P.jumpMul = P.def.jump || 1;
    if (P.bike) { world.burst(P.x, 0.5, P.z, 0x3fa9ff, 14, 5); scene.remove(P.bike); G.disposeTree(P.bike); P.bike = null; }
  }
  function onPick(it) {
    var S = A.sfx;
    if (it.type.indexOf('cup_') === 0) R.cups = (R.cups || 0) + 1;
    if (it.type === 'coin' || it.type === 'cash') {
      R.coinPts += it.value; R.money += it.value * P.coinMul * (P.speedT > 0 ? 2 : 1); R.comboT = 0.7;
      if (it.type === 'cash') { S.cash(); world.burst(it.x, it.y, it.z, 0xff4fd0, 12, 5, 0.14); } else { S.coin(R.combo); R.combo++; world.burst(it.x, it.y, it.z, 0x35e0ff, 5, 3); }
      var p = $('hud-money-pill'); if (time - lastBump > 0.12) { lastBump = time; p.classList.remove('bump'); void p.offsetWidth; p.classList.add('bump'); }
    } else if (it.type === 'magnet') { P.magnetT = P.magnetMax; S.power(); toast('Coin Magnet!', 1200); world.burst(it.x, it.y, it.z, 0xff4d4d, 14, 5); }
    else if (it.type === 'cup_pink') { P.godT = CONFIG.cupTime; S.power(); toast('Pink cupcake: INVINCIBLE for ' + CONFIG.cupTime + 's!', 1800); world.burst(it.x, it.y, it.z, 0xff5fb5, 22, 6); }
    else if (it.type === 'cup_purple') { P.speedT = CONFIG.cupTime; S.power(); toast('Purple cupcake: SPEED + double coins!', 1800); world.burst(it.x, it.y, it.z, 0xa45bff, 22, 6); }
    else if (it.type === 'cup_blue') { startBike(); S.power(); toast('Blue cupcake: MOTORBIKE! Jump high!', 1800); world.burst(it.x, it.y, it.z, 0x3fa9ff, 22, 6); }
    else { P.shield = true; P.bubble.visible = true; S.power(); toast('Shield!', 1200); world.burst(it.x, it.y, it.z, 0x35c2ff, 14, 5); }
  }

  function movePlayer(dt) {
    var wasAir = !P.onGround;
    P.x += (P.tx - P.x) * damp(dt, 17 * P.laneMul);
    if (!P.onGround) {
      P.vy -= CONFIG.gravity * dt; P.y += P.vy * dt;
      if (P.y <= 0) {
        P.y = 0; P.vy = 0; P.onGround = true; A.sfx.land(); world.burst(P.x, 0.1, P.z, 0xffffff, 4, 2.2, 0.1);
        if (P.slideBuf) { P.slideBuf = false; P.sliding = true; P.slideT = CONFIG.slideTime; A.sfx.slide(); }
        else if (P.jumpBuf > 0) { P.jumpBuf = 0; jump(); }
      }
    }
    P.jumpBuf = Math.max(0, P.jumpBuf - dt);
    if (P.sliding) { P.slideT -= dt; if (P.slideT <= 0) P.sliding = false; }
    if (P.invuln > 0) P.invuln -= dt;
    if (P.stumbleT > 0) P.stumbleT -= dt;
    var st = P.stumbleT > 0 ? 'stumble' : !P.onGround ? 'jump' : P.sliding ? 'slide' : 'run';
    var ride = P.bike ? 0.42 : 0;
    P.char.root.position.set(P.x, P.y + ride, P.z);
    P.char.root.rotation.set(0, PI + (P.tx - P.x) * 0.14, (P.x - P.tx) * 0.07);
    if (P.bike) { P.bike.position.set(P.x, P.y, P.z); P.bike.rotation.set(!P.onGround ? -P.vy * 0.015 : 0, (P.tx - P.x) * 0.14, (P.x - P.tx) * 0.1); P.bike.userData.wheels.forEach(function (w) { w.rotation.x -= dt * R.speed * 2.6; }); if (P.onGround && Math.random() < 0.5) world.burst(P.x + 0.2, 0.3, P.z + 1.0, 0x9ff6ff, 1, 2, 0.08); }
    P.char.root.scale.setScalar(1);
    P.char.update(dt, mode === 'dying' ? 'fall' : (P.bike && st === 'run') ? 'idle' : st, 9 + R.speed * 0.22);
    var gl = P.godT > 0; if (gl || P.shield) { P.bubble.visible = true; P.bubble.material.color.setHex(gl ? 0xff5fb5 : 0x35c2ff); } else P.bubble.visible = false;
    if (P.bubble.visible) { P.bubble.scale.setScalar(1 + Math.sin(time * 6) * 0.03); P.bubble.material.opacity = (P.invuln > 0 || (gl && P.godT < 2 && Math.sin(time * 24) > 0)) ? 0.1 : (gl ? 0.34 : 0.28); }
    P.char.root.visible = !(P.invuln > 0 && !P.shield && !gl && mode === 'play' && Math.sin(time * 40) > 0.4);
  }

  function updatePlay(dt) {
    R.t += dt; R.diff = clamp(R.dist / 3600, 0, 1);
    var target = Math.min(CONFIG.maxSpeed, CONFIG.startSpeed + R.t * CONFIG.speedGain);
    if (R.slowT > 0) { R.slowT -= dt; target *= 0.7; }
    if (P.speedT > 0) target *= CONFIG.speedBoost;
    R.speed += (target - R.speed) * damp(dt, 3);
    P.z -= R.speed * dt; R.dist = R.startZ - P.z;
    if (R.bumpT > 0) R.bumpT -= dt;
    if (R.comboT > 0) { R.comboT -= dt; if (R.comboT <= 0) R.combo = 0; }
    movePlayer(dt);
    world.update(dt, P.z, R.dist, R.speed, true, R.diff);
    var h = P.sliding ? 0.55 : 1.5;
    var hit = world.checkHit(P.x, P.y, h, P.z); if (hit) onHit(hit);
    if (mode !== 'play') return;
    if (P.magnetT > 0) P.magnetT -= dt;
    if (P.godT > 0) P.godT -= dt;
    if (P.speedT > 0) { P.speedT -= dt; if (Math.random() < 0.6) world.burst(P.x, 0.9, P.z + 0.8, 0xa45bff, 1, 3, 0.1); }
    if (P.bikeT > 0) { P.bikeT -= dt; if (P.bikeT <= 0) stopBike(); }
    if (world.cupN !== R.cupN) { R.cupN = world.cupN; toast('A cupcake is ahead!', 1500); }
    world.collect(P.x, P.y, h, P.z, P.magnetT > 0, dt, onPick);
    updateEnemies(dt); if (mode !== 'play') return;
    updateEnemyPositions(dt);
    if (world.themeIdx !== lastTheme) { lastTheme = world.themeIdx; toast(G.THEMES[lastTheme].name + '!', 2000); }
    R.score = Math.floor(R.dist + R.coinPts * CONFIG.scorePerCoin);
    followCamera(dt); updateHud();
  }
  function followCamera(dt) {
    camX += (P.x * 0.62 - camX) * damp(dt, 6);
    runCam(camPos, camLook); camFov = runFov(); offX = 0; offY = 0;
    shake = Math.max(0, shake - dt * 1.6);
    applyCamera(shake * 0.5);
    sun.position.set(P.x + 12, 28, P.z + 10); sun.target.position.set(P.x, 0, P.z - 6);
  }

  function updateIntro(dt) {
    IN.t += dt; var e = ease(IN.t / 1.1);
    R.speed = lerp(IN.speed0, CONFIG.startSpeed, e); P.z -= R.speed * dt; R.dist = R.startZ - P.z;
    var zoff = IN.p0.z - R.startZ;
    P.char.root.position.set(lerp(IN.p0.x, 0, e), lerp(IN.p0.y, 0, e), P.z + lerp(zoff, 0, e));
    P.char.root.scale.setScalar(lerp(IN.s0, 1, e)); P.char.root.rotation.y = lerp(IN.ry0, PI, e);
    P.char.update(dt, 'run', 9 + R.speed * 0.22);
    camX = 0; var rp = new THREE.Vector3(), rl = new THREE.Vector3(); runCam(rp, rl);
    camPos.copy(IN.cam0).add(new THREE.Vector3(0, 0, P.z)).lerp(rp, e); camLook.copy(IN.look0).add(new THREE.Vector3(0, 0, P.z)).lerp(rl, e);
    camFov = lerp(IN.fov0, runFov(), e); offX = IN.ox0 * (1 - e); offY = IN.oy0 * (1 - e);
    applyCamera(0);
    world.update(dt, P.z, R.dist, R.speed, false, 0);
    if (EN) { EN.gap = 18; EN.list[0].root.position.set(0, 0, P.z + 18); EN.list[0].update(dt, 'run', 12); }
    sun.position.set(12, 28, P.z + 10); sun.target.position.set(0, 0, P.z - 6);
    if (!IN.go && IN.t > 0.72) { IN.go = true; banner('GO!'); A.sfx.go(); }
    if (IN.t >= 1.1) { mode = 'play'; P.char.root.scale.setScalar(1); updateHud(true); }
  }

  var H = { s: -1, m: -1, d: -1 };
  function updateHud(force) {
    var s = Math.floor(R.score), m = Math.floor(R.money), d = Math.floor(R.dist);
    if (force || s !== H.s) { $('hud-score').textContent = s; H.s = s; }
    if (force || m !== H.m) { $('hud-money').textContent = m; H.m = m; }
    if (force || d !== H.d) { $('hud-dist').textContent = d; H.d = d; }
    var mg = $('pw-magnet'), sh = $('pw-shield');
    mg.classList.toggle('on', P.magnetT > 0); if (P.magnetT > 0) mg.querySelector('i').style.width = (P.magnetT / P.magnetMax * 100) + '%';
    sh.classList.toggle('on', P.shield);
    [['pw-god', P.godT], ['pw-fast', P.speedT], ['pw-bike', P.bikeT]].forEach(function (q) { var e = $(q[0]); e.classList.toggle('on', q[1] > 0); if (q[1] > 0) e.querySelector('i').style.width = (q[1] / CONFIG.cupTime * 100) + '%'; });
  }

  function updateDying(dt) {
    R.dieT += dt; R.speed *= Math.exp(-dt * 4.2); P.z -= R.speed * dt;
    movePlayer(dt);
    world.update(dt, P.z, R.dist, R.speed, false, R.diff);
    updateEnemyPositions(dt);
    shake = Math.max(0, shake - dt * 1.2); runCam(camPos, camLook); applyCamera(shake * 0.5);
    if (R.dieT > 1.5) showOver();
  }
  var overAngle = 0;
  function showOver() {
    mode = 'over'; overAngle = 0;
    R.score = Math.floor(R.dist + R.coinPts * CONFIG.scorePerCoin);
    var earned = Math.floor(R.money), isBest = R.score > save.best;
    save.money += earned; if (isBest) save.best = R.score; save.runs++; var rep = coreReport(); writeSave();
    var T = { caught: ['Gotcha!', 'The monsters caught you!'], crash: ['Ouch!', 'You crashed into an obstacle.'], bump: ['Wham!', 'You hit a wall and the monsters got you.'] }[R.cause];
    $('over-title').textContent = T[0]; $('over-sub').textContent = T[1];
    $('over-score').textContent = R.score; $('over-dist').textContent = Math.floor(R.dist); $('over-money').textContent = earned; $('over-best').textContent = save.best;
    $('over-extra').innerHTML = rep; $('over-new').classList.toggle('show', isBest && R.score > 0);
    refreshMoney(); show(['scr-over']);
  }
  function updateOver(dt) {
    overAngle = Math.min(2.7, overAngle + dt * 0.45);
    P.char.update(dt, 'fall', 12);
    updateEnemyPositions(dt);
    var r = 7.5; camPos.set(P.x + Math.sin(overAngle) * r, 3.3, P.z + Math.cos(overAngle) * r); camLook.set(P.x, 1.0, P.z + 1.2);
    applyCamera(0);
    world.update(dt, P.z, R.dist, 0, false, R.diff);
  }

  /* =====================================================================
     SCREENS + BUTTONS
     ===================================================================== */
  function goMenu(fromRun) {
    var fn = function () { if (fromRun) resetToShowcase('menu'); else mode = 'menu'; show(['scr-menu']); refreshMoney(); };
    fromRun ? withFade(fn) : fn();
  }
  function setChar(i) {
    if (i === sel) return; sel = i; save.char = i; A.sfx.click(); refreshSelect(); refreshShop(); writeSave();
  }
  function buildCards() {
    var box = $('char-cards'); box.innerHTML = '';
    G.CHARS.forEach(function (c, i) {
      var b = document.createElement('button'); b.className = 'card-btn'; b.dataset.i = i; b.style.setProperty('--c', c.color);
      b.innerHTML = '<span class="dot">' + c.letter + '</span>' + c.name;
      b.onclick = function () { A.unlock(); setChar(i); };
      box.appendChild(b);
    });
  }
  function refreshSelect() {
    var c = G.CHARS[sel];
    $('sel-name').textContent = c.name; $('sel-tag').textContent = c.tag; $('sel-desc').textContent = c.desc; $('sel-perk').textContent = '★ ' + c.perk;
    $('sel-play').innerHTML = '&#9654; PLAY as ' + c.name;
    var cards = document.querySelectorAll('.card-btn'); for (var i = 0; i < cards.length; i++) cards[i].classList.toggle('sel', i === sel);
    $('shop-char-name').textContent = c.name;
  }

  /* ---------- SHOP ---------- */
  var shopTab = 'up';
  var UPGRADES = [
    { id: 'magnet', name: 'Coin Magnet', desc: 'The magnet power-up lasts longer.', max: 5, price: [150, 300, 500, 800, 1200], fmt: function (l) { return (CONFIG.baseMagnet + 2.5 * l) + 's'; } },
    { id: 'coin', name: 'Coin Boost', desc: 'Every coin is worth more money.', max: 5, price: [200, 400, 700, 1000, 1500], fmt: function (l) { return 'x' + (1 + 0.2 * l).toFixed(1); } },
    { id: 'shield', name: 'Starting Shield', desc: 'Begin every run protected by a shield.', max: 1, price: [400], fmt: function (l) { return l ? 'On' : 'Off'; } }
  ];
  var OUTFIT_PRICE = [0, 250, 400, 450, 550, 750];
  // "Try on": shows an item on the character before buying; nothing is bought or saved
  var pv = null;
  // Little pictures of every outfit / hat for the shop (drawn once by a tiny second renderer, then cached)
  var thumbCache = {}, TR = null, TS = null, TC = null, TL = [];
  function thumbOf(kind, ci, val) {
    var eq = save.equip[ci], oi = kind === 'outfit' ? val : eq.outfit, hat = kind === 'hat' ? val : (kind === 'outfit' ? 'none' : 'none');
    var key = kind + ci + ':' + val + ':' + oi; if (thumbCache[key]) return thumbCache[key];
    try {
      if (!TR) {
        TR = new THREE.WebGLRenderer({ alpha: true, antialias: true, preserveDrawingBuffer: true }); TR.setSize(128, 128, false); TR.setPixelRatio(1);
        TR.outputColorSpace = renderer.outputColorSpace; TR.toneMapping = renderer.toneMapping; TR.toneMappingExposure = renderer.toneMappingExposure; TR.setClearColor(0x000000, 0);
        TS = new THREE.Scene(); TC = new THREE.PerspectiveCamera(30, 1, 0.1, 50);
        TS.add(new THREE.HemisphereLight(0xffffff, 0x7bbf6a, 1.5));
        var d1 = new THREE.DirectionalLight(0xffffff, 1.6); d1.position.set(2, 4, 6); TS.add(d1);
        var d2 = new THREE.DirectionalLight(0x35e0ff, 1.6); d2.position.set(-6, 3, -4); TS.add(d2);
        var d3 = new THREE.DirectionalLight(0xff4fd0, 1.4); d3.position.set(6, 2, -4); TS.add(d3);
      }
      var m = G.buildCharacter(ci, oi, hat); if (kind === 'hat') m.setHat(val); m.update(0.016, 'idle', 9);
      TS.add(m.root); m.root.updateMatrixWorld(true);
      var bb = new THREE.Box3().setFromObject(m.root), h = bb.max.y - bb.min.y, cx = (bb.max.x + bb.min.x) / 2, cy, half;
      if (kind === 'hat') { cy = bb.max.y - h * 0.2; half = h * 0.24; } else { cy = (bb.max.y + bb.min.y) / 2; half = h * 0.56; }
      var dist = half / Math.tan(THREE.MathUtils.degToRad(15));
      TC.position.set(cx, cy, bb.max.z + dist); TC.lookAt(cx, cy, 0);
      TR.render(TS, TC); var url = TR.domElement.toDataURL('image/png');
      TS.remove(m.root); G.disposeTree(m.root); thumbCache[key] = url; return url;
    } catch (e) { return ''; }
  }
  function previewItem(kind, val) {
    endPreview(); var eq = save.equip[sel];
    if (kind === 'outfit') { var o = eq.outfit; eq.outfit = val; buildModel(sel); eq.outfit = o; } else models[sel].setHat(val);
    pv = { kind: kind, sel: sel };
  }
  function endPreview() {
    if (!pv) return; var eq = save.equip[pv.sel], k = pv; pv = null;
    if (k.kind === 'outfit') buildModel(k.sel); else models[k.sel].setHat(eq.hat);
  }
  function denied(btn) { A.sfx.deny(); btn.classList.remove('shake'); void btn.offsetWidth; btn.classList.add('shake'); }
  function renderShop() {
    endPreview();
    var grid = $('shop-grid'), tabs = document.querySelectorAll('.tab'), i;
    for (i = 0; i < tabs.length; i++) tabs[i].classList.toggle('active', tabs[i].dataset.tab === shopTab);
    grid.innerHTML = '';
    var eq = save.equip[sel];
    function card(title, desc, pips, btnHtml, btnClass, disabled, onclick, equipped, tryFn, thumb) {
      var d = document.createElement('div'); d.className = 'item' + (equipped ? ' equipped' : '');
      d.innerHTML = (thumb ? '<img class="thumb" alt="" src="' + thumb + '">' : '') + '<h4>' + title + '</h4><p>' + desc + '</p>';
      if (pips) { var l = document.createElement('div'); l.className = 'lvl'; for (var k = 0; k < pips.max; k++) l.innerHTML += '<i class="' + (k < pips.lvl ? 'on' : '') + '"></i>'; d.appendChild(l); }
      var b = document.createElement('button'); b.className = 'btn ' + btnClass; b.innerHTML = btnHtml; if (disabled) b.disabled = true;
      b.onclick = function () { onclick(b); }; d.appendChild(b);
      if (tryFn) { var tb = document.createElement('button'); tb.className = 'btn tiny'; tb.textContent = 'Try on'; tb.onclick = function () { A.sfx.click(); tryFn(); toast('Preview - buy it to keep it!', 1300); }; d.appendChild(tb); }
      grid.appendChild(d);
    }
    var coin = '<i class="coin-ico"></i>';
    if (shopTab === 'up') UPGRADES.forEach(function (u) {
      var lvl = save.up[u.id], maxed = lvl >= u.max, nxt = maxed ? null : u.price[lvl];
      card(u.name, u.desc + '<br><b>Now: ' + u.fmt(lvl) + (maxed ? '' : ' &rarr; ' + u.fmt(lvl + 1)) + '</b>', { lvl: lvl, max: u.max },
        maxed ? 'MAX' : 'Buy ' + coin + nxt, maxed ? 'purple' : 'green', maxed, function (btn) {
          if (save.money < nxt) return denied(btn);
          save.money -= nxt; save.up[u.id]++; A.sfx.buy(); writeSave(); refreshMoney(); renderShop();
        });
    });
    else if (shopTab === 'hat') G.HATS.forEach(function (h) {
      var owned = !!save.hats[h.id], on = eq.hat === h.id;
      card(h.name, h.id === 'none' ? 'Go bare-headed.' : 'A stylish hat for ' + G.CHARS[sel].name + '.', null,
        on ? 'Equipped' : owned ? 'Equip' : 'Buy ' + coin + h.price, on ? 'purple' : owned ? 'blue' : 'green', on, function (btn) {
          if (!owned) { if (save.money < h.price) return denied(btn); save.money -= h.price; save.hats[h.id] = true; A.sfx.buy(); } else A.sfx.click();
          eq.hat = h.id; models[sel].setHat(h.id); writeSave(); refreshMoney(); renderShop();
        }, on, owned ? null : function () { previewItem('hat', h.id); }, h.id === 'none' ? '' : thumbOf('hat', sel, h.id));
    });
    else G.CHARS[sel].outfits.forEach(function (o, oi) {
      var key = sel + ':' + oi, owned = !!save.outfits[key], on = eq.outfit === oi, price = OUTFIT_PRICE[oi];
      card(o.name + ' outfit', 'New colors for ' + G.CHARS[sel].name + '.', null,
        on ? 'Wearing' : owned ? 'Wear' : 'Buy ' + coin + price, on ? 'purple' : owned ? 'blue' : 'green', on, function (btn) {
          if (!owned) { if (save.money < price) return denied(btn); save.money -= price; save.outfits[key] = true; A.sfx.buy(); } else A.sfx.click();
          eq.outfit = oi; buildModel(sel); writeSave(); refreshMoney(); renderShop();
        }, on, owned ? null : function () { previewItem('outfit', oi); }, thumbOf('outfit', sel, oi));
    });
  }
  function refreshShop() { if (mode === 'shop') renderShop(); }

  /* ---------- SETTINGS ---------- */
  function refreshSettings() {
    var t = function (id, on, a, b) { var e = $(id); e.textContent = on ? a : b; e.classList.toggle('on', on); };
    t('set-sfx', save.set.sfx, 'ON', 'OFF'); t('set-music', save.set.music, 'ON', 'OFF'); t('set-quality', save.set.quality === 'high', 'HIGH', 'LOW');
  }
  var resetArmed = 0;

  function wire() {
    $('btn-play').onclick = function () { click(); startPlay(); };
    $('btn-chars').onclick = function () { click(); mode = 'select'; show(['scr-select']); refreshSelect(); };
    $('btn-shop').onclick = function () { click(); mode = 'shop'; show(['scr-shop']); renderShop(); };
    $('btn-settings').onclick = function () { click(); prevMode = mode; refreshSettings(); show(['scr-menu', 'scr-settings']); };
    $('set-close').onclick = function () { click(); show(['scr-menu']); writeSave(); };
    $('set-sfx').onclick = function () { save.set.sfx = !save.set.sfx; A.setSfx(save.set.sfx); click(); refreshSettings(); writeSave(); };
    $('set-music').onclick = function () { save.set.music = !save.set.music; A.setMusic(save.set.music); click(); refreshSettings(); writeSave(); };
    $('set-quality').onclick = function () { save.set.quality = save.set.quality === 'high' ? 'low' : 'high'; click(); applyQuality(); refreshSettings(); writeSave(); };
    $('set-reset').onclick = function () {
      var b = $('set-reset'); click();
      if (!resetArmed) { resetArmed = 1; b.textContent = 'Sure?'; setTimeout(function () { resetArmed = 0; b.textContent = 'Reset'; }, 2500); return; }
      var set = save.set; save = defSave(); save.set = set; sel = 0; writeSave(); for (var i = 0; i < 3; i++) buildModel(i);
      refreshMoney(); refreshSelect(); resetArmed = 0; b.textContent = 'Done!'; setTimeout(function () { b.textContent = 'Reset'; }, 1500);
    };
    $('sel-back').onclick = function () { click(); mode = 'menu'; show(['scr-menu']); };
    $('sel-prev').onclick = function () { A.unlock(); setChar((sel + 2) % 3); };
    $('sel-next').onclick = function () { A.unlock(); setChar((sel + 1) % 3); };
    $('sel-play').onclick = function () { click(); startPlay(); };
    $('shop-back').onclick = function () { click(); endPreview(); mode = 'menu'; show(['scr-menu']); };
    $('shop-prev').onclick = function () { A.unlock(); setChar((sel + 2) % 3); };
    $('shop-next').onclick = function () { A.unlock(); setChar((sel + 1) % 3); };
    var tabs = document.querySelectorAll('.tab');
    for (var i = 0; i < tabs.length; i++) tabs[i].onclick = function () { click(); shopTab = this.dataset.tab; renderShop(); };
    $('btn-pause').onclick = function () { click(); pauseGame(); };
    $('btn-resume').onclick = function () { click(); resumeGame(); };
    $('btn-restart').onclick = function () { click(); withFade(function () { resetToShowcase('menu'); startPlay(); }); };
    $('btn-quit').onclick = function () { click(); goMenu(true); };
    $('btn-again').onclick = function () { click(); withFade(function () { resetToShowcase('menu'); startPlay(); }); };
    $('btn-over-shop').onclick = function () { click(); withFade(function () { resetToShowcase('shop'); show(['scr-shop']); renderShop(); refreshMoney(); }); };
    $('btn-over-menu').onclick = function () { click(); goMenu(true); };
  }

  /* =====================================================================
     MAIN LOOP
     ===================================================================== */
  var last = performance.now();
  function frame(now) {
    requestAnimationFrame(frame);
    var dt = Math.min(0.05, (now - last) / 1000); last = now; time += dt;
    switch (mode) {
      case 'menu': case 'select': case 'shop': case 'opening': updateShowcase(dt); break;
      case 'intro': updateIntro(dt); break;
      case 'play': updatePlay(dt); break;
      case 'dying': updateDying(dt); break;
      case 'over': updateOver(dt); break;
      case 'pause': break;
    }
    world.syncSky();
    renderer.render(scene, camera);
  }

  /* ---------------- boot ---------------- */
  A.sfxOn = save.set.sfx; A.musicOn = save.set.music;
  buildCards(); wire(); refreshSelect(); refreshMoney(); applyQuality();
  mode = 'opening'; layoutModels(0, true); snapCam = true;
  setTimeout(function () { show(['scr-open']); }, 350);
  $('scr-open').onclick = function () { A.unlock(); endOpening(); };
  requestAnimationFrame(function (t) { last = t; frame(t); });

  // tiny hook used for automated testing (harmless in the real game)
  window.WildRush = { op: OP, state: function () { return { mode: mode, R: R, P: P, EN: EN, save: save }; }, startPlay: startPlay, action: action, world: world, camera: camera, info: function () { return renderer.info.render; }, setMode: function (m) { mode = m; } };
})();
