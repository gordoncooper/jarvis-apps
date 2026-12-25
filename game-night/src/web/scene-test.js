/* For whoever cuts the scenes: scene-test.html?file=dragon&id=dragon/street&burnt=2 */
(function () {
'use strict';
var q = new URLSearchParams(location.search), P = Paper, S = Scenery, T = Theatre;
var s = document.createElement('script'); s.src = 'scenes/' + q.get('file') + '.js'; document.body.appendChild(s);
s.onload = function () { document.fonts.load('900 20px Besley').then(go, go); };
function go() {
  var stage = document.getElementById('stage'), house = document.getElementById('house'), t0 = performance.now();
  var b = Stage.build(q.get('id'), { candles: 7, burnt: +(q.get('burnt') || 1) });
  b.sheets.forEach(function (x) { stage.appendChild(x.el); });
  function put(x, dx) { x.el.style.setProperty('--dx', dx === undefined ? (x.drift || 0) : dx); stage.appendChild(x.el); return x; }
  if (q.get('bare') === null) {
    var lead = new P.Sheet({ x: b.spot[0] - 115, y: b.spot[1] - 330, w: 230, h: 364, pad: 44, z: .02, seed: 11, cls: 'puppet' });
    S.person(lead.pen.at(b.spot[0], b.spot[1], 1.2), { coat: '#f4e2ba', to: '#d8b27e', cape: S.INK.madder, hat: 'feather', ruff: '#fff6e0', belt: S.INK.umber, mouth: 'smile', hairKind: 'long', hair: '#6b3a22', look: .7 }); lead.light(b.rig); put(lead);
    if (b.goat) { var g = new P.Sheet({ x: b.goat.x - 110, y: b.goat.y - 210, w: 260, h: 240, pad: 44, z: .1, seed: 8 }); S.goat(g.pen.at(b.goat.x, b.goat.y, b.goat.s || 1), {}); g.light(b.rig); put(g); }
  }
  T.frontOfHouse({ put: put, stage: stage, house: house, lights: b.lights, rig: b.rig, open: Stage.OPEN, company: [], as: function (a) { return a; }, cast: {}, motto: '', card: false });
  document.title = Math.round(performance.now() - t0) + ' ms';
  document.body.setAttribute('data-ready', '1');
}
})();
