/* feel.js: what a hand feels, what stays awake, and what is remembered.

     Keep.get/set(key)        for good (this phone);  Keep.now(key[, value])  until the tab is closed
     Feel.buzz('moment')      a buzz; where a phone can't (an iPhone), a soft knock instead
     Feel.awake(yes)          keep the screen on, and ask again whenever the phone takes it back
     Feel.hear(url)           play a sound, in place of the one before it, until it's over           */
const Keep = {
  get(k) { try { return localStorage.getItem(k) } catch { return Keep.mem[k] } },
  set(k, v) { Keep.mem[k] = v; try { localStorage.setItem(k, v) } catch { /* a private window: this evening only */ } },
  now(k, v) {
    try { if (v === undefined) return sessionStorage.getItem(k) || ''; if (v) sessionStorage.setItem(k, v); else sessionStorage.removeItem(k) } catch { if (v === undefined) return Keep.mem[k] || ''; Keep.mem[k] = v }
  },
  mem: {},
}
const Feel = (() => {
'use strict'
const BUZZ = { moment: [70, 60, 110], whisper: [35, 50, 35], friend: 25, tap: 12, shake: [16, 34, 22, 30, 16, 38, 24, 30], roll: 60, hurt: [90], good: [20, 40, 20] }
const KNOCK = { moment: [[0, 150, .22], [.16, 120, .26]], whisper: [[0, 320, .07], [.1, 380, .06]], good: [[0, 240, .1]] }
let sound = null, lock = null, want = false, playing = null

function buzz(kind) {
  if (document.visibilityState === 'hidden') return
  if (navigator.vibrate) { try { navigator.vibrate(BUZZ[kind] || 12) } catch { /* not before the first tap */ } return }
  if (!sound || sound.state !== 'running' || !KNOCK[kind]) return
  for (const [at, f, loud] of KNOCK[kind]) {
    const t = sound.currentTime + at, o = sound.createOscillator(), g = sound.createGain()
    o.frequency.setValueAtTime(f, t); o.frequency.exponentialRampToValueAtTime(f * .5, t + .09)
    g.gain.setValueAtTime(loud, t); g.gain.exponentialRampToValueAtTime(.001, t + .12)
    o.connect(g).connect(sound.destination); o.start(t); o.stop(t + .14)
  }
}
/* Sound needs a finger first, and so do some phones' wake locks. */
document.addEventListener('pointerup', () => {
  if (!navigator.vibrate) loud()
  hold()
}, { passive: true })
function loud() {
  const A = window.AudioContext || window.webkitAudioContext
  if (A && !sound) try { sound = new A() } catch { /* then it's silent */ }
  if (sound && sound.state !== 'running') sound.resume().catch(() => {})
}
async function hear(url) {
  loud()
  if (playing) try { playing.stop() } catch { /* it hadn't begun */ }
  const mine = playing = sound.createBufferSource(), r = await fetch(url)
  if (!r.ok) throw new Error(r.status)
  const clip = await r.arrayBuffer()
  mine.buffer = await new Promise((yes, no) => sound.decodeAudioData(clip, yes, no))
  if (mine !== playing) return
  mine.connect(sound.destination)
  mine.start()
  return new Promise(done => { mine.onended = done })
}

async function hold() {
  if (!want || lock || !navigator.wakeLock || document.visibilityState !== 'visible') return
  lock = 'asking'
  try { lock = await navigator.wakeLock.request('screen'); lock.addEventListener('release', () => { lock = null; setTimeout(hold, 500) }) } catch { lock = null }
  if (!want && lock) drop()
}
function drop() { const l = lock; lock = null; if (l && l.release) l.release().catch(() => {}) }
document.addEventListener('visibilitychange', hold)

return { buzz, hear, still: () => { if (navigator.vibrate) navigator.vibrate(0) }, awake(yes) { want = yes; if (yes) hold(); else drop() } }
})()
