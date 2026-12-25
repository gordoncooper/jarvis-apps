/* little-sorrow.js: one scene, as an example of the other thirty. A scene is a list of
   sheets, back to front, each with the cut-outs that stand in that groove. */
(function (root) {
'use strict';
var P = root.Paper, S = root.Scenery, T = root.Theatre, I = S.INK, mix = P.mix;

/* the stage opening on the TV page */
var OPEN = { x0: 100, x1: 1440, y0: 84, y1: 748 }, FOOT = 752;
var SUN = [905, 520];

function village(rig, o) {
  o = o || {};
  var X = OPEN.x0 - 10, W = OPEN.x1 - OPEN.x0 + 20, out = [];
  function sheet(z, seed, drift, draw, lo, box) {
    box = box || [X, 70, W, 690];
    var s = new P.Sheet({ x: box[0], y: box[1], w: box[2], h: box[3], z: z, seed: seed, pad: 40 });
    draw(s.pen, s); s.light(rig, lo); s.drift = drift; out.push(s); return s;
  }
  var sk = T.sky({ x: X, y: 70, w: W, h: 600, sun: SUN, seed: 12, dim: o.dim }); sk.drift = 0; out.push(sk);

  /* a paper moon on a thread */
  var mo = new P.Sheet({ x: 270, y: 80, w: 130, h: 190, pad: 0, seed: 4, cls: 'hung' });
  mo.pen.ink('M338 80 L338 178', { w: 1.1, even: 1, c: '#f2dfc0', a: .55, atop: false });
  mo.pen.cut('M346 176 C316 172 296 192 300 216 C304 242 334 252 356 238 C334 238 322 224 322 206 C322 192 332 182 346 176 Z', { fill: '#f6e3b8', lift: 3 }); mo.pen.bloom(326, 212, 90, '#cfd8ff', .16, true);
  mo.light(null, { shadow: [{ x: 6, y: -6, b: 10, a: .4 }] }); mo.drift = 1; out.push(mo);

  /* the hill, its thread of smoke, and whatever lives there */
  sheet(.95, 21, 1.5, function (p, s) {
    S.hill(p, { pts: [[80, 512], [240, 474], [400, 482], [560, 462], [700, 436], [810, 384], [890, 322], [960, 286], [1030, 280], [1096, 304], [1170, 356], [1262, 398], [1370, 412], [1470, 400]], base: 690, fill: '#8a7299', low: '#33284e', sheets: 3, step: 36 });
    /* the cart track up to it, and hedges nobody has cut back */
    p.cut('M842 600 C880 540 760 500 826 452 C880 414 1000 440 1010 398 C1014 376 976 372 974 350 L984 349 C988 368 1030 372 1026 402 C1018 452 900 430 846 466 C796 502 912 540 876 600 Z', { fill: '#c9a596', lift: 1.5 });
    [[720, 446, 800, 408], [1050, 330, 1130, 372], [640, 500, 740, 486], [1080, 440, 1190, 452], [900, 500, 990, 482]].forEach(function (h) { S.hedge(p, h[0], h[1], h[2], h[3], { h: 9, step: 5, fill: '#43345c', edge: .2 }); });
    p.cut('M960 352 Q958 322 982 321 Q1006 323 1004 353 Z', { fill: '#1c0f26', lift: 0, edge: .5 }); s.pen.bloom(982, 348, 34, '#ff7a30', .75);
    [[770, 412, 46], [792, 402, 34], [1128, 338, 36], [1150, 352, 52], [1240, 398, 40]].forEach(function (t) { S.tree(p.at(t[0], t[1] + 6), { kind: 'poplar', h: t[2], fill: '#5b4a70', trunk: '#3a2a44' }); });
  });
  var th = new P.Sheet({ x: 900, y: 90, w: 200, h: 250, pad: 0, seed: 5 }), sm = 'M984 326 C964 300 1004 284 990 256 C976 230 1010 216 1004 188 C998 164 1022 150 1034 128';
  th.pen.ink(sm, { w: 3.6, even: 1, c: '#f7e2c6', a: .9, atop: false, jit: 0 }); th.pen.at(1.2, .6).ink(sm, { w: 1, even: 1, c: '#7b4a50', a: .55, atop: false, jit: 0 });
  th.drift = 1.5; out.push(th);
  var dr = new P.Sheet({ x: 1150, y: 90, w: 130, h: 230, pad: 0, seed: 6, cls: 'dragon' });
  dr.pen.ink('M1212 90 L1212 246', { w: .9, even: 1, c: '#e8cfae', a: .42, atop: false }); S.dragon(dr.pen.at(1212, 252, .74, -6), '#1a0d22'); dr.drift = 3; out.push(dr);

  /* middle distance: a ridge, the chapel, small roofs */
  sheet(.72, 31, 3, function (p) {
    S.house(p.at(690, 598, .62, -2), { w: 100, h: 92, roof: 80, lean: .06, wall: '#c9a98f', tiles: '#8d4a58', chimney: -.25 });
    S.house(p.at(778, 602, .6), { w: 84, h: 100, roof: 118, gable: 1, bend: -12, wall: '#b99ba0', tiles: '#5d4a76' });
    S.house(p.at(1206, 604, .66), { w: 104, h: 84, roof: 70, lean: -.05, wall: '#b99ba0', tiles: '#7d4458', chimney: -.2 }); S.house(p.at(1090, 602, .5), { w: 96, h: 80, roof: 90, gable: 1, bend: 10, wall: '#b99ba0', tiles: '#5d4a76' });
    S.hill(p, { pts: [[80, 575], [300, 560], [520, 580], [700, 594], [900, 604], [1080, 594], [1240, 584], [1470, 560]], base: 700, fill: '#5e5a72', low: '#2a2442', sheets: 1, step: 26 });
    [[860, 604, 74], [884, 606, 96], [1060, 598, 84], [905, 606, 60]].forEach(function (t) { S.tree(p.at(t[0], t[1]), { kind: 'poplar', h: t[2], fill: '#4a5668', trunk: '#3a2a44' }); });
  });

  /* dust in the light between the grooves */
  var hz = new P.Sheet({ x: X, y: 380, w: W, h: 260, pad: 0 }), hg = hz.g.createRadialGradient(.62 * W, 250, 0, .62 * W, 250, 620); hg.addColorStop(0, 'rgba(255,170,110,.34)'); hg.addColorStop(.5, 'rgba(226,130,120,.14)'); hg.addColorStop(1, 'rgba(200,110,130,0)');
  hz.g.setTransform(hz.k, 0, 0, hz.k * .42, 0, 0); hz.g.translate(0, 370); hz.g.fillStyle = hg; hz.g.fillRect(0, -400, W, 1400); hz.drift = 0; out.push(hz);

  /* the floor and its grooves */
  sheet(.22, 41, 0, function (p) { T.floor(p, X, X + W, 634, 762, { grooves: 6, fill: '#b07a48' }); }, { back: null, shadow: null });

  /* crooked houses, near row */
  sheet(.42, 51, 5, function (p) {
    S.tree(p.at(676, 662, .9), { h: 170, fill: '#4a7360' });
    S.house(p.at(196, 664, 1.34, -1), { w: 124, h: 142, roof: 128, gable: 1, bend: 20, lean: -.05, wall: '#d9b98e', tiles: '#a8483a', windows: [[-.24, .64], [.24, .64], [-.26, .16, 18, 24]] });
    S.house(p.at(560, 660, .98), { w: 118, h: 122, roof: 92, lean: .07, wall: '#cdb7a2', tiles: '#5a6484', chimney: -.24, shift: 8 });
    S.house(p.at(1322, 666, 1.36, 1.5), { w: 138, h: 134, roof: 104, lean: .06, wall: '#d9bd97', tiles: '#b04c38', shift: -14, chimney: .2, windows: [[-.25, .64], [.02, .64], [.27, .64, 0, 0, .5], [-.27, .15, 20, 24]], door: .1 });
    S.hedge(p, 90, 670, 700, 670, { h: 16, fill: '#44604a', step: 7 }); S.hedge(p, 1100, 670, 1460, 670, { h: 15, fill: '#44604a', step: 7 });
  });

  /* the pond, a mirror-paper cut-out let into the stage, with its bank */
  sheet(.2, 61, 6, function (p, s) {
    p.cut('M1150 700 Q1180 664 1300 668 Q1430 662 1470 684 L1470 758 L1180 748 Q1128 732 1150 700 Z', { fill: '#58764e', lift: 3 });
    var w = 'M1174 704 Q1198 678 1304 680 Q1420 676 1470 694 L1470 746 Q1340 748 1228 736 Q1158 726 1174 704 Z';
    p.cut(w, { fill: '#5d8a90', lift: 0 }); p.lit(w, { c: '#c9695a', c2: '#23405e', halo: 0, ox: -.3, oy: -.05, i: .7 });
    s.late.push(function () {
      [[1250, 694, 44, '#f0a06a'], [1340, 704, 58, '#f6bd7a'], [1232, 717, 34, '#e98a62'], [1390, 724, 40, '#b8606a'], [1300, 729, 34, '#f0a06a'], [1386, 690, 30, '#8a6a86']].forEach(function (q) { p.cut('M' + (q[0] - q[2]) + ' ' + q[1] + ' Q' + q[0] + ' ' + (q[1] - 5) + ' ' + (q[0] + q[2]) + ' ' + q[1] + ' Q' + q[0] + ' ' + (q[1] + 4) + ' ' + (q[0] - q[2]) + ' ' + q[1] + ' Z', { fill: q[3], lift: 1.5, grain: .4, edge: .5 }); });
      var b = p.at(1282, 710, .86); b.cut('M-34 -10 L-18 8 L20 8 L36 -11 L8 -5 L0 -32 L-9 -5 Z', { fill: '#fbeccb', lift: 3 }); b.cut('M-34 -10 L-9 -5 L0 1 L8 -5 L36 -11 L20 8 L-18 8 Z', { fill: '#e2c392', lift: 1 });
    });
  }, { back: null });

  /* the company's wagon */
  sheet(.24, 71, 7, function (p) { S.wagon(p.at(372, 686, 1.2), { word: o.company || 'THE UNLIKELY PLAYERS' }); });
  return { sheets: out, rig: rig };
}

/* who is in the village this evening */
var FOLK = {
  mayor: { coat: I.plum, look: -.8, hat: 'top', hatFill: '#2c2140', collar: I.cream, tache: '#e6dac4', buttons: 4, l: [22, -84], r: [-22, 84], h: 148, girth: .95, brow: 5 },
  baker: { coat: I.persimmon, look: -.7, girth: 1.42, hat: 'scarf', apron: I.cream, h: 114, l: [62, 60], r: [-60, 100], hatFill: I.moss, mouth: 'open', wide: 1 },
  child: { coat: '#6f8aa6', look: -.9, h: 78, flare: 28, head: 1, hat: 'helm', arm: 44, l: [84, 10], r: [-14, 30], wide: 1, mouth: 'open', hem: -20 }
};
var COMPANY = {
  Lead: { coat: '#f4e2ba', to: '#d8b27e', cape: I.madder, hat: 'feather', ruff: '#fff6e0', belt: I.umber, mouth: 'smile', hairKind: 'long', hair: '#6b3a22' },
  Conjuror: { coat: '#2f6470', hat: 'top', hatFill: '#54305c', hairKind: 'bun', hair: '#2a1a24', collar: I.madder, skin: '#d99a6c', brow: 5, mouth: 'smile' },
  Musician: { coat: '#7f8c42', hat: 'bowler', tache: '#4a2a1c', skin: '#a9714a', hair: '#2a1a1a' },
  Stagehand: { coat: I.brick, hat: 'cap', hairKind: 'wild', skin: '#7c4a34', hair: '#23151a', belt: I.umber, wide: 1 }
};
function as(who, more) { var o = {}, k; for (k in who) o[k] = who[k]; for (k in more) o[k] = more[k]; return o; }

root.LittleSorrow = { OPEN: OPEN, FOOT: FOOT, SUN: SUN, village: village, FOLK: FOLK, COMPANY: COMPANY, as: as };
})(window);
