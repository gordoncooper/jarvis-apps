// A decent player for Comet's Scenic Route: it looks for a bendy way in, aims a little off, and saves a lost shot in the air.
const ERR = 0.03 // how far off its aim is on the first hole; it gets worse as the dots get shorter
let plan = null, wait = 0

function think() { // the best of many shots from here: bendy, but not on a knife's edge
  let top = -1, found = { a: 0, v: 300 }
  for (let i = 0; i < 160; i++) {
    const a = rnd(-1.5, 1.5) * (mode === 'fly' ? 2 : 1), v = rnd(200, 400)
    const s = fling(course, comet, Math.cos(a) * v, Math.sin(a) * v, 6)
    if (s.end !== 'sunk') continue
    const safe = [-0.04, 0.04].filter((e) => fling(course, comet, Math.cos(a + e) * v, Math.sin(a + e) * v, 6).end === 'sunk').length
    const worth = (1 + s.turned / BEND) * (0.2 + safe)
    if (worth > top) { top = worth; found = { a, v } }
  }
  return found
}

function $pilot(input, dt) {
  if (!canPull()) { plan = null; wait = 0; return }
  if (!plan) {
    wait += dt
    if (wait < 0.3) return
    if (mode === 'fly') { // only pull again if this flight is going to miss, and there are shots to spare
      wait = 0
      if (shots < 2 || comet.age < 0.4 || fling(course, comet, comet.vx, comet.vy, 7).end === 'sunk') return
    }
    plan = { t: 0, a: 0, v: 0 }
  }
  plan.t += dt
  if (plan.t < 0.03) {
    Object.assign(input, { tap: true, hold: true, fromX: comet.x, fromY: comet.y, x: comet.x, y: comet.y })
    return
  }
  if (!plan.v && plan.t > 0.2) {
    const best = think()
    const off = ERR + holes * 0.004
    plan.a = best.a + rnd(-off, off)
    plan.v = best.v * (1 + rnd(-off, off))
  }
  const k = clamp((plan.t - 0.2) / 0.5, 0, 1), a = plan.a + (1 - k) * 0.5, far = plan.v / POWER * k
  input.hold = plan.t < 1
  input.x = input.fromX - Math.cos(a) * far
  input.y = input.fromY - Math.sin(a) * far
  if (plan.t > 1.05) { plan = null; wait = 0 }
}
