/* line.js: a WebSocket, or something that behaves like one. Every address here is signed by the
   house's own authority, and a phone that hasn't been told to trust it shows a warning and then the
   page. An iPhone goes on refusing the socket all the same. So when a socket has failed twice and
   none has ever opened, the page talks in ordinary requests: one waits for news, one carries taps.

     var ws = Line.open();     onopen, onmessage({ data }), onclose, send(text), close(), readyState  */
(function (root) {
'use strict';
var failed = 0, works = false;

function socket() {
  var ws = new WebSocket((location.protocol === 'https:' ? 'wss://' : 'ws://') + location.host + '/ws'), opened = false;
  ws.addEventListener('open', function () { opened = works = true; });
  ws.addEventListener('close', function () { if (!opened) failed++; });
  return ws;
}

function ask(path, body, ok, no) {
  var x = new XMLHttpRequest();
  x.open('POST', '/line' + path); x.timeout = 40000;
  x.onload = function () { var r; try { r = x.status === 200 && JSON.parse(x.responseText); } catch (e) { r = null; } if (r) ok(r); else no(); };
  x.onerror = x.ontimeout = no;
  x.send(JSON.stringify(body));
  return x;
}
function plain() {
  var me = { readyState: 0, onopen: null, onmessage: null, onclose: null, plain: true }, at = '', got = 0, out = [], busy = false, going = [];
  /* A socket says goodbye by itself, even when its page is closed. This has to be told to. */
  function end() {
    if (me.readyState === 3) return;
    me.readyState = 3; removeEventListener('pagehide', end);
    if (at && navigator.sendBeacon) navigator.sendBeacon('/line' + at, '{"bye":true}');
    going.forEach(function (x) { x.abort(); });
    setTimeout(function () { if (me.onclose) me.onclose({}); }, 0);
  }
  function wait() {
    if (me.readyState !== 1) return;
    going[0] = ask(at, { after: got }, function (r) {
      r.got.forEach(function (m) { got = m[0]; if (me.readyState === 1 && me.onmessage) me.onmessage({ data: m[1] }); }); wait();
    }, end);
  }
  function flush() {
    if (busy || !out.length || me.readyState !== 1) return;
    busy = true;
    going[1] = ask(at, { say: out.splice(0) }, function () { busy = false; flush(); }, end);
  }
  me.send = function (text) { out.push(text); flush(); };
  me.close = end;
  addEventListener('pagehide', end);
  going[0] = ask('', {}, function (r) { if (me.readyState) return; at = '/' + r.id; me.readyState = 1; if (me.onopen) me.onopen({}); wait(); }, end);
  return me;
}
root.Line = { open: function () { return !works && failed > 1 ? plain() : socket(); } };
})(window);
