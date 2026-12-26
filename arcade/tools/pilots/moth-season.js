// Circles so the moths string out behind it, flares when the crowd is big or a bite is near, then runs along the sparks.
let look = 0
let goX = 0
let goY = 0
function $pilot(input, dt) {
  const wild = moths.filter((m) => !m.lit)
  // How many would burn if it flared now?
  const lit = wild.filter((m) => dist(m, me) < reach() - 6)
  const near = lit.some((m) => dist(m, me) < 48)
  for (const m of lit) for (const o of wild) if (!lit.includes(o) && dist(m, o) < JUMP - 6) lit.push(o)
  const enough = lit.length >= ramp(6, 11, 60) || (near && lit.length >= 3)
  const saving = time > 23 && time < 33.3 && me.wax > 0.3 // one big crowd for the camera, which films from 32 seconds on
  if (me.heat > 0.9 && me.wax > 0.12 && enough && !saving) input.tap = true
  look -= dt
  if (look <= 0) {
    look = 0.13 // like a person, it only looks up now and then
    let most = -1e9
    for (let a = 0; a < TAU; a += TAU / 16) {
      const x = me.x + Math.cos(a) * 44
      const y = me.y + Math.sin(a) * 44
      let good = rnd(0, 14) - dist(x, y, W / 2, H * 0.55) * 0.07 + (Math.cos(a) * goX + Math.sin(a) * goY) * 8
      if (x < 26 || x > W - 26 || y < 130 || y > FLOOR - 6) good -= 60
      for (const m of wild) good -= Math.max(0, 72 - dist(x, y, m.x + m.vx * 0.2, m.y + m.vy * 0.2)) * 1.6
      for (const s of sparks) good += (me.wax < 0.6 ? 90 : 45) * 40 / (40 + dist(x, y, s.x, s.y))
      if (good > most) { most = good; goX = Math.cos(a); goY = Math.sin(a) }
    }
  }
  input.dx = goX
  input.dy = goY
}
