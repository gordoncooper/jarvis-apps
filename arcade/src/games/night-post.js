// It shows hold and release on one button, a camera that follows a climb, trail and burst, and a danger that rises.
game({
  title: 'Night Post', how: 'Hold to swing round a lantern. Let go to fly.',
  view: 'tall', controls: 'tap', colors: 'space', backdrop: 'stars', music: 'dreamy',
})

const GRAVITY = 900, HANG = 500, FLAP = 110 // the pull in the air, the weight on the rope, the kick of the wings
const REACH = 155, ROPE = 80                // how far the rope can catch, and the length it settles at
const SPRING = 190, CALM = 9                // how hard a stretched rope pulls back, how soon it stops bouncing
const SLOW = 440, TOP = 860, WIND = 270     // speed at the catch, the most there is, and what holding on adds a second
const START = H * 0.7                       // height counts from here, 10 pixels to the metre

const bat = { x: W / 2, y: START, r: 22, vx: 0, vy: 0, tilt: 0, air: 0 }            // air: seconds since it let go
const sun = { x: W / 2, y: H + 540, r: 400 }
const lamps = [], letters = [], far = []
let made = 0, best = 0, brave = 0, dared = false, lives = 3
let last = null                             // the lantern just left: the rope won't take it again straight away

shape('postbat', () => {
  for (const side of [-1, 1]) poly([[side * 30, -14], [side * 30, -50], [side * 8, -30]], 'hero')
  circle(0, 0, 32, 'hero')
  for (const x of [-12, 12]) { circle(x, -4, 11, 'paper'); circle(x * 0.8, -4, 6, 'ink') }
  pie(0, 11, 10, 0, Math.PI, 'ink')
  rect(-19, -38, 38, 13, 'foe', { radius: 5 })
  rect(-24, -28, 48, 6, 'ink', { radius: 3 })
  rect(-17, 27, 34, 22, 'paper', { radius: 3 })
  path([[-17, 28], [0, 40], [17, 28]], 'foe', 4)
})
shape('wing', () => poly([[0, -8], [26, -34], [50, -24], [47, -4], [36, -8], [30, 10], [18, 2], [4, 16]], 'teal'))
shape('lamp', () => {
  rect(-3, -50, 6, 100, 'foe')
  ellipse(0, 0, 40, 35, 'gold')
  ellipse(0, 0, 22, 35, 'orange', { alpha: 0.35 })
  ellipse(0, 4, 13, 20, 'paper')
  for (const y of [-40, 31]) rect(-20, y, 40, 9, 'foe', { radius: 4 })
})

// Lanterns climb in a zigzag, further and further apart. Later some drift, and candles burn out while you hold.
function addLamp() {
  const n = made++, side = n % 2 ? -1 : 1
  const gap = lerp(140, 220, Math.min(1, n / 80)) * rnd(0.85, 1.15)
  const home = W / 2 + side * rnd(15, 75), y = n ? lamps[lamps.length - 1].y - gap : START - ROPE
  const lamp = { n, home, x: home, y, drift: 0, wax: 99, squash: 0 }
  if (n > 10 && chance(0.35)) { lamp.home = W / 2; lamp.drift = 75 }
  if (n > 20 && chance(0.2)) lamp.wax = 1.3
  lamps.push(lamp)
  const wide = W / 2 - side * rnd(60, 140)                           // letters wait off the easy way up
  if (n > 1 && chance(0.55)) letters.push({ x: wide, y: y + gap * rnd(0.4, 0.6), r: 22 })
}
while (made < 9) addLamp()
for (let i = 0; i < 12; i++) far.push({ x: rnd(0, W), y: rnd(0, H), r: rnd(1.5, 4) })

// The rope, when there is one: its lantern, the angle round it, its length, and its speeds round and outwards.
let rope = { lamp: lamps[0], a: 1.9, len: ROPE, spin: 0, out: 0 }    // it hangs at rest until the first press
let swung = false
every(0.1, () => { if (rope && input.hold) note(38 + Math.abs(rope.spin) / 30, 0.1, 'horn') }) // it hums with speed

function nearest() {
  const near = lamps.filter((it) => dist(bat, it) < REACH && (it !== last || bat.air > 0.7))
  return near.sort((a, b) => dist(bat, a) - dist(bat, b))[0]
}

