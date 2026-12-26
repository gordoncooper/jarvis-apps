// A good player, a little slow: looks along the dots, likes a letter or a skipped lantern, and settles for less if it waits.
let wait = 0, going = null, held = 0
function flight() { // where would it fly from here, and what is that worth?
  let x = bat.x, y = bat.y, vx = -Math.sin(rope.a) * rope.spin, vy = Math.cos(rope.a) * rope.spin - FLAP, to = null, worth = 0
  const seen = []
  for (let t = 0; t < 1; t += 0.04) {
    x += vx * 0.04; y += vy * 0.04; vy += GRAVITY * 0.04
    if (x < 20 || x > W - 20) { vx *= -0.8; x = clamp(x, 20, W - 20) }
    for (const it of letters) if (!seen.includes(it) && dist(it.x, it.y, x, y) < 34) { seen.push(it); worth += 1 }
    for (const it of lamps) if (it.n > (to || rope.lamp).n && dist(it.x, it.y, x, y) < 105) to = it
  }
  return { to, worth: to ? worth + to.n - rope.lamp.n - 1 : -1 }
}
function $pilot(input, dt) {
  wait -= dt
  held = rope ? held + dt : 0
  if (rope && !last && time < 1) input.hold = time > 0.5
  else if (rope) {
    const plan = flight(), near = sun.y - sun.r - bat.y < 170
    if (!going && plan.to && plan.worth >= (near ? 0 : 1.2 - held)) { going = plan.to; wait = rnd(0, 0.05) }
    input.hold = !going || wait > 0
  } else {
    const lamp = nearest(), there = lamp && going && lamp.n >= going.n
    input.hold = !!lamp && (there ? bat.vy > -300 || dist(bat, lamp) < 90 : bat.vy > 200)
    if (input.hold) going = null
  }
  input.tap = input.hold && !input.was
  input.was = input.hold
}
