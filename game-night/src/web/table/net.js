/* net.js: the line to the server. It says hello, keeps the code so that a reload (or next week's
   evening) comes back to the same table, and when the line drops it dials again by itself, for ever.

     Net.open({ view: function (v, age) {}, fx: function (m) {}, lost: function (yes) {} });
     Net.heard(id, n);                                                                     */
(function (root) {
'use strict';
var KEY = 'game-night.table', socket = null, on = null, tries = 0, lost = false, lostTimer = 0, dialTimer = 0, last = 0;
var q = new URLSearchParams(location.search), sample = q.get('source') === 'sample';

function saved() { try { return localStorage.getItem(KEY) || undefined; } catch (e) { return undefined; } }
function keep(code) { if (sample || !code) return; try { localStorage.setItem(KEY, code); } catch (e) { /* a private window: this evening only */ } }
function send(o) { if (socket && socket.readyState === 1) socket.send(JSON.stringify(o)); }

function dial() {
  clearTimeout(dialTimer);
  var ws; try { ws = new WebSocket((location.protocol === 'https:' ? 'wss://' : 'ws://') + location.host + '/ws'); } catch (e) { return again(); }
  socket = ws;
  ws.onopen = function () {
    last = Date.now();
    send(sample ? { t: 'table', sample: true, adventure: q.get('adventure') || undefined } : { t: 'table', code: q.get('code') || saved() });
  };
  ws.onmessage = function (e) {
    if (ws !== socket) return;
    var m; last = Date.now(); /* half an emoji, where a name was cut to length, arrives as a lone \ud83d */
    try { m = JSON.parse(String(e.data).replace(/\\ud[89ab][0-9a-f]{2}/g, '')); } catch (x) { return; }
    tries = 0; clearTimeout(lostTimer); lostTimer = 0;
    if (lost) { lost = false; on.lost(false); }
    if (m.t === 'view') { keep(m.v.code); on.view(m.v, m.age || 0); } else if (m.t === 'fx') on.fx(m);
  };
  ws.onclose = ws.onerror = function () { if (ws === socket) { socket = null; again(); } };
}
/* Quickly at first: most drops are over before anybody has looked up. */
function again() {
  if (!lostTimer && !lost) lostTimer = setTimeout(function () { lost = true; on.lost(true); }, 2000);
  clearTimeout(dialTimer); dialTimer = setTimeout(dial, Math.min(5000, 200 * Math.pow(1.7, tries++)));
}
setInterval(function () {
  if (!socket || socket.readyState !== 1) return;
  if (Date.now() - last > 50000) { var dead = socket; socket = null; try { dead.close(); } catch (e) { /* it was */ } again(); return; }
  send({ t: 'ping' });
}, 20000);

root.Net = { sample: sample, open: function (handlers) { on = handlers; dial(); }, heard: function (id, n) { send({ t: 'heard', id: id, n: n }); } };
})(window);
