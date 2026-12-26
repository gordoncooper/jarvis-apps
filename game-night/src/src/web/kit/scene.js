/* scene.js: puts one scene on the stage. A scene is registered by its file:

     Scenes['dragon/street'] = {
       sun: [905, 520],            // where the sky's light comes from (any scene, indoors too)
       spot: [672, 692],           // where whoever's moment it is stands (their feet)
       goat: { x: 806, y: 690, s: 1.02 },   // where the goat stands, or absent if the scene draws it
       draw: function (on) { ... } // cut and hang everything, back to front
     };

   draw() gets one helper object:
     on.rig                                   the lights: candles, sky, limelight
     on.put(sheet, drift)                     hang a finished sheet; drift is its parallax in px
     on.sheet(z, seed, drift, draw, lightOptions, box)   cut, light and hang one flat in one go
     on.far(function () { ... })              what a painted backcloth replaces: sky and distance
     on.puppet(x, y, w, h, z, seed, draw, cls, rig)      somebody on a stick: feet at x, y
     on.person(x, y, scale, z, seed, options)            the same, for S.person

   Stage.build(id, o) does all of it at once and gives back its sheets. The TV uses Stage.plan(id, o),
   which gives back jobs: the same drawing in slices, then the still sheets pasted together, because
   a weak TV can move five sheets and can't move fifteen. Draw in on.sheet, on.puppet, on.person and
   T.sky and it's sliced for you; anything else in draw() is one slice.
   The opening is x 100 to 1440, y 84 to 748; the boards run from y 634 to 762.           */
