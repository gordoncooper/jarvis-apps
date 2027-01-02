/* sound.js: everything you hear. The narrator's clips come from the server; every other sound is
   made here, out of noise and a few oscillators. All of it is quiet enough to talk over, and all of
   it drops under the voice while the voice is speaking.

   A browser plays nothing until somebody has touched the page. Sound.ready() says whether that has
   happened; until then every call here simply does nothing.                                     */
(function (root) {
'use strict';
var AC = root.AudioContext || root.webkitAudioContext, ac = null, out, bus, voice, hiss, speaking = null, bed = null, waiting = [];

function make() {
  if (ac || !AC) return;
  try { ac = new AC(); } catch (e) { AC = null; return; }
  out = ac.createDynamicsCompressor(); out.threshold.value = -14; out.ratio.value = 5; out.connect(ac.destination);
  bus = ac.createGain(); bus.gain.value = .8; bus.connect(out);
  voice = ac.createGain(); voice.gain.value = 1; voice.connect(out);
  var n = ac.sampleRate * 2, b = ac.createBuffer(1, n, ac.sampleRate), d = b.getChannelData(0); for (var i = 0; i < n; i++) d[i] = Math.random() * 2 - 1; hiss = b;
}
function ready() { return !!ac && ac.state === 'running'; }
function wake() {
  make(); if (!ac) return;
  if (ac.state === 'running') return woke();
  var p = ac.resume(); if (p && p.then) p.then(woke, function () {}); else setTimeout(woke, 50);
}
function woke() { if (!ready()) return; room(); waiting.splice(0).forEach(function (f) { f(); }); }
['pointerdown', 'mousedown', 'touchend', 'keydown'].forEach(function (n) { addEventListener(n, function () { if (!ready()) wake(); }, true); });

/* ---------- parts ---------- */
function env(g, t, a, peak, d) { g.gain.setValueAtTime(.0001, t); g.gain.exponentialRampToValueAtTime(Math.max(.0002, peak), t + a); g.gain.exponentialRampToValueAtTime(.0001, t + a + d); }
function tone(type, f, t, a, d, v, to, f2) { var o = ac.createOscillator(), g = ac.createGain(); o.type = type; o.frequency.setValueAtTime(f, t); if (f2) o.frequency.exponentialRampToValueAtTime(f2, t + a + d); env(g, t, a, v, d); o.connect(g); g.connect(to || bus); o.start(t); o.stop(t + a + d + .05); return o; }
function noise(t, a, d, v, type, f, q, f2, to) { var s = ac.createBufferSource(), b = ac.createBiquadFilter(), g = ac.createGain(); s.buffer = hiss; s.loop = true; b.type = type; b.frequency.setValueAtTime(f, t); if (f2) b.frequency.exponentialRampToValueAtTime(f2, t + a + d); b.Q.value = q || .7; env(g, t, a, v, d); s.connect(b); b.connect(g); g.connect(to || bus); s.start(t, Math.random() * 1.5); s.stop(t + a + d + .05); return g; }
function r(a, b) { return a + Math.random() * (b - a); }

/* a low room: air, and now and then a board */
function room() {
  if (bed) return;
  var s = ac.createBufferSource(), f = ac.createBiquadFilter(), g = ac.createGain(), l = ac.createOscillator(), lg = ac.createGain();
  s.buffer = hiss; s.loop = true; s.playbackRate.value = .5; f.type = 'lowpass'; f.frequency.value = 170; g.gain.value = .035; l.frequency.value = .07; lg.gain.value = .012; l.connect(lg); lg.connect(g.gain); s.connect(f); f.connect(g); g.connect(bus); s.start(); l.start(); bed = g;
  (function creak() { setTimeout(function () { if (ready() && !document.hidden) { var t = ac.currentTime, o = tone('sawtooth', r(70, 95), t, .08, r(.15, .35), .012, null, r(110, 160)); void o; } creak(); }, r(14000, 40000)); })();
}

/* ---------- the effects ---------- each takes a delay in seconds */
var FX = {
  /* sticks on a small drum, getting closer together. It stops dead: that's the point of it. */
  roll: function (t, len) {
    len = len || 3; var x = 0, i = 0, g = ac.createGain(); g.gain.setValueAtTime(.3, t); g.gain.linearRampToValueAtTime(1.5, t + len); g.gain.setValueAtTime(.0001, t + len + .01); g.connect(bus);
    while (x < len) { noise(t + x, .002, .05, .5 + .3 * (i % 2), 'bandpass', 1500 + r(-200, 300), .8, 0, g); if (i % 2) tone('triangle', 150, t + x, .002, .05, .35, g, 105); x += .062 - .030 * (x / len); i++; }
    rolling = { g: g, t: t };
  },
  thud: function (t, w) { w = w === undefined ? 1 : w; tone('sine', 120, t, .002, .16 * (.6 + w * .5), .55 * w, null, 46); noise(t, .001, .05, .5 * w, 'lowpass', 900 + 900 * w, .8); noise(t, .001, .02, .35 * w, 'bandpass', 2600, 1.4); },
  /* one bright note a star, going up; past the fifth it stays up there */
  star: function (t, n) { var f = [659.3, 784, 987.8, 1174.7, 1318.5][Math.min(4, n || 0)]; [[1, .26, 1.1], [2, .10, .7], [3.01, .05, .4], [4.2, .025, .25]].forEach(function (p) { tone('sine', f * p[0], t, .004, p[2], p[1]); }); },
  works: function (t) { [523.3, 659.3, 784, 1046.5].forEach(function (f, i) { tone('triangle', f, t + i * .085, .01, .34 + (i === 3 ? .5 : 0), .17); tone('sine', f / 2, t + i * .085, .01, .3, .09); }); },
  but: function (t) { [523.3, 659.3, 622.3].forEach(function (f, i) { tone('triangle', f, t + i * .15, .01, i === 2 ? .7 : .22, .16); }); },
  wrong: function (t) { [[233.1, 0, .26], [220, .27, .26], [174.6, .54, .9]].forEach(function (n) { var g = ac.createGain(), f = ac.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 620; f.connect(g); g.connect(bus); g.gain.value = .55; tone('sawtooth', n[0], t + n[1], .03, n[2], .24, f, n[2] > .5 ? n[0] * .84 : 0); tone('sawtooth', n[0] * 1.006, t + n[1], .03, n[2], .16, f, n[2] > .5 ? n[0] * .84 : 0); }); },
  /* Mehehehe. A reedy note through a small mouth, shaken eight times a second, indignant at the end. */
  goat: function (t, size) {
    size = size || 1; var len = r(.85, 1.25), base = r(300, 345) / size, o = ac.createOscillator(), o2 = ac.createOscillator(), g = ac.createGain(), shake = ac.createOscillator(), sg = ac.createGain(), pitch = ac.createGain(), wob = ac.createGain();
    o.type = 'sawtooth'; o2.type = 'square'; shake.type = 'sine'; shake.frequency.setValueAtTime(r(9.5, 11), t); shake.frequency.linearRampToValueAtTime(7, t + len);
    [o, o2].forEach(function (q) { q.frequency.setValueAtTime(base * .82, t); q.frequency.linearRampToValueAtTime(base * 1.16, t + .09); q.frequency.linearRampToValueAtTime(base, t + len * .55); q.frequency.linearRampToValueAtTime(base * .74, t + len); pitch.connect(q.frequency); });
    pitch.gain.value = 26 / size; shake.connect(pitch); g.gain.value = .5; sg.gain.value = .46; shake.connect(sg); sg.connect(g.gain);
    wob.gain.setValueAtTime(.0001, t); wob.gain.exponentialRampToValueAtTime(.85, t + .05); wob.gain.setValueAtTime(.85, t + len * .7); wob.gain.exponentialRampToValueAtTime(.0001, t + len);
    var q2 = ac.createGain(); q2.gain.value = .3; o.connect(g); o2.connect(q2); q2.connect(g);
    [[760, 5, 1], [1750, 7, .75], [2900, 8, .4]].forEach(function (f) { var b = ac.createBiquadFilter(), bg = ac.createGain(); b.type = 'bandpass'; b.frequency.setValueAtTime(f[0] * .8 / size, t); b.frequency.linearRampToValueAtTime(f[0] / size, t + .12); b.Q.value = f[1]; bg.gain.value = f[2]; g.connect(b); b.connect(bg); bg.connect(wob); });
    wob.connect(bus); [o, o2, shake].forEach(function (x) { x.start(t); x.stop(t + len + .05); }); noise(t, .02, .1, .05, 'highpass', 2500);
  },
  /* a candle: the breath, the hiss, and a small low note, because it counts */
  snuff: function (t) { noise(t, .05, .28, .30, 'bandpass', 900, .6, 300); noise(t + .22, .02, .7, .06, 'highpass', 4200); tone('sine', 98, t + .1, .02, 1.6, .22); tone('sine', 146.8, t + .1, .02, 1.2, .08); },
  relight: function (t) { noise(t, .01, .16, .14, 'bandpass', 2600, .8, 900); tone('sine', 392, t + .1, .02, .8, .08); },
  curtain: function (t, up) { noise(t, .30, .75, .13, 'lowpass', up ? 500 : 1300, .5, up ? 1500 : 420); for (var i = 0; i < 5; i++) tone('triangle', r(880, 960) * (up ? 1 + i * .02 : 1 - i * .02), t + .08 + i * .15, .02, .05, .012); if (!up) FX.thud(t + .82, .28); },
  iron: function (t) { noise(t, .5, 1, .18, 'lowpass', 240, .6, 120); FX.thud(t + 1.25, .6); tone('sine', 62, t + 1.25, .01, 1.4, .16); },
  clap: function (t, len, v) { len = len || 3; v = v || 1; for (var i = 0; i < len * 34; i++) { var x = Math.random() * len, k = Math.min(1, x / .5, (len - x) / 1.4); noise(t + x, .001, r(.02, .05), r(.12, .42) * k * v, 'bandpass', r(900, 2300), 1.1); } },
  paper: function (t) { noise(t, .02, .11, .12, 'highpass', r(1800, 2600), .5); noise(t + .09, .01, .07, .08, 'highpass', 3000, .5); },
  pin: function (t) { FX.paper(t); tone('square', 1900, t + .12, .001, .02, .04); FX.thud(t + .12, .3); },
  bell: function (t) { [[1046.5, .10], [1568, .06], [2637, .03]].forEach(function (p) { tone('sine', p[0], t, .003, 1.1, p[1]); }); },
  hurt: function (t) { tone('triangle', 330, t, .004, .16, .20, null, 150); FX.thud(t + .05, .42); },
  mend: function (t) { tone('sine', 587.3, t, .02, .3, .14); tone('sine', 880, t + .13, .02, .55, .14); },
  rose: function (t) { noise(t, .05, .25, .05, 'bandpass', 1500, .7, 500); FX.thud(t + .62, .16); },
  splat: function (t) { noise(t, .05, .2, .04, 'bandpass', 1300, .7, 600); noise(t + .62, .002, .16, .42, 'lowpass', 1500, 2, 260); tone('sine', 190, t + .62, .002, .12, .34, null, 70); },
  whisper: function (t) { for (var i = 0; i < 4; i++) noise(t + i * .13, .03, .07, .035, 'bandpass', r(3200, 5200), 2.2); },
  hush: function (t) { tone('sine', 73.4, t, .5, 3.4, .20); tone('sine', 110, t, .8, 3, .07); },
  fall: function (t) { tone('sine', 700, t, .01, .55, .10, null, 180); FX.thud(t + .58, .6); },
  ghost: function (t) { [392, 466.2, 587.3].forEach(function (f, i) { var o = tone('sine', f, t + i * .12, .5, 1.5, .05), l = ac.createOscillator(), g = ac.createGain(); l.frequency.value = 5; g.gain.value = 9; l.connect(g); g.connect(o.frequency); l.start(t); l.stop(t + 2.6); }); },
  step: function (t) { FX.thud(t, .12); FX.thud(t + .3, .10); }
};
var rolling = null;
function play(name, delay, a, b) { if (!ready() || !FX[name]) return; try { FX[name](ac.currentTime + .01 + (delay || 0), a, b); } catch (e) { /* a sound isn't worth a stage */ } }
function hushRoll() { if (!rolling || !ready()) return; try { rolling.g.gain.cancelScheduledValues(ac.currentTime); rolling.g.gain.setValueAtTime(.0001, ac.currentTime); } catch (e) { /* over already */ } rolling = null; }

/* ---------- the narrator ---------- */
var clips = {}, order = [];
function lose(url) { var i = order.indexOf(url); if (i >= 0) order.splice(i, 1); delete clips[url]; }
/* A clip is asked for as soon as its address is known, so that it's here when its turn comes. */
function fetchClip(url) {
  if (!url || !ready()) return Promise.resolve(null);
  if (!clips[url]) {
    clips[url] = fetch(url).then(function (x) { if (!x.ok) throw 0; return x.arrayBuffer(); }).then(function (b) { return new Promise(function (yes, no) { ac.decodeAudioData(b, yes, no); }); }).catch(function () { lose(url); return null; });
    order.push(url); if (order.length > 12) delete clips[order.shift()];
  }
  return clips[url];
}
function duck(on) { if (!bus) return; var t = ac.currentTime; bus.gain.cancelScheduledValues(t); bus.gain.setTargetAtTime(on ? .22 : .8, t, on ? .06 : .35); }
/* says it, and calls back when it's said. Returns how long it is, in seconds. */
function speak(buffer, done) {
  hushVoice(); if (!ready()) { return 0; }
  var s = ac.createBufferSource(), me = { s: s }; s.buffer = buffer; s.connect(voice); s.onended = function () { if (speaking !== me) return; speaking = null; duck(false); done && done(); };
  speaking = me; duck(true); s.start(); return buffer.duration;
}
function hushVoice() { if (!speaking) return; var s = speaking.s; speaking = null; try { s.stop(); } catch (e) { /* not begun */ } duck(false); }

make();
if (ac) { ac.onstatechange = woke; woke(); }      /* some TVs allow sound from the start */
root.Sound = { ready: ready, able: function () { return !!AC; }, wake: wake, whenReady: function (f) { if (ready()) f(); else waiting.push(f); }, play: play, hushRoll: hushRoll, clip: fetchClip, speak: speak, hushVoice: hushVoice };
})(window);