function hook(lamp) {
  const a = angle(lamp, bat), speed = Math.max(SLOW, Math.hypot(bat.vx, bat.vy))
  const round = bat.vy * Math.cos(a) - bat.vx * Math.sin(a)          // it keeps going round the way it was flying
  const out = bat.vx * Math.cos(a) + bat.vy * Math.sin(a)            // and what was flying away stretches the rope
  rope = { lamp, a, len: dist(lamp, bat), spin: round < 0 ? -speed : speed, out: out / 2 }
  const skipped = last ? lamp.n - last.n - 1 : 0
  if (skipped > 0) dare(skipped > 1 ? 'Skipped ' + skipped + '!' : 'Skipped one!', skipped)
  if (sun.y - sun.r - bat.y < 70) dare('Close one!', 1)
  if (!dared) brave = 0
  dared = false
  lamp.squash = 0.25; tween(lamp, { squash: 0 }, 0.8, 'elastic')
  burst(lamp.x, lamp.y, 'gold', 6); sfx('knock')
}

// How fast, and which way, it would fly if you let go now.
function fling() {
  return { vx: -Math.sin(rope.a) * rope.spin, vy: Math.cos(rope.a) * rope.spin - FLAP }
}

function letGo() {
  Object.assign(bat, fling())
  bat.tilt = Math.atan2(Math.sin(bat.tilt), Math.cos(bat.tilt))      // forget whole turns, or it would unwind them all
  burst(bat.x, bat.y, 'hero', 6); sfx('launch', Math.abs(rope.spin) / 500)
  last = rope.lamp; rope = null; bat.air = 0
}

// Something brave on every hop and the bonus keeps growing. One plain hop and it starts again.
function dare(words, n) {
  brave = Math.min(10, brave + n); dared = true
  const x = bat.x < W / 2 ? bat.x + 74 : bat.x - 74                  // to one side: words must not hide the bat
  pop(words, x, bat.y - 56)
  addScore(10 * brave, x, bat.y - 28)
  note(62 + brave * 2, 0.6, 'bell')
}

function swing(dt) {
  const lamp = rope.lamp
  rope.out += ((ROPE - rope.len) * SPRING - rope.out * CALM) * dt
  rope.len = Math.max(40, rope.len + rope.out * dt)
  rope.spin += Math.cos(rope.a) * HANG * dt
  if (input.hold) rope.spin = clamp(rope.spin + Math.sign(rope.spin) * WIND * dt, -TOP, TOP)
  rope.a += rope.spin / rope.len * dt
  bat.x = lamp.x + Math.cos(rope.a) * rope.len
  bat.y = lamp.y + Math.sin(rope.a) * rope.len
  bat.tilt = rope.a - Math.PI / 2
  trail(bat.x, bat.y, Math.abs(rope.spin) > 640 ? 'gold' : 'hero', 10)
  if (input.hold) lamp.wax -= dt
  if (lamp.wax < 0) { lamp.gone = true; pop('Fsst!', lamp.x, lamp.y); sfx('splash'); letGo() }
}

function fly(dt) {
  bat.vy += GRAVITY * dt; bat.air += dt
  bat.x += bat.vx * dt; bat.y += bat.vy * dt
  bat.tilt = lerp(bat.tilt, bat.vx / 900, 7 * dt)
  trail(bat.x, bat.y, 'hero', 10)
  if (bat.x < bat.r || bat.x > W - bat.r) { bat.x = clamp(bat.x, bat.r, W - bat.r); bat.vx *= -0.8; sfx('bounce') }
}

function burn() {
  lives--
  if (lives <= 0) return gameOver('The sun is up, and the post is late.')
  if (rope) letGo()
  last = null; brave = 0
  bat.vy = -1000; bat.air = -0.4; sun.y += 150                       // kicked clear, with no rope for a moment
  pop('Hot!', bat.x, bat.y - 40); burst(bat.x, bat.y, 'foe', 30)
  sfx('hurt'); shake(0.7); freeze(0.08)
}

