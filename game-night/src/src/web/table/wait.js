/* wait.js: the storyteller is thinking, so the scenery is being moved. The curtain comes down with a
   lamp behind it, and the company's shadows go about their work. Each little act is a few seconds;
   they're picked in turn, so that nobody sees one twice until they've seen them all.

     Wait.start({ cast, goat, say })     bring the curtain down and begin; say(line) gets the caption
     Wait.stop(then)                     the words are here: take it up again
     Wait.ready(cast, goat)              draw the next act now, while nobody is waiting

   An act is a list of turns. A turn is a group of shadows that crosses together:
     [from, to, starts, lasts, shadows, pause]     x offsets and seconds; pause: where it stops a while */
(function (root) {
'use strict';
var P = root.Paper, S = root.Scenery, T = root.Theatre, H = root.House, HEM = T.HEM, FEET = HEM + 14;
var DARK = 'rgba(52,10,22,.94)', SOFT = 'rgba(78,18,26,.84)', BOOT = { lead: '#a5281f', stagehand: '#2f6470', understudy: '#c98a2e', conjuror: '#54305c', musician: '#3a2018', wardrobe: '#5f7a3a' };
var R = P.Path.rect, E = P.Path.ellipse;

/* one shadow. dark ones are close to the cloth, soft ones further back */
function shade(x, w, h, soft, draw, o) { o = o || {}; return { make: function () { var s = new P.Sheet({ x: x - w / 2, y: FEET - h, w: w, h: h + 20, pad: 20, seed: Math.abs(x) + 1 }), p = s.pen.at(x, FEET); draw(p, s); T.silhouette(s, soft ? SOFT : DARK, soft ? 2.6 : 1.2, o.holes, p); if (o.cls) s.el.classList.add(o.cls); s.el.style.setProperty('--ox', ((w / 2 + 20 + (o.ox || 0)) / (w + 40) * 100) + '%'); s.el.style.setProperty('--oy', '100%'); return s.el; } }; }
function man(x, role, arms, o) { o = o || {}; var a = {}; for (var k in arms) a[k] = arms[k]; a.extra = null; var z = o.s || 2; var q = shade(x, 330 * z / 2, 520 * z / 2, false, function (p) { S.person(p.at(0, 0, z, o.lean || 0, false), T.look(role, a)); }, o); q.boot = [x, BOOT[role] || '#5b3524', z]; return q; }
var CARRY = { look: .9, l: [-150, -20], r: [-150, -16] }, CARRY2 = { look: .9, l: [150, 20], r: [-168, 26] };

/* who's who: the company if there are enough of them, and stand-ins if not */
var ALL = ['stagehand', 'musician', 'conjuror', 'lead', 'wardrobe', 'understudy'];
function people(cast) { var c = cast.filter(function (p) { return !p.gone && !p.out; }).map(function (p) { return p; }), left = ALL.filter(function (r) { return !c.some(function (p) { return p.role === r; }); }); c.sort(function () { return Math.random() - .5; }); while (c.length < 2) c.push({ role: left.shift(), name: '' }); return c; }

var ACTS = [
  function (a, b) { return { say: 'Bear with us. We’re moving the hill.', turns: [[-1100, 1300, .2, 8, [
    shade(770, 900, 610, true, function (p) { p.cut('M-330 -150 C-250 -210 -190 -240 -130 -330 C-60 -440 30 -480 90 -410 C150 -330 190 -300 240 -230 C270 -190 310 -170 340 -150 Z', { fill: '#000', lift: 0 }); S.tree(p.at(-215, -232), { kind: 'poplar', h: 74 }); S.tree(p.at(-185, -258), { kind: 'poplar', h: 96 }); S.house(p.at(196, -276, .8, 8), {}); }),
    man(500, a.role, CARRY), man(1040, b.role, CARRY2)], -300]] }; },
  function (a) { return { say: 'The moon is heavier than it looks.', turns: [[1200, -1250, .2, 7.6, [
    shade(880, 460, 620, true, function (p) { p.at(20, -300, 1, 18).cut('M60 -200 C-70 -210 -170 -110 -160 10 C-150 130 -30 200 90 150 C-20 150 -80 70 -80 -20 C-80 -100 -20 -170 60 -200 Z', { fill: '#000', lift: 0 }); }),
    man(640, a.role, { look: -.9, l: [-46, -60], r: [-104, 20] }, { lean: -9 })], 170]] }; },
  function (a, b, goat) { return { say: 'That was not ' + goat + '’s cue.', turns: [[-1350, 1400, .2, 7.4, [
    shade(1010, 1000, 590, false, function (p) { p = p.at(-110, 0); S.goatBody(p.at(0, 0, 2.3), {}); S.goatHead(p.at(129, -286, 2.3, 4), { eat: function (q) { S.tree(q.at(-34, 2, .9, 84), { h: 150 }); } }); }, { cls: 'trot' }),
    man(430, a.role, { look: .9, l: [-64, -50], r: [-146, -10] }, { lean: 10, cls: 'trot' })], -20]] }; },
  function (a, b) { return { say: 'It’s quite a long ladder.', turns: [[-1560, 2700, .1, 9.4, [
    ladder(1000, 1300), ladder(-300, 1300), ladder(-1600, 1300), man(1480, a.role, { look: .9, l: [-150, -20], r: [-150, -16] }), man(-2040, b.role, { look: .9, l: [150, 20], r: [-168, 26] })]]] }; },
  function (a, b) { return { say: 'Nobody opens the trunk.', turns: [[1250, -1300, .2, 8.4, [
    shade(790, 520, 420, true, function (p) { p.cut('M-190 -120 L190 -120 L180 -300 L-180 -300 Z', { fill: '#000', lift: 0 }); p.cut('M-200 -296 Q-190 -372 0 -376 Q190 -372 200 -296 Z', { fill: '#000', lift: 0 }); }, { cls: 'heave' }),
    shade(900, 200, 560, false, function (p) { p.cut('M-26 -290 C-60 -380 40 -400 6 -470 C-6 -500 -40 -486 -34 -462 C-60 -490 -20 -536 24 -512 C78 -478 -2 -396 32 -290 Z', { fill: '#000', lift: 0 }); }, { cls: 'wave' }),
    man(520, a.role, { look: -.9, l: [-60, -60], r: [-96, 24] }), man(1080, b.role, { look: -.9, l: [96, -24], r: [60, 60] })], 120]] }; },
  function (a) { return { say: 'This bit is the sea.', turns: [[-1000, 1150, .4, 8.6, [
    shade(770, 560, 560, false, function (p) { p.cut('M-230 -190 L-170 -70 L170 -70 L240 -200 L60 -160 L-60 -160 Z', { fill: '#000', lift: 0 }); p.cut('M-6 -160 L-6 -520 L6 -520 L6 -160 Z', { fill: '#000', lift: 0 }); p.cut('M14 -500 Q190 -380 170 -200 L14 -200 Z', { fill: '#000', lift: 0 }); S.person(p.at(-110, -120, 1.25), T.look(a.role, { look: .9, l: [-80, -30], r: [-120, -30], extra: null })); }, { cls: 'boat' })]],
    [-160, 160, 0, 9, [sea(770, 1900, 150, 90, false)]], [200, -240, 0, 9, [sea(770, 2000, 105, 120, true)]]] }; },
  function (a, b, goat) { return { say: 'It’s only ' + goat + ', standing too near the lamp.', turns: [
    [-1000, 1100, .1, 9, [man(700, a.role, { look: .9, l: [-20, 10], r: [-20, 20] })], -60],
    [0, 0, 1.6, 8, [shade(770, 900, 640, true, function (p) { p = p.at(-90, 60, 1.35); S.goatHead(p.at(60, -190, 2.6, 6), {}); p.cut('M-60 -190 C-90 -90 -130 0 -150 90 L160 90 C150 0 170 -90 130 -130 Z', { fill: '#000', lift: 0 }); }, { cls: 'loom' })]]] }; },
  function (a, b) { return { say: 'That was the thunder. It’s new.', flash: [2.6, 2.9, 5.4], turns: [[-1000, 1200, .1, 8.6, [
    shade(770, 420, 600, false, function (p) { p.at(150, 0, 1, -9).cut('M-10 0 L-10 -560 L6 -560 L6 0 Z M60 0 L60 -560 L76 -560 L76 0 Z M-4 -80 L70 -80 L70 -92 L-4 -92 Z M-4 -180 L70 -180 L70 -192 L-4 -192 Z M-4 -280 L70 -280 L70 -292 L-4 -292 Z M-4 -380 L70 -380 L70 -392 L-4 -392 Z M-4 -480 L70 -480 L70 -492 L-4 -492 Z', { fill: '#000', lift: 0 }); }),
    man(560, b.role, { look: .9, l: [-120, -30], r: [-100, -40] }),
    shade(1010, 260, 460, false, function (p) { p.cut('M-90 -420 Q-60 -400 -20 -418 Q30 -440 90 -414 L84 -170 Q30 -150 -20 -176 Q-60 -190 -88 -166 Z', { fill: '#000', lift: 0 }); }, { cls: 'shiver' }), man(1130, a.role, { look: -.9, l: [128, 22], r: [146, 20] })], 60]] }; },
  function (a, b, goat) { return { say: 'That isn’t a rabbit.', turns: [[-1050, 1150, .1, 8.8, [
    man(560, a.role, { look: .9, l: [-70, -40], r: [-118, 10] }),
    shade(860, 340, 640, false, function (p) { p.cut('M-90 -160 L-110 -340 L110 -340 L90 -160 Q0 -136 -90 -160 Z', { fill: '#000', lift: 0 }); p.cut('M-160 -330 Q0 -372 160 -330 Q0 -300 -160 -330 Z', { fill: '#000', lift: 0 }); p.cut('M-4 -170 L-5 0 L5 0 L4 -170 Z M-60 0 L60 0 L54 -14 L-54 -14 Z', { fill: '#000', lift: 0 }); }),
    shade(860, 420, 640, false, function (p) { S.goatHead(p.at(-26, -372, 1.7, 0), {}); }, { cls: 'pop' })], 20]] }; }
];
function ladder(x, w) { return shade(x, w, 420, true, function (p) { p.cut(R(-w / 2, -330, w, 14), { fill: '#000', lift: 0 }); p.cut(R(-w / 2, -262, w, 14), { fill: '#000', lift: 0 }); for (var i = 0; i < w / 62; i++) p.cut(R(-w / 2 + 20 + i * 62, -320, 11, 64), { fill: '#000', lift: 0 }); }); }
function sea(x, w, h, step, soft) { return shade(x, w, h + 40, soft, function (p) { var d = 'M' + -w / 2 + ' 20 L' + -w / 2 + ' ' + -h * .6; for (var i = 0; i < w / step; i++) { var a = -w / 2 + i * step; d += ' C' + (a + step * .4) + ' ' + -h * .6 + ' ' + (a + step * .3) + ' ' + -h * 1.1 + ' ' + (a + step * .72) + ' ' + -h + ' C' + (a + step * .52) + ' ' + -h * .84 + ' ' + (a + step * .7) + ' ' + -h * .55 + ' ' + (a + step) + ' ' + -h * .6; } p.cut(d + ' L' + (w / 2 + step) + ' 20 Z', { fill: '#000', lift: 0 }); }, { cls: 'swell' }); }

/* ---------- drawing them ahead of time ---------- */
var seen = [], next = null, now = null, on = false, timers = [], who = [], beast = 'the goat';
try { seen = JSON.parse(sessionStorage.getItem('acts') || '[]'); } catch (e) { seen = []; }
function choose() { var left = ACTS.map(function (_, i) { return i; }).filter(function (i) { return seen.indexOf(i) < 0; }); if (!left.length) { left = seen.slice(0, Math.ceil(ACTS.length / 2)); seen = seen.slice(Math.ceil(ACTS.length / 2)); } var i = left[Math.floor(Math.random() * left.length)]; seen.push(i); try { sessionStorage.setItem('acts', JSON.stringify(seen)); } catch (e) { /* it'll do */ } return i; }
function ready(cast, goat) {
  who = cast; beast = goat || beast; if (next) return next;
  var c = people(cast), act = ACTS[choose()](c[0], c[1], beast), me = next = { say: act.say, flash: act.flash, turns: [], left: 1, len: 0 };
  act.turns.forEach(function (t) {
    var g = { t: t, el: H.el('turnabout'), feet: H.el('turnabout') }; me.turns.push(g); me.len = Math.max(me.len, t[2] + t[3]);
    t[4].forEach(function (s) { me.left++; H.later(function () { g.el.appendChild(s.make()); if (s.boot) g.feet.appendChild(boots(s.boot)); me.left--; }, on); });
  });
  me.left--; return me;
}
function boots(b) { var s = new P.Sheet({ x: b[0] - 70, y: HEM - 40, w: 140, h: 100, pad: 0, z: .14, seed: 5 }), p = s.pen.at(b[0], 718, b[2]); p.cut(R(-2.4, -20, 4.8, 42), { fill: '#b98a4e', lift: 2 }); [-13, 13].forEach(function (x) { p.cut('M' + (x - 6) + ' -40 L' + (x - 6) + ' -9 L' + (x - 7) + ' 0 L' + (x + 16) + ' 0 L' + (x + 15) + ' -5 L' + (x + 6) + ' -9 L' + (x + 6) + ' -40 Z', { fill: b[1], lift: 2 }); }); s.light(new T.Rig({ candles: H.ALL, y: 742 }), { ambient: '#b08a80' }); s.el.classList.add('puppet'); return s.el; }

/* ---------- the show ---------- */
var feet = null;
function begin(say) {
  if (!on) return; var act = ready(who, beast);
  if (act.left > 0) { timers.push(setTimeout(function () { begin(say); }, 120)); return; }
  next = null; now = act; var box = H.drop().shadows; if (!feet) { feet = H.el('feet'); H.L.drop.insertBefore(feet, H.L.drop.firstChild); }
  say(act.say);
  act.turns.forEach(function (g) {
    var t = g.t, stop = t[5]; box.appendChild(g.el); feet.appendChild(g.feet);
    var f = stop === undefined ? [{ transform: 'translateX(' + t[0] + 'px)' }, { transform: 'translateX(' + t[1] + 'px)' }] : [{ transform: 'translateX(' + t[0] + 'px)', easing: 'cubic-bezier(.3,.3,.6,1)' }, { transform: 'translateX(' + stop + 'px)', offset: .44 }, { transform: 'translateX(' + (stop + (t[1] > t[0] ? 34 : -34)) + 'px)', offset: .58, easing: 'cubic-bezier(.5,0,.8,.8)' }, { transform: 'translateX(' + t[1] + 'px)' }];
    if (H.calm) { [g.el, g.feet].forEach(function (e) { e.style.transform = 'translateX(' + (stop === undefined ? 0 : stop) + 'px)'; }); return; }
    g.runs = [g.el, g.feet].map(function (e) { return H.move(e, f, { duration: t[3] * 1000, delay: t[2] * 1000, fill: 'both' }); }); g.ends = (t[2] + t[3]) * 1000;
  });
  (act.flash || []).forEach(function (s) { timers.push(setTimeout(function () { H.move(box.previousSibling, [{ opacity: 1 }, { opacity: .1 }, { opacity: 1 }, { opacity: .2 }, { opacity: 1 }], 380); Sound.play('iron', -.9); }, s * 1000)); });
  timers.push(setTimeout(function () { ready(who, beast); }, 900));
  timers.push(setTimeout(function () { wipe(act); begin(say); }, act.len * 1000 + (H.calm ? 4000 : 150)));
}
function wipe(act) { act.turns.forEach(function (g) { [g.el, g.feet].forEach(function (e) { e.parentNode && e.parentNode.removeChild(e); [].forEach.call(e.querySelectorAll('canvas'), function (c) { c.width = c.height = 0; }); }); }); if (now === act) now = null; }
function start(o) { if (on) return; if (now) { wipe(now); } on = true; who = o.cast; beast = o.goat || beast; ready(who, o.goat); H.curtain('wait', true); timers.push(setTimeout(function () { begin(o.say); }, 700)); }
/* The words are here. They're read at once, over the curtain, while the shadows get themselves off:
   whoever has only just come on backs out, everybody else makes a run for it. Then it goes up. */
var HURRY = 1300;
function stop() {
  if (!on) return; on = false; timers.forEach(clearTimeout); timers = []; var act = now, left = 0;
  if (act && !H.calm) act.turns.forEach(function (g) {
    if (!g.runs || g.t[0] === g.t[1]) return;
    g.runs.forEach(function (a) { if (!a) return; var gone = a.currentTime || 0, rest = g.ends - gone; if (rest <= 0) return; left = HURRY; a.playbackRate = gone < g.ends * .28 ? -Math.max(1, gone / HURRY) : Math.max(1, rest / HURRY); });
  });
  setTimeout(function () { if (!on) H.curtain('wait', false); }, left);
  setTimeout(function () { if (act) wipe(act); if (!on) ready(who, beast); }, left + 950);
}
root.Wait = { start: start, stop: stop, ready: ready, on: function () { return on; }, acts: ACTS.length, force: function (i) { next = null; seen = ACTS.map(function (_, k) { return k; }).filter(function (k) { return k !== i; }); } };
})(window);
