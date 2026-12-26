/* stage.js: the building the show happens in. It draws the theatre once, keeps at most two scenes
   ready, and moves things: curtains, puppets, signs, candles, whatever is thrown. It knows nothing
   about whose turn it is; main.js tells it.

   Everything is laid out on a stage of 1920 by 1080 and scaled to the window as a whole. Only
   transform and opacity ever move. Drawing is slow (a big sheet of paper is a few hundredths of a
   second on a good machine, a quarter on a bad TV), so all of it goes through a queue, one sheet at
   a time, and the queue waits while something is moving that people are looking at.              */
(function (root) {
'use strict';
var P = root.Paper, S = root.Scenery, T = root.Theatre, I = S.INK, R = P.Path.rect, OPEN = root.Stage.OPEN;
var CALM = !!(root.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches) || !document.body.animate;
var house = document.getElementById('house');

/* ---------- small tools ---------- */
function el(cls, to, text, tag) { var e = document.createElement(tag || 'div'); if (cls) e.className = cls; if (text !== undefined) e.textContent = text; if (to) to.appendChild(e); return e; }
function clear(e) { while (e.firstChild) e.removeChild(e.firstChild); }
/* The biggest type that fits its place (its own box, or w by h if that's more). Names are typed by people and lines can be long. */
function fit(e, most, least, w, h) {
  var n = most; e.style.fontSize = n + 'px'; w = Math.max(w || 0, e.clientWidth);
  while (n > least && (e.scrollWidth > w + 1 || (h && e.scrollHeight > h + 1))) { n -= n > 60 ? 4 : 2; e.style.fontSize = n + 'px'; }
  return n;
}
/* element.animate, or the last frame at once for anybody who has asked for stillness */
function move(e, frames, o, done) {
  if (typeof o === 'number') o = { duration: o };
  if (CALM) { if (o.fill === 'both' || o.fill === 'forwards') { var z = frames[frames.length - 1]; if (z.transform !== undefined) e.style.transform = z.transform; if (z.opacity !== undefined) e.style.opacity = z.opacity; } if (done) setTimeout(done, 0); return null; }
  /* browsers before 2020 insist that the first and last frame name everything that moves */
  var ends = [frames[0], frames[frames.length - 1]]; if (frames.length > 1) frames.forEach(function (f) { ends.forEach(function (z) { if (f.transform !== undefined && z.transform === undefined) z.transform = 'none'; if (f.opacity !== undefined && z.opacity === undefined) z.opacity = 1; }); });
  var a = e.animate(frames, o); if (done) a.onfinish = done; return a;
}
/* Lines of about the same length, so that no word is left alone on the last one. Words are never cut
   for it: only one that's wider than the whole place may break. */
function balance(p) {
  p.style.maxWidth = ''; p.style.wordWrap = ''; var h = p.scrollHeight, w = p.offsetWidth, lo = w * .5, hi = w, i, m;
  if (h < parseFloat(getComputedStyle(p).fontSize) * 1.9) return;
  p.style.wordWrap = 'normal'; if (p.scrollWidth > p.clientWidth + 1 || p.scrollHeight > h + 1) { p.style.wordWrap = ''; return; }
  for (i = 0; i < 6; i++) { m = (lo + hi) / 2; p.style.maxWidth = m + 'px'; if (p.scrollHeight > h + 1 || p.scrollWidth > p.clientWidth + 1) lo = m; else hi = m; }
  p.style.maxWidth = Math.ceil(hi + 3) + 'px';
}
function hang(s, to) { (to || house).appendChild(s.el); return s; }

/* ---------- the drawing queue ---------- */
var queue = [], busy = false, quietUntil = 0;
function later(f, soon) { if (soon) queue.unshift(f); else queue.push(f); if (!busy) { busy = true; setTimeout(next, 0); } }
function next() {
  if (!queue.length) { busy = false; if (hint) ahead(hint); return; }
  var wait = quietUntil - Date.now(); if (wait > 0) { setTimeout(next, Math.min(wait, 200)); return; }
  var f = queue.shift(); try { f(); } catch (e) { if (root.console) console.error(e); }
  setTimeout(next, 8);                     /* let a frame, a voice and a tap in between */
}
function still(ms) { quietUntil = Math.max(quietUntil, Date.now() + ms); }

/* ---------- layers, back to front ---------- */
var L = {};
['set', 'dusk', 'cast', 'bills', 'drop', 'apron', 'iron', 'sign', 'front', 'boxes', 'gloom', 'lamps', 'words', 'dice', 'night', 'air', 'notes'].forEach(function (n) { L[n] = el('layer ' + n, house); });

function scale() {
  /* not innerWidth: on a touch screen that grows to hold whatever sticks out, and the whole stage does until it's scaled */
  var page = document.documentElement, w = page.clientWidth, h = page.clientHeight, k = Math.min(w / 1920, h / 1080);
  house.style.transform = 'translate(' + ((w - 1920 * k) / 2).toFixed(2) + 'px,' + ((h - 1080 * k) / 2).toFixed(2) + 'px) scale(' + k.toFixed(5) + ')';
  return k;
}
addEventListener('resize', scale);
/* No sharper than the screen, and three quarters of that on a machine that draws slowly: from the
   sofa nobody can tell, and it's half the paint and half the memory. */
function sharpness() {
  var k = Math.max(.5, Math.min(1, scale() * (root.devicePixelRatio || 1))), t = performance.now(), s = new P.Sheet({ x: 0, y: 0, w: 500, h: 300, z: .3, seed: 2 });
  s.pen.cut(R(0, 0, 500, 300), { fill: '#8a7299' }); s.light(new T.Rig({ candles: T.lights(7, 0), y: 300 })); s.g.getImageData(0, 0, 1, 1);
  t = performance.now() - t; root.House.speed = Math.round(t); P.Sheet.k = t > 170 ? k * .75 : t < 70 ? Math.min(1.5, Math.max(k, scale() * (root.devicePixelRatio || 1))) : k;      /* a quick machine on a very sharp screen gets half as much again */
}

/* several sheets that never move apart, as one */
function merge(sheets, x, y, w, h, keep) {
  var k = P.Sheet.k, c = P.canvas(w * k, h * k), g = c.getContext('2d'); c.className = 'sheet'; c.style.left = x + 'px'; c.style.top = y + 'px'; c.style.width = w + 'px'; c.style.height = h + 'px';
  sheets.forEach(function (s) { g.drawImage(s.c, (s.x - s.pad - x) * k, (s.y - s.pad - y) * k); if (!keep) s.c.width = s.c.height = 0; }); return c;
}

/* ---------- building it ---------- */
var ALL = T.lights(7, 0), RIG = new T.Rig({ candles: ALL, y: 742 }), drop = null;
function build(done) {
  sharpness();
  var parts = [];
  later(function () { var f = new P.Sheet({ x: 90, y: 620, w: 1360, h: 142, z: .22, seed: 41, pad: 0 }); T.floor(f.pen, 90, 1450, 634, 762, { grooves: 6, fill: '#b07a48' }); hang(f.light(RIG, { back: null, shadow: null }), L.set); });
  later(function () { parts.push(T.curtains(RIG)); });
  later(function () { parts.push(T.pelmet(RIG)); });
  later(function () { parts.push(T.arch(ALL, OPEN, '')); });
  later(function () { parts.push(T.board(ALL, 1540, 746)); });
  /* the middle of it is a hole: four strips round the opening are half the paint of one big sheet */
  [[0, 0, 1540, 162], [0, 162, 200, 584], [1340, 162, 200, 584], [0, 746, 1540, 334]].forEach(function (q, i, all) { later(function () { L.front.appendChild(merge(parts, q[0], q[1], q[2], q[3], i < all.length - 1)); }); });
  later(function () { var c = T.cloth(); drop = makeDrop(c); footlights(7); done(); });
}
/* the safety curtain, and what it says */
function iron(word, say) { iron.says = [word, say]; if (iron.word) { iron.word.textContent = word; iron.say.textContent = say; } }
iron.says = ['', ''];
/* what isn't needed in the first minute */
function rest() {
  later(function () { hang(T.iron(), L.iron); iron.word = el('ironword show', L.iron, iron.says[0]); iron.say = el('ironsay print', L.iron, iron.says[1]); });
  later(limelight);
  later(function () { ['rose', 'tomato', 'splat'].forEach(function (n) { token(n); }); });
}

/* ---------- the act drop ---------- it's down for as long as anybody has a reason */
house.classList.add('covered');
var why = {}, dropped = true, dropMoving = 0;
function makeDrop(c) {
  var d = { cloth: el('cloth', L.drop) };
  hang(c.under, d.cloth); el('lamp', d.cloth); d.shadows = el('shadows', d.cloth);
  hang(c.over, L.drop);
  d.title = el('title', L.drop); d.over = el('over print', d.title); d.name = el('headline show', d.title); d.under = el('under print', d.title);
  d.sign = el('foyer', L.drop);
  return d;
}
function curtain(reason, on) {
  if (!!why[reason] === !!on) return; if (on) why[reason] = 1; else delete why[reason];
  if (!curtain.t) curtain.t = setTimeout(function () {      /* one reason often takes over from another */
    curtain.t = 0; var down = Object.keys(why).length > 0; if (down === dropped) return settle(); dropped = down; still(900); dropMoving = Date.now() + 850;
    L.drop.classList.toggle('up', !down); if (!down) house.classList.remove('covered'); Sound.play('curtain', 0, !down); if (down && signEl) signEl.classList.remove('down');
    setTimeout(function () { if (dropped && Date.now() >= dropMoving - 20) house.classList.add('covered'); settle(); }, 860);
  }, 0);
}
function title(t, low) { L.drop.classList.toggle('titled', !!t); if (!t) return; drop.over.textContent = t.over || ''; drop.name.textContent = t.title || ''; drop.under.textContent = t.under || ''; drop.name.style.maxWidth = ''; drop.name.style.wordWrap = ''; fit(drop.name, low ? 92 : 118, 44, 1080, low ? 108 : 262); balance(drop.name); fit(drop.under, 46, 34, 1000, 170); if (t.under) balance(drop.under); }

/* ---------- scenes ---------- */
var kept = [], wanted = null, showing = null, files = {}, onScene = function () {};
/* A scene's file is fetched when its story is chosen; without it there's always the plain stage. */
function file(story, then) {
  var f = files[story] || (files[story] = { done: false, list: [] }); if (f.done) return then(); f.list.push(then); if (f.list.length > 1) return;
  var s = document.createElement('script'), over = function () { if (f.done) return; f.done = true; f.list.splice(0).forEach(function (g) { g(); }); };
  s.src = 'scenes/' + encodeURIComponent(story) + '.js'; s.onload = s.onerror = over; setTimeout(over, 8000); document.head.appendChild(s);
}
function scene(want) {                     /* { id, place, picture } */
  if (!want) { wanted = null; return; }
  var e = kept.filter(function (x) { return x.id === want.id; })[0], same = wanted && wanted.id === want.id, made = !e;
  if (made) { e = { id: want.id, ready: false, el: el('scene') }; kept.push(e); }
  if (want.place && e.place !== want.place) { e.place = want.place; if (e === showing && !dropped) place(e.place); }
  if (want.picture && !e.picture) { e.picture = want.picture; if (e.b) painting(e); }
  wanted = e; if (!same) { hint = null; e.fresh = true; actor('lead', null); actor('friend', null); }      /* the last moment's people don't walk into the next place */
  if (made) file(want.id.split('/')[0], function () { prepare(e); });
  if (!same) settle();
}
/* The place that comes next, if the server says: drawn while this one is on show, so that the curtain
   needn't wait for it. A hint, no more: a wrong one costs some drawing. */
var hint = null;
function ahead(want) {
  hint = want; if (!want || !want.id || !wanted || !wanted.ready || queue.length || kept.some(function (x) { return x.id === want.id; })) return;
  var e = { id: want.id, picture: want.picture, ready: false, el: el('scene') }; kept.push(e); file(want.id.split('/')[0], function () { prepare(e); });
}
function prepare(e) {
  while (kept.length > 2) { var old = kept.filter(function (x) { return x !== wanted && x !== showing && x !== e; })[0]; if (!old) break; forget(old); }
  if (kept.indexOf(e) < 0) return;
  var plan = root.Stage.plan(e.id, { candles: 7, burnt: 0, picture: !!e.picture }), b = e.b = plan.scene, jobs = plan.jobs;
  b.layers.forEach(function (g) { e.el.appendChild(g.el); });
  if (e.picture) painting(e, true);
  if (b.goat) jobs.push(function () { goat(e, b); });
  jobs.push(function () { if (!e.picture || e.painted) e.ready = true; else { e.drawn = true; setTimeout(function () { if (!e.ready) { e.ready = true; settle(); } }, 2500); } settle(); });
  jobs.forEach(function (f, i) { later(function () { if (kept.indexOf(e) < 0) return; if (f !== jobs[jobs.length - 1] || i === jobs.length - 1) f(); }); });
}
function forget(e) { kept.splice(kept.indexOf(e), 1); if (e.el.parentNode) e.el.parentNode.removeChild(e.el); [].forEach.call(e.el.querySelectorAll('canvas'), function (c) { c.width = c.height = 0; }); e.b = null; e.people = {}; }
/* the studio's picture hangs where the sky and the distance were */
function painting(e, atOnce) {
  var img = new Image(), url = e.picture;
  img.onload = function () { later(function () {
    if (!e.b || kept.indexOf(e) < 0) return;
    var s = T.painted(img, e.b.rig), first = e.b.layers.filter(function (g) { return !g.far; })[0], far = e.b.layers.filter(function (g) { return g.far; });
    e.el.insertBefore(s.el, first ? first.el : e.el.firstChild); e.painted = true;
    e.b.layers = [{ el: s.el, far: false, one: s }].concat(e.b.layers.filter(function (g) { return !g.far; })); e.b.remember();
    if (e.drawn && !e.ready) { e.ready = true; settle(); }
    if (atOnce) return;
    move(s.el, [{ opacity: 0 }, { opacity: 1 }], { duration: 2600, easing: 'ease-in-out' }, function () { far.forEach(function (g) { if (g.el.parentNode) g.el.parentNode.removeChild(g.el); g.el.width = g.el.height = 0; }); });
  }); };
  img.onerror = function () { e.painted = true; if (e.drawn && !e.ready) { e.ready = true; settle(); } };
  img.src = url;
}
/* Decide what the audience should see now. A scene that isn't drawn yet is drawn behind the curtain. */
function settle() {
  if (!wanted || !drop) return;
  if (wanted === showing) { curtain('drawing', false); return; }
  if (!wanted.ready) { setTimeout(function () { if (wanted && !wanted.ready) curtain('drawing', true); }, showing ? 120 : 0); return; }
  if (!dropped) {                          /* it's ready and the curtain is up: the lights go down for a moment */
    still(700); L.dusk.classList.add('black'); L.cast.classList.add('gone'); var e = wanted;
    setTimeout(function () { if (wanted === e) swap(e); L.dusk.classList.remove('black'); L.cast.classList.remove('gone'); settle(); }, CALM ? 0 : 420); return;
  }
  if (Date.now() < dropMoving) return;     /* wait until it's all the way down; it calls settle itself */
  swap(wanted); curtain('drawing', false);
}
function swap(e) {
  if (showing && showing.el.parentNode) L.set.removeChild(showing.el);
  L.set.appendChild(e.el); showing = e; kept.splice(kept.indexOf(e), 1); kept.push(e);
  clear(L.cast); people = {}; if (lime) L.cast.appendChild(lime);
  if (e.goatEl) L.cast.appendChild(e.goatEl); aim(); darken();
  var a = acting; acting = {}; Object.keys(a).forEach(function (k) { actor(k, a[k]); });
  if (e.fresh) { e.fresh = false; place(e.place); }
  onScene(e.id);
}
function goat(e, b) {
  var q = b.goat, s = q.s || 1, box = el('goat'), body = new P.Sheet({ x: q.x - 110 * s, y: q.y - 150 * s, w: 220 * s, h: 190 * s, z: .1, seed: 8, pad: 40 }), head = new P.Sheet({ x: q.x - 30 * s, y: q.y - 220 * s, w: 170 * s, h: 170 * s, z: .1, seed: 9, pad: 30 });
  if (q.flip) box.style.transform = 'scaleX(-1)', box.style.transformOrigin = q.x + 'px 0';
  S.goatBody(body.pen.at(q.x, q.y, s), {}); body.light(b.rig); S.goatHead(head.pen.at(q.x + 56 * s, q.y - 124 * s, s, 8), {}); head.light(b.rig);
  head.el.classList.add('chew'); head.el.style.transformOrigin = ((q.x + 56 * s - head.x + 30) / (head.w + 60) * 100) + '% ' + ((q.y - 124 * s - head.y + 30) / (head.h + 60) * 100) + '%';
  hang(body, box); hang(head, box); e.goatEl = box; e.goatHead = head.el;
}

/* the name of the place, let down on two strings, and taken up again */
var signEl = null, signTimer = 0;
function place(text) {
  if (!text) return;
  if (!signEl) { signEl = el('board', L.sign); var s = new P.Sheet({ x: 0, y: 0, w: 760, h: 170, pad: 20, seed: 66, z: .05 }); s.pen.ink('M150 0 L150 92', { w: 2.4, even: 1, c: '#d8c39c', a: .9, atop: false }); s.pen.ink('M610 0 L610 92', { w: 2.4, even: 1, c: '#d8c39c', a: .9, atop: false }); s.pen.cut('M20 84 L740 80 L744 158 L16 162 Z', { fill: '#f3dfb4', lift: 0, over: 1 }); s.pen.pin(150, 96, 5); s.pen.pin(610, 95, 5); s.light(null, { shadow: [{ x: 4, y: 8, b: 14, a: .6 }] }); hang(s, signEl); signEl.word = el('print', signEl); }
  signEl.word.textContent = text; fit(signEl.word, 46, 30, 670); clearTimeout(signTimer);
  signEl.classList.add('down'); signTimer = setTimeout(function () { signEl.classList.remove('down'); }, 6500);
}

/* ---------- people on the stage ---------- */
var people = {}, acting = {}, lime = null;
function limelight() {
  var k = P.Sheet.k, c = P.canvas(620 * k, 720 * k), q = c.getContext('2d'); q.scale(k, k); if ('filter' in q) q.filter = 'blur(' + 8 * k + 'px)';
  var g = q.createLinearGradient(80, 0, 350, 640); g.addColorStop(0, 'rgba(255,240,206,.34)'); g.addColorStop(.5, 'rgba(255,236,196,.22)'); g.addColorStop(1, 'rgba(255,230,180,.24)'); q.fillStyle = g; q.beginPath(); q.moveTo(60, -20); q.lineTo(118, -20); q.lineTo(468, 634); q.lineTo(212, 642); q.closePath(); q.fill();
  var p = q.createRadialGradient(0, 0, 0, 0, 0, 132); p.addColorStop(0, 'rgba(255,236,190,.8)'); p.addColorStop(.7, 'rgba(255,220,160,.5)'); p.addColorStop(1, 'rgba(255,210,150,0)'); q.translate(340, 640); q.scale(1, .17); q.fillStyle = p; q.fillRect(-140, -140, 280, 280);
  lime = el('lime', L.cast); lime.appendChild(c); c.style.width = '620px'; c.style.height = '720px'; L.cast.insertBefore(lime, L.cast.firstChild); aim();
}
function aim() { if (!lime || !showing || !showing.b) return; var s = showing.b.spot; lime.style.transform = 'translate(' + (s[0] - 340) + 'px,' + (s[1] - 640) + 'px)'; }
/* who: { id, role } or null. slot 'lead' stands on the spot; 'friend' comes and stands beside them. */
var POSE = {
  lead: { l: [48, -112], r: [-142, -16], holdR: function (q) { S.sword(q.at(0, 0, 1, 180), 86); } }, stagehand: { l: [26, -70], r: [-30, 40] }, understudy: { l: [40, -120], r: [-30, 80] },
  conjuror: { l: [34, -90], r: [-128, -30] }, musician: { l: [40, -74], r: [-40, 74] }, wardrobe: { l: [44, -100], r: [-60, 30] }
};
function puppet(role, x, y, s, rig, o) {
  o = o || {}; var w = 250 * s, h = 300 * s, p = new P.Sheet({ x: x - w / 2, y: y - h, w: w, h: h + 40, z: o.z === undefined ? .02 : o.z, seed: 11 + x % 7, pad: 34, cls: 'puppet' }), k, look = {};
  for (k in POSE[role]) look[k] = POSE[role][k]; if (o.look !== undefined) look.look = o.look; if (o.rod !== undefined) look.rod = o.rod;
  S.person(p.pen.at(x, y, s), T.look(role, look)); p.light(rig, o.light);
  p.el.style.setProperty('--ox', '50%'); p.el.style.setProperty('--oy', ((h + 34) / (h + 108) * 100) + '%'); return p;
}
function actor(slot, who) {
  var old = people[slot]; if (old && who && old.id === who.id) return; if (!old && !who) return;
  acting[slot] = who; if (!who) delete acting[slot];
  if (old) { delete people[slot]; old.el.classList.add('off'); setTimeout(function () { if (old.el.parentNode) old.el.parentNode.removeChild(old.el); }, 700); }
  if (!who || !showing || !showing.b) return;
  var b = showing.b, side = b.spot[0] > 1100 ? -1 : 1, x = b.spot[0] + (slot === 'friend' ? side * -128 : 0), y = b.spot[1] + (slot === 'friend' ? -6 : 0), me = people[slot] = { id: who.id, el: el('actor off', L.cast) };
  if (x < 200) x = b.spot[0] + 128;
  later(function () {
    if (people[slot] !== me) return;
    hang(puppet(who.role, x, y, slot === 'friend' ? 1.08 : 1.2, star(b), { look: slot === 'friend' ? side * .7 : side * .6 }), me.el);
    void me.el.offsetWidth; me.el.classList.remove('off'); still(500); Sound.play('step', .35);
  }, true);
}
/* everybody else by the scene's light; whoever's moment it is, by the limelight too */
function star(b) { var r = new T.Rig({ candles: ALL, y: 742 }), f = r.lamps; r.lamps = function (z) { return f.call(r, z).concat([{ x: b.spot[0], y: b.spot[1] - 220, r: 440, i: .9, c: '#fff0d2' }]); }; return r; }
var lit = false;
function light(on) { lit = !!on; darken(); L.cast.classList.toggle('lit', !!on); L.dusk.classList.toggle('dim', !!on); aim(); }

/* ---------- in front of the curtain ---------- people who have just arrived, or are taking a bow */
var row = [], rowKey = '';
function line(list, o) {                   /* list: [{ id, role }] */
  o = o || {}; var key = JSON.stringify([list.map(function (p) { return [p.id, p.role]; }), o.bow]); if (key === rowKey) return row; rowKey = key;
  var n = list.length, s = o.bow ? (n > 5 ? 1.18 : 1.3) : n > 4 ? .86 : .96, gap = o.bow ? Math.min(250, 1120 / n) : Math.min(170, 650 / Math.max(1, n)), mid = o.bow ? 770 : 1008, x0 = mid - gap * (n - 1) / 2, was = {};
  row.forEach(function (r) { was[r.id + r.role] = r; });
  row = list.map(function (p, i) {
    var x = Math.round(x0 + i * gap), r = was[p.id + p.role]; delete was[p.id + p.role];
    if (r && r.s === s) { r.el.style.transform = 'translateX(' + (x - r.x) + 'px)'; r.now = x; return r; }
    if (r) r.el.parentNode && r.el.parentNode.removeChild(r.el);
    var me = { id: p.id, role: p.role, s: s, x: x, now: x, el: el('stand', L.apron) }; me.in = el('actor off', me.el); me.in.style.transformOrigin = x + 'px 706px';
    later(function () { if (row.indexOf(me) < 0) return; hang(puppet(p.role, x, 706, s, new T.Rig({ candles: ALL, y: 760 }), { look: x < mid ? .5 : -.5, light: { ambient: '#8f7a80', back: 'rgba(255,170,90,.34)' } }), me.in); void me.in.offsetWidth; me.in.classList.remove('off'); Sound.play('step', .3); if (!r && !o.bow) Sound.play('bell', .1); });
    return me;
  });
  Object.keys(was).forEach(function (k) { var r = was[k]; r.in.classList.add('off'); setTimeout(function () { r.el.parentNode && r.el.parentNode.removeChild(r.el); }, 700); });
  return row;
}

/* ---------- the footlights are the clock ---------- */
var lamps = [], lampY = 780, dark = null;
function footlights(n) {
  if (lamps.length === n) return; clear(L.lamps); clear(L.gloom);
  lamps = T.lights(n, 0).map(function (c, i) {
    var h = 46 + (i * 37 % 5) * 3.5, a = T.footlight(c.x, lampY, h, true).el, b = T.footlight(c.x, lampY, h, false).el, d = el('candle', L.lamps);
    d.appendChild(b); d.appendChild(a); a.classList.add('wax'); d.appendChild(T.flame(c.x + 1, lampY - h - 4, i + 3, .94)); d.appendChild(T.wisp(c.x + 4, lampY - 34, i));
    return { x: c.x, el: d, on: true };
  });
  dark = gloom(L.gloom, 1540, 800, 650);
}
/* The dark where candles have gone out. One small soft picture, whatever the number, with a second
   to cross over to: seven big see-through circles on top of each other are more than a TV can move. */
function gloom(to, w, h, y) {
  var two = [0, 1].map(function () { var c = P.canvas(1, 1); c.className = 'dark'; to.appendChild(c); return c; }), now = 0, was = '';
  return function (xs, quick, hole) {
    var k = xs.join() + '/' + (hole || ''); if (k === was) return; was = k; now = 1 - now; var c = two[now], g = c.getContext('2d'), x0 = Math.max(0, Math.min.apply(null, xs.concat(w - 1)) - 430), y0 = Math.max(0, y - 450);
    c.width = Math.ceil((w - x0) / 10); c.height = Math.ceil((h - y0) / 10); c.style.left = x0 + 'px'; c.style.top = y0 + 'px'; c.style.width = c.width * 10 + 'px'; c.style.height = c.height * 10 + 'px';
    xs.forEach(function (x) { g.save(); g.translate((x - x0) / 10, (y - y0) / 10); g.scale(1, 1.05); var q = g.createRadialGradient(0, 0, 0, 0, 0, 42); q.addColorStop(0, 'rgba(9,5,24,.60)'); q.addColorStop(.38, 'rgba(9,5,24,.44)'); q.addColorStop(1, 'rgba(9,5,24,0)'); g.fillStyle = q; g.fillRect(-60, -90, 120, 180); g.restore(); });
    /* never so dark that the story can't be seen, and not at all where somebody has the light */
    if (xs.length) { var d = g.getImageData(0, 0, c.width, c.height), i; for (i = 3; i < d.data.length; i += 4) if (d.data[i] > 158) d.data[i] = 158 + (d.data[i] - 158) * .12; g.putImageData(d, 0, 0); }
    if (hole && xs.length) { g.save(); g.globalCompositeOperation = 'destination-out'; g.translate((hole[0] - x0) / 10, (hole[1] - 130 - y0) / 10); g.scale(1, 1.35); var lit = g.createRadialGradient(0, 0, 4, 0, 0, 21); lit.addColorStop(0, 'rgba(0,0,0,.95)'); lit.addColorStop(.5, 'rgba(0,0,0,.7)'); lit.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = lit; g.fillRect(-22, -22, 44, 44); g.restore(); }
    two.forEach(function (e, i) { e.style.transitionDuration = quick ? '0s' : ''; e.classList.toggle('on', i === now && xs.length > 0); });
  };
}
/* out: how many have gone. They go from the right, so that the dark comes from one side. */
function clock(size, out, quietly) {
  if (size && size !== lamps.length) footlights(size);
  var n = lamps.length;
  lamps.forEach(function (c, i) {
    var on = i < n - out; if (on === c.on) return; c.on = on;
    c.el.classList.toggle('out', !on);
    if (quietly) return; Sound.play(on ? 'relight' : 'snuff');
    if (!on) move(c.el.querySelector('.wisp'), [{ transform: 'translateY(6px) scale(.8)', opacity: 0 }, { transform: 'translateY(-10px) scale(1.5)', opacity: 1, offset: .3 }, { transform: 'translateY(-70px) scale(2.1)', opacity: 0 }], 2600);
  });
  darken(quietly);
}
function darken(quickly) { if (dark) dark(lamps.filter(function (c) { return !c.on; }).map(function (c) { return c.x; }), quickly, lit && showing && showing.b ? showing.b.spot : null); }

/* ---------- things thrown from the sofa ---------- */
var tokens = {}, flying = [];
function token(n) {
  if (tokens[n]) return tokens[n];
  tokens[n] = T.small(130, 130, function (p) {
    p = p.at(65, 65);
    if (n === 'rose') { p.ink('M-4 16 C-10 34 4 44 -2 60', { w: 6, even: 1, c: '#4c7440', a: 1, atop: false }); var q = p.at(0, -6, 2.4); T.rose(q); }
    else if (n === 'tomato') { p.cut('M0 -30 C22 -40 44 -20 40 6 C36 32 16 40 0 38 C-18 40 -38 30 -40 4 C-42 -22 -20 -40 0 -30 Z', { fill: '#d8392b', to: '#a82420', lift: 3 }); p.cut('M0 -26 L-16 -38 L-8 -28 L-24 -22 L-5 -21 L-3 -8 L4 -21 L22 -24 L8 -28 L14 -40 Z', { fill: '#5f8a4c', lift: 2 }); }
    else { p.cut(S.leafy(p.s.r, 0, 0, 46, 38, 15, 13), { fill: '#cf3626', lift: 2 }); p.cut('M-14 20 C-16 44 -8 56 -9 62 C-2 60 -6 42 0 22 Z M12 22 C10 38 16 44 14 50 C22 48 18 34 22 20 Z', { fill: '#cf3626', lift: 1.5 }); p.cut(S.leafy(p.s.r, 4, -4, 22, 17, 6, 9), { fill: '#e8674a', lift: 1.5 }); [[-14, -8], [10, 8], [18, -14], [-4, 14]].forEach(function (v) { p.cut(P.Path.ellipse(v[0], v[1], 3, 4), { fill: '#f6d98a', lift: 0, edge: .4 }); }); }
  }); return tokens[n];
}
function copy(c) { var d = P.canvas(c.width, c.height); d.getContext('2d').drawImage(c, 0, 0); d.style.width = c.style.width; d.style.height = c.style.height; return d; }
function thrown(what) {
  if (flying.length > 13) land(flying[0]);
  var rose = what === 'rose', clearOf = L.drop.classList.contains('welcome') ? 520 : 0, x = 230 + clearOf + Math.random() * (1080 - clearOf),   /* never on the square people are pointing a phone at */
    y = rose ? 640 + Math.random() * 60 : 200 + Math.random() * 380, from = 960 + (Math.random() - .5) * 900, turn = (Math.random() - .5) * 240, e = el('thrown', L.air), a = copy(token(rose ? 'rose' : 'tomato')), b;
  e.style.left = (x - 65) + 'px'; e.style.top = (y - 65) + 'px'; e.appendChild(a); var me = { el: e }; flying.push(me); Sound.play(rose ? 'rose' : 'splat');
  if (!rose) { b = copy(token('splat')); b.style.opacity = 0; e.appendChild(b); }
  move(e, [{ transform: 'translate(' + (from - x) + 'px,' + (1180 - y) + 'px) scale(3.4) rotate(' + (turn * 2.4) + 'deg)', easing: 'cubic-bezier(.2,.6,.5,1)' }, { transform: 'translate(' + (from - x) * .34 + 'px,' + (-190) + 'px) scale(1.7) rotate(' + turn * 1.4 + 'deg)', offset: .55, easing: 'cubic-bezier(.5,0,.9,.6)' }, { transform: 'translate(0,0) scale(1) rotate(' + (rose ? turn * .3 : 0) + 'deg)' }], { duration: 640, fill: 'both' }, function () { if (b) { a.style.opacity = 0; b.style.opacity = 1; move(b, [{ transform: 'scale(1.7,.6)' }, { transform: 'scale(1)' }], 160); } });
  me.t = setTimeout(function () { land(me); }, 9000 + Math.random() * 3000);
}
function land(me) { var i = flying.indexOf(me); if (i < 0) return; flying.splice(i, 1); clearTimeout(me.t); move(me.el, [{ opacity: 1 }, { transform: 'translateY(260px)', opacity: 0 }], { duration: 1500, easing: 'cubic-bezier(.5,0,.9,.7)', fill: 'forwards' }, function () { me.el.parentNode && me.el.parentNode.removeChild(me.el); }); }

/* ---------- what people wrote, pinned up like bills ---------- */
var billKey = '', billArt = {};
function bills(cards) {
  var key = cards ? JSON.stringify(cards) : ''; if (key === billKey) return; billKey = key;
  [].forEach.call(L.bills.children, function (b, i) { b.classList.add('off'); setTimeout(function () { b.parentNode && b.parentNode.removeChild(b); }, 600 + i * 40); });
  if (!cards || !cards.length) return; if (signEl) signEl.classList.remove('down');
  var n = cards.length, cols = n <= 3 ? n : n === 4 ? 2 : n <= 6 ? 3 : 4, rows = Math.ceil(n / cols), w = Math.min(460, Math.floor(1150 / cols) - 24), h = rows === 1 ? 270 : 218, art = w + 'x' + h;
  if (!billArt[art]) billArt[art] = T.playbill(0, 0, w, h, { nicks: false, pins: true, ambient: '#d8c4ae', seed: w });
  cards.forEach(function (c, i) {
    var r = Math.floor(i / cols), inRow = Math.min(cols, n - r * cols), x = 770 + (i % cols - (inRow - 1) / 2) * (w + 24) - w / 2, y = (rows === 1 ? 236 : 186 + r * (h + 20)), b = el('bill off', L.bills), a = copy(billArt[art].c), votes = c.votes;
    b.style.left = x + 'px'; b.style.top = y + 'px'; b.style.width = w + 'px'; b.style.height = h + 'px'; a.style.left = a.style.top = '-34px'; a.className = 'sheet'; a.style.width = (w + 68) + 'px'; a.style.height = (h + 68) + 'px'; b.appendChild(a);
    b.tilt = ((i * 53 + n * 17) % 7 - 3) * .7; b.style.transform = 'rotate(' + b.tilt + 'deg)'; var t = el('says print', b, votes ? c.text : '“' + c.text + '”'), by = el('by print', b, votes ? (votes === 1 ? 'one vote' : votes + ' votes') : c.by); b.text = c.text.toLowerCase();
    t.style.width = (w - 56) + 'px'; fit(t, rows === 1 ? 62 : 54, 26, w - 56, h - 104); t.style.top = (30 + Math.max(0, (h - 104 - t.scrollHeight) / 2)) + 'px'; fit(by, 34, 24, w - 56);
    setTimeout(function () { b.classList.remove('off'); Sound.play('pin'); }, 200 + i * 230);
  });
}
/* the one being read out lifts a little */
function mention(text) { text = text.toLowerCase(); [].forEach.call(L.bills.children, function (b) { b.classList.toggle('now', b.text.length > 2 && text.indexOf(b.text) >= 0); }); }

/* ---------- nothing is happening ---------- so something small does */
var mouse = null;
function fidget(over) {      /* over: the play is, and the sign that says where we are stays up */
  if (CALM) return;
  var n = Math.floor(Math.random() * (over ? 3 : 4));
  if (n === 0 && lamps.length) {           /* a moth finds a candle */
    var c = lamps.filter(function (x) { return x.on; }); c = c[Math.floor(Math.random() * c.length)]; if (!c) return; var m = el('moth', L.air), f = [], i; el('', m); for (i = 0; i <= 14; i++) { var a = i * 1.9, r = i === 0 || i === 14 ? 520 : 46 + Math.random() * 50; f.push({ transform: 'translate(' + (c.x + Math.cos(a) * r) + 'px,' + (690 + Math.sin(a * 1.3) * r * .7 - (i === 0 || i === 14 ? 300 : 0)) + 'px)', easing: 'ease-in-out' }); }
    move(m, f, 9000, function () { m.parentNode && m.parentNode.removeChild(m); });
  } else if (n === 1) {                    /* a mouse has business on the far side */
    if (!mouse) mouse = T.small(76, 40, function (p) { p.cut('M8 30 C10 12 30 6 46 12 C56 14 66 22 70 28 C66 32 56 32 48 32 L12 33 Z', { fill: '#8d7f86', lift: 2 }); p.cut(P.Path.ellipse(48, 11, 7, 8), { fill: '#a8979c', lift: 1.5 }); p.ink('M10 30 C-2 26 2 14 -2 8', { w: 2.4, even: 1, c: '#c79a94', a: 1, atop: false }); p.cut(P.Path.ellipse(59, 20, 1.7, 1.9), { fill: '#140a10', lift: 0, edge: 0, grain: 0 }); });
    var d = el('mouse', L.air), back = Math.random() < .5; d.appendChild(copy(mouse)); var s = back ? ' scaleX(-1)' : '';
    move(d, [{ transform: 'translateX(' + (back ? 1560 : -90) + 'px)' + s }, { transform: 'translateX(' + (back ? 900 : 620) + 'px)' + s, offset: .34 }, { transform: 'translateX(' + (back ? 900 : 620) + 'px)' + s, offset: .62 }, { transform: 'translateX(' + (back ? -90 : 1560) + 'px)' + s }], 5200, function () { d.parentNode && d.parentNode.removeChild(d); });
  } else if (n === 2 && showing && showing.goatHead) { move(showing.goatHead, [{ transform: 'rotate(0)' }, { transform: 'rotate(-16deg)', offset: .3 }, { transform: 'rotate(-14deg)', offset: .7 }, { transform: 'rotate(0)' }], 1700); Sound.play('goat', .3, 1.15); }
  else if (signEl && showing) place(showing.place);
}

root.House = { kept: function () { return kept.map(function (e) { return e.id + (e.ready ? ' ready' : ' not ready'); }); },
  L: L, el: el, clear: clear, fit: fit, balance: balance, move: move, later: later, still: still, copy: copy, calm: CALM, merge: merge, hang: hang, scale: scale, speed: 0,
  build: build, rest: rest, drop: function () { return drop; }, curtain: curtain, isDown: function () { return dropped; }, title: title,
  scene: scene, iron: iron, ahead: ahead, showing: function () { return showing; }, onScene: function (f) { onScene = f; }, actor: actor, light: light, line: line, puppet: puppet, place: place,
  clock: clock, gloom: gloom, throwing: thrown, bills: bills, mention: mention, fidget: fidget, files: file, ALL: ALL, lamps: function () { return lamps; }
};
})(window);
