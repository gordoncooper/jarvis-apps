/* boxes.js: the company, in their boxes down the side of the house. Two to six of them: hearts,
   encores (roses), who's away, out cold or gone, who the light is on, who still has to answer.

     Boxes.set(cast, { hold: true, whispered: [names] })   the newest truth
     Boxes.mark({ who, what, n, name })                    one thing that happened, in its moment
     Boxes.settle()                                        whatever is still different, now

   The server changes somebody's hearts at once; the narrator gets to it a sentence later. So while
   a telling still has marks to come, what's shown stays behind on purpose (hold), and each mark
   catches it up. settle() is the safety net: nothing shown ever stays wrong.                   */
(function (root) {
'use strict';
var P = root.Paper, T = root.Theatre, H = root.House, el = H.el, L = H.L, base = null, list = [], built = 0, seats = {}, order = [], small = {};

function piece(n, w, h, draw) { return H.copy(small[n] || (small[n] = T.small(w, h, draw))); }
function heart(full) { return piece(full ? 'heart' : 'hole', 50, 48, function (p) { T.heart(p.at(25, 25, 1.18), full); }); }
function rose() { return piece('rose', 46, 46, function (p) { T.rose(p.at(23, 22, 1.18)); }); }
function bubble() { return piece('bubble', 70, 56, function (p) { p.cut('M8 26 C6 8 22 4 36 5 C54 5 66 12 63 27 C62 40 46 43 32 42 L18 52 L20 39 C12 37 8 34 8 26 Z', { fill: '#f7e9c6', lift: 3, over: 1 }); [24, 36, 48].forEach(function (x) { p.cut(P.Path.ellipse(x, 24, 3.6), { fill: '#5a2a28', lift: 0, edge: 0 }); }); }); }
function ballot() { return piece('ballot', 60, 56, function (p) { p = p.at(30, 28, 1, -8); p.cut('M-20 -20 L20 -21 L21 20 L-20 21 Z', { fill: '#f7e9c6', lift: 3, over: 1 }); p.ink('M-11 0 L-3 10 L13 -12', { w: 6, even: 1, c: '#4c7440', a: 1 }); }); }
function letter() { return piece('letter', 66, 52, function (p) { p = p.at(33, 27, 1, -7); p.cut('M-26 -16 L26 -17 L27 16 L-26 17 Z', { fill: '#efdcae', lift: 3, over: 1 }); p.ink('M-26 -16 L0 4 L26 -17', { w: 2.2, even: 1, a: .6 }); p.cut(P.Path.ellipse(0, 3, 7), { fill: '#c5342a', lift: 2 }); }); }

/* the wall itself: redrawn only when a fifth or sixth person needs a box */
function wall(n) {
  var c = Math.max(4, n); if (built === c) return; built = c; list = T.slots(c); seats = {}; order = [];
  H.clear(L.boxes); base = { back: el('part', L.boxes), mid: el('part', L.boxes), front: el('part', L.boxes), top: el('part', L.boxes) };
  var b = base; H.later(function () { H.hang(T.inside(list), b.back); }, false); H.later(function () { H.hang(T.boxFront(list), b.front); });
}
function sit(p, i) {
  var b = list[i], s = seats[p.id] = { id: p.id, role: p.role, name: p.name, i: i, hearts: p.hearts, encores: p.encores, out: p.out, gone: p.gone, want: p, h: [], r: [] }, z = Math.max(.8, b.s), k;
  s.mid = el('seat', base.mid); s.top = el('seat', base.top);
  s.glow = el('glow', s.mid); s.face = el('face', s.mid); s.face.style.transformOrigin = (b.x + 108) + 'px ' + b.sill + 'px'; s.shut = el('shut', s.mid); s.rail = el('rail', s.top);
  for (k = 0; k < 3; k++) {
    var h = el('token', s.mid); h.style.left = (b.x + 226 + k * 47) + 'px'; h.style.top = (b.y + 66 * b.s) + 'px'; h.style.transform = 'scale(' + z + ')'; h.appendChild(heart(false)); h.on = h.appendChild(heart(true)); s.h.push(h);
    var r = el('token', s.mid); r.style.left = (b.x + 226 + k * 47) + 'px'; r.style.top = (b.y + 118 * b.s) + 'px'; r.style.transform = 'scale(' + z + ')'; r.on = r.appendChild(rose()); s.r.push(r);
  }
  s.think = el('think', s.top); s.think.style.left = (b.x + 156) + 'px'; s.think.style.top = (b.y + 12 * b.s) + 'px'; s.dots = s.think.appendChild(bubble()); s.tick = s.think.appendChild(ballot());
  s.note = el('note', s.top); s.note.style.left = (b.x + 24) + 'px'; s.note.style.top = (b.sill - 34) + 'px'; s.note.appendChild(letter());
  s.zzz = el('zzz show', s.top, 'z z z'); s.zzz.style.left = (b.x + 104) + 'px'; s.zzz.style.top = (b.y + 16 * b.s) + 'px'; s.zzz.style.fontSize = 32 * z + 'px';
  s.plate = el('plate print', s.top); s.plate.style.left = (b.x + 24) + 'px'; s.plate.style.top = (b.y + 173 * b.s) + 'px'; s.plate.style.height = 66 * b.s + 'px'; s.b = el('', s.plate, p.name, 'b'); s.part = el('', s.plate, p.roleName, 'span'); label(s, b);
  H.later(function () { if (seats[p.id] !== s) return; s.glow.appendChild(T.inside([b], true).el); s.rail.appendChild(T.litBalcony(b).el); });
  H.later(function () { if (seats[p.id] !== s) return; var d = T.portrait(b, p.role, 'dim').el, l = T.portrait(b, p.role, 'lit').el; d.classList.add('dim'); l.classList.add('lit'); s.face.appendChild(d); s.face.appendChild(l); if (s.want.gone) ghost(s); });
  show(s); state(s, p);
}
/* the name always; the part too, if there's room for both at a size the sofa can read */
function label(s, b) {
  var z = Math.max(.82, b.s), n = 40 * z; s.part.style.display = '';
  while (n > 30 * z) { s.b.style.fontSize = n + 'px'; s.part.style.fontSize = n * .84 + 'px'; if (s.b.offsetWidth + s.part.offsetWidth <= 316) return; n -= 2; }
  s.part.style.display = 'none'; H.fit(s.b, 40 * z, 20, 322);
}
function show(s) { var k; for (k = 0; k < 3; k++) { s.h[k].on.style.opacity = k < s.hearts ? 1 : 0; s.r[k].on.style.opacity = k < s.encores ? 1 : 0; } }
function ghost(s) { if (s.pale) return; s.pale = 1; var c = T.portrait(list[s.i], s.role, 'ghost').el; c.classList.add('ghost'); s.face.appendChild(c); }
function away(s) { if (s.cloth) return; s.cloth = 1; var b = list[s.i]; H.later(function () { s.shut.appendChild(T.drawn(b).el); var t = el('soon print', s.shut, 'back soon'); t.style.left = (b.x + 30) + 'px'; t.style.top = (b.y + 74 * b.s) + 'px'; }); }
function state(s, p, o) {
  o = o || {}; var c = s.mid.classList, t = s.top.classList; [['on', p.lit], ['off', !p.here && !p.gone], ['out', s.out && !s.gone], ['gone', s.gone]].forEach(function (x) { c.toggle(x[0], !!x[1]); t.toggle(x[0], !!x[1]); });
  if (!p.here && !p.gone) away(s); if (s.gone && s.face.firstChild) ghost(s);
  t.toggle('asked', p.done === false && p.here); t.toggle('done', p.done === true);
  var knows = !!(o.whispered && o.whispered.indexOf(p.name) >= 0); if (knows && !s.knows) { H.move(s.note, [{ transform: 'translateY(26px) rotate(12deg)' }, { transform: 'translateY(-10px) rotate(-10deg)', offset: .4 }, { transform: 'rotate(6deg)', offset: .7 }, { transform: 'none' }], 900); } s.knows = knows; t.toggle('knows', knows);
}

/* ---------- things that happen to people ---------- */
function shake(s) { H.move(s.face, [{ transform: 'none' }, { transform: 'translate(-7px,2px) rotate(-3deg)' }, { transform: 'translate(6px,0) rotate(2deg)' }, { transform: 'none' }], 420); }
function hearts(s, to) {
  while (s.hearts > to) { s.hearts--; (function (e) { H.move(e, [{ transform: 'scale(1)', opacity: 1 }, { transform: 'scale(1.7) rotate(-8deg)', opacity: 1, offset: .25 }, { transform: 'translateY(130px) scale(.9) rotate(50deg)', opacity: 0 }], { duration: 900, easing: 'ease-in' }, function () { if (!e.back) e.style.opacity = 0; }); e.back = false; if (H.calm) e.style.opacity = 0; else setTimeout(function () { if (!e.back) e.style.opacity = 0; }, 880); })(s.h[s.hearts].on); shake(s); Sound.play('hurt'); }
  while (s.hearts < to && s.hearts < 3) { var e = s.h[s.hearts++].on; e.back = true; e.style.opacity = 1; H.move(e, [{ transform: 'scale(0)' }, { transform: 'scale(1.6)', offset: .6 }, { transform: 'scale(1)' }], 520); Sound.play('mend'); }
}
function roses(s, to) {
  while (s.encores > to && s.encores > 0) { var g = s.r[--s.encores].on; g.back = false; (function (e) { e.style.opacity = 0; H.move(e, [{ transform: 'none', opacity: 1 }, { transform: 'translate(-60px,-46px) scale(1.7)', opacity: 1, offset: .35 }, { transform: 'translate(-420px,60px) scale(1.1) rotate(-120deg)', opacity: 0 }], { duration: 800, easing: 'ease-in' }); })(g); Sound.play('paper'); }
  while (s.encores < to && s.encores < 3) { var e = s.r[s.encores++].on; e.style.opacity = 1; H.move(e, [{ transform: 'translate(-300px,-90px) scale(2.4) rotate(-160deg)', opacity: 0 }, { transform: 'translate(-90px,-70px) scale(1.8) rotate(-50deg)', opacity: 1, offset: .5 }, { transform: 'none', opacity: 1 }], { duration: 700, easing: 'ease-out' }); Sound.play('bell', .45); }
}
function tag(s, text, lost) {
  var b = list[s.i], t = el('tag', s.top), c = small.tag || (small.tag = T.small(352, 66, function (p) { p.cut('M22 4 L346 6 L347 60 L22 61 L4 44 L4 22 Z', { fill: '#ecd7a6', lift: 3, over: 1 }); p.pin(22, 33, 5); })); t.appendChild(H.copy(c)); var w = el('print', t), q = el('', w, text, 'p'); H.fit(q, 34, 22, 0, 58);
  t.style.left = (b.x + 16) + 'px'; t.style.top = (b.sill - 58) + 'px'; Sound.play('paper');
  H.move(t, [{ transform: 'translateX(390px)' }, { transform: 'none', offset: .09, easing: 'linear' }, { transform: 'none', offset: .88, easing: 'ease-in' }, { transform: lost ? 'translateY(120px) rotate(18deg)' : 'translateX(390px)', opacity: lost ? 0 : 1 }], { duration: 4200, easing: 'ease-out' }, function () { t.parentNode && t.parentNode.removeChild(t); });
  if (H.calm) setTimeout(function () { t.parentNode && t.parentNode.removeChild(t); }, 4000);
}
function named(n) { return order.map(function (i) { return seats[i]; }).filter(function (s) { return s && s.name === n; })[0]; }

function mark(m) {
  var s = named(m.who); if (!s) return;
  if (m.what === 'heart') hearts(s, Math.max(0, Math.min(3, s.hearts + m.n)));
  else if (m.what === 'encore') roses(s, Math.max(0, Math.min(3, s.encores + m.n)));
  else if (m.what === 'item') tag(s, 'Found: ' + m.name);
  else if (m.what === 'lost') tag(s, 'Lost: ' + m.name, true);
  else if (m.what === 'out') { s.out = true; Sound.play('fall'); state(s, s.want); }
  else if (m.what === 'gone') { s.gone = true; Sound.play('ghost'); state(s, s.want); }
  else if (m.what === 'back') { s.out = false; Sound.play('mend'); state(s, s.want); }
}
function settle() { order.forEach(function (id) { var s = seats[id], p = s.want; hearts(s, p.hearts); roses(s, p.encores); if (s.out !== p.out || s.gone !== p.gone) { if (p.out && !s.out) Sound.play('fall'); if (p.gone && !s.gone) Sound.play('ghost'); if (!p.out && s.out && !p.gone) Sound.play('mend'); s.out = p.out; s.gone = p.gone; state(s, p); } }); }

function set(cast, o) {
  o = o || {}; wall(cast.length);
  var ids = cast.map(function (p) { return p.id; });
  order.forEach(function (id) { if (ids.indexOf(id) < 0) leave(id); });
  order = ids;
  cast.forEach(function (p, i) {
    var s = seats[p.id];
    if (s && (s.i !== i || s.role !== p.role || s.name !== p.name)) { leave(p.id); s = null; }
    if (!s) return sit(p, i);
    s.want = p; if (!o.hold) return; state(s, p, o);
  });
  if (!o.hold) { settle(); cast.forEach(function (p) { state(seats[p.id], p, o); }); }
}
function leave(id) { var s = seats[id]; if (!s) return; delete seats[id]; [s.mid, s.top].forEach(function (e) { e.parentNode && e.parentNode.removeChild(e); }); }

root.Boxes = { set: set, mark: mark, settle: settle };
})(window);
