// Plays Rattlepan the way a good player does: joins the red patches, waits, and fires before one burns.
let pause = 0.8
const NERVE = 0.78   // how much of a red kernel's life it dares to use

function patchOf(k) { // every red one joined to this one
  const seen = [k]
  for (const a of seen) {
    for (const spot of g.around(a.c, a.r)) {
      const next = g.get(spot.c, spot.r)
      if (isRed(next) && !next.popping && !seen.includes(next)) seen.push(next)
    }
  }
  return seen
}

function $pilot(input, dt) {
  pause -= dt
  if (pause > 0) return
  pause = rnd(0.22, 0.36)
  const patches = []
  let late = null, bridge = null, most = 0
  g.each((k) => {
    if (!isRed(k) || k.popping) return
    if (!patches.some((p) => p.includes(k))) patches.push(patchOf(k))
    if (k.heat > RED + NERVE && (!late || k.heat > late.heat)) late = k
  })
  g.each((k) => { // the cold one worth warming: nearly red, and touching the biggest patches
    if (!k || k.burnt || k.popping || k.heat >= RED) return
    const near = g.around(k.c, k.r).map((spot) => g.get(spot.c, spot.r))
    const joins = patches.filter((p) => near.some((n) => p.includes(n))).reduce((n, p) => n + p.length, 0)
    const worth = (joins + 1) * (k.heat >= RED - TAP ? 1 : 0.4) * rnd(0.8, 1.2)
    if (worth > most) { most = worth; bridge = k }
  })
  const k = late || bridge
  if (!k) return
  input.x = k.x + rnd(-9, 9)
  input.y = k.y + rnd(-9, 9)
  input.tap = true
}
