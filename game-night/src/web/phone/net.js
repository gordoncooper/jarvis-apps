/* net.js: the phone's line to the server. It knows this phone by a random id it keeps, dials again
   by itself for ever, and the moment the phone is unlocked it makes sure the line is a live one.

     Net.open({ got(message), lost(yes) })   start; with no code in the address it waits for go()
     Net.go(code)                            sit down at another table
     Net.send(object)                        -> false if there's no line just now
     Net.hang()                              put the phone down on purpose; go() picks it up again */
const Net = (() => {
'use strict'
const q = new URLSearchParams(location.search), sample = q.get('source') === 'sample'
const at = /^\/([a-z]{4})$/i.exec(location.pathname)
let code = at ? at[1].toUpperCase() : '', on = null, socket = null, tries = 0, lost = false, off = false
let lostTimer = 0, dialTimer = 0, proof = 0, heard = 0

function device() {
  const key = 'game-night.phone'
  let id = Keep.get(key)
  if (!/^[\w-]{16,64}$/.test(id || '')) { id = Array.from(crypto.getRandomValues(new Uint8Array(16)), b => b.toString(16).padStart(2, '0')).join(''); Keep.set(key, id) }
  return id
}
function send(o) { if (!socket || socket.readyState !== 1) return false; socket.send(JSON.stringify(o)); return true }

function dial() {
  clearTimeout(dialTimer); clearTimeout(proof)
  if (off || !(code || sample)) return
  const old = socket
  let ws
  try { ws = new WebSocket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/ws`) } catch { return again() }
  socket = ws
  if (old) try { old.close() } catch { /* it was */ }
  proof = setTimeout(() => { if (ws === socket && ws.readyState !== 1) { socket = null; try { ws.close() } catch { /* never mind */ } again() } }, 6000)
  ws.onopen = () => { heard = Date.now(); ws.send(JSON.stringify({ t: 'phone', device: device(), ...(sample ? { sample: true, adventure: q.get('adventure') || undefined } : { code }) })) }
  ws.onmessage = e => {
    if (ws !== socket) return
    heard = Date.now(); clearTimeout(proof)
    let m
    try { m = JSON.parse(e.data) } catch { return }
    tries = 0; clearTimeout(lostTimer); lostTimer = 0
    if (lost) { lost = false; on.lost(false) }
    if (m.t !== 'pong') on.got(m)
  }
  ws.onclose = ws.onerror = () => { if (ws === socket) { socket = null; again() } }
}
/* Quickly at first: most drops are over before anybody has noticed. */
function again() {
  if (off) return
  // Nobody is looking. Dialling again waits until somebody is: nudge() does it.
  if (document.visibilityState === 'hidden') { lost = true; on.lost(true); return }
  if (!lostTimer && !lost) lostTimer = setTimeout(() => { lost = true; on.lost(true) }, 2000)
  clearTimeout(dialTimer); dialTimer = setTimeout(dial, Math.min(4000, 150 * 1.7 ** tries++))
}
/* A phone that was asleep often holds a line that only looks alive. Ask, and don't wait long. */
function nudge() {
  if (!on || off || document.visibilityState === 'hidden' || !(code || sample)) return
  tries = 0
  if (!socket || socket.readyState > 1) return dial()
  if (socket.readyState === 0) return
  const ws = socket, asked = Date.now()
  send({ t: 'ping' })
  setTimeout(() => { if (ws === socket && heard < asked) dial() }, 1200)
}
document.addEventListener('visibilitychange', nudge)
for (const e of ['online', 'pageshow', 'focus']) window.addEventListener(e, nudge)
setInterval(() => { if (socket && socket.readyState === 1) { if (Date.now() - heard > 50000) dial(); else send({ t: 'ping' }) } }, 20000)

return {
  sample, send, get code() { return code },
  open(handlers) { on = handlers; dial() },
  go(c) { code = c || code; off = false; tries = 0; dial() },
  hang() { off = true; clearTimeout(dialTimer); clearTimeout(lostTimer); lostTimer = 0; const ws = socket; socket = null; if (ws) try { ws.close() } catch { /* it was */ } },
}
})()
