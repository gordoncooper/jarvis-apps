// A decent player with slow thumbs. It goes for the highest thing it can come down on, gulls first.
const mind = { think: 0, aim: 0 }
function $pilot(input, dt) {
  const foot = mouse.y + mouse.h, mid = mouse.x + 15
  // seconds until feet that leave at this speed come down to y, or 0 if they never get there
  const lands = (y, vy) => { const d = vy * vy + 3000 * (y - foot); return d < 0 ? 0 : (vy + Math.sqrt(d)) / 1500 }
  const off = (c) => Math.max(0, c.x + 8 - mid, mid - (c.x + c.w - 8))
  const good = (c) => !(c.weak && c.crack) && c.y < sea.y - 30
  const near = (a, b) => off(a) + (a.weak ? 30 : 0) - off(b) - (b.weak ? 30 : 0)
  mind.think -= dt
  if (mouse.ground) {
    const reach = (c) => off(c) < lands(c.y, JUMP) * RUN * 0.8
    const birds = gulls.filter((g) => g.y > foot - 110 && g.y < foot + 40).map((g) => ({ x: g.x - 14, w: 28, y: g.y })).filter(reach)
    const wood = crates.filter((c) => good(c) && c.y < foot - 30 && c.y > foot - 122).sort(near)
    const there = birds[0] || wood[0]
    if (!there) return
    input.dx = clamp((there.x + there.w / 2 - mid) / 20, -1, 1)
    if (mind.think < 0 && reach(there)) { input.tap = input.hold = true; mind.think = rnd(0.02, 0.13) }
    return
  }
  input.hold = mouse.vy < 0
  const until = (y) => lands(y, -mouse.vy)
  const bird = gulls.filter((g) => until(g.y - 10) && Math.abs(g.x - mid) < until(g.y - 10) * RUN * 0.9 + 20).sort((a, b) => a.y - b.y)[0]
  if (bird) {
    if (mind.think < 0) { mind.think = 0.12; mind.aim = bird.x + rnd(-14, 14) }
    input.dx = clamp((mind.aim - mid) / 14, -1, 1)
    return
  }
  const wood = crates.filter((c) => good(c) && until(c.y) && off(c) < until(c.y) * RUN * 0.85).sort((a, b) => a.y - b.y)[0]
  if (wood) input.dx = clamp((clamp(mid, wood.x + 12, wood.x + wood.w - 12) - mid) / 12, -1, 1)
}
