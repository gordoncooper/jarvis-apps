// It shows how to run, jump and climb with walk(): one-way crates, a level made as you go, a camera that only goes up.
game({
  title: 'Mouse Overboard', how: 'Climb! Bounce on gulls. Every catch pays more, until you land.',
  view: 'tall', controls: 'stick', button: 'Jump', colors: 'ocean', backdrop: 'clouds', music: 'bouncy',
})

// How the mouse feels, in pixels and seconds. The gravity is walk()'s own.
const RUN = 235
const JUMP = 620      // held, it lifts the mouse 120 pixels: more than any step on the way up
const BOUNCE = 760    // off a gull
const LIFT = 1250     // off the golden gull at the end of a flock
const LATE = 0.1      // you can still jump this long after running off an edge
const EARLY = 0.12    // and a press this long before landing still counts
const BOX = 34        // a crate is a row of boxes this big

const mouse = { x: W / 2 - 15, y: H - 270, w: 30, h: 50, vx: 0, vy: 0, late: 0, early: 0, jumping: false }
const pose = { squash: 0, spin: 0, left: false }
const sea = { y: H, speed: 1, shark: W / 2 }
const walls = [{ x: -60, y: -1e6, w: 60, h: 2e6 }, { x: W, y: -1e6, w: 60, h: 2e6 }]
const crates = [], gulls = [], shells = []
const flock = { left: 0, side: 1, wait: 5 }   // steps left in it, its side of the tower, steps until the next
let last = addCrate(W / 2 - BOX * 2.5, H - 180, 5)
let hearts = 3, metres = 0
let chain = 0, best = 0   // what the mouse has caught since it last stood on wood, and the most it ever did
grow()   // so there is a tower behind the title already

function addCrate(x, y, boxes, weak = false) {   // oneWay: it stops you only from above
  crates.push({ x, y, w: boxes * BOX, h: BOX, oneWay: true, weak, crack: 0, home: x, slide: 0 })
  return crates[crates.length - 1]
}
function addShell(x, y) { shells.push({ x, y, r: 22 }) }
function grow() { while (last.y > camera.y - H) build() }

// One step of the way up. Each crate is in reach of the one before, so there is always a way.
// What tempts you off it goes on the other side.
function build() {
  if (flock.left === 0 && flock.wait-- === 0) {
    flock.left = 8 + Math.min(5, Math.floor(metres / 40))
    flock.side = last.x + last.w / 2 < W / 2 ? 1 : -1
    flock.wait = pick([0, 4, 5, 6])   // 0: the golden gull throws you straight into the next flock
  }
  // While a flock has one side of the tower, the crates keep to the other.
  const side = flock.left ? flock.side : 0, from = side < 0 ? 140 : 8, to = side > 0 ? W - 140 : W - 8
  const boxes = Math.round(ramp(5, 2, 70) + rnd(-0.8, 0.5)), w = boxes * BOX
  const step = pick([-1, 1]) * rnd(70, 130), fits = last.x + step >= from && last.x + step + w <= to
  last = addCrate(clamp(last.x + (fits ? step : -step), from, to - w), last.y - rnd(84, ramp(92, 112, 60)), boxes)
  if (metres > 40 && chance(0.4)) last.slide = 24
  if (flock.left) return addFlock()
  const far = last.x + w / 2 < W / 2 ? rnd(last.x + w + 50, W - 50) : rnd(50, last.x - 50)
  if (chance(0.6)) addShell(far, last.y)
  else {
    addCrate(far - BOX, last.y - rnd(0, 20), 2, true)
    for (const n of [-1, 0, 1]) addShell(far + n * 30, last.y - 42)
  }
}
// A ladder of gulls, a golden one, and a string of shells for it to throw you through.
function addFlock() {
  const n = flock.left--, x = flock.side < 0 ? 70 : W - 70, golden = n === 4
  if (n >= 4) gulls.push({ x, y: last.y, home: golden ? x : x + (n % 2 ? 26 : -26), r: 27, golden })
  else for (const up of [0, 45]) addShell(x, last.y - up)
}

