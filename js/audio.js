/* WILD RUSH - tiny sound engine. Every sound is generated with the browser's
   Web Audio API, so there are NO audio files to download or lose. */
(function () {
  'use strict';
  var G = (window.G = window.G || {});
  var A = (G.audio = { ctx: null, sfxOn: true, musicOn: true });
  var master, sfxGain, musicGain, timer = null, nextTime = 0, step = 0;

  A.unlock = function () {
    try {
      if (!A.ctx) {
        var AC = window.AudioContext || window.webkitAudioContext;
        if (!AC) return;
        A.ctx = new AC();
        master = A.ctx.createGain(); master.gain.value = 0.9; master.connect(A.ctx.destination);
        sfxGain = A.ctx.createGain(); sfxGain.gain.value = 0.55; sfxGain.connect(master);
        musicGain = A.ctx.createGain(); musicGain.gain.value = A.musicOn ? 0.17 : 0; musicGain.connect(master);
      }
      if (A.ctx.state === 'suspended') A.ctx.resume();
      A.startMusic();
    } catch (e) { /* audio is optional */ }
  };

  function tone(freq, dur, type, vol, delay, slideTo, dest) {
    var c = A.ctx; if (!c) return;
    var t = c.currentTime + (delay || 0);
    var o = c.createOscillator(), g = c.createGain();
    o.type = type || 'square';
    o.frequency.setValueAtTime(freq, t);
    if (slideTo) o.frequency.exponentialRampToValueAtTime(Math.max(20, slideTo), t + dur);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol || 0.2, t + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g); g.connect(dest || sfxGain);
    o.start(t); o.stop(t + dur + 0.05);
  }
  function noise(dur, vol, delay, dest, cutoff) {
    var c = A.ctx; if (!c) return;
    var t = c.currentTime + (delay || 0);
    var len = Math.max(1, Math.floor(c.sampleRate * dur));
    var buf = c.createBuffer(1, len, c.sampleRate), d = buf.getChannelData(0);
    for (var i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len);
    var s = c.createBufferSource(); s.buffer = buf;
    var f = c.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = cutoff || 2500;
    var g = c.createGain(); g.gain.value = vol || 0.3;
    s.connect(f); f.connect(g); g.connect(dest || sfxGain); s.start(t);
  }

  function s(fn) { return function (a, b) { if (A.sfxOn && A.ctx) fn(a, b); }; }
  A.sfx = {
    coin: s(function (combo) { var k = Math.min(combo || 0, 8); var f = 880 * Math.pow(1.0595, k); tone(f, 0.07, 'square', 0.13); tone(f * 1.5, 0.16, 'square', 0.13, 0.06); }),
    cash: s(function () { tone(523, 0.08, 'triangle', 0.25); tone(659, 0.08, 'triangle', 0.25, 0.07); tone(784, 0.08, 'triangle', 0.25, 0.14); tone(1047, 0.22, 'triangle', 0.25, 0.21); }),
    jump: s(function () { tone(260, 0.2, 'square', 0.14, 0, 620); }),
    slide: s(function () { noise(0.28, 0.35, 0, null, 1800); }),
    swoosh: s(function () { noise(0.12, 0.22, 0, null, 3500); }),
    land: s(function () { tone(110, 0.1, 'sine', 0.3, 0, 60); }),
    crash: s(function () { noise(0.6, 0.7, 0, null, 1400); tone(160, 0.5, 'sawtooth', 0.25, 0, 40); }),
    power: s(function () { [392, 523, 659, 784, 1047].forEach(function (f, i) { tone(f, 0.1, 'square', 0.14, i * 0.06); }); }),
    shieldPop: s(function () { noise(0.3, 0.4, 0, null, 5000); tone(700, 0.25, 'triangle', 0.25, 0, 200); }),
    roar: s(function () { tone(95, 0.55, 'sawtooth', 0.28, 0, 55); tone(130, 0.5, 'square', 0.1, 0.02, 70); noise(0.4, 0.2, 0, null, 900); }),
    lunge: s(function () { noise(0.3, 0.45, 0, null, 1200); tone(220, 0.25, 'sawtooth', 0.2, 0, 70); }),
    bump: s(function () { tone(140, 0.18, 'square', 0.25, 0, 70); noise(0.15, 0.3, 0, null, 800); }),
    click: s(function () { tone(660, 0.05, 'square', 0.1); tone(990, 0.07, 'square', 0.1, 0.04); }),
    buy: s(function () { tone(660, 0.07, 'triangle', 0.25); tone(880, 0.07, 'triangle', 0.25, 0.07); tone(1320, 0.2, 'triangle', 0.25, 0.14); }),
    deny: s(function () { tone(180, 0.15, 'square', 0.2, 0, 120); tone(140, 0.2, 'square', 0.2, 0.12, 90); }),
    tick: s(function () { tone(520, 0.1, 'square', 0.15); }),
    go: s(function () { tone(780, 0.35, 'square', 0.18); tone(1170, 0.4, 'square', 0.15, 0.05); })
  };

  /* ----- music: a looping 8-bit tune scheduled just ahead of time ----- */
  var BPM = 138, STEP = 60 / BPM / 2;
  var BASS = [0, 0, 12, 0, 7, 7, 12, 7, 5, 5, 12, 5, 7, 7, 10, 7];
  var LEAD = [
    [24, null, 27, null, 31, null, 27, null, 29, null, 26, null, 29, 31, null, 24],
    [31, null, 29, null, 27, null, 24, null, 26, null, 29, null, 31, 34, 31, 29]
  ];
  var ROOT = 110; // A2
  function hz(semi) { return ROOT * Math.pow(2, semi / 12); }
  function playStep(i, t) {
    var c = A.ctx, bar = Math.floor(i / 16) % 2, k = i % 16;
    var b = BASS[k];
    voice(hz(b), t, STEP * 0.9, 'triangle', 0.55);
    var l = LEAD[bar][k];
    if (l !== null) voice(hz(l), t, STEP * 1.6, 'square', 0.16);
    if (k % 4 === 0) kick(t);
    if (k % 2 === 1) hat(t);
  }
  function voice(f, t, dur, type, vol) {
    var c = A.ctx, o = c.createOscillator(), g = c.createGain();
    o.type = type; o.frequency.value = f;
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + 0.01); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g); g.connect(musicGain); o.start(t); o.stop(t + dur + 0.05);
  }
  function kick(t) {
    var c = A.ctx, o = c.createOscillator(), g = c.createGain();
    o.frequency.setValueAtTime(150, t); o.frequency.exponentialRampToValueAtTime(40, t + 0.12);
    g.gain.setValueAtTime(0.9, t); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.16);
    o.connect(g); g.connect(musicGain); o.start(t); o.stop(t + 0.2);
  }
  function hat(t) {
    var c = A.ctx, len = Math.floor(c.sampleRate * 0.04), buf = c.createBuffer(1, len, c.sampleRate), d = buf.getChannelData(0);
    for (var i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len);
    var src = c.createBufferSource(); src.buffer = buf;
    var f = c.createBiquadFilter(); f.type = 'highpass'; f.frequency.value = 7000;
    var g = c.createGain(); g.gain.value = 0.25;
    src.connect(f); f.connect(g); g.connect(musicGain); src.start(t);
  }
  function scheduler() {
    var c = A.ctx; if (!c) return;
    if (nextTime < c.currentTime) nextTime = c.currentTime + 0.05;
    while (nextTime < c.currentTime + 0.25) { playStep(step, nextTime); nextTime += STEP; step = (step + 1) % 32; }
  }
  A.startMusic = function () { if (!A.ctx || timer) return; nextTime = A.ctx.currentTime + 0.1; timer = setInterval(scheduler, 90); };
  A.setMusic = function (on) { A.musicOn = on; if (musicGain) musicGain.gain.value = on ? 0.17 : 0; };
  A.setSfx = function (on) { A.sfxOn = on; };
  A.duck = function (low) { if (musicGain && A.musicOn) musicGain.gain.value = low ? 0.06 : 0.17; };

  document.addEventListener('visibilitychange', function () {
    if (!A.ctx) return;
    if (document.hidden) A.ctx.suspend(); else A.ctx.resume();
  });
})();