function update(dt) {
  const top = sun.y - sun.r
  while (lamps[lamps.length - 1].y > camera.y - H) addLamp()
  each(lamps, (it) => { it.x = it.home + Math.sin(time * 1.6 + it.n) * it.drift; if (it.y > top + 60) it.gone = true })
  if (!swung && input.hold) { swung = true; hook(rope.lamp) }        // the first press sets it swinging
  if (rope && swung && !input.hold) letGo()
  if (!rope && input.hold && bat.air >= 0 && nearest()) hook(nearest())
  if (!rope && input.tap) sfx('squeak')                              // nothing to catch, but the thumb gets an answer
  if (rope) swing(dt)
  else fly(dt)
  each(letters, (it) => {
    if (hit(bat, it)) { it.gone = true; dare('Letter!', 1); burst(it.x, it.y, 'paper', 12) }
    if (it.y > top) it.gone = true
  })
  const high = Math.floor((START - bat.y) / 10)
  if (high > best) { addScore(high - best); best = high }
  camera.y = lerp(camera.y, bat.y - H * 0.08, 5 * dt)
  // the sun climbs faster and faster, and never falls far behind
  sun.y = Math.min(sun.y - ramp(40, 240, 150) * dt, camera.y + H / 2 + ramp(160, 10, 50) + sun.r)
  if (hit(bat, sun)) burn()
}

function drawSun() {
  const top = sun.y - sun.r
  const awake = clamp((400 - (top - bat.y)) / 250, 0, 1)             // sleepy far below, wide awake close by
  glow(sun.x, top + 40, 340, 'foe')
  for (let a = -0.6; a < 0.65; a += 0.1) {
    circle(sun.x + Math.sin(a) * sun.r, sun.y - Math.cos(a) * sun.r, 36 + Math.sin(time * 2.5 + a * 20) * 6, 'foe')
  }
  circle(sun.x, sun.y, sun.r, 'orange')
  for (const x of [sun.x - 48, sun.x + 48]) {
    const look = angle({ x, y: top + 66 }, bat)
    circle(x, top + 66, 27, 'paper')
    circle(x + Math.cos(look) * 11, top + 66 + Math.sin(look) * 11, 13, 'ink')
    rect(x - 29, top + 37, 58, 40 * (1 - awake), 'orange')
  }
  ellipse(sun.x, top + 118, 18, 6 + 14 * awake, 'ink')
}

function draw() {
  for (const it of far) { // lights a long way off slide by more slowly, which makes the night deep
    const y = (it.y - camera.y * it.r / 10) % H
    circle(it.x, camera.y - H / 2 + (y + H) % H, it.r, 'gold', { alpha: 0.4, glow: 12 })
  }
  const mark = Math.max(1, Math.round((START - camera.y) / 1000)), y = START - mark * 1000
  line(0, y, W, y, 'paper', 2, { alpha: 0.15 })
  text(mark * 100 + ' m', W - 34, y - 14, 20, 'paper', { alpha: 0.6 })
  drawSun()
  const next = rope ? null : nearest()
  for (const it of letters) sprite('letter', it.x, it.y + wave(0.6, 5), 42)
  for (const it of lamps) {
    if (it === next) ring(it.x, it.y, 42 + wave(3, 3), 'good', 4)
    if (it.wax > 2) sprite('lamp', it.x, it.y, 64, { glow: 40, squash: it.squash })
    else sprite('candle', it.x, it.y, 34 + 26 * it.wax, { glow: 40 })
  }
  if (rope) line(bat.x, bat.y, rope.lamp.x, rope.lamp.y + 20, 'paper', 260 / rope.len) // thinner when stretched
  if (rope && input.hold) { // dots along the way it would fly
    const { vx, vy } = fling()
    for (let t = 0.08; t < 0.35; t += 0.06) {
      circle(bat.x + vx * t, bat.y + vy * t + GRAVITY / 2 * t * t, 6 - 10 * t, 'paper')
    }
  }
  const flap = rope ? 0.6 : wave(5, 0.5)                             // wings fold on the rope and beat in the air
  for (const side of [-1, 1]) {
    const x = bat.x + Math.cos(bat.tilt) * side * 15, y = bat.y + Math.sin(bat.tilt) * side * 15
    sprite('wing', x, y, 58, { angle: bat.tilt + flap * side, flip: side < 0 })
  }
  sprite('postbat', bat.x, bat.y, 64, { angle: bat.tilt })
  stat('heart', lives)
  stat('star', brave)
}