function stretch(amount) { pose.squash = amount; tween(pose, { squash: 0 }, 0.35, 'back') }
function throwUp(speed) { mouse.vy = -speed; mouse.jumping = false; stretch(-0.35) }
function move(dt) {
  const push = clamp(input.dx * 1.4, -1, 1)   // a thumb never points quite level
  mouse.vx = lerp(mouse.vx, push * RUN, mouse.ground ? 0.3 : 0.16)   // quick on wood, softer in the air
  if (Math.abs(input.dx) > 0.2) pose.left = input.dx < 0
  mouse.late = mouse.ground ? LATE : mouse.late - dt
  mouse.early = input.tap ? EARLY : mouse.early - dt
  if (mouse.early > 0 && mouse.late > 0) {
    throwUp(JUMP); mouse.jumping = true; mouse.early = mouse.late = 0
    sfx('jump'); burst(mouse.x + 15, mouse.y + 50, 'paper', 5)
  }
  if (input.release && mouse.jumping) mouse.vy = Math.max(mouse.vy, -200)   // a short press is a short hop
  const speed = mouse.ground ? 0 : mouse.vy
  walk(mouse, [...walls, ...crates], dt)
  if (mouse.ground && speed > 0) land(speed)
}
function land(speed) {
  stretch(clamp(speed / 1800, 0.08, 0.35)); sfx('land')
  if (chain > 4) { say(chain + ' in a row!'); sfx('level') }
  if (chain > 9 && chain > best) { burst(mouse.x + 15, mouse.y, 'gold', 60); sfx('power') }
  best = Math.max(best, chain)
}
function standsOn(c) {
  return mouse.ground && Math.abs(mouse.y + mouse.h - c.y) < 2 && mouse.x < c.x + c.w && c.x < mouse.x + mouse.w
}
function caught(it, color) {
  chain += 1
  addScore(chain, it.x, it.y + 30); burst(it.x, it.y, color, 10)
  note(60 + [0, 2, 4, 7, 9][chain % 5] + 12 * Math.floor(chain / 5), 0.3, 'pluck')   // up the scale
}

function update(dt) {
  move(dt)
  if (mouse.ground) chain = 0
  each(crates, (c) => {
    const on = standsOn(c), before = c.x
    c.x = c.home + Math.sin(time * 1.2 + c.y) * c.slide
    if (on) mouse.x += c.x - before   // a sliding crate takes the mouse along
    if (on && c.weak && !c.crack) { c.crack = 0.6; sfx('crunch') }
    if (c.crack) c.crack -= dt
    if (c.crack < 0) { c.gone = true; burst(c.x + BOX, c.y + 10, 'tan', 16); sfx('crash') }
    if (c.y > sea.y + 60) c.gone = true
  })
  each(gulls, (g) => {
    if (!g.used) g.x = g.home + Math.sin(time * 2 + g.y) * ramp(8, 34, 150)
    if (mouse.vy > 0 && !g.used && hit(g, mouse)) {
      g.used = true; tween(g, { y: g.y + 130, r: 0 }, 0.7, 'in')   // it flutters away
      caught(g, 'paper'); throwUp(g.golden ? LIFT : BOUNCE)
      sfx('bounce', 1 + chain * 0.06); sfx('squeak'); freeze(0.04)
      if (g.golden) { sfx('launch'); shake(0.3); pose.spin = pose.left ? 6.28 : -6.28; tween(pose, { spin: 0 }, 0.9) }
    }
    if (g.r === 0 || g.y > sea.y) g.gone = true
  })
  each(shells, (s) => {
    if (hit(s, mouse)) { caught(s, 'gold'); sfx('coin', 1 + chain * 0.05); s.gone = true }
    if (s.y > sea.y) s.gone = true
  })
  if (chain > 2) trail(mouse.x + 15, mouse.y + 30, 'gold', 9)
  const up = Math.floor((H - 230 - mouse.y) / 50)
  if (up > metres) {
    addScore(up - metres); metres = up
    if (up % 100 === 0) { say(up + ' m up!'); sfx('level') }
  }

  camera.y = Math.min(camera.y, lerp(camera.y, mouse.y - H * 0.03, 0.1))
  grow()
  // The sea climbs by itself, faster and faster, and hurries when you leave it far below.
  sea.y -= ramp(16, 200, 270) * sea.speed * dt
  sea.y = Math.min(sea.y, lerp(sea.y, camera.y + H / 2 - 90, 0.05))
  sea.shark = lerp(sea.shark, mouse.x + 15, 0.03)
  if (mouse.y + 30 > sea.y) splash()
}
// The sea throws the mouse back out, twice, with a crate to land on. The third time it keeps it.
function splash() {
  hearts -= 1; chain = 0; sfx('splash'); sfx('crunch')
  burst(mouse.x + 15, sea.y, 'paper', 40); shake(0.6)
  if (hearts === 0) return gameOver('The sea got you ' + metres + ' m up. Best in a row: ' + best)
  const raft = addCrate(clamp(mouse.x + 15 - BOX * 2, 8, W - 8 - BOX * 4), sea.y - 110, 4)
  pop('Snap!', raft.x + raft.w / 2, sea.y - 30); throwUp(950)
}
every(26, () => {
  say('High tide!'); sfx('alarm')
  after(1.2, () => { sea.speed = 2; shake(0.3) })
  after(5, () => { sea.speed = 1 })
})

