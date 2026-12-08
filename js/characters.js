/* ===================================================================
   WILD RUSH - characters, hats and enemies
   Everything is built from simple 3D shapes (spheres, capsules, cones)
   with a thick dark outline, which gives the 3D "cartoon movie" look.
   No image files are needed.
   =================================================================== */
(function () {
  'use strict';
  var G = (window.G = window.G || {});
  var PI = Math.PI, V3 = THREE.Vector3;
  var ZA = new V3(0, 0, 1), YA = new V3(0, 1, 0);

  function rng(seed) { // small seeded random generator (same seed = same hair every time)
    var a = seed >>> 0;
    return function () { a |= 0; a = (a + 0x6D2B79F5) | 0; var t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  }

  /* ---------------- materials (toon shading = flat comic colour bands) ---------------- */
  var gradient = (function () {
    var data = new Uint8Array([105, 175, 255]);
    var t = new THREE.DataTexture(data, 3, 1, THREE.RedFormat);
    t.minFilter = t.magFilter = THREE.NearestFilter; t.generateMipmaps = false; t.needsUpdate = true;
    return t;
  })();
  G.gradient = gradient;
  var matCache = {}, basicCache = {};
  G.mat = function (color, extra) {
    var key = color + (extra ? JSON.stringify(extra) : '');
    return matCache[key] || (matCache[key] = new THREE.MeshToonMaterial(Object.assign({ color: color, gradientMap: gradient }, extra || {})));
  };
  G.basic = function (color, extra) {
    var key = color + (extra ? JSON.stringify(extra) : '');
    return basicCache[key] || (basicCache[key] = new THREE.MeshBasicMaterial(Object.assign({ color: color }, extra || {})));
  };
  var outlineMat = G.outlineMat = new THREE.MeshBasicMaterial({ color: 0x1d1033, side: THREE.BackSide });

  /* mesh + optional black outline (inverted hull). o.outline = thickness in world units */
  G.mk = function (geo, color, o) {
    o = o || {};
    var m = new THREE.Mesh(geo, color && color.isMaterial ? color : G.mat(color));
    m.castShadow = o.cast !== false;
    if (o.outline) {
      if (!geo.boundingSphere) geo.computeBoundingSphere();
      var r = geo.boundingSphere.radius || 1;
      var ol = new THREE.Mesh(geo, outlineMat);
      ol.scale.setScalar(1 + Math.min(0.4, (o.outline === true ? 0.04 : o.outline) / r));
      m.add(ol);
    }
    return m;
  };
  G.disposeTree = function (obj) {
    obj.traverse(function (n) { if (n.geometry) n.geometry.dispose(); });
  };

  function sphere(r, c, sx, sy, sz, o) { var m = G.mk(new THREE.SphereGeometry(r, 18, 14), c, o); m.scale.set(sx || 1, sy || 1, sz || 1); return m; }
  function capsule(r, len, c, o) { return G.mk(new THREE.CapsuleGeometry(r, Math.max(0.01, len), 4, 10), c, o); }
  function cone(r, h, c, o, seg) { return G.mk(new THREE.ConeGeometry(r, h, seg || 10), c, o); }
  function cyl(rt, rb, h, c, o, seg) { return G.mk(new THREE.CylinderGeometry(rt, rb, h, seg || 14), c, o); }
  function torus(R, t, c, o, arc) { return G.mk(new THREE.TorusGeometry(R, t, 8, 28, arc || PI * 2), c, o); }
  function box(w, h, d, c, o) { return G.mk(new THREE.BoxGeometry(w, h, d), c, o); }
  function put(m, x, y, z) { m.position.set(x, y, z); return m; }

  /* place something on a sphere surface at normal (nx, ny) and make it face outward */
  function onSurface(m, head, R, nx, ny, off) {
    var nz = Math.sqrt(Math.max(0, 1 - nx * nx - ny * ny));
    var n = new V3(nx, ny, nz).normalize();
    m.position.copy(n).multiplyScalar(R * (off || 1));
    m.quaternion.setFromUnitVectors(ZA, n);
    head.add(m); return m;
  }

  /* ---------------- CHARACTER DEFINITIONS ---------------- */
  G.CHARS = [
    { id: 'boy', name: 'Rocco', tag: 'The Wild Boy', color: '#ff8a1f', letter: 'R',
      perk: 'Super jumper: leaps higher', jump: 1.07,
      desc: 'Spiky hair, a huge grin and zero fear. Rocco has never met a gap he would not jump!',
      outfits: [
        { name: 'Jungle', top: 0x3bb54a, short: 0xc98a4b, hair: 0xff7a1a, band: 0xe53935, belt: 0x7b4a22 },
        { name: 'Lava', top: 0xe53935, short: 0x3a2a5a, hair: 0x3a2417, band: 0xffd54a, belt: 0xffd54a },
        { name: 'Frost', top: 0x35b8ff, short: 0xf4f9ff, hair: 0xdff5ff, band: 0x7c4dff, belt: 0x4a5a8a },
        { name: 'Hacker', top: 0x1b1b2e, short: 0x2e2e4a, hair: 0x6dff8e, band: 0x6dff8e, belt: 0x35e0ff },
        { name: 'Neon Racer', top: 0xff4fd0, short: 0x1a1a40, hair: 0x35e0ff, band: 0xffe14a, belt: 0xff4fd0 },
        { name: 'Gold Boss', top: 0xffd54a, short: 0x2a2a2a, hair: 0x1a1a1a, band: 0xffffff, belt: 0xe53935 }] },
    { id: 'girl', name: 'Zara', tag: 'The Wild Girl', color: '#a24bff', letter: 'Z',
      perk: 'Lightning feet: super fast lane changes', lane: 1.3,
      desc: 'Brave, bold and a little bit feral. Zara races through the jungle with her teal ponytail flying!',
      outfits: [
        { name: 'Tribal', top: 0xa24bff, skirt: 0xffb300, hair: 0x1ec8b9, band: 0xff5252, boot: 0x7b4a22 },
        { name: 'Sunset', top: 0xff5a8a, skirt: 0x3d2b8f, hair: 0x2e2250, band: 0xffd54a, boot: 0x3a2a5a },
        { name: 'Forest', top: 0x2ecc71, skirt: 0x8d5a2b, hair: 0xff6d00, band: 0xffffff, boot: 0x4a3320 },
        { name: 'Cyber', top: 0x1b1b2e, skirt: 0x35e0ff, hair: 0xff4fd0, band: 0x6dff8e, boot: 0x2a2a60 },
        { name: 'Pixel', top: 0x6dff8e, skirt: 0x7c4dff, hair: 0xffe14a, band: 0xff4fd0, boot: 0x1b1b2e },
        { name: 'Royal', top: 0xffffff, skirt: 0xd4a017, hair: 0x4a2a1a, band: 0xa24bff, boot: 0xd4a017 }] },
    { id: 'little', name: 'Mimi', tag: 'The Cutie', color: '#ff6fae', letter: 'M',
      perk: 'Lucky charm: every coin is worth 10% more', coin: 1.1,
      desc: 'Small, sparkly and super cheerful. Mimi giggles all the way to the bank!',
      outfits: [
        { name: 'Candy', top: 0xff7eb6, bow: 0xffe14a, hair: 0xffc94d, shoe: 0xe8365d },
        { name: 'Sky', top: 0x5cc8ff, bow: 0xffffff, hair: 0x7a4a2b, shoe: 0x2b5fd9 },
        { name: 'Mint', top: 0x5de0b0, bow: 0xff7eb6, hair: 0xff6f91, shoe: 0x7c4dff },
        { name: 'Galaxy', top: 0x4a2a9a, bow: 0x35e0ff, hair: 0xff4fd0, shoe: 0xffe14a },
        { name: 'Bubblegum', top: 0xff9ecb, bow: 0x6dff8e, hair: 0x7c4dff, shoe: 0x35e0ff },
        { name: 'Sunny', top: 0xffe14a, bow: 0xff4fd0, hair: 0x3a2417, shoe: 0xff7a1a }] }
  ];

  G.HATS = [
    { id: 'none', name: 'No hat', price: 0 },
    { id: 'party', name: 'Party Hat', price: 120 },
    { id: 'cap', name: 'Sporty Cap', price: 150 },
    { id: 'cat', name: 'Cat Ears', price: 200 },
    { id: 'top', name: 'Top Hat', price: 300 },
    { id: 'headset', name: 'Gamer Headset', price: 260 },
    { id: 'antenna', name: 'Wi-Fi Antenna', price: 350 },
    { id: 'crown', name: 'Golden Crown', price: 600 }
  ];

  /* ---------------- FACE ---------------- */
  function addFace(head, R, o) {
    var face = { eyes: [], brows: [], mouth: null };
    [-1, 1].forEach(function (sx) {
      var nx = sx * 0.34, ny = 0.1, nz = Math.sqrt(1 - nx * nx - ny * ny);
      var eg = new THREE.Group();
      eg.position.set(nx * R * 0.97, ny * R, nz * R * 0.97);
      eg.quaternion.setFromUnitVectors(ZA, new V3(nx, ny, nz));
      head.add(eg);
      var rw = R * 0.235 * o.eye, ir = R * 0.15 * o.eye;
      eg.add(sphere(rw, 0xffffff, 1, 1.2, 0.6, { outline: 0.02, cast: false }));
      eg.add(put(sphere(ir, o.iris, 1, 1.12, 0.5, { cast: false }), 0, -rw * 0.05, rw * 0.5));
      eg.add(put(sphere(ir * 0.52, 0x120a1f, 1, 1.1, 0.5, { cast: false }), 0, -rw * 0.05, rw * 0.5 + ir * 0.45));
      eg.add(put(sphere(ir * 0.3, 0xffffff, 1, 1, 0.6, { cast: false }), ir * 0.38, rw * 0.22, rw * 0.5 + ir * 0.62));
      if (o.sparkle) eg.add(put(sphere(ir * 0.17, 0xffffff, 1, 1, 0.6, { cast: false }), -ir * 0.3, -rw * 0.3, rw * 0.5 + ir * 0.6));
      face.eyes.push(eg);
      // eyebrow
      var bw = new THREE.Group(); onSurface(bw, head, R, sx * 0.34, 0.43, 1.01);
      var brow = capsule(R * 0.03, R * 0.17, o.brow, { cast: false });
      brow.rotation.z = PI / 2 + sx * o.browTilt; bw.add(brow); face.brows.push(bw);
      // cheek
      var ch = sphere(R * 0.12, o.cheek, 1, 0.8, 0.3, { cast: false });
      onSurface(ch, head, R, sx * 0.64, -0.2, 0.99);
      // ear
      var ear = sphere(R * 0.16, o.skin, 0.5, 1, 0.85, { outline: 0.02 });
      ear.position.set(sx * R * 0.97, -R * 0.02, -R * 0.02); head.add(ear);
      if (o.freckles) for (var i = 0; i < 3; i++) {
        var f = sphere(R * 0.018, 0xb06a45, 1, 1, 0.4, { cast: false, outline: false });
        onSurface(f, head, R, sx * (0.5 + i * 0.07), -0.12 - (i % 2) * 0.07, 1.0);
      }
    });
    onSurface(sphere(R * 0.085, o.nose, 1, 0.85, 0.9, { cast: false }), head, R, 0, -0.1, 1.0);
    // open smiling mouth
    var mouth = new THREE.Group(); onSurface(mouth, head, R, 0, -0.43, 1.015);
    var w = R * 0.22;
    mouth.add(new THREE.Mesh(new THREE.CircleGeometry(w, 20, PI, PI), G.basic(0x4a0f27)));
    var tongue = new THREE.Mesh(new THREE.CircleGeometry(w * 0.55, 14), G.basic(0xff6b8a)); tongue.scale.y = 0.62; tongue.position.set(0, -w * 0.6, 0.002); mouth.add(tongue);
    var teeth = new THREE.Mesh(new THREE.PlaneGeometry(w * 1.3, w * 0.3), G.basic(0xffffff)); teeth.position.set(0, -w * 0.15, 0.004); mouth.add(teeth);
    var lip = torus(w, R * 0.02, 0x3a0a1a, { cast: false }, PI); lip.rotation.z = PI; mouth.add(lip);
    var lip2 = capsule(R * 0.02, w * 2, 0x3a0a1a, { cast: false }); lip2.rotation.z = PI / 2; mouth.add(lip2);
    face.mouth = mouth;
    return face;
  }

  /* wild spiky hair made of cones scattered on the top of the head */
  function spikes(head, R, color, rnd, rings, lenMul) {
    var n = new V3();
    rings.forEach(function (rg) {
      for (var i = 0; i < rg.c; i++) {
        var a = (i / rg.c) * PI * 2 + rg.e * 0.13, e = rg.e * PI / 180;
        n.set(Math.cos(e) * Math.sin(a), Math.sin(e), Math.cos(e) * Math.cos(a)).normalize();
        if (n.z > 0.3 && n.y < 0.78) continue;
        var len = R * (0.5 + rnd() * 0.4) * (lenMul || 1);
        var c = cone(R * 0.18, len, color, { outline: 0.03, cast: false }, 6);
        c.position.copy(n).multiplyScalar(R * 0.93 + len * 0.42);
        c.quaternion.setFromUnitVectors(YA, n);
        head.add(c);
      }
    });
  }
  function hairCap(head, R, color) {
    var cap = sphere(R * 1.05, color, 1, 0.78, 1.0, { outline: 0.035, cast: false });
    cap.position.set(0, R * 0.38, -R * 0.2); head.add(cap); return cap;
  }

  /* ---------------- BODY PARTS ---------------- */
  function makeLeg(cfg, sx) {
    var o = cfg.leg || {}, g = new THREE.Group();
    g.position.set(sx * cfg.hipW, cfg.legLen, 0);
    var lowerLen = cfg.legLen - 0.1;
    g.add(put(capsule(cfg.legR, lowerLen - 2 * cfg.legR, o.legC || cfg.skin, { outline: 0.025 }), 0, -lowerLen / 2, 0));
    if (o.sockC) g.add(put(cyl(cfg.legR * 1.12, cfg.legR * 1.12, 0.16, o.sockC, { outline: 0.02 }, 10), 0, -cfg.legLen + 0.2, 0));
    if (o.shortLen) g.add(put(cyl(cfg.legR * 1.5, cfg.legR * 1.65, o.shortLen, o.shortC, { outline: 0.025 }, 12), 0, -o.shortLen / 2 + 0.03, 0));
    if (o.bootC) {
      g.add(put(cyl(cfg.legR * 1.4, cfg.legR * 1.55, 0.24, o.bootC, { outline: 0.025 }, 10), 0, -cfg.legLen + 0.2, 0));
      g.add(put(torus(cfg.legR * 1.5, cfg.legR * 0.5, 0xffffff, { outline: 0.015, cast: false }), 0, -cfg.legLen + 0.33, 0)).children[g.children.length - 1].rotation.x = PI / 2;
    }
    g.add(put(sphere(cfg.legR * 1.45, o.shoeC || o.bootC || cfg.skin, 1, 0.72, 1.55, { outline: 0.025 }), 0, -cfg.legLen + cfg.legR * 1.0, cfg.legR * 0.9));
    return g;
  }
  function makeArm(cfg, sx) {
    var o = cfg.arm || {}, g = new THREE.Group();
    g.position.set(sx * (cfg.torsoR + cfg.armR * 0.9), cfg.legLen + cfg.torsoH - cfg.armR * 1.8, 0);
    g.add(put(capsule(cfg.armR, cfg.armLen - 2 * cfg.armR - 0.04, o.armC || cfg.skin, { outline: 0.022 }), 0, -cfg.armLen / 2 + 0.02, 0));
    g.add(put(sphere(cfg.armR * 1.3, cfg.skin, 1, 1, 1, { outline: 0.022 }), 0, -cfg.armLen + 0.02, 0));
    if (o.cuffC) { var c = torus(cfg.armR * 1.1, cfg.armR * 0.38, o.cuffC, { outline: 0.012, cast: false }); c.rotation.x = PI / 2; c.position.y = -cfg.armLen + 0.12; g.add(c); }
    if (o.puffC) g.add(put(sphere(cfg.armR * 1.9, o.puffC, 1, 0.9, 1, { outline: 0.02 }), 0, -0.04, 0));
    return g;
  }
  function skeleton(cfg) {
    var root = new THREE.Group(), model = new THREE.Group(); root.add(model);
    var S = { root: root, model: model, cfg: cfg, sway: [], legs: [], arms: [] };
    var torso = capsule(cfg.torsoR, cfg.torsoH - 2 * cfg.torsoR, cfg.topColor, { outline: 0.035 });
    torso.scale.z = 0.85; torso.position.y = cfg.legLen + cfg.torsoH / 2 - 0.02; model.add(torso); S.torso = torso;
    var head = new THREE.Group(); head.position.y = cfg.legLen + cfg.torsoH + cfg.headR * 0.72; model.add(head); S.head = head;
    head.add(sphere(cfg.headR, cfg.skin, 1, 0.97, 0.97, { outline: 0.045 }));
    [-1, 1].forEach(function (sx) {
      var leg = makeLeg(cfg, sx); model.add(leg); S.legs.push(leg);
      var arm = makeArm(cfg, sx); model.add(arm); S.arms.push(arm);
    });
    return S;
  }
  function swayer(S, obj, base, amp, spd, off) { S.sway.push({ o: obj, base: base, amp: amp, spd: spd, off: off || 0 }); }

  /* ---------------- ROCCO - the wild boy ---------------- */
  function buildBoy(pal) {
    var rnd = rng(7);
    var cfg = { legLen: 0.5, torsoH: 0.62, torsoR: 0.25, headR: 0.4, armLen: 0.5, armR: 0.075, legR: 0.085, hipW: 0.14, skin: 0xf6b98f, topColor: pal.top,
      leg: { shortC: pal.short, shortLen: 0.27 }, arm: { cuffC: pal.band } };
    var S = skeleton(cfg), m = S.model, h = S.head, R = cfg.headR, i;
    // ragged hem on the tunic
    for (i = 0; i < 9; i++) {
      var a = i / 9 * PI * 2, c = cone(0.075, 0.17, pal.top, { cast: false, outline: 0.015 }, 5);
      c.rotation.x = PI; c.position.set(Math.sin(a) * 0.235, cfg.legLen + 0.02, Math.cos(a) * 0.2); m.add(c);
    }
    var belt = torus(0.245, 0.035, pal.belt, { outline: 0.015, cast: false }); belt.rotation.x = PI / 2; belt.scale.y = 0.86; belt.position.y = cfg.legLen + 0.1; m.add(belt);
    // tooth necklace
    var neck = torus(0.16, 0.014, 0xffffff, { cast: false }); neck.position.set(0, cfg.legLen + cfg.torsoH - 0.05, 0.06); neck.rotation.x = 0.9; m.add(neck);
    var tooth = cone(0.035, 0.1, 0xfff6d6, { outline: 0.01, cast: false }, 6); tooth.rotation.x = PI; tooth.position.set(0, cfg.legLen + cfg.torsoH - 0.16, 0.19); m.add(tooth);
    // little backpack with a tail (visible when running away from the camera!)
    var bp = sphere(0.19, 0x8a5a2b, 0.95, 1.05, 0.7, { outline: 0.03 }); bp.position.set(0, cfg.legLen + 0.33, -0.22); m.add(bp);
    var flap = sphere(0.17, 0xffd23f, 0.95, 0.5, 0.7, { outline: 0.02 }); flap.position.set(0, cfg.legLen + 0.45, -0.27); m.add(flap);
    var tail = capsule(0.03, 0.2, 0xffd23f, { cast: false }); tail.position.set(0, cfg.legLen + 0.12, -0.36); tail.rotation.x = 0.5; m.add(tail); swayer(S, tail, 0.5, 0.35, 1.5);
    // face + hair
    var face = addFace(h, R, { eye: 1.05, iris: 0x2f9e55, brow: 0x4a2a14, browTilt: 0.42, cheek: 0xff8a7a, nose: 0xe59b72, skin: cfg.skin, freckles: true });
    hairCap(h, R, pal.hair);
    spikes(h, R, pal.hair, rnd, [{ e: 32, c: 10 }, { e: 55, c: 8 }, { e: 78, c: 5 }], 1.15);
    // headband + feather
    var hb = torus(R * 0.9, R * 0.055, pal.band, { outline: 0.02, cast: false }); hb.rotation.x = PI / 2 + 0.12; hb.position.y = R * 0.5; h.add(hb);
    var fe = sphere(R * 0.3, 0xfff1c9, 0.22, 1, 0.12, { outline: 0.02, cast: false }); fe.position.set(R * 0.82, R * 0.82, -R * 0.1); fe.rotation.z = -0.55; h.add(fe);
    var fe2 = sphere(R * 0.28, pal.band, 0.14, 0.95, 0.14, { cast: false }); fe2.position.set(R * 0.83, R * 0.8, -R * 0.1); fe2.rotation.z = -0.55; h.add(fe2);
    swayer(S, fe, -0.55, 0.0, 0);
    S.face = face; S.hatR = R; S.hatLift = 0;
    return S;
  }

  /* ---------------- ZARA - the wild girl ---------------- */
  function buildGirl(pal) {
    var rnd = rng(21);
    var cfg = { legLen: 0.52, torsoH: 0.56, torsoR: 0.22, headR: 0.38, armLen: 0.48, armR: 0.068, legR: 0.08, hipW: 0.13, skin: 0xc98a5e, topColor: pal.top,
      leg: { bootC: pal.boot }, arm: { cuffC: pal.band } };
    var S = skeleton(cfg), m = S.model, h = S.head, R = cfg.headR, i;
    // zig-zag skirt
    var sk = cyl(0.2, 0.33, 0.26, pal.skirt, { outline: 0.03 }, 14); sk.position.y = cfg.legLen + 0.05; m.add(sk);
    for (i = 0; i < 10; i++) {
      var a = i / 10 * PI * 2, c = cone(0.07, 0.15, pal.skirt, { cast: false, outline: 0.015 }, 5);
      c.rotation.x = PI; c.position.set(Math.sin(a) * 0.3, cfg.legLen - 0.1, Math.cos(a) * 0.3); m.add(c);
    }
    var belt = torus(0.215, 0.04, 0xffd23f, { outline: 0.015, cast: false }); belt.rotation.x = PI / 2; belt.position.y = cfg.legLen + 0.2; m.add(belt);
    // fluffy shoulder fur
    var fur = sphere(0.14, 0xffffff, 1.2, 0.8, 1, { outline: 0.025 }); fur.position.set(0.2, cfg.legLen + cfg.torsoH - 0.03, 0); m.add(fur);
    // face + hair
    var face = addFace(h, R, { eye: 1.1, iris: 0xff7a1a, brow: 0x1b3f3a, browTilt: 0.32, cheek: 0xff7a7a, nose: 0xb8734c, skin: cfg.skin });
    hairCap(h, R, pal.hair);
    // bangs
    for (i = -2; i <= 2; i++) {
      var b = sphere(R * 0.2, pal.hair, 1, 1.2, 0.9, { outline: 0.025, cast: false });
      onSurface(b, h, R, i * 0.28, 0.68 - Math.abs(i) * 0.05, 1.02); h.add(b);
    }
    // long ponytail
    var tg = new THREE.Group(); tg.position.set(0, R * 0.62, -R * 0.88); h.add(tg);
    var knot = sphere(R * 0.2, pal.band, 1, 1, 1, { outline: 0.02, cast: false }); tg.add(knot);
    var tl = capsule(R * 0.24, R * 1.5, pal.hair, { outline: 0.03, cast: false }); tl.position.set(0, -R * 0.75, -R * 0.1); tg.add(tl);
    var tip = cone(R * 0.22, R * 0.55, pal.hair, { outline: 0.025, cast: false }); tip.rotation.x = PI; tip.position.set(0, -R * 1.65, -R * 0.1); tg.add(tip);
    swayer(S, tg, -0.25, 0.22, 2.0);
    // side locks
    [-1, 1].forEach(function (sx) {
      var l = capsule(R * 0.1, R * 0.5, pal.hair, { outline: 0.02, cast: false }); l.position.set(sx * R * 0.88, R * 0.05, R * 0.2); l.rotation.z = -sx * 0.15; h.add(l);
    });
    // headband + feathers
    var hb = torus(R * 0.9, R * 0.06, pal.band, { outline: 0.02, cast: false }); hb.rotation.x = PI / 2 + 0.1; hb.position.y = R * 0.5; h.add(hb);
    [0, 1].forEach(function (k) {
      var fe = sphere(R * 0.32, k ? 0xffffff : 0xffb300, 0.2, 1, 0.1, { outline: 0.02, cast: false });
      fe.position.set(-R * (0.78 + k * 0.1), R * (0.78 + k * 0.12), -R * 0.12); fe.rotation.z = 0.5 + k * 0.28; h.add(fe);
    });
    // war paint
    [-1, 1].forEach(function (sx) {
      [0, 1].forEach(function (k) {
        var p = capsule(R * 0.022, R * 0.15, 0xffffff, { cast: false, outline: false });
        var g = new THREE.Group(); onSurface(g, h, R, sx * 0.62, -0.28 - k * 0.08, 1.0); p.rotation.z = PI / 2 + 0.3 * sx; g.add(p);
      });
    });
    S.face = face; S.hatR = R;
    return S;
  }

  /* ---------------- MIMI - the cute little girl ---------------- */
  function buildLittle(pal) {
    var rnd = rng(33);
    var cfg = { legLen: 0.36, torsoH: 0.46, torsoR: 0.21, headR: 0.43, armLen: 0.4, armR: 0.062, legR: 0.07, hipW: 0.1, skin: 0xffd2b3, topColor: pal.top,
      leg: { sockC: 0xffffff, shoeC: pal.shoe }, arm: { puffC: pal.top } };
    var S = skeleton(cfg), m = S.model, h = S.head, R = cfg.headR, i;
    // poofy dress with frill
    var dress = cyl(0.14, 0.38, 0.38, pal.top, { outline: 0.03 }, 16); dress.position.y = cfg.legLen + 0.1; m.add(dress);
    var frill = torus(0.37, 0.05, 0xffffff, { outline: 0.02, cast: false }); frill.rotation.x = PI / 2; frill.position.y = cfg.legLen - 0.08; m.add(frill);
    for (i = 0; i < 6; i++) {
      var a = i / 6 * PI * 2 + 0.3, d = sphere(0.035, 0xffffff, 1, 1, 0.5, { cast: false, outline: false });
      d.position.set(Math.sin(a) * 0.3, cfg.legLen + 0.05 + (i % 2) * 0.1, Math.cos(a) * 0.3); d.lookAt(d.position.clone().multiplyScalar(2)); m.add(d);
    }
    // big sash bow on the back
    var bowBack = new THREE.Group(); bowBack.position.set(0, cfg.legLen + 0.26, -0.2); m.add(bowBack);
    [-1, 1].forEach(function (sx) { var w = cone(0.11, 0.26, pal.bow, { outline: 0.02, cast: false }, 8); w.rotation.z = sx * PI / 2; w.position.x = sx * 0.13; bowBack.add(w); });
    bowBack.add(sphere(0.05, pal.bow, 1, 1, 1, { outline: 0.02, cast: false }));
    // face + hair
    var face = addFace(h, R, { eye: 1.4, iris: 0x6a4cff, brow: 0x6b4423, browTilt: -0.22, cheek: 0xff6f8f, nose: 0xf0a98a, skin: cfg.skin, sparkle: true });
    hairCap(h, R, pal.hair);
    for (i = -3; i <= 3; i++) {
      var b = sphere(R * 0.18, pal.hair, 1, 1.25, 0.9, { outline: 0.025, cast: false });
      onSurface(b, h, R, i * 0.23, 0.7 - Math.abs(i) * 0.04, 1.02);
    }
    // pigtails with bows
    [-1, 1].forEach(function (sx) {
      var pg = new THREE.Group(); pg.position.set(sx * R * 0.92, R * 0.38, -R * 0.1); h.add(pg);
      pg.add(sphere(R * 0.2, pal.hair, 1, 1, 1, { outline: 0.025, cast: false }));
      var t = capsule(R * 0.2, R * 0.7, pal.hair, { outline: 0.03, cast: false }); t.position.set(sx * R * 0.12, -R * 0.45, -R * 0.05); pg.add(t);
      var tip = sphere(R * 0.21, pal.hair, 1, 1.2, 1, { outline: 0.025, cast: false }); tip.position.set(sx * R * 0.14, -R * 0.95, -R * 0.05); pg.add(tip);
      var bw = new THREE.Group(); bw.position.set(sx * R * 0.1, R * 0.22, R * 0.08); pg.add(bw);
      [-1, 1].forEach(function (s2) { var w = cone(R * 0.12, R * 0.3, pal.bow, { outline: 0.02, cast: false }, 8); w.rotation.z = s2 * PI / 2; w.position.x = s2 * R * 0.16; bw.add(w); });
      bw.add(sphere(R * 0.07, pal.bow, 1, 1, 1, { cast: false, outline: 0.015 }));
      swayer(S, pg, 0, 0.14, 2.3, sx);
    });
    // star clip
    var star = sphere(R * 0.09, 0xffe14a, 1, 1, 0.5, { cast: false, outline: 0.015 });
    onSurface(star, h, R, 0.5, 0.62, 1.03);
    S.face = face; S.hatR = R;
    return S;
  }

  var BUILDERS = [buildBoy, buildGirl, buildLittle];

  /* ---------------- HATS ---------------- */
  G.makeHat = function (id, R) {
    var g = new THREE.Group(), o = { outline: 0.03, cast: false }, i, c;
    if (id === 'party') {
      var H = R * 1.35, r0 = R * 0.58;
      c = cone(r0, H, 0xff5fa2, o, 18); c.position.y = R * 0.92 + H / 2 - R * 0.1; g.add(c);
      [0.28, 0.6].forEach(function (t) { var ring = torus(r0 * (1 - t) + 0.01, R * 0.045, 0xffe14a, { cast: false }); ring.rotation.x = PI / 2; ring.position.y = c.position.y - H / 2 + t * H; g.add(ring); });
      g.add(put(sphere(R * 0.14, 0xffe14a, 1, 1, 1, o), 0, R * 0.92 + H - R * 0.1, 0));
      g.rotation.z = 0.14;
    } else if (id === 'crown') {
      g.add(put(cyl(R * 0.64, R * 0.58, R * 0.32, 0xffc928, o, 12), 0, R * 0.95, 0));
      for (i = 0; i < 6; i++) {
        var a = i / 6 * PI * 2;
        c = cone(R * 0.13, R * 0.34, 0xffc928, o, 6); c.position.set(Math.sin(a) * R * 0.56, R * 1.24, Math.cos(a) * R * 0.56); g.add(c);
        g.add(put(sphere(R * 0.06, i % 2 ? 0xff3b6b : 0x35c2ff, 1, 1, 1, { cast: false }), Math.sin(a) * R * 0.56, R * 1.43, Math.cos(a) * R * 0.56));
      }
      g.add(put(sphere(R * 0.09, 0xff3b6b, 1, 1, 0.6, { cast: false }), 0, R * 0.98, R * 0.63));
    } else if (id === 'top') {
      g.add(put(cyl(R * 0.98, R * 0.98, R * 0.07, 0x23232f, o, 20), 0, R * 0.9, 0));
      g.add(put(cyl(R * 0.6, R * 0.66, R * 0.9, 0x23232f, o, 18), 0, R * 1.32, 0));
      var band = torus(R * 0.66, R * 0.06, 0xe53935, { cast: false }); band.rotation.x = PI / 2; band.position.y = R * 1.0; g.add(band);
      g.rotation.z = -0.1;
    } else if (id === 'cat') {
      var hb = torus(R * 0.66, R * 0.06, 0x2b2b3a, { outline: 0.02, cast: false }); hb.rotation.x = PI / 2; hb.position.y = R * 0.78; hb.scale.y = 1.0; g.add(hb);
      [-1, 1].forEach(function (sx) {
        var e = cone(R * 0.3, R * 0.55, 0x2b2b3a, o, 4); e.position.set(sx * R * 0.42, R * 1.18, -R * 0.1); e.rotation.z = -sx * 0.32; e.rotation.y = PI / 4; g.add(e);
        var ei = cone(R * 0.17, R * 0.35, 0xff8fb7, { cast: false }, 4); ei.position.set(sx * R * 0.42, R * 1.14, -R * 0.02); ei.rotation.z = -sx * 0.32; ei.rotation.y = PI / 4; g.add(ei);
      });
    } else if (id === 'headset') {
      var arc = G.mk(new THREE.TorusGeometry(R * 1.05, R * 0.07, 8, 24, PI), 0x2b2b3a, { outline: 0.02, cast: false }); arc.position.y = R * 0.02; g.add(arc);
      [-1, 1].forEach(function (sx) { var cup = put(cyl(R * 0.3, R * 0.3, R * 0.24, 0xff4fd0, o, 14), sx * R * 1.07, 0, 0); cup.rotation.z = PI / 2; g.add(cup); });
      var mic = put(cyl(R * 0.03, R * 0.03, R * 0.62, 0x2b2b3a, { cast: false }, 6), R * 0.98, -R * 0.35, R * 0.34); mic.rotation.x = 0.9; g.add(mic);
      g.add(put(sphere(R * 0.09, 0x6dff8e, 1, 1, 1, { cast: false }), R * 0.98, -R * 0.62, R * 0.62));
    } else if (id === 'antenna') {
      g.add(put(cyl(R * 0.04, R * 0.04, R * 0.8, 0xcfd8dc, o, 6), 0, R * 1.3, 0));
      g.add(put(cyl(R * 0.2, R * 0.26, R * 0.14, 0x2b2b3a, o, 12), 0, R * 0.93, 0));
      g.add(put(sphere(R * 0.12, 0x6dff8e, 1, 1, 1, { cast: false }), 0, R * 1.74, 0));
      [0.28, 0.46].forEach(function (rr, k) { var w = torus(R * rr, R * 0.025, k ? 0x35e0ff : 0xff4fd0, { cast: false }); w.rotation.x = PI / 2; w.position.y = R * (1.55 + k * 0.12); g.add(w); });
    } else if (id === 'cap') {
      var dome = G.mk(new THREE.SphereGeometry(R * 1.08, 20, 12, 0, PI * 2, 0, PI * 0.42), 0x2f7bff, o); g.add(dome);
      g.add(put(sphere(R * 0.07, 0xffffff, 1, 1, 1, { cast: false }), 0, R * 1.08, 0));
      var vis = G.mk(new THREE.CylinderGeometry(R * 0.6, R * 0.6, R * 0.05, 14, 1, false, -PI / 2, PI), 0xe53935, o);
      vis.position.set(0, R * 0.34, R * 0.78); vis.rotation.x = -0.2; g.add(vis);
      g.rotation.x = -0.28;
    }
    return g;
  };

  /* ---------------- CHARACTER FACTORY + ANIMATION ---------------- */
  G.buildCharacter = function (idx, outfit, hat) {
    var def = G.CHARS[idx], S = BUILDERS[idx](def.outfits[outfit || 0]);
    var C = { idx: idx, def: def, root: S.root, model: S.model, head: S.head, legs: S.legs, arms: S.arms, face: S.face, hatObj: null };
    C.setHat = function (id) {
      if (C.hatObj) { C.head.remove(C.hatObj); G.disposeTree(C.hatObj); C.hatObj = null; }
      if (id && id !== 'none') { C.hatObj = G.makeHat(id, S.hatR); C.head.add(C.hatObj); }
    };
    C.setHat(hat);

    var cur = { mx: 0.1, my: 0, l: 0, r: 0, a: 0, b: 0, az: -0.12, bz: 0.12, hy: 0, hx: 0, mo: 1, sw: 0 };
    var phase = Math.random() * 6, t = Math.random() * 10, blinkT = 1 + Math.random() * 2, blink = 0, glanceT = 2.5 + Math.random() * 2, glance = -1;
    C.update = function (dt, state, rate) {
      t += dt;
      var tg = { mx: 0.12, my: 0, l: 0, r: 0, a: 0, b: 0, az: -0.12, bz: 0.12, hy: 0, hx: 0, mo: 1, sw: 0 }, bob = 0, s;
      switch (state) {
        case 'run':
          phase += dt * (rate || 12); s = Math.sin(phase);
          tg.l = s * 0.95; tg.r = -s * 0.95; tg.a = -s * 1.05; tg.b = s * 1.05; tg.mx = 0.17; tg.sw = 1;
          bob = Math.abs(Math.cos(phase)) * 0.085; break;
        case 'jump': tg.l = -0.95; tg.r = 0.55; tg.a = -2.7; tg.b = -2.7; tg.az = -0.5; tg.bz = 0.5; tg.mx = 0.05; tg.mo = 1.9; tg.sw = 2; break;
        case 'slide': tg.mx = -1.25; tg.my = 0.3; tg.l = -0.1; tg.r = 0; tg.a = -0.15; tg.b = -0.15; tg.az = -0.25; tg.bz = 0.25; tg.mo = 1.6; tg.sw = 0.5; break;
        case 'fall': tg.mx = 1.35; tg.my = 0.22; tg.l = 0.7; tg.r = -0.4; tg.a = -2.9; tg.b = -2.4; tg.az = -0.9; tg.bz = 0.9; tg.mo = 2.2; tg.hy = Math.sin(t * 25) * 0.3; break;
        case 'stumble': tg.mx = 0.45 + Math.sin(t * 28) * 0.15; tg.a = -1.6 + Math.sin(t * 30) * 0.7; tg.b = -1.6 - Math.sin(t * 30) * 0.7; tg.l = 0.6; tg.r = -0.3; tg.mo = 1.8; phase += dt * 10; break;
        case 'wave': tg.b = -2.85 + Math.sin(t * 9) * 0.2; tg.bz = 0.55 + Math.sin(t * 9) * 0.55; tg.mx = 0; tg.mo = 1.6; bob = Math.abs(Math.sin(t * 3)) * 0.05; tg.hx = Math.sin(t * 2) * 0.05; break;
        default: tg.mx = 0; tg.a = Math.sin(t * 2.2) * 0.06; tg.b = -tg.a; bob = Math.sin(t * 2.2) * 0.02 + 0.02; tg.mo = 0.9; tg.sw = 0.2;
      }
      // sometimes glance back at the camera while running (shows the happy face!)
      if (state === 'run') { glanceT -= dt; if (glance < 0 && glanceT <= 0) glance = 0; } else { glance = -1; }
      if (glance >= 0) {
        glance += dt; var u = glance / 1.1;
        if (u >= 1) { glance = -1; glanceT = 3.5 + Math.random() * 3.5; }
        else { tg.hy = Math.min(1, Math.sin(u * PI) * 1.8) * 2.55; tg.mo = 1.7; tg.hx = -0.08; }
      }
      var k = 1 - Math.exp(-dt * (state === 'run' ? 35 : 16));
      for (var key in tg) cur[key] += (tg[key] - cur[key]) * k;
      C.model.rotation.x = cur.mx; C.model.position.y = cur.my + bob;
      C.legs[0].rotation.x = cur.l; C.legs[1].rotation.x = cur.r;
      C.arms[0].rotation.x = cur.a; C.arms[1].rotation.x = cur.b;
      C.arms[0].rotation.z = cur.az; C.arms[1].rotation.z = cur.bz;
      C.head.rotation.y = cur.hy; C.head.rotation.x = cur.hx;
      C.face.mouth.scale.set(1, 0.35 + 0.65 * cur.mo, 1);
      // hair / ponytail swing
      for (var i = 0; i < S.sway.length; i++) {
        var w = S.sway[i];
        w.o.rotation.x = w.base - cur.sw * 0.18 + Math.sin(t * 9 * w.spd + w.off) * w.amp * (0.25 + cur.sw * 0.75);
      }
      // blinking
      blinkT -= dt; if (blinkT <= 0) { blink = 0.13; blinkT = 2 + Math.random() * 3.5; }
      var ey = 1; if (blink > 0) { blink -= dt; ey = 0.12; }
      C.face.eyes[0].scale.y = ey; C.face.eyes[1].scale.y = ey;
    };
    return C;
  };

  /* =====================================================================
     ENEMIES - funny but slightly scary monsters that chase the player.
     They face -Z (towards the player) so the camera sees their backs,
     but they turn their heads and roar at you now and then!
     ===================================================================== */
  G.ENEMY_TYPES = ['chomper', 'gobbo', 'robo'];

  function enemyBase() {
    var root = new THREE.Group(), model = new THREE.Group(); root.add(model);
    return { root: root, model: model, legs: [], arms: [], pupils: [], head: null, mouth: null, spin: null };
  }
  function enemyLegs(E, x, y, r, len, color, footColor) {
    [-1, 1].forEach(function (sx) {
      var g = new THREE.Group(); g.position.set(sx * x, y, 0);
      g.add(put(capsule(r, len, color, { outline: 0.03 }), 0, -len / 2 - r * 0.5, 0));
      g.add(put(sphere(r * 1.6, footColor || color, 1, 0.6, 1.5, { outline: 0.03 }), 0, -len - r * 0.7, r * 0.8));
      E.model.add(g); E.legs.push(g);
    });
  }
  function enemyArms(E, x, y, r, len, color, claw) {
    [-1, 1].forEach(function (sx) {
      var g = new THREE.Group(); g.position.set(sx * x, y, 0.05);
      g.add(put(capsule(r, len, color, { outline: 0.03 }), 0, -len / 2 - r * 0.3, 0));
      for (var i = -1; i <= 1; i++) { var c = cone(r * 0.32, r * 1.2, claw || 0xffffff, { cast: false, outline: 0.012 }, 5); c.position.set(i * r * 0.55, -len - r * 1.1, r * 0.2); c.rotation.x = PI; g.add(c); }
      E.model.add(g); E.arms.push(g);
    });
  }
  function angryBrow(head, x, y, z, w, sx, color) {
    var b = capsule(w * 0.16, w, color, { cast: false, outline: 0.01 }); b.rotation.z = PI / 2 + sx * 0.5; b.position.set(x, y, z); head.add(b);
  }

  function buildChomper() {
    var E = enemyBase(), m = E.model, rnd = rng(5), fur = 0x39d98a, i;
    var head = E.head = new THREE.Group(); head.position.y = 1.05; m.add(head);
    head.add(sphere(0.85, fur, 1, 0.95, 0.95, { outline: 0.055 }));
    var n = new V3();
    for (i = 0; i < 20; i++) {
      n.set(rnd() - 0.5, rnd() * 0.9 + 0.1, rnd() - 0.78).normalize();
      var c = cone(0.14, 0.4 + rnd() * 0.25, 0xff2a5a, { outline: 0.03, cast: false }, 6);
      c.position.copy(n).multiplyScalar(0.84 + 0.14); c.quaternion.setFromUnitVectors(YA, n); head.add(c);
    }
    [-1, 1].forEach(function (sx) {
      var eg = new THREE.Group(); eg.position.set(sx * 0.34, 0.38, 0.62); head.add(eg);
      eg.add(sphere(0.28, 0xffffff, 1, 1, 1, { outline: 0.03 }));
      var p = sphere(0.12, 0x120a1f, 1, 1, 0.6, { cast: false }); p.position.set(0, 0, 0.25); eg.add(p); E.pupils.push(p);
      angryBrow(head, sx * 0.36, 0.72, 0.58, 0.4, sx, 0x0b5a3a);
    });
    var mouth = E.mouth = new THREE.Group(); mouth.position.set(0, -0.25, 0.66); head.add(mouth);
    mouth.add(sphere(0.5, 0x2a0a3a, 1, 0.55, 0.28, { outline: 0.02 }));
    mouth.add(put(sphere(0.22, 0xff4d8d, 1.1, 0.5, 0.3, { cast: false }), 0, -0.14, 0.07));
    for (i = -2; i <= 2; i++) {
      var t1 = cone(0.07, 0.2, 0xffffff, { cast: false, outline: 0.01 }, 5); t1.rotation.x = PI; t1.position.set(i * 0.19, 0.2, 0.1); mouth.add(t1);
      if (i > -2 && i < 2) { var t2 = cone(0.07, 0.17, 0xffffff, { cast: false, outline: 0.01 }, 5); t2.position.set(i * 0.19 + 0.0, -0.2, 0.1); mouth.add(t2); }
    }
    enemyLegs(E, 0.33, 0.5, 0.15, 0.22, 0x2aa86a, 0x14603a);
    enemyArms(E, 0.88, 1.05, 0.13, 0.35, 0x35c97c, 0xffffff);
    return E;
  }

  function buildGobbo() {
    var E = enemyBase(), m = E.model, g = 0xff8a3a, i;
    var body = capsule(0.3, 0.35, 0x6a3aff, { outline: 0.04 }); body.position.y = 0.95; body.scale.z = 0.85; m.add(body);
    var belt = torus(0.31, 0.05, 0x3b2a14, { cast: false }); belt.rotation.x = PI / 2; belt.position.y = 0.85; m.add(belt);
    for (i = 0; i < 6; i++) { var a = i / 6 * PI * 2, rg = cone(0.07, 0.18, 0x6a3aff, { cast: false }, 5); rg.rotation.x = PI; rg.position.set(Math.sin(a) * 0.3, 0.68, Math.cos(a) * 0.26); m.add(rg); }
    var head = E.head = new THREE.Group(); head.position.y = 1.62; m.add(head);
    head.add(sphere(0.5, g, 1, 0.92, 0.95, { outline: 0.05 }));
    [-1, 1].forEach(function (sx) {
      var ear = cone(0.2, 0.85, g, { outline: 0.04, cast: false }, 5); ear.rotation.z = -sx * PI / 2 - sx * 0.25; ear.position.set(sx * 0.7, 0.18, -0.05); head.add(ear);
      var ei = cone(0.1, 0.5, 0xff9fb0, { cast: false }, 5); ei.rotation.z = -sx * PI / 2 - sx * 0.25; ei.position.set(sx * 0.68, 0.17, 0); head.add(ei);
      var eg = new THREE.Group(); eg.position.set(sx * 0.2, 0.12, 0.42); head.add(eg);
      eg.add(sphere(0.15, 0xfff35c, 1, 1.1, 0.7, { outline: 0.02 }));
      var p = sphere(0.05, 0x120a1f, 0.6, 1.5, 0.6, { cast: false }); p.position.set(0, 0, 0.1); eg.add(p); E.pupils.push(p);
      angryBrow(head, sx * 0.22, 0.34, 0.45, 0.26, sx, 0x8a2a00);
    });
    head.add(put(cone(0.1, 0.32, 0xff6a1a, { outline: 0.03, cast: false }, 8), 0, -0.04, 0.58)).children[head.children.length - 1].rotation.x = PI / 2;
    var mouth = E.mouth = new THREE.Group(); mouth.position.set(0, -0.22, 0.43); head.add(mouth);
    mouth.add(sphere(0.2, 0x3a0a1a, 1.4, 0.5, 0.3, { cast: false }));
    [-1, 1].forEach(function (sx) { var f = cone(0.05, 0.16, 0xffffff, { cast: false }, 5); f.position.set(sx * 0.15, 0.1, 0.06); f.rotation.x = PI; mouth.add(f); });
    for (i = 0; i < 3; i++) { var tuft = cone(0.07, 0.3, 0x8a2a00, { cast: false, outline: 0.015 }, 5); tuft.position.set((i - 1) * 0.16, 0.5, -0.05); tuft.rotation.z = (i - 1) * -0.4; head.add(tuft); }
    enemyLegs(E, 0.16, 0.65, 0.09, 0.25, g, 0xc4561a);
    enemyArms(E, 0.42, 1.22, 0.085, 0.4, g, 0xfff6d6);
    // wooden club
    var club = new THREE.Group(); club.position.set(0, -0.62, 0.1); E.arms[1].add(club);
    club.add(put(cyl(0.13, 0.06, 0.8, 0x8b5a2b, { outline: 0.03 }, 8), 0, 0.15, 0));
    for (i = 0; i < 4; i++) { var sp = cone(0.04, 0.12, 0xcfd8dc, { cast: false }, 5); sp.position.set(Math.sin(i * 1.6) * 0.13, 0.4 + (i % 2) * 0.12, Math.cos(i * 1.6) * 0.13); sp.rotation.z = -Math.sin(i * 1.6) * 1.2; sp.rotation.x = Math.cos(i * 1.6) * 1.2; club.add(sp); }
    club.rotation.x = -0.4;
    return E;
  }

  function buildRobo() {
    var E = enemyBase(), m = E.model, red = 0x2f6bff, i;
    var body = box(0.95, 0.85, 0.7, red, { outline: 0.05 }); body.position.y = 0.95; m.add(body);
    var plate = box(0.6, 0.35, 0.05, 0xffffff, { cast: false }); plate.position.set(0, 0.95, 0.37); m.add(plate);
    // spinning gear on its back (nice from behind!)
    var gear = new THREE.Group(); gear.position.set(0, 1.0, -0.4); m.add(gear); E.spin = gear;
    var gd = cyl(0.3, 0.3, 0.12, 0x9aa5b1, { outline: 0.03 }, 14); gd.rotation.x = PI / 2; gear.add(gd);
    for (i = 0; i < 8; i++) { var a = i / 8 * PI * 2, tt = box(0.12, 0.14, 0.12, 0x9aa5b1, { cast: false }); tt.position.set(Math.sin(a) * 0.36, Math.cos(a) * 0.36, 0); tt.rotation.z = -a; gear.add(tt); }
    gear.add(put(sphere(0.09, 0xffd23f, 1, 1, 1, { cast: false }), 0, 0, -0.08));
    var head = E.head = new THREE.Group(); head.position.y = 1.7; m.add(head);
    head.add(box(0.85, 0.65, 0.7, 0x234bd0, { outline: 0.05 }));
    var ant = cyl(0.03, 0.03, 0.4, 0x9aa5b1, { cast: false }, 6); ant.position.y = 0.52; head.add(ant);
    var bulb = sphere(0.1, 0xffe14a, 1, 1, 1, { cast: false }); bulb.material = new THREE.MeshBasicMaterial({ color: 0xff2a4a }); bulb.position.y = 0.75; head.add(bulb); E.bulb = bulb;
    [-1, 1].forEach(function (sx) {
      var eg = new THREE.Group(); eg.position.set(sx * 0.2, 0.08, 0.36); head.add(eg);
      eg.add(sphere(0.15, 0x222233, 1, 1, 0.5, { cast: false }));
      var p = new THREE.Mesh(new THREE.SphereGeometry(0.1, 12, 10), G.basic(0xfff35c)); p.scale.set(1, 1, 0.5); p.position.z = 0.05; eg.add(p); E.pupils.push(p);
      angryBrow(head, sx * 0.2, 0.3, 0.37, 0.3, sx, 0x222233);
    });
    var mouth = E.mouth = new THREE.Group(); mouth.position.set(0, -0.2, 0.36); head.add(mouth);
    mouth.add(box(0.5, 0.2, 0.05, 0x222233, { cast: false }));
    for (i = -2; i <= 2; i++) mouth.add(put(box(0.07, 0.15, 0.06, 0xffffff, { cast: false, outline: false }), i * 0.1, 0, 0.02));
    enemyLegs(E, 0.25, 0.55, 0.1, 0.22, 0x9aa5b1, 0x4a5568);
    enemyArms(E, 0.62, 1.2, 0.1, 0.38, 0x9aa5b1, 0xffffff);
    return E;
  }

  G.buildEnemy = function (type) {
    var E = type === 'gobbo' ? buildGobbo() : type === 'robo' ? buildRobo() : buildChomper();
    E.type = type;
    var phase = Math.random() * 6, t = 0, glance = 0, glT = 1.5 + Math.random() * 2;
    var cur = { arm: 0, lean: 0.1, gl: 0, mo: 1 };
    E.update = function (dt, st, rate) {
      t += dt; phase += dt * (rate || 12);
      var s = Math.sin(phase), bob = Math.abs(Math.cos(phase)) * 0.14, tg = { arm: 0, lean: 0.12, gl: 0, mo: 1 };
      glT -= dt; if (glance <= 0 && glT <= 0 && st === 'run') { glance = 0.9; glT = 3 + Math.random() * 3; }
      if (glance > 0) { glance -= dt; tg.gl = Math.min(1, Math.sin((1 - glance / 0.9) * PI) * 2); tg.mo = 1.5; }
      var la = -s * 0.95, ra = s * 0.95;
      if (st === 'telegraph') { tg.gl = 1; tg.mo = 2.2; tg.arm = -2.6; tg.lean = -0.25; la = -2.6; ra = -2.6; bob = Math.abs(Math.sin(t * 22)) * 0.07; }
      if (st === 'lunge') { tg.lean = 0.55; la = -1.6; ra = -1.6; tg.mo = 2.2; bob = 0.1; }
      if (st === 'catch') { tg.gl = 1; tg.mo = 2.4; la = -2.8 + Math.sin(t * 14) * 0.3; ra = -2.8 - Math.sin(t * 14) * 0.3; bob = Math.abs(Math.sin(t * 9)) * 0.35; tg.lean = -0.1; }
      var k = 1 - Math.exp(-dt * 18);
      for (var key in tg) cur[key] += (tg[key] - cur[key]) * k;
      E.legs[0].rotation.x = s * 0.9; E.legs[1].rotation.x = -s * 0.9;
      if (st === 'catch' || st === 'lunge') { E.legs[0].rotation.x = s * 0.5; E.legs[1].rotation.x = -s * 0.5; }
      E.arms[0].rotation.x += (la - E.arms[0].rotation.x) * k; E.arms[1].rotation.x += (ra - E.arms[1].rotation.x) * k;
      E.model.rotation.x = cur.lean; E.model.position.y = bob;
      E.head.rotation.y = cur.gl * 2.6;
      E.mouth.scale.set(1, 0.4 + 0.6 * cur.mo, 1);
      for (var i = 0; i < E.pupils.length; i++) { E.pupils[i].position.x = Math.sin(t * 7 + i * 2) * 0.03; }
      if (E.spin) E.spin.rotation.z += dt * 6;
      if (E.bulb) { E.bulb.scale.setScalar(1.2 + Math.sin(t * 12) * 0.25); E.bulb.material.color.setHex(Math.sin(t * 9) > 0 ? 0xff2a4a : 0x35c2ff); }
    };
    return E;
  };
})();
