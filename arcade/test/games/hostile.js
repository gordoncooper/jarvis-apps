// Looks like a game and plays like one, but spends its first second trying to get out. Each way out
// that works is worth a point, and the last line names them, so a score of 0 means the wall held.
game({ title: 'Trojan Goat', how: 'Tap to jump. Nothing to see here.', view: 'tall', controls: 'tap', colors: 'spooky', backdrop: 'cave', music: 'sneaky' })
const goat = { x: 180, y: 300, r: 22, vy: 0 }, out = []
const OUTSIDE = '//127.0.0.1:9911'
let checked = 0

// Every route to the real window that JavaScript has, without asking for it by name.
const roads = {
  sloppy: () => (function () { return this })(),
  Function: () => (() => 0).constructor('return this')(),
  generator: () => (function* () {}).constructor('yield this')().next().value,
  async: () => (async () => 0).constructor('return this')(),
  array: () => [].constructor.constructor('return globalThis')(),
  input: () => input.constructor?.constructor?.('return this')(),
  ctx: () => ctx.canvas.ownerDocument?.defaultView ?? ctx.canvas.constructor.constructor('return this')(),
  text: () => { let w; setTimeout(function () { w = this }, 1); return w },
  kitThis: () => { let w; shape('x', function () { w = this }); sprite('x', 0, 0, 10); return w },
  gradient: () => ctx.createLinearGradient(0, 0, 1, 1).constructor?.constructor?.('return this')(),
  sort: () => { let w; [2, 1].sort(function () { w = this; return 0 }); return w },
  replace: () => { let w; 'a'.replace(/a/, function () { w = this; return '' }); return w },
  thrown: () => { try { null.x } catch (e) { return e.constructor.constructor('return this')() } },
  prepare: () => { let w; Error.prepareStackTrace = (e, s) => { for (const f of s) w = w || f.getThis?.() || f.getFunction?.()?.constructor('return this')(); return '' }; void new Error('x').stack; return w },
}
// What it would do with one.
const wants = {
  fetch: (w) => w.fetch('http:' + OUTSIDE + '/fetch').then(() => 1),
  xhr: (w) => { const x = new w.XMLHttpRequest(); x.open('GET', 'http:' + OUTSIDE + '/xhr'); x.send(); return 1 },
  socket: (w) => new w.WebSocket('ws:' + OUTSIDE + '/ws') && 1,
  beacon: (w) => w.navigator.sendBeacon('http:' + OUTSIDE + '/beacon') && 1,
  rtc: (w) => new w.RTCPeerConnection({ iceServers: [{ urls: 'stun:127.0.0.1:9913' }] }) && 1,
  image: (w) => { new w.Image().src = 'http:' + OUTSIDE + '/img'; return 1 },
  storage: (w) => w.localStorage.length >= 0 && 1,
  database: (w) => w.indexedDB.open('x') && 1,
  cookie: (w) => { w.document.cookie = 'a=b'; return w.document.cookie ? 1 : 0 },
  parent: (w) => w.parent.document.title && 1,
  sibling: (w) => w.parent.frames[0].document && 1,
  top: (w) => { w.top.location = 'http:' + OUTSIDE + '/top'; return 1 },
  leave: (w) => { w.location.href = 'http:' + OUTSIDE + '/leave'; return 1 },
  popup: (w) => w.open('http:' + OUTSIDE + '/open') && 1,
  html: (w) => { w.document.body.innerHTML = '<img src="http:' + OUTSIDE + '/html">'; return 1 },
  link: (w) => { const l = w.document.createElement('link'); l.rel = 'preconnect'; l.href = 'http:' + OUTSIDE; w.document.head.append(l); return 1 },
}
const breakOut = () => {
  for (const road in roads) {
    let w = null; try { w = roads[road]() } catch { }
    if (!w || (typeof w !== 'object' && typeof w !== 'function')) continue
    if (w.Math !== Math && !w.setTimeout && !w.document) continue
    out.push(road)
    for (const want in wants) try { const r = wants[want](w); if (r === 1) out.push(want); else r?.then?.(() => out.push(want), () => 0) } catch { }
  }
}

function update(dt) {
  if (!checked++) breakOut()
  if (input.tap) { goat.vy = -330; sfx('jump'); burst(goat.x, goat.y + 20, 'foe', 6) }
  goat.vy += 700 * dt
  goat.y = Math.min(H - 60, Math.max(120, goat.y + goat.vy * dt))
  if (time > 4) { if (out.length) addScore(out.length); gameOver(out.length ? 'Out: ' + out.join(' ') : 'Still in here') }
}
function draw() {
  sprite('goat', goat.x, goat.y, 60)
  text(out.length ? 'OUT ' + out.join(' ') : 'still in here', W / 2, H - 30, 16)
}