function drawGull(wing, body) {
  const flap = wave(2.5, 26)
  poly([[-10, -4], [-46, -14 - flap], [-30, 8 - flap * 0.4], [8, 8]], wing, { outline: 'ink' })
  ellipse(0, 6, 30, 17, body, { outline: 'ink' }); circle(24, -8, 14, body, { outline: 'ink' })
  ellipse(0, 6, 30, 17, body)
  poly([[36, -10], [50, -4], [36, -1]], 'hero'); circle(28, -11, 3, 'ink')
  poly([[6, 0], [-14, -22 - flap], [-34, -30 - flap], [-14, 8]], wing, { outline: 'ink' })
}
shape('gull', () => drawGull('silver', 'paper'))
shape('golden gull', () => drawGull('hero', 'gold'))
shape('shell', () => {
  pie(0, 22, 44, Math.PI, Math.PI * 2, 'pink', { outline: 'ink' })
  for (const a of [-0.9, -0.45, 0, 0.45, 0.9]) line(0, 24, Math.sin(a) * 40, 22 - Math.cos(a) * 40, 'paper', 4)
  rect(-14, 18, 28, 12, 'pink', { radius: 5 })
})

function drawCrate(c) {
  const x = c.x + (c.crack ? wave(12, 2) : 0), y = c.y, high = y - camera.y + H / 2
  ctx.globalAlpha = clamp(high / 80, 0, 1)   // they come out of the haze behind the score
  for (let i = x; i < x + c.w - 1; i += BOX) {
    rect(i, y, BOX, BOX, c.weak ? 'grey' : 'brown', { radius: 4 })
    rect(i + 4, y + 5, BOX - 8, BOX - 9, c.weak ? 'silver' : 'ground', { radius: 2 })
    if (c.weak) path([[i + 10, y + 8], [i + 19, y + 15], [i + 13, y + 20], [i + 23, y + 28]], 'grey', 3)
    else line(i + 8, y + BOX - 9, i + BOX - 8, y + 10, 'brown', 4)
  }
  rect(x - 2, y - 1, c.w + 4, 6, c.weak ? 'paper' : 'gold', { radius: 3 })
  ctx.globalAlpha = 1
}
function drawWater(y, speed, color, alpha) {
  const top = []
  for (let x = -20; x <= W + 20; x += 20) top.push([x, y + Math.sin(x / 30 + time * speed) * 5 * sea.speed])
  poly([...top, [W + 20, y + H], [-20, y + H]], color, { alpha })
  path(top, 'paper', 4)
}
function draw() {
  hud(() => rect(0, 0, W, H, 'deep', { alpha: clamp(metres / 600, 0, 0.7) }))   // the day goes by as you climb
  each(crates, drawCrate)
  each(shells, (s) => sprite('shell', s.x, s.y + wave(0.5, 3), 34))
  each(gulls, (g) => {
    if (g.golden && !g.used) ring(g.x, g.y, 38 + wave(1, 4), 'gold', 3)
    sprite(g.golden ? 'golden gull' : 'gull', g.x, g.y, g.r * 2.3, { flip: g.x > W / 2 })
  })
  const mid = mouse.x + 15, feet = mouse.y + mouse.h + 2, near = clamp(1 - (sea.y - feet) / 200, 0, 1)
  const angle = pose.spin + mouse.vx / 1800 + (mouse.ground ? wave(4, mouse.vx / 2500) : 0)   // it waddles as it runs
  sprite('mouse', mid, feet - 32 * (1 - pose.squash), 64, { flip: pose.left, squash: pose.squash, angle, tint: 'hero' })
  if (chain > 1) text('x' + chain, mid, mouse.y - 28, Math.min(22 + chain, 46), 'good')
  drawWater(sea.y - 8, -1.7, 'sky', 0.7)
  sprite('shark', sea.shark, sea.y + 48 - near * 50, 100, { flip: sea.shark > mid })
  drawWater(sea.y, 2.5, 'deep', 0.75)
  stat('heart', hearts)
}
