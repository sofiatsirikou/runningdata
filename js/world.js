/* ===================================================================
   WILD RUSH - the world
   Endless 3-lane track, themed scenery, obstacle + coin spawner,
   collisions and little particle effects.
   The player runs towards -Z. Obstacles are always generated so that
   there is a way through (never an impossible wall).
   =================================================================== */
(function () {
  'use strict';
  var G = (window.G = window.G || {});
  var PI = Math.PI;
  G.LANE = 2.4;                                  // distance between lane centres
  var LANES = [-G.LANE, 0, G.LANE];
  var TILE = 30, NT = 9, THEME_LEN = 1400, SPAWN_AHEAD = 150, GL = 560;   // GL = length of the ground strip

  function lerp(a, b, t) { return a + (b - a) * t; }
  function smooth(a, b, x) { x = Math.min(1, Math.max(0, (x - a) / (b - a))); return x * x * (3 - 2 * x); }
  function C(h) { return new THREE.Color(h); }
  function pick(a) { return a[Math.floor(Math.random() * a.length)]; }

  /* ---------- the three themes (change colours here!) ---------- */
  var THEMES = [
    { name: 'Cyber Blue District', skyTop: C(0x1230d8), skyBot: C(0x6fe6ff), fog: C(0x57b4ff), grass: C(0x35e0ff), track: C(0xe8f6ff), curb: C(0x35e0ff), hemiSky: C(0xbfe6ff), hemiGround: C(0x4a3fd0), hemiI: 0.6, sunC: C(0xcfe9ff), sunI: 0.8, cloud: C(0x9fe8ff), disc: C(0xaef3ff), stars: 0.8, pal: [0x35e0ff, 0x4d7bff, 0x2affc0, 0xcfeaff] },
    { name: 'Pink Plaza', skyTop: C(0x4a14c8), skyBot: C(0xff7fe0), fog: C(0xb86cff), grass: C(0xff5fd2), track: C(0xffe8f8), curb: C(0xff3fb8), hemiSky: C(0xffc9f0), hemiGround: C(0x5a2ab0), hemiI: 0.6, sunC: C(0xffc4f0), sunI: 0.8, cloud: C(0xffa6ee), disc: C(0xffd1f6), stars: 0.8, pal: [0xff4fd0, 0xa96bff, 0xffa24a, 0x6ff0ff] },
    { name: 'Midnight Data Core', skyTop: C(0x0a0430), skyBot: C(0x5b28f0), fog: C(0x321a8a), grass: C(0x9d6bff), track: C(0xe0d8ff), curb: C(0x7dffb0), hemiSky: C(0x9a9cff), hemiGround: C(0x2a1a70), hemiI: 0.65, sunC: C(0xb7c4ff), sunI: 0.65, cloud: C(0x8a6cff), disc: C(0xd8e4ff), stars: 1, pal: [0x8e5bff, 0xff4fd0, 0x35e0ff, 0xb6ff4a] }
  ];
  G.THEMES = THEMES;

  /* ---------- shared geometry (unit sized, scaled per use) ---------- */
  var GEO = {
    sph: new THREE.SphereGeometry(1, 14, 10), cyl: new THREE.CylinderGeometry(1, 1, 1, 14), cone: new THREE.ConeGeometry(1, 1, 12),
    box: new THREE.BoxGeometry(1, 1, 1), pyr: new THREE.ConeGeometry(1, 1, 4), dode: new THREE.DodecahedronGeometry(1, 0)
  };
  /* build one scaled piece. color can be a hex number or a material. t = outline thickness */
  function part(g, color, sx, sy, sz, x, y, z, t, basic) {
    var mat = typeof color === 'object' ? color : (basic ? G.basic(color) : G.mat(color));
    var m = new THREE.Mesh(GEO[g], mat);
    m.scale.set(sx, sy, sz); m.position.set(x || 0, y || 0, z || 0);
    if (t) { var o = new THREE.Mesh(GEO[g], G.outlineMat); o.scale.set(1 + t / sx, 1 + t / sy, 1 + t / sz); m.add(o); m.castShadow = true; }
    return m;
  }
  function canvasTex(w, h, draw) {
    var c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h);
    var t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t;
  }

  /* =====================================================================
     World constructor
     ===================================================================== */
  function World(scene, camera, lights) {
    this.scene = scene; this.camera = camera; this.lights = lights;
    this.root = new THREE.Group(); scene.add(this.root);
    this.lowQ = false; this.dist = 0; this.themeIdx = 0; this.time = 0;
    this.cur = { skyTop: C(0), skyBot: C(0), fog: C(0), grass: C(0), track: C(0), curb: C(0), hemiSky: C(0), hemiGround: C(0), sunC: C(0), cloud: C(0), disc: C(0), hemiI: 1, sunI: 1, stars: 0 };
    this.obstacles = []; this.items = []; this.pool = { coin: [], cash: [] }; this.particles = []; this.tiles = [];
    this.cupT = 0; this.cupEvery = 30; this.cupLane = -1; this.cupN = 0; this.nextRowZ = -60; this.prevEndZ = -20; this.prevLane = 1; this.nextPowerAt = 350; this.diff = 0; this.curSpeed = 20; this.combo = 0;
    this.winMats = {};
    this._buildSky(); this._buildGround(); this._buildClouds(); this._buildHills(); this._buildMotes(); this._buildParticles();
    for (var i = 0; i < NT; i++) { var g = new THREE.Group(); this.root.add(g); this.tiles.push({ z: 0, group: g }); }
    this.applyTheme(0);
    this.rebuildTiles(0);
  }
  G.World = World;
  var P = World.prototype;

  P.setQuality = function (hi) { this.lowQ = !hi; };

  /* ---------- sky, sun, stars ---------- */
  P._buildSky = function () {
    this.skyMat = new THREE.ShaderMaterial({
      uniforms: { top: { value: new THREE.Color() }, bottom: { value: new THREE.Color() } },
      vertexShader: 'varying float vH; void main(){ vH = normalize(position).y; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
      fragmentShader: 'uniform vec3 top;\nuniform vec3 bottom;\nvarying float vH;\nvoid main(){\n float h = clamp(vH*1.7,0.0,1.0);\n gl_FragColor = vec4(mix(bottom, top, pow(h,0.65)), 1.0);\n #include <colorspace_fragment>\n}',
      side: THREE.BackSide, depthWrite: false, fog: false
    });
    this.sky = new THREE.Mesh(new THREE.SphereGeometry(420, 24, 14), this.skyMat);
    this.sky.frustumCulled = false; this.sky.renderOrder = -10; this.scene.add(this.sky);
    this.sunMat = new THREE.MeshBasicMaterial({ color: 0xffffff, fog: false });
    this.sun = new THREE.Mesh(new THREE.SphereGeometry(30, 24, 16), this.sunMat); this.sun.frustumCulled = false; this.scene.add(this.sun);
    var gw = new THREE.Mesh(new THREE.SphereGeometry(34, 18, 12), new THREE.MeshBasicMaterial({ color: 0xffffff, wireframe: true, transparent: true, opacity: 0.7, fog: false })); this.sun.add(gw); this.globe = gw;
    var gr = new THREE.Mesh(new THREE.TorusGeometry(48, 0.8, 6, 64), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.6, fog: false })); gr.rotation.x = 1.2; this.sun.add(gr);
    var pos = new Float32Array(260 * 3);
    for (var i = 0; i < 260; i++) {
      var a = Math.random() * PI * 2, e = Math.random() * 1.25 + 0.12, r = 390;
      pos[i * 3] = Math.cos(e) * Math.cos(a) * r; pos[i * 3 + 1] = Math.sin(e) * r; pos[i * 3 + 2] = Math.cos(e) * Math.sin(a) * r;
    }
    var sg = new THREE.BufferGeometry(); sg.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    this.starMat = new THREE.PointsMaterial({ color: 0xffffff, size: 2.4, sizeAttenuation: false, transparent: true, opacity: 0, fog: false, depthWrite: false });
    this.stars = new THREE.Points(sg, this.starMat); this.stars.frustumCulled = false; this.scene.add(this.stars);
  };

  /* ---------- UI-style textures (pop-ups, signs, browser windows...) ---------- */
  var TXC = {};
  function rr(ctx, x, y, w, h, r) { ctx.beginPath(); ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r); ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath(); }
  function txt(ctx, s, x, y, size, color, align) { ctx.font = '800 ' + size + 'px Fredoka, "Arial Black", Arial, sans-serif'; ctx.textAlign = align || 'center'; ctx.textBaseline = 'middle'; ctx.fillStyle = color; ctx.fillText(s, x, y); }
  function hex(c) { return '#' + ('000000' + c.toString(16)).slice(-6); }
  function tex(key, w, h, draw, rep) {
    if (!TXC[key]) { var t = canvasTex(w, h, draw); if (!rep) t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping; TXC[key] = t; }
    return TXC[key];
  }
  var _bm = {};
  function bmat(c) { return _bm[c] || (_bm[c] = new THREE.MeshBasicMaterial({ color: c })); }
  var _tm = {};
  function tmat(key, w, h, draw, extra) { var k = 'm' + key; if (!_tm[k]) _tm[k] = new THREE.MeshBasicMaterial(Object.assign({ map: tex(key, w, h, draw) }, extra || {})); return _tm[k]; }

  var SITES = [['SHOPZONE', 0xff4fd0], ['STREAMBOX', 0x35e0ff], ['CHATTERLY', 0x6dff8e], ['SEARCHLY', 0x4d7bff], ['PIXELPAY', 0xffa24a], ['MAILBIRD', 0xa96bff], ['GAMEHUB', 0xff4f6a], ['CLOUDNEST', 0x2affc0], ['VIDEOLOOP', 0xff7ae0], ['NEWSFEED', 0xffd23f], ['MAPPY', 0x6ff0ff], ['MUSICWAVE', 0x9d6bff]];
  function signMat(i) {
    var s = SITES[i % SITES.length];
    return tmat('sign' + i, 256, 128, function (ctx, w, h) {
      var g = ctx.createLinearGradient(0, 0, w, h); g.addColorStop(0, hex(s[1])); g.addColorStop(1, '#14083a');
      ctx.fillStyle = '#0a0626'; ctx.fillRect(0, 0, w, h); rr(ctx, 6, 6, w - 12, h - 12, 22); ctx.fillStyle = g; ctx.fill();
      ctx.lineWidth = 5; ctx.strokeStyle = '#ffffff'; ctx.stroke();
      ctx.fillStyle = 'rgba(255,255,255,0.9)'; ctx.beginPath();
      var k = i % 3; if (k === 0) { ctx.arc(46, 64, 22, 0, 6.3); } else if (k === 1) { ctx.moveTo(30, 40); ctx.lineTo(66, 64); ctx.lineTo(30, 88); } else { ctx.rect(26, 42, 40, 44); } ctx.fill();
      txt(ctx, s[0], 160, 66, s[0].length > 8 ? 29 : 34, '#ffffff');
    });
  }
  function windowMat(kind) {
    var draw;
    if (kind === 'ad') draw = function (ctx, w, h) {
      ctx.fillStyle = '#10083a'; rr(ctx, 4, 4, w - 8, h - 8, 16); ctx.fill();
      var g = ctx.createLinearGradient(0, 0, w, h); g.addColorStop(0, '#ff3fb8'); g.addColorStop(1, '#ffd23f'); ctx.fillStyle = g; rr(ctx, 12, 52, w - 24, h - 64, 10); ctx.fill();
      ctx.fillStyle = '#e8eeff'; rr(ctx, 4, 4, w - 8, 40, 14); ctx.fill();
      ctx.fillStyle = '#ff3b4a'; rr(ctx, w - 50, 9, 38, 30, 8); ctx.fill(); txt(ctx, 'X', w - 31, 25, 24, '#fff');
      txt(ctx, 'AD', 40, 25, 22, '#4a2a9a');
      txt(ctx, 'YOU WON!', w / 2, 100, 40, '#fff'); txt(ctx, '$1,000,000', w / 2, 142, 30, '#5a0a50');
      ctx.fillStyle = '#35e0ff'; rr(ctx, w / 2 - 70, 168, 140, 34, 12); ctx.fill(); txt(ctx, 'CLICK HERE', w / 2, 186, 20, '#06204a');
    };
    else if (kind === 'chart') draw = function (ctx, w, h) {
      ctx.fillStyle = '#0c1244'; rr(ctx, 4, 4, w - 8, h - 8, 16); ctx.fill();
      ctx.fillStyle = '#35e0ff'; rr(ctx, 4, 4, w - 8, 36, 14); ctx.fill(); [0, 1, 2].forEach(function (i) { ctx.fillStyle = ['#ff3b4a', '#ffd23f', '#3fe07a'][i]; ctx.beginPath(); ctx.arc(24 + i * 22, 22, 7, 0, 6.3); ctx.fill(); });
      for (var i = 0; i < 7; i++) { ctx.fillStyle = i % 2 ? '#ff4fd0' : '#6ff0ff'; var bh = 30 + ((i * 53) % 90); ctx.fillRect(22 + i * 32, h - 20 - bh, 22, bh); }
      txt(ctx, 'TRENDING', w - 70, 62, 20, '#fff');
    };
    else draw = function (ctx, w, h) { // browser
      ctx.fillStyle = '#0c1244'; rr(ctx, 4, 4, w - 8, h - 8, 16); ctx.fill(); ctx.lineWidth = 4; ctx.strokeStyle = '#a96bff'; ctx.stroke();
      ctx.fillStyle = '#a96bff'; rr(ctx, 4, 4, w - 8, 36, 14); ctx.fill(); [0, 1, 2].forEach(function (i) { ctx.fillStyle = ['#ff3b4a', '#ffd23f', '#3fe07a'][i]; ctx.beginPath(); ctx.arc(24 + i * 22, 22, 7, 0, 6.3); ctx.fill(); });
      ctx.fillStyle = '#e8eeff'; rr(ctx, 100, 12, w - 120, 20, 10); ctx.fill();
      ctx.fillStyle = '#35e0ff'; ctx.fillRect(20, 56, 90, 70); ctx.fillStyle = '#ff4fd0'; ctx.fillRect(122, 56, w - 142, 14);
      ctx.fillStyle = 'rgba(255,255,255,0.7)'; ctx.fillRect(122, 80, w - 160, 8); ctx.fillRect(122, 98, w - 180, 8); ctx.fillRect(122, 116, w - 150, 8);
      ctx.fillStyle = '#6dff8e'; ctx.fillRect(20, 140, w - 40, 12); ctx.fillStyle = 'rgba(255,255,255,0.5)'; ctx.fillRect(20, 164, w - 90, 8);
    };
    return tmat('win' + kind, 256, 208, draw, { transparent: true, opacity: 0.94, side: THREE.DoubleSide });
  }
  var NOTIFS = [['NEW MESSAGE', 0x35e0ff], ['+99 LIKES', 0xff4fd0], ['UPDATE READY', 0xb6ff4a], ['FRIEND REQUEST', 0xffa24a]];
  function notifMat(i) {
    var n = NOTIFS[i % NOTIFS.length];
    return tmat('notif' + i, 256, 64, function (ctx, w, h) {
      ctx.fillStyle = '#12093a'; ctx.fillRect(0, 0, w, h); rr(ctx, 3, 3, w - 6, h - 6, 24); ctx.fillStyle = '#1d1260'; ctx.fill(); ctx.lineWidth = 4; ctx.strokeStyle = hex(n[1]); ctx.stroke();
      ctx.fillStyle = hex(n[1]); ctx.beginPath(); ctx.arc(34, 32, 16, 0, 6.3); ctx.fill(); txt(ctx, '!', 34, 33, 24, '#10083a');
      txt(ctx, n[0], 150, 33, 20, '#fff');
    });
  }
  function errMat() { return tmat('err', 256, 128, function (ctx, w, h) { ctx.fillStyle = '#3a0618'; ctx.fillRect(0, 0, w, h); ctx.fillStyle = '#ff3b4a'; ctx.fillRect(0, 0, w, 10); ctx.fillRect(0, h - 10, w, 10); for (var i = 0; i < 8; i++) { ctx.fillStyle = 'rgba(53,224,255,0.35)'; ctx.fillRect(Math.random() * w, Math.random() * h, 60, 5); } txt(ctx, 'ERROR 404', w / 2, 50, 36, '#fff'); txt(ctx, 'PAGE NOT FOUND', w / 2, 94, 19, '#ffd23f'); }); }
  function bannerMat(i) {
    var T = ['FREE WIFI!!', 'YOU WON!!!', 'CLICK HERE', 'DOWNLOAD NOW', 'UPDATE NOW', 'SALE -90%'], C = ['#ffe14a', '#6dff8e', '#35e0ff', '#ff4fd0', '#ffb04a', '#ff6a6a'], k = ((i % 6) + 6) % 6;
    return tmat('ban' + k, 256, 96, function (ctx, w, h) {
      ctx.fillStyle = '#1b1060'; ctx.fillRect(0, 0, w, h); ctx.fillStyle = C[k]; ctx.fillRect(0, 0, w, 8); ctx.fillRect(0, h - 8, w, 8);
      for (var x = 0; x < w; x += 32) { ctx.fillStyle = 'rgba(255,255,255,0.08)'; ctx.fillRect(x, 8, 16, h - 16); }
      txt(ctx, T[k], w / 2, 52, 38, C[k]);
    });
  }
  function rackMat() {
    return tmat('rack', 128, 160, function (ctx, w, h) {
      ctx.fillStyle = '#14122e'; ctx.fillRect(0, 0, w, h);
      for (var r = 0; r < 7; r++) {
        ctx.fillStyle = '#25235a'; ctx.fillRect(8, 8 + r * 21, w - 16, 17);
        ctx.fillStyle = r % 3 === 0 ? '#ff3b4a' : '#6dff8e'; ctx.fillRect(14, 13 + r * 21, 8, 7);
        ctx.fillStyle = '#35e0ff'; ctx.fillRect(30, 15 + r * 21, 50 + (r * 17) % 30, 3);
      }
    });
  }
  function fireMat() { return tmat('fire', 256, 128, function (ctx, w, h) {
    ctx.fillStyle = '#2a0a08'; ctx.fillRect(0, 0, w, h);
    for (var r = 0; r < 4; r++) for (var c = -1; c < 5; c++) { var x = c * 64 + (r % 2 ? 32 : 0); ctx.fillStyle = r % 2 ? '#ff6a2a' : '#ff9a3a'; ctx.fillRect(x + 2, r * 32 + 2, 60, 28); }
    ctx.fillStyle = 'rgba(20,0,0,0.78)'; rr(ctx, 14, 36, w - 28, 56, 12); ctx.fill(); txt(ctx, 'FIREWALL', w / 2, 66, 44, '#ffe14a');
  }); }
  function circuitMat() { return tmat('circ', 128, 128, function (ctx, w, h) {
    ctx.fillStyle = '#0d0a36'; ctx.fillRect(0, 0, w, h); ctx.strokeStyle = '#35e0ff'; ctx.lineWidth = 3;
    for (var i = 0; i < 6; i++) { var x = 10 + i * 20; ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, 40 + (i * 37) % 50); ctx.lineTo(x + 20, 70 + (i * 23) % 40); ctx.lineTo(x + 20, h); ctx.stroke(); ctx.fillStyle = '#ff4fd0'; ctx.beginPath(); ctx.arc(x + 20, 70 + (i * 23) % 40, 5, 0, 6.3); ctx.fill(); }
  }); }
  function winTexFor(c) {
    return tex('tw' + c, 128, 128, function (ctx, W, H) {
      ctx.fillStyle = '#0a0d2c'; ctx.fillRect(0, 0, W, H);
      var g = ctx.createLinearGradient(0, 0, 0, H); g.addColorStop(0, 'rgba(255,255,255,0.08)'); g.addColorStop(1, 'rgba(0,0,0,0.25)'); ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
      for (var r = 0; r < 4; r++) for (var q = 0; q < 4; q++) {
        var x = q * W / 4 + W * 0.05, y = r * H / 4 + H * 0.08, ww = W / 4 * 0.62, hh = H / 4 * 0.6, p = Math.random();
        ctx.fillStyle = p < 0.55 ? hex(c) : p < 0.72 ? '#ffffff' : p < 0.84 ? '#ff4fd0' : '#1b2060';
        ctx.fillRect(x, y, ww, hh);
      }
      ctx.fillStyle = hex(c); ctx.fillRect(0, H - 5, W, 5);
    }, true);
  }
  var _tg = {};
  function towerGeo(w, h) {
    var k = w + 'x' + h; if (_tg[k]) return _tg[k];
    var g = new THREE.BoxGeometry(w, h, w), uv = g.attributes.uv;
    for (var i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * w / 3.6, uv.getY(i) * h / 3.6);
    return (_tg[k] = g);
  }
  var _twm = {};
  function towerMat(c) { return _twm[c] || (_twm[c] = new THREE.MeshBasicMaterial({ map: winTexFor(c) })); }
  var FAR_W = [16, 22, 30], FAR_H = [70, 100, 140];

  /* ---------- ground: a glowing digital floor + a neon highway ---------- */
  P._buildGround = function () {
    this.grassTex = canvasTex(256, 256, function (ctx, w, h) {
      ctx.fillStyle = '#1c1c1c'; ctx.fillRect(0, 0, w, h);
      ctx.fillStyle = 'rgba(255,255,255,0.16)'; ctx.fillRect(w / 2 - 1, 0, 2, h); ctx.fillRect(0, h / 2 - 1, w, 2);
      ctx.fillStyle = '#ffffff'; ctx.fillRect(0, 0, w, 4); ctx.fillRect(0, 0, 4, h);
    });
    this.grassTex.repeat.set(900 / 32, GL / 32);
    this.grassMat = new THREE.MeshBasicMaterial({ color: 0x35e0ff, map: this.grassTex });
    this.grass = new THREE.Mesh(new THREE.PlaneGeometry(900, GL), this.grassMat);
    this.grass.rotation.x = -PI / 2; this.grass.position.y = -0.06; this.root.add(this.grass);

    this.trackTex = canvasTex(256, 256, function (ctx, w, h) {
      var g = ctx.createLinearGradient(0, 0, w, 0); g.addColorStop(0, '#142a8a'); g.addColorStop(0.5, '#2a3fd0'); g.addColorStop(1, '#142a8a');
      ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
      ctx.strokeStyle = 'rgba(160,220,255,0.28)'; ctx.lineWidth = 2;
      for (var i = 0; i < 4; i++) { ctx.beginPath(); ctx.moveTo(0, i * h / 4); ctx.lineTo(w, i * h / 4); ctx.stroke(); }
      ctx.fillStyle = 'rgba(255,255,255,0.10)'; ctx.fillRect(w * 0.35 + 6, 0, w * 0.3 - 12, h);
      ctx.fillStyle = '#9ff6ff'; ctx.fillRect(w * 0.35 - 3, 0, 6, h * 0.55); ctx.fillRect(w * 0.65 - 3, 0, 6, h * 0.55);
      ctx.fillStyle = '#ffffff'; ctx.fillRect(w * 0.02, 0, 7, h); ctx.fillRect(w * 0.98 - 7, 0, 7, h);
      ctx.fillStyle = 'rgba(255,79,208,0.55)'; for (var k = 0; k < 3; k++) { ctx.beginPath(); var cx = [w * 0.18, w * 0.5, w * 0.82][k]; ctx.moveTo(cx - 14, h * 0.86); ctx.lineTo(cx, h * 0.76); ctx.lineTo(cx + 14, h * 0.86); ctx.lineTo(cx + 14, h * 0.92); ctx.lineTo(cx, h * 0.82); ctx.lineTo(cx - 14, h * 0.92); ctx.fill(); }
    });
    this.trackTex.repeat.set(1, GL / 8);
    this.trackMat = new THREE.MeshToonMaterial({ color: 0xffffff, map: this.trackTex, emissive: 0xffffff, emissiveMap: this.trackTex, emissiveIntensity: 0.85, gradientMap: G.gradient });
    this.track = new THREE.Mesh(new THREE.PlaneGeometry(8, GL), this.trackMat);
    this.track.rotation.x = -PI / 2; this.track.receiveShadow = true; this.root.add(this.track);

    this.curbMat = new THREE.MeshBasicMaterial({ color: 0x35e0ff });
    this.curbs = [-1, 1].map(function (s) { var m = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.3, GL), this.curbMat); m.position.set(s * 4.25, 0.1, 0); this.root.add(m); return m; }, this);
    var gt = canvasTex(64, 8, function (ctx, w, h) { var g = ctx.createLinearGradient(0, 0, w, 0); g.addColorStop(0, 'rgba(255,255,255,0.7)'); g.addColorStop(1, 'rgba(255,255,255,0)'); ctx.fillStyle = g; ctx.fillRect(0, 0, w, h); });
    this.glowMat = new THREE.MeshBasicMaterial({ color: 0x35e0ff, map: gt, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false });
    this.glows = [-1, 1].map(function (s) { var m = new THREE.Mesh(new THREE.PlaneGeometry(3.2, GL), this.glowMat); m.rotation.x = -PI / 2; m.rotation.z = s < 0 ? PI : 0; m.position.set(s * 6.1, 0.03, 0); this.root.add(m); return m; }, this);

    // moving traffic lanes at ground level and elevated skyways
    this.laneTex = canvasTex(64, 256, function (ctx, w, h) {
      ctx.fillStyle = '#101030'; ctx.fillRect(0, 0, w, h);
      for (var i = 0; i < 5; i++) { ctx.fillStyle = ['#35e0ff', '#ff4fd0', '#ffffff', '#b6ff4a', '#ffa24a'][i]; var y = (i * 53 + 17) % h, x = [14, 34, 50][i % 3]; ctx.fillRect(x, y, 8, 38 + (i * 11) % 30); }
      ctx.fillStyle = 'rgba(255,255,255,0.35)'; ctx.fillRect(0, 0, 3, h); ctx.fillRect(w - 3, 0, 3, h);
    });
    this.laneTex.repeat.set(1, GL / 24);
    this.laneMat = new THREE.MeshBasicMaterial({ map: this.laneTex, color: 0xffffff });
    this.lanes = [];
    [[-15, 0, 5], [15, 0, 5], [-36, 17, 9], [36, 17, 9]].forEach(function (d, i) {
      var m = new THREE.Mesh(new THREE.PlaneGeometry(d[2], GL), this.laneMat); m.rotation.x = -PI / 2; m.position.set(d[0], d[1] + 0.02, 0); this.root.add(m);
      this.lanes.push({ m: m, dir: i % 2 ? 1 : -1, sp: 1 + i * 0.35 });
      if (d[1] > 0) { var rail = new THREE.Mesh(new THREE.BoxGeometry(d[2] + 0.6, 0.6, GL), this.curbMat); rail.position.set(d[0], d[1] - 0.5, 0); this.root.add(rail); this.lanes[this.lanes.length - 1].rail = rail; for (var s = -1; s <= 1; s += 2) { var pil = new THREE.Mesh(new THREE.BoxGeometry(0.8, d[1], 0.8), bmat(0x1a1a60)); pil.position.set(d[0] + s * 2, d[1] / 2, 0); pil.visible = false; } }
    }, this);
  };

  /* floating windows & pop-ups in the sky (this.clouds keeps the old name) */
  P._buildClouds = function () {
    this.cloudMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
    this.clouds = [];
    var kinds = ['browser', 'ad', 'chart'];
    for (var i = 0; i < 14; i++) {
      var g = new THREE.Group(), w = 14 + Math.random() * 10, m = new THREE.Mesh(new THREE.PlaneGeometry(w, w * 0.8), windowMat(kinds[i % 3]));
      g.add(m);
      var sx = (i % 2 ? 1 : -1), x = sx * (35 + Math.random() * 110);
      g.position.set(x, 38 + Math.random() * 40, -Math.random() * 440 + 60);
      g.rotation.y = -Math.atan2(x, 110); g.userData = { y0: g.position.y, ph: Math.random() * 6 };
      this.root.add(g); this.clouds.push(g);
    }
  };

  /* skyline: huge towers stretching into the distance (this.hills keeps the old name) */
  P._buildHills = function () {
    this.farMat = new THREE.MeshBasicMaterial({ map: tex('far', 256, 256, function (ctx, W, H) {
      ctx.fillStyle = '#0b0e30'; ctx.fillRect(0, 0, W, H);
      for (var r = 0; r < 8; r++) for (var q = 0; q < 8; q++) { var p = Math.random(); ctx.fillStyle = p < 0.4 ? '#35e0ff' : p < 0.55 ? '#ff4fd0' : p < 0.7 ? '#ffffff' : p < 0.78 ? '#b6ff4a' : '#161a52'; ctx.fillRect(q * 32 + 5, r * 32 + 6, 20, 18); }
    }, true) });
    this.farMat.map.wrapS = this.farMat.map.wrapT = THREE.RepeatWrapping;
    this.hills = [];
    for (var i = 0; i < 26; i++) {
      var g = new THREE.Group(), wi = Math.floor(Math.random() * 3), hi = Math.floor(Math.random() * 3);
      var w = FAR_W[wi], h = FAR_H[hi] * (0.8 + Math.random() * 0.4);
      var geo = towerGeo(w, Math.round(h));
      var b = new THREE.Mesh(geo, this.farMat); b.position.y = h / 2; g.add(b);
      var cap = new THREE.Mesh(GEO.box, bmat([0x35e0ff, 0xff4fd0, 0xb6ff4a, 0xa96bff][i % 4])); cap.scale.set(w + 0.6, 1.2, w + 0.6); cap.position.y = h; g.add(cap);
      if (i % 3 === 0) { var ant = new THREE.Mesh(GEO.cyl, bmat(0xff4a6a)); ant.scale.set(0.5, 14, 0.5); ant.position.y = h + 7; g.add(ant); }
      g.position.set((i % 2 ? 1 : -1) * (75 + Math.random() * 130), 0, -i * 19 + 60);
      this.root.add(g); this.hills.push(g);
    }
  };

  /* thousands of tiny data motes streaming past (one draw call) */
  P._buildMotes = function () {
    var N = 700, pos = new Float32Array(N * 3), col = new Float32Array(N * 3), cs = [0x35e0ff, 0xff4fd0, 0xffffff, 0xb6ff4a, 0xa96bff].map(C), i;
    this.moteV = new Float32Array(N);
    for (i = 0; i < N; i++) {
      pos[i * 3] = (Math.random() - 0.5) * 90; pos[i * 3 + 1] = Math.random() * 38; pos[i * 3 + 2] = -Math.random() * 240 + 20;
      var c = cs[i % cs.length]; col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b; this.moteV[i] = 4 + Math.random() * 14;
    }
    var g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    this.motes = new THREE.Points(g, new THREE.PointsMaterial({ size: 2.6, sizeAttenuation: false, vertexColors: true, transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false }));
    this.motes.frustumCulled = false; this.root.add(this.motes);
  };

  P._buildParticles = function () {
    for (var i = 0; i < 70; i++) {
      var m = new THREE.Mesh(GEO.sph, G.basic(0xffffff)); m.visible = false; m.scale.setScalar(0.1);
      this.root.add(m); this.particles.push({ m: m, vx: 0, vy: 0, vz: 0, life: 0, max: 1, g: 14 });
    }
  };
  P.burst = function (x, y, z, color, n, spd, size) {
    var mat = G.basic(color), k = 0;
    for (var i = 0; i < this.particles.length && k < n; i++) {
      var p = this.particles[i]; if (p.life > 0) continue;
      var a = Math.random() * PI * 2, up = Math.random();
      p.m.material = mat; p.m.visible = true; p.m.position.set(x, y, z); p.m.scale.setScalar((size || 0.12) * (0.6 + Math.random() * 0.8));
      p.vx = Math.cos(a) * spd * (0.3 + Math.random() * 0.7); p.vz = Math.sin(a) * spd * (0.3 + Math.random() * 0.7); p.vy = up * spd * 0.9 + 1;
      p.life = p.max = 0.45 + Math.random() * 0.4; k++;
    }
  };

  /* ---------- theme colours (blend smoothly between themes as you run) ---------- */
  P.themeAtDist = function (d) { return Math.floor(Math.max(0, d) / THEME_LEN) % 3; };
  P.applyTheme = function (dist) {
    var u = Math.max(0, dist) / THEME_LEN, i = Math.floor(u), f = u - i, k = smooth(0.82, 1, f);
    var A = THEMES[i % 3], B = THEMES[(i + 1) % 3], c = this.cur;
    ['skyTop', 'skyBot', 'fog', 'grass', 'track', 'curb', 'hemiSky', 'hemiGround', 'sunC', 'cloud', 'disc'].forEach(function (key) { c[key].copy(A[key]).lerp(B[key], k); });
    c.hemiI = lerp(A.hemiI, B.hemiI, k); c.sunI = lerp(A.sunI, B.sunI, k); c.stars = lerp(A.stars, B.stars, k);
    this.themeIdx = i % 3; this.themeCount = i;
    this.skyMat.uniforms.top.value.copy(c.skyTop); this.skyMat.uniforms.bottom.value.copy(c.skyBot);
    if (this.scene.fog) this.scene.fog.color.copy(c.fog);
    this.grassMat.color.copy(c.grass); this.trackMat.color.copy(c.track); this.curbMat.color.copy(c.curb);
    this.farMat.color.set(0xffffff).lerp(c.fog, 0.5); this.laneMat.color.set(0xffffff).lerp(c.grass, 0.35); this.glowMat.color.copy(c.curb); this.sunMat.color.copy(c.disc); this.starMat.opacity = c.stars;
    this.lights.hemi.color.copy(c.hemiSky); this.lights.hemi.groundColor.copy(c.hemiGround); this.lights.hemi.intensity = c.hemiI * PI;
    this.lights.sun.color.copy(c.sunC); this.lights.sun.intensity = c.sunI * PI;
  };

  /* ---------- scenery: the Internet city ---------- */
  var HOLO = null;
  function holoGeos() { return HOLO || (HOLO = [new THREE.IcosahedronGeometry(1, 1), new THREE.TorusKnotGeometry(0.8, 0.25, 64, 8, 2, 3), new THREE.OctahedronGeometry(1), new THREE.TorusGeometry(1, 0.09, 8, 36), new THREE.BoxGeometry(1.4, 1.4, 1.4)]); }
  var _hm = {};
  function holoMat(c) { return _hm[c] || (_hm[c] = new THREE.MeshBasicMaterial({ color: c, wireframe: true, transparent: true, opacity: 0.85, blending: THREE.AdditiveBlending, depthWrite: false })); }
  var _bmat = {};
  function beamMat(c) { return _bmat[c] || (_bmat[c] = new THREE.MeshBasicMaterial({ color: c, transparent: true, opacity: 0.38, blending: THREE.AdditiveBlending, depthWrite: false })); }

  P._buildDecor = function (tile, ti) {
    var g = tile.group, i, k, self = this;
    while (g.children.length) g.remove(g.children[0]);
    tile.anim = [];
    var pal = THEMES[ti].pal, n = this.lowQ ? 2 : 3, W = [6, 9, 12], H = [14, 24, 36, 50];
    [-1, 1].forEach(function (side) {
      var face = side < 0 ? PI / 2 : -PI / 2;
      // near towers (with website signs)
      for (k = 0; k < n; k++) {
        var w = n === 3 ? W[Math.floor(Math.random() * 2)] : W[Math.floor(Math.random() * 3)], h = H[Math.floor(Math.random() * 4)], pc = pal[Math.floor(Math.random() * pal.length)];
        var z = ((k + 0.5) / n - 0.5) * TILE + (Math.random() - 0.5) * 1.5, x = side * (8.8 + w / 2 + Math.random() * 3);
        var b = new THREE.Mesh(towerGeo(w, h), towerMat(pc)); b.position.set(x, h / 2, z); g.add(b);
        var crown = new THREE.Mesh(GEO.box, bmat(pc)); crown.scale.set(w + 0.5, 0.45, w + 0.5); crown.position.set(x, h + 0.2, z); g.add(crown);
        if (Math.random() < 0.7 && h >= 24) {
          var sg = new THREE.Mesh(new THREE.PlaneGeometry(w * 0.92, w * 0.46), signMat(Math.floor(Math.random() * 12)));
          sg.position.set(x - side * (w / 2 + 0.06), Math.min(h - w * 0.4, 7 + Math.random() * (h - 12)), z); sg.rotation.y = face; g.add(sg);
        }
        if (Math.random() < 0.3) { var an = new THREE.Mesh(GEO.cyl, bmat(0xff4a6a)); an.scale.set(0.15, 5, 0.15); an.position.set(x, h + 2.7, z); g.add(an); }
      }
      // second row of bigger towers
      var m2 = this.lowQ ? 1 : 2;
      for (k = 0; k < m2; k++) {
        var w2 = 12, h2 = [50, 60, 72][Math.floor(Math.random() * 3)];
        var pc2 = pal[Math.floor(Math.random() * pal.length)], x2 = side * (32 + Math.random() * 18), z2 = ((k + 0.5) / m2 - 0.5) * TILE;
        var b2 = new THREE.Mesh(towerGeo(w2, h2), towerMat(pc2)); b2.position.set(x2, h2 / 2, z2); g.add(b2);
        var c2 = new THREE.Mesh(GEO.box, bmat(pc2)); c2.scale.set(w2 + 0.6, 0.6, w2 + 0.6); c2.position.set(x2, h2 + 0.3, z2); g.add(c2);
      }
      // neon pylons along the road
      for (i = 0; i < 2; i++) {
        var pc3 = pal[(i + (side > 0 ? 1 : 0)) % pal.length], pz = -TILE / 2 + 7.5 + i * 15;
        var pole = new THREE.Mesh(GEO.box, bmat(0x151a50)); pole.scale.set(0.16, 3.4, 0.16); pole.position.set(side * 5.2, 1.7, pz); g.add(pole);
        var lamp = new THREE.Mesh(GEO.box, bmat(pc3)); lamp.scale.set(0.5, 0.5, 0.5); lamp.position.set(side * 5.2, 3.6, pz); g.add(lamp);
        var ring = new THREE.Mesh(holoGeos()[3], holoMat(pc3)); ring.scale.setScalar(0.55); ring.position.set(side * 5.2, 3.6, pz); ring.rotation.x = PI / 2; g.add(ring); tile.anim.push({ m: ring, ry: 0, rz: 3, by: 0, y0: 3.6, ph: 0 });
      }
      // floating holograms, windows and notifications
      var nh = this.lowQ ? 1 : 2;
      for (i = 0; i < nh; i++) {
        var hx = side * (7.5 + Math.random() * 4), hy = 5 + Math.random() * 7, hz = (Math.random() - 0.5) * TILE;
        if (Math.random() < 0.5) {
          var hm = new THREE.Mesh(holoGeos()[Math.floor(Math.random() * 5)], holoMat(pal[Math.floor(Math.random() * pal.length)]));
          hm.scale.setScalar(1.1 + Math.random() * 1.1); hm.position.set(hx, hy, hz); g.add(hm); tile.anim.push({ m: hm, ry: 0.8, rz: 0.4, by: 0.4, y0: hy, ph: Math.random() * 6 });
          var hb = new THREE.Mesh(GEO.cyl, beamMat(pal[0])); hb.scale.set(0.5, hy, 0.5); hb.position.set(hx, hy / 2, hz); g.add(hb);
        } else {
          var kind = ['browser', 'ad', 'chart'][Math.floor(Math.random() * 3)];
          var ww = 3.6 + Math.random() * 1.6, wm = new THREE.Mesh(new THREE.PlaneGeometry(ww, ww * 0.81), windowMat(kind));
          wm.position.set(hx + side * 1, hy, hz); wm.rotation.y = side < 0 ? 0.55 : -0.55; g.add(wm); tile.anim.push({ m: wm, ry: 0, rz: 0, by: 0.35, y0: hy, ph: Math.random() * 6 });
        }
      }
      if (Math.random() < 0.6) {
        var nm = new THREE.Mesh(new THREE.PlaneGeometry(3, 0.75), notifMat(Math.floor(Math.random() * 4)));
        var ny = 3 + Math.random() * 5; nm.position.set(side * (6.6 + Math.random() * 2), ny, (Math.random() - 0.5) * TILE); nm.rotation.y = side < 0 ? 0.9 : -0.9; g.add(nm); tile.anim.push({ m: nm, ry: 0, rz: 0, by: 0.25, y0: ny, ph: Math.random() * 6 });
      }
      // glowing data beams
      if (Math.random() < 0.55) { var bx = side * (14 + Math.random() * 20), bm2 = new THREE.Mesh(GEO.cyl, beamMat(pal[Math.floor(Math.random() * pal.length)])); bm2.scale.set(0.35, 90, 0.35); bm2.position.set(bx, 45, (Math.random() - 0.5) * TILE); g.add(bm2); }
    }, this);
  };

  P.rebuildTiles = function (pz) {
    for (var i = 0; i < NT; i++) {
      var t = this.tiles[i]; t.z = pz + 15 - i * TILE; t.group.position.z = t.z;
      this._buildDecor(t, this.themeAtDist(this.dist + (pz - t.z)));
    }
  };

  /* =====================================================================
     OBSTACLES
     ===================================================================== */
  var BUS_COLORS = [0x35e0ff, 0xff4fd0, 0x9d6bff, 0xffa24a, 0x6dff8e];
  function texBox(w, h, d, side, front, x, y, z, back) {
    var m = new THREE.Mesh(GEO.box, [side, side, side, side, front, back || front]); m.scale.set(w, h, d); m.position.set(x, y, z); return m;
  }
  var _wire = null;
  function wireMat() { return _wire || (_wire = new THREE.MeshBasicMaterial({ color: 0xffffff, wireframe: true, transparent: true, opacity: 0.55 })); }
  P._addObstacle = function (kind, lane, z, wallD) {
    var x = LANES[lane], g = new THREE.Group(), ob = { kind: kind, lane: lane, x: x, vz: 0, mesh: g, hw: 1.0, y0: 0, y1: 1, hd: 0.5, zc: z - 0.5 }, i, c;
    if (kind === 'low') {
      var v = pick(['usb', 'rack', 'error', 'notif']);
      if (v === 'usb') { // giant USB stick lying across the lane
        g.add(part('box', G.mat(0x35e0ff, { emissive: 0x0b5a70 }), 1.5, 0.6, 0.85, -0.2, 0.32, 0, 0.05));
        g.add(part('box', 0xcfd8dc, 0.62, 0.4, 0.55, 0.85, 0.32, 0, 0.04));
        g.add(part('box', 0x222244, 0.1, 0.16, 0.3, 0.85, 0.32, 0.3));
        g.add(part('sph', 0x6dff8e, 0.12, 0.12, 0.12, -0.7, 0.66, 0.25, 0, true));
        g.add(part('box', 0xffffff, 0.5, 0.05, 0.3, -0.2, 0.64, 0, 0, true));
      } else if (v === 'rack') { // low server unit with blinking lights
        g.add(part('box', G.mat(0x1c1c3c), 1.9, 0.9, 0.85, 0, 0.45, 0, 0.05));
        for (i = 0; i < 4; i++) { g.add(part('box', i % 2 ? 0xff4fd0 : 0x35e0ff, 1.5, 0.06, 0.04, -0.1, 0.18 + i * 0.2, 0.44, 0, true)); }
        g.add(part('sph', 0x6dff8e, 0.1, 0.1, 0.1, 0.78, 0.75, 0.44, 0, true)); g.add(part('sph', 0xff3b4a, 0.1, 0.1, 0.1, 0.78, 0.5, 0.44, 0, true));
      } else if (v === 'error') { // 404 error sign
        var dk = bmat(0x2a0a22);
        g.add(texBox(2.0, 0.95, 0.28, dk, errMat(), 0, 0.475, 0));
        g.add(part('box', 0xff3b4a, 2.1, 0.08, 0.34, 0, 0.96, 0)); g.add(part('box', 0x35e0ff, 0.5, 0.1, 0.36, 0.5, 0.7, 0, 0, true));
        for (i = -1; i <= 1; i += 2) g.add(part('box', 0x3a2a70, 0.12, 0.25, 0.4, i * 0.85, 0.12, 0));
      } else { // stack of notification bubbles
        var sd = bmat(0x1d1260), k0 = Math.floor(Math.random() * 4);
        for (i = 0; i < 3; i++) g.add(texBox(1.9, 0.3, 0.45, sd, notifMat(k0 + i), (i - 1) * 0.08, 0.17 + i * 0.32, 0));
      }
      ob.hw = 1.0; ob.y1 = 0.95; ob.hd = 0.5; ob.zc = z - 0.5;
    } else if (kind === 'barrel') { // rolling virus ball
      var body = new THREE.Group(); body.position.y = 0.55; g.add(body);
      body.add(part('sph', G.mat(0xff2a5a, { emissive: 0x6a0a22 }), 0.5, 0.5, 0.5, 0, 0, 0, 0.06));
      var nrm = new THREE.Vector3(), YA2 = new THREE.Vector3(0, 1, 0);
      for (i = 0; i < 12; i++) {
        var ph = Math.acos(1 - 2 * (i + 0.5) / 12), th = PI * (1 + Math.sqrt(5)) * i; nrm.set(Math.sin(ph) * Math.cos(th), Math.cos(ph), Math.sin(ph) * Math.sin(th));
        var sp = part('cone', 0xffe14a, 0.13, 0.34, 0.13, 0, 0, 0, 0, true); sp.position.copy(nrm).multiplyScalar(0.58); sp.quaternion.setFromUnitVectors(YA2, nrm); body.add(sp);
      }
      body.add(part('sph', 0xffffff, 0.14, 0.17, 0.08, -0.17, 0.1, 0.46)); body.add(part('sph', 0xffffff, 0.14, 0.17, 0.08, 0.17, 0.1, 0.46));
      body.add(part('sph', 0x120a1f, 0.06, 0.08, 0.05, -0.17, 0.1, 0.52)); body.add(part('sph', 0x120a1f, 0.06, 0.08, 0.05, 0.17, 0.1, 0.52));
      ob.body = body; ob.hw = 0.6; ob.y1 = 1.1; ob.hd = 0.55; ob.zc = z - 0.55; ob.vz = 7;
    } else if (kind === 'beam' && Math.random() < 0.65) { // ad banner stretched between two posts - slide under it
      for (i = -1; i <= 1; i += 2) { g.add(part('cyl', 0x2a2a60, 0.14, 2.5, 0.14, i * 1.18, 1.25, 0, 0.05)); g.add(part('sph', 0x35e0ff, 0.2, 0.2, 0.2, i * 1.18, 2.55, 0, 0, true)); }
      g.add(texBox(2.4, 0.95, 0.12, bmat(0x1b1060), bannerMat(Math.floor(Math.random() * 6)), 0, 1.55, 0));
      g.add(part('box', 0x35e0ff, 2.4, 0.06, 0.16, 0, 2.05, 0, 0, true)); g.add(part('box', 0xff4fd0, 2.4, 0.06, 0.16, 0, 1.05, 0, 0, true));
      ob.hw = 1.2; ob.y0 = 0.95; ob.y1 = 2.2; ob.hd = 0.25; ob.zc = z - 0.4;
    } else if (kind === 'beam') { // firewall gate - slide under it
      for (i = -1; i <= 1; i += 2) { g.add(part('cyl', 0x2a2a60, 0.16, 2.7, 0.16, i * 1.15, 1.35, 0, 0.05)); g.add(part('sph', 0xff7a2a, 0.22, 0.22, 0.22, i * 1.15, 2.75, 0, 0, true)); }
      g.add(texBox(2.5, 1.2, 0.35, bmat(0x2a0a08), fireMat(), 0, 1.55, 0));
      g.add(part('box', 0xff7a2a, 2.5, 0.1, 0.4, 0, 0.98, 0, 0, true));
      var fl = new THREE.Mesh(GEO.box, beamMat(0xff5a2a)); fl.scale.set(2.3, 0.9, 0.2); fl.position.set(0, 0.5, 0); g.add(fl);
      ob.hw = 1.15; ob.y0 = 0.95; ob.y1 = 2.2; ob.hd = 0.3; ob.zc = z - 0.4;
    } else { // wall: a hover-truck or a giant pop-up ad - change lanes!
      var D = wallD, col = pick(BUS_COLORS);
      if (D > 5) { // server row - a long wall of racks
        g.add(part('box', G.mat(0x1c1c3c), 2.0, 2.6, D, 0, 1.45, 0, 0.07));
        for (i = -1; i <= 1; i += 2) for (var q = 0; q < 3; q++) g.add(part('box', col, 0.05, 0.12, D * 0.9, i * 1.02, 0.6 + q * 0.8, 0, 0, true));
        var fp = new THREE.Mesh(new THREE.PlaneGeometry(1.9, 2.4), rackMat()); fp.position.set(0, 1.45, D / 2 + 0.02); g.add(fp);
        g.add(part('box', col, 2.1, 0.12, D + 0.1, 0, 2.78, 0, 0, true));
        var ug = new THREE.Mesh(GEO.box, beamMat(col)); ug.scale.set(2.3, 0.4, D + 0.4); ug.position.y = 0.2; g.add(ug);
      } else { // pop-up ad block
        g.add(texBox(2.0, 2.5, D, circuitMat(), circuitMat(), 0, 1.45, 0));
        var adm = new THREE.Mesh(new THREE.PlaneGeometry(1.95, 2.4), windowMat('ad')); adm.position.set(0, 1.45, D / 2 + 0.02); g.add(adm);
        g.add(part('box', col, 2.1, 0.12, D + 0.1, 0, 2.7, 0, 0, true));
        var wb = new THREE.Mesh(GEO.box, wireMat()); wb.scale.set(2.1, 2.6, D + 0.1); wb.position.y = 1.45; g.add(wb);
      }
      ob.hw = 1.0; ob.y1 = 2.7; ob.hd = D / 2; ob.zc = z - D / 2;
    }
    g.position.set(x, 0, ob.zc);
    this.root.add(g); this.obstacles.push(ob);
    return ob;
  };

  /* ---------- pickups ---------- */
  P._makeItem = function (type) {
    var g = new THREE.Group(), it = { type: type, mesh: g, x: 0, y: 0, z: 0, spin: Math.random() * 6 };
    if (type === 'coin') {
      var d = part('box', G.mat(0x35e0ff, { emissive: 0x0a5a7a }), 0.4, 0.4, 0.4, 0, 0, 0, 0.03); d.rotation.set(0.5, 0.4, 0); g.add(d);   // data packet: glowing cube with a bright core
      var d2 = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.2, 0.2), new THREE.MeshBasicMaterial({ color: 0xeaffff })); d2.rotation.copy(d.rotation); g.add(d2);
      it.value = 1;
    } else if (type === 'cash') {
      for (var i = 0; i < 3; i++) { var blk = part('box', G.mat(i === 1 ? 0xff4fd0 : 0x35e0ff, { emissive: i === 1 ? 0x6a0f55 : 0x0a5a7a }), 0.62, 0.2, 0.62, 0, -0.26 + i * 0.26, 0, i === 0 ? 0.04 : 0); blk.rotation.y = i * 0.35; g.add(blk); }   // big data chunk: stack of blocks
      g.add(new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.9, 0.22), new THREE.MeshBasicMaterial({ color: 0xeaffff })));
      it.value = 10;
    } else if (type === 'magnet') {
      var arch = new THREE.Mesh(new THREE.TorusGeometry(0.3, 0.11, 10, 20, PI), G.mat(0xff3b4a, { emissive: 0x500000 })); arch.position.y = -0.05; g.add(arch);
      [-1, 1].forEach(function (s) { var t = part('cyl', 0xf1f1f1, 0.11, 0.2, 0.11, s * 0.3, -0.07, 0); g.add(t); });
      g.scale.setScalar(1.5);
    } else if (type.indexOf('cup_') === 0) { // special cupcakes: pink = shield, purple = speed + 2x coins, blue = motorbike
      var CC = { cup_pink: [0xff5fb5, 0xffd0e8, 0x7a1f55], cup_purple: [0xa45bff, 0xe0c8ff, 0x421a7a], cup_blue: [0x3fa9ff, 0xcfeaff, 0x0e3f7a] }[type];
      var wr = part('cone', G.mat(CC[1]), 0.36, 0.38, 0.36, 0, -0.16, 0, 0.03); wr.rotation.x = PI; g.add(wr);
      for (var ws = 0; ws < 6; ws++) { var st = part('box', G.mat(CC[0]), 0.05, 0.3, 0.02, Math.sin(ws * 1.05) * 0.26, -0.16, Math.cos(ws * 1.05) * 0.26); st.rotation.y = ws * 1.05; g.add(st); }
      g.add(part('sph', G.mat(CC[0], { emissive: CC[2] }), 0.4, 0.2, 0.4, 0, 0.06, 0, 0.03));
      g.add(part('sph', G.mat(CC[0], { emissive: CC[2] }), 0.3, 0.17, 0.3, 0, 0.23, 0, 0.03));
      g.add(part('sph', G.mat(CC[0], { emissive: CC[2] }), 0.19, 0.15, 0.19, 0, 0.38, 0, 0.03));
      g.add(part('sph', G.mat(0xff2a3a, { emissive: 0x6a0a14 }), 0.08, 0.08, 0.08, 0, 0.52, 0));
      for (var sp = 0; sp < 7; sp++) g.add(part('box', 0xffffff, 0.03, 0.03, 0.07, Math.sin(sp * 2.3) * 0.28, 0.1 + (sp % 3) * 0.12, Math.cos(sp * 2.3) * 0.28, 0, true));
      var halo = new THREE.Mesh(new THREE.TorusGeometry(0.62, 0.05, 6, 28), new THREE.MeshBasicMaterial({ color: CC[0], transparent: true, opacity: 0.85, blending: THREE.AdditiveBlending, depthWrite: false })); g.add(halo); it.ring = halo;
      var bm = new THREE.Mesh(GEO.cyl, new THREE.MeshBasicMaterial({ color: CC[0], transparent: true, opacity: 0.3, blending: THREE.AdditiveBlending, depthWrite: false })); bm.scale.set(0.45, 7, 0.45); bm.position.y = 3.2; g.add(bm);
      g.scale.setScalar(1.7); it.big = true;
    } else { // shield
      g.add(part('dode', G.mat(0x35c2ff, { emissive: 0x0a4a70 }), 0.42, 0.5, 0.42, 0, 0, 0, 0.04));
      var ring = new THREE.Mesh(new THREE.TorusGeometry(0.62, 0.04, 6, 24), G.basic(0xbff0ff)); g.add(ring); it.ring = ring;
    }
    return it;
  };
  P._addItem = function (type, x, y, z) {
    var it = (this.pool[type] && this.pool[type].pop()) || this._makeItem(type);
    it.x = x; it.y = y; it.z = z; it.mesh.position.set(x, y, z); it.mesh.visible = true;
    this.root.add(it.mesh); this.items.push(it); return it;
  };
  P._removeItem = function (idx) {
    var it = this.items[idx]; this.root.remove(it.mesh); this.items.splice(idx, 1);
    if (this.pool[it.type]) this.pool[it.type].push(it);
  };

  /* =====================================================================
     SPAWNER - makes one "row" of obstacles + a coin trail leading to it
     ===================================================================== */
  /* every cupSeconds a special cupcake appears in a different lane than last time */
  P._spawnCupcake = function (pz) {
    var types = ['cup_pink', 'cup_purple', 'cup_blue'], type = pick(types), lanes = [0, 1, 2].filter(function (l) { return l !== this.cupLane; }, this), i, j, k;
    lanes.sort(function () { return Math.random() - 0.5; });
    var zoffs = [95, 80, 65, 110];
    for (j = 0; j < zoffs.length; j++) {
      var z = pz - zoffs[j];
      for (i = 0; i < lanes.length; i++) {
        var L = lanes[i], clash = false;
        for (k = 0; k < this.obstacles.length; k++) { var ob = this.obstacles[k]; if (ob.lane === L && Math.abs(ob.zc - z) < ob.hd + 6) { clash = true; break; } }
        if (clash) continue;
        for (k = this.items.length - 1; k >= 0; k--) { var it = this.items[k]; if ((it.type === 'coin' || it.type === 'cash') && Math.abs(it.z - z) < 3.5 && Math.abs(it.x - LANES[L]) < 1.2) this._removeItem(k); }
        this._addItem(type, LANES[L], 0.95, z);
        this.cupLane = L; this.cupN++; this.cupLast = { type: type, lane: L };
        return true;
      }
    }
    return false;
  };
  P._pickOther = function (d) {
    var wallP = d < 0.08 ? 0 : 0.14 + 0.36 * d, r = Math.random();
    if (r < wallP) return 'wall';
    return r < wallP + (1 - wallP) * 0.5 ? 'low' : 'beam';
  };
  P._spawnRow = function () {
    var v = this.curSpeed, d = this.diff, z = this.nextRowZ, rnd = Math.random, prevL = this.prevLane, i;
    var r = rnd(), L = Math.max(0, Math.min(2, prevL + (r < 0.3 ? -1 : r < 0.6 ? 0 : 1)));
    var tutorial = -z < 160;
    var coinOnly = rnd() < (tutorial ? 0.42 : 0.26 - 0.18 * d);
    var kinds = [null, null, null], wallD = rnd() < 0.55 ? 7 : 4.5, hasBarrel = false, depth = 1;
    if (!coinOnly) {
      var rr = rnd();
      kinds[L] = rr < 0.2 - 0.1 * d ? null : rr < 0.62 ? 'low' : 'beam';
      if (kinds[L] === 'low' && d > 0.25 && rnd() < 0.3) kinds[L] = 'barrel';
      var extra = tutorial ? 0.05 : 0.3 + 0.45 * d;
      for (i = 0; i < 3; i++) if (i !== L && rnd() < extra) kinds[i] = this._pickOther(tutorial ? 0 : d);
    }
    // an arc of coins needs room; a wall needs its full depth
    for (i = 0; i < 3; i++) {
      if (kinds[i] === 'wall') depth = Math.max(depth, wallD);
      if (kinds[i] === 'barrel') hasBarrel = true;
    }
    if (kinds[L] === 'low') depth = Math.max(depth, 4.5);
    if (coinOnly) depth = 8;
    for (i = 0; i < 3; i++) if (kinds[i]) this._addObstacle(kinds[i], i, z, wallD);

    /* ----- coins: a trail from the end of the previous row into the ideal lane ----- */
    var zs = this.prevEndZ - 2.5, ze = z + (kinds[L] === 'low' ? 6 : 4), n, t, cx, cz;
    if (coinOnly) ze = z - 6;
    n = Math.floor((zs - ze) / 2.1);
    var cashAt = rnd() < 0.12 ? Math.floor(n / 2) : -1;
    for (i = 0; i <= n && n >= 1; i++) {
      t = i / n; cz = zs - (zs - ze) * t; cx = lerp(LANES[prevL], LANES[L], smooth(0, 0.45, t));
      if (i === cashAt) this._addItem('cash', cx, 0.95, cz); else this._addItem('coin', cx, 0.8, cz);
    }
    if (kinds[L] === 'low') for (i = 0; i < 5; i++) this._addItem('coin', LANES[L], 0.8 + 1.3 * Math.sin(PI * i / 4), z + 3.6 - i * 1.9);
    if (kinds[L] === 'beam') for (i = 0; i < 3; i++) this._addItem('coin', LANES[L], 0.5, z + 1.8 - i * 2.2);
    // power-ups
    if (-z > this.nextPowerAt) {
      this._addItem(rnd() < 0.55 ? 'magnet' : 'shield', LANES[L], 1.0, z + 8);
      this.nextPowerAt += 420 + rnd() * 380;
    }
    var gap = v * (0.95 - 0.4 * d) + 3 + (hasBarrel ? v * 0.4 : 0);
    this.prevEndZ = z - depth;
    this.nextRowZ = z - depth - gap;
    this.prevLane = L;
  };

  /* =====================================================================
     RESET / UPDATE
     ===================================================================== */
  P.clear = function () {
    var i;
    for (i = 0; i < this.obstacles.length; i++) this.root.remove(this.obstacles[i].mesh);
    this.obstacles.length = 0;
    for (i = this.items.length - 1; i >= 0; i--) this._removeItem(i);
  };
  P.reset = function (pz, fullRebuild) {
    this.clear();
    this.nextRowZ = pz - 75; this.prevEndZ = pz - 25; this.prevLane = 1; this.nextPowerAt = 350; this.combo = 0; this.cupT = 0; this.cupLane = -1; this.cupN = 0;
    if (fullRebuild) { this.dist = 0; this.applyTheme(0); this.rebuildTiles(pz); }
  };

  P.update = function (dt, pz, dist, speed, active, diff) {
    var i, c;
    this.time += dt; this.dist = dist; this.curSpeed = speed; this.diff = diff;
    this.applyTheme(dist);
    // ground follows the player; textures slide so it looks fixed to the world
    var cz = pz - 130;
    this.track.position.z = cz; this.grass.position.z = cz;
    this.trackTex.offset.y = ((-cz / 8) % 1 + 1) % 1;
    this.grassTex.offset.y = ((-cz / 32) % 1 + 1) % 1;
    this.curbs[0].position.z = cz; this.curbs[1].position.z = cz; this.glows[0].position.z = cz; this.glows[1].position.z = cz;
    this.laneTex.offset.y = ((-cz / 24) % 1 + 1) % 1;   // (lanes share one texture: look like moving traffic as you run)
    for (i = 0; i < this.lanes.length; i++) { this.lanes[i].m.position.z = cz; if (this.lanes[i].rail) this.lanes[i].rail.position.z = cz; }
    // animated scenery (holograms spin, windows bob)
    for (i = 0; i < NT; i++) {
      var an = this.tiles[i].anim; if (!an) continue;
      for (var q = 0; q < an.length; q++) { var a = an[q]; a.m.rotation.y += a.ry * dt; a.m.rotation.z += a.rz * dt; if (a.by) a.m.position.y = a.y0 + Math.sin(this.time * 1.3 + a.ph) * a.by; }
    }
    for (i = 0; i < this.clouds.length; i++) { c = this.clouds[i]; c.position.y = c.userData.y0 + Math.sin(this.time * 0.7 + c.userData.ph) * 1.2; }
    // data motes stream toward the player
    var mp = this.motes.geometry.attributes.position, ma = mp.array, mv = this.moteV, N = mv.length;
    for (i = 0; i < N; i++) {
      ma[i * 3 + 2] += (mv[i] + speed * 0.35) * dt; ma[i * 3 + 1] += mv[i] * 0.12 * dt;
      if (ma[i * 3 + 2] > pz + 22) { ma[i * 3 + 2] -= 250; ma[i * 3] = pz * 0 + (Math.random() - 0.5) * 90; ma[i * 3 + 1] = Math.random() * 38; }
      if (ma[i * 3 + 1] > 40) ma[i * 3 + 1] = 0.3;
    }
    mp.needsUpdate = true;
    // recycle scenery tiles that fell behind
    for (i = 0; i < NT; i++) {
      var t = this.tiles[i];
      if (t.z - TILE / 2 > pz + 34) {
        t.z -= NT * TILE; t.group.position.z = t.z;
        this._buildDecor(t, this.themeAtDist(dist + (pz - t.z)));
      }
    }
    for (i = 0; i < this.clouds.length; i++) { c = this.clouds[i]; if (c.position.z > pz + 90) { c.position.z -= 460; c.position.x = (Math.random() < 0.5 ? -1 : 1) * (30 + Math.random() * 130); } }
    for (i = 0; i < this.hills.length; i++) { c = this.hills[i]; if (c.position.z > pz + 90) { c.position.z -= 494; c.position.x = (Math.random() < 0.5 ? -1 : 1) * (75 + Math.random() * 130); } }
    if (active) { while (this.nextRowZ > pz - SPAWN_AHEAD) this._spawnRow(); this.cupT += dt; if (this.cupT >= this.cupEvery && this._spawnCupcake(pz)) this.cupT = 0; }
    // moving barrels + cleanup
    for (i = this.obstacles.length - 1; i >= 0; i--) {
      var ob = this.obstacles[i];
      if (ob.vz) { ob.zc += ob.vz * dt; ob.mesh.position.z = ob.zc; ob.body.rotation.x += ob.vz * dt / 0.5; }
      if (ob.zc - ob.hd > pz + 16) { this.root.remove(ob.mesh); this.obstacles.splice(i, 1); }
    }
    for (i = this.items.length - 1; i >= 0; i--) {
      var it = this.items[i];
      it.mesh.rotation.y += dt * (it.type === 'cash' ? 2 : 3.5);
      it.mesh.position.y = it.y + Math.sin(this.time * 4 + it.spin) * 0.09;
      if (it.ring) it.ring.rotation.x += dt * 2;
      if (it.z > pz + 14) this._removeItem(i);
    }
    for (i = 0; i < this.particles.length; i++) {
      var p = this.particles[i]; if (p.life <= 0) continue;
      p.life -= dt; if (p.life <= 0) { p.m.visible = false; continue; }
      p.vy -= p.g * dt; p.m.position.x += p.vx * dt; p.m.position.y = Math.max(0.02, p.m.position.y + p.vy * dt); p.m.position.z += p.vz * dt;
      p.m.scale.multiplyScalar(1 - dt * 1.4);
    }
  };
  /* keep sky/sun/stars centred on the camera (call right before rendering) */
  P.syncSky = function () {
    var cp = this.camera.position;
    this.sky.position.copy(cp); this.stars.position.copy(cp);
    this.sun.position.set(cp.x - 110, cp.y + 100, cp.z - 340); this.globe.rotation.y += 0.002;
  };

  /* =====================================================================
     COLLISIONS
     ===================================================================== */
  P.checkHit = function (px, py, h, pz) {
    for (var i = 0; i < this.obstacles.length; i++) {
      var ob = this.obstacles[i];
      if (Math.abs(pz - ob.zc) > ob.hd + 0.4) continue;
      var penX = Math.min(px + 0.34, ob.x + ob.hw) - Math.max(px - 0.34, ob.x - ob.hw); if (penX <= 0.03) continue;
      var penY = Math.min(py + h, ob.y1) - Math.max(py, ob.y0); if (penY <= 0.05) continue;
      var penZ = Math.min(pz + 0.3, ob.zc + ob.hd) - Math.max(pz - 0.3, ob.zc - ob.hd); if (penZ <= 0) continue;
      return { ob: ob, side: penX < penZ && penX < 0.55 };
    }
    return null;
  };
  P.removeObstacle = function (ob) {
    var i = this.obstacles.indexOf(ob); if (i >= 0) { this.root.remove(ob.mesh); this.obstacles.splice(i, 1); }
  };
  /* pick up coins / cash / power-ups. magnet pulls coins in. cb(item) is called per pickup */
  P.collect = function (px, py, h, pz, magnet, dt, cb) {
    for (var i = this.items.length - 1; i >= 0; i--) {
      var it = this.items[i];
      if (magnet && (it.type === 'coin' || it.type === 'cash')) {
        var dx = px - it.x, dy = (py + h * 0.5) - it.y, dz = pz - it.z, dd = Math.sqrt(dx * dx + dy * dy + dz * dz);
        if (dd < 11 && dd > 0.01) { var s = Math.min(dd, (22 + (11 - dd) * 3) * dt) / dd; it.x += dx * s; it.y += dy * s; it.z += dz * s; it.mesh.position.x = it.x; it.mesh.position.z = it.z; }
      }
      if (Math.abs(it.z - pz) < 0.85 && Math.abs(it.x - px) < 0.9 && it.y > py - 0.4 && it.y < py + h + 0.4) {
        var picked = it; this._removeItem(i); cb(picked);
      }
    }
  };
})();