(function (root) {
'use strict';
var P = root.Paper, S = root.Scenery, T = root.Theatre;
var OPEN = { x0: 100, x1: 1440, y0: 84, y1: 748 };
root.Scenes = root.Scenes || {};

/* where there's no scene, or it's broken: a sky, a hill, some boards. The words carry it. */
var PLAIN = { sun: [905, 520], spot: [672, 692], goat: { x: 950, y: 690, s: 1 }, draw: function (on) {
  on.far(function () {
    on.put(T.sky({ x: 90, y: 70, w: 1360, h: 600, sun: [905, 520], seed: 12 }), 0);
    on.sheet(.95, 21, 1.5, function (p) { S.hill(p, { pts: [[80, 512], [300, 474], [560, 462], [810, 384], [960, 300], [1096, 320], [1262, 398], [1470, 400]], base: 690, fill: '#8a7299', low: '#33284e', sheets: 2, step: 40 }); });
  });
  on.sheet(.22, 41, 0, function (p) { T.floor(p, 90, 1450, 634, 762, { grooves: 6, fill: '#b07a48' }); }, { back: null, shadow: null });
  on.sheet(.42, 51, 4, function (p) { S.tree(p.at(250, 668, 1.5), { h: 190 }); S.tree(p.at(1240, 666, 1.2), { kind: 'poplar', h: 230 }); S.hedge(p, 90, 670, 1460, 670, { h: 16, fill: '#44604a', step: 7 }); });
} };

/* o: candles, burnt, lights, picture (leave the distance out), later (hand the drawing back as jobs) */
function set(id, o, jobs) {
  var scene = root.Scenes[id] || PLAIN, lit = o.lights || T.lights(o.candles || 7, o.burnt || 0), out = [], far = false;
  var sun = scene.sun || [905, 520], spot = scene.spot || [672, 692];
  var rig = new T.Rig({ candles: lit, y: 742, sky: { x: sun[0], y: sun[1], r: 720 }, spot: { x: spot[0], y: spot[1] - 130, r: 230 } });
  function job(f) { if (jobs) jobs.push(f); else f(); }
  var on = {
    rig: rig, open: OPEN, spot: spot, burnt: o.burnt || 0,
    put: function (s, drift) {
      s.drift = drift === undefined ? (s.drift || 0) : drift; s.far = far;
      s.el.style.setProperty('--dx', s.drift);
      if (!(far && o.picture)) out.push(s);
      return s;
    },
    sheet: function (z, seed, drift, draw, lo, box) {
      box = box || [OPEN.x0 - 10, 70, OPEN.x1 - OPEN.x0 + 20, 690];
      var s = new P.Sheet({ x: box[0], y: box[1], w: box[2], h: box[3], z: z, seed: seed, pad: 40 });
      job(function () { draw(s.pen, s); s.light(rig, lo); }); return on.put(s, drift);
    },
    far: function (f) { if (o.picture) return; far = true; f(); far = false; },
    puppet: function (x, y, w, h, z, seed, draw, cls, lamps) {
      var s = new P.Sheet({ x: x - w / 2, y: y - h, w: w, h: h + 34, pad: 44, z: z, seed: seed, cls: cls || 'puppet' });
      job(function () { draw(s.pen.at(x, y), s); s.light(lamps || rig); });
      s.el.style.setProperty('--oy', ((h + 40) / (h + 34 + 88) * 100) + '%'); s.el.style.setProperty('--d', (-seed * .7) + 's');
      return on.put(s, 0);
    },
    person: function (x, y, scale, z, seed, who) {
      var h = (who.h || 130) * scale + 130 * scale, w = 190 * scale * (who.wide ? 1.3 : 1);
      return on.puppet(x, y, w, h, z, seed, function (p) { S.person(p.at(0, 0, scale), who); });
    }
  };
  var before = T.job; T.job = job;
  try { scene.draw(on); } finally { T.job = before; }
  return { id: id, sheets: out, rig: rig, lights: lit, sun: sun, spot: spot, goat: scene.goat };
}

/* Only a plain sheet may be pasted to its neighbour: one with a class or a style of its own moves. */
function still(s) { var c = s.el.style; return s.el.className === 'sheet' && !c.animation && !c.transform && !c.opacity && !s.keep; }
var CROP = { x: 90, y: 74, w: 1360, h: 690 };
function paste(b, jobs) {
  var groups = [], g = null;
  b.sheets.forEach(function (s) {
    if (!still(s)) { groups.push({ el: s.el, far: s.far, one: s }); g = null; return; }
    if (!g || g.far !== s.far || Math.abs(g.drift - s.drift) > 3.5) { g = { list: [], far: s.far, drift: s.drift }; groups.push(g); }
    g.list.push(s);
  });
  groups.forEach(function (g) {
    if (g.one) return;
    if (g.list.length === 1 && g.list[0].w <= 1000) { g.el = g.list[0].el; return; }
    var k = g.list[0].k, c = P.canvas(CROP.w * k, CROP.h * k);
    c.className = 'sheet'; c.style.left = CROP.x + 'px'; c.style.top = CROP.y + 'px'; c.style.width = CROP.w + 'px'; c.style.height = CROP.h + 'px'; c.style.setProperty('--dx', g.drift);
    g.el = c;
    jobs.push(function () { var x = c.getContext('2d'); g.list.forEach(function (s) { x.drawImage(s.c, (s.x - s.pad - CROP.x) * k, (s.y - s.pad - CROP.y) * k); s.c.width = s.c.height = 0; }); });
  });
  return groups;
}
/* a small blurred memory of the scene, for what stands behind the dice */
function memory(b, layers) {
  var q = 6, c = P.canvas(CROP.w / q, CROP.h / q), x = c.getContext('2d'); x.imageSmoothingEnabled = true;
  x.fillStyle = '#1a1024'; x.fillRect(0, 0, c.width, c.height);
  layers.forEach(function (g) { var e = g.el, s = g.one || (g.list && g.list.length === 1 && g.list[0].c.width && g.list[0]); if (!e.width) return; if (s) x.drawImage(e, (s.x - s.pad - CROP.x) / q, (s.y - s.pad - CROP.y) / q, e.width / s.k / q, e.height / s.k / q); else x.drawImage(e, 0, 0, c.width, c.height); });
  return c;
}
/* the same as build, in slices. Run the jobs in order; done() then gives the finished scene. A scene
   that throws while it's being laid out becomes the plain one; a sheet that throws is left out. */
function plan(id, o) {
  var jobs = [], cuts = [], b, layers, o2 = {}, k;
  for (k in o) o2[k] = o[k];
  try { b = set(id, o2, cuts); } catch (e) { if (root.console) console.error('scene', id, e); cuts = []; b = set('', o2, cuts); b.id = id; b.broken = true; }
  cuts.forEach(function (f) { jobs.push(function () { try { f(); } catch (e) { if (root.console) console.error('sheet in', id, e); } }); });
  layers = paste(b, jobs);
  b.layers = layers;
  b.remember = function () { b.memory = memory(b, b.layers); };
  jobs.push(b.remember);
  return { jobs: jobs, scene: b };
}
root.Stage = { build: function (id, o) { return set(id, o || {}, null); }, plan: plan, OPEN: OPEN };
})(window);
