// It shows drag aiming (fromX, fromY), gravity in small steps, a dotted preview, and levels made and tested in code.
game({
  title: 'Comet\'s Scenic Route', view: 'wide', controls: 'drag', colors: 'space', backdrop: 'plain', music: 'space',
  how: 'Pull back, let go, bend into the black hole. Bad shot? Pull again in the air!',
})

const POWER = 4           // speed for every pixel of pull
const LONGEST = 100       // pulling further than this adds nothing
const GRAVITY = 3400      // how hard a planet pulls for its size
const BEND = Math.PI / 4  // an eighth of a turn counts as one bend
const TUNE = [60, 62, 63, 67, 69, 72, 74, 75, 79, 81, 84] // each bend plays the next note
const dust = Array.from({ length: 60 }, () => ({ x: rnd(0, W), y: rnd(0, H), deep: rnd(0.05, 0.4) }))
const comet = { x: -60, y: H - 60, vx: 1, vy: 0, r: 11, size: 62, turned: 0, bends: 0, age: 0, ice: 1 }
let mode = 'wait'         // wait, aim (on the tee), fly, or saved (still flying, but the pull in the air is used up)
let shots = 5
let pulls = 0             // how many on this hole: 1 is a hole in one
let holes = 0, widest = 0 // how many holes are done, and the widest turn so far in degrees
let ghost = []            // the last flight stays on the screen, to learn from
let grip = W / 2          // camera.x when the press began: the world may slide on under a held finger
let old = null, course = null, next = null
while (!next) next = makeCourse(1, 0)
arrive()

// One small step of flight. The real comet, the dots and the course maker all use it, so they always agree.
function glide(c, place, dt) {
  const vx = c.vx, vy = c.vy
  for (const p of place.bodies) {
    const dx = p.x - c.x, dy = p.y - c.y, far = Math.hypot(dx, dy)
    const pull = GRAVITY * p.r * p.r * p.push / (far * far) * dt
    c.vx += dx / far * pull; c.vy += dy / far * pull
  }
  c.x += c.vx * dt; c.y += c.vy * dt; c.age += dt
  c.turned += Math.abs(Math.atan2(vx * c.vy - vy * c.vx, vx * c.vx + vy * c.vy)) // from the old heading to the new
}

function fate(c, place) {
  if (hit(c, place.hole)) return 'sunk'
  if (place.planets.some((p) => hit(c, p))) return 'crash'
  const away = Math.max(place.left - c.x, c.x - place.left - W, -c.y, c.y - H) // how far off the screen
  return away > 90 || c.age > 7 ? 'lost' : ''
}

function fling(place, from, vx, vy, seconds) { // fly a pretend comet and say where it went
  const c = { x: from.x, y: from.y, vx, vy, r: comet.r, turned: 0, age: 0 }, route = []
  while (c.age < seconds && !fate(c, place)) {
    glide(c, place, 1 / 60)
    route.push({ x: c.x, y: c.y })
  }
  return { end: fate(c, place), route, turned: c.turned }
}

// Scatter some planets, try a hundred shots, and give back null unless enough of them go in.
function makeCourse(number, left) {
  const hole = { x: left + W - rnd(70, 120), y: rnd(150, H - 50), r: Math.max(12, 24 - number * 0.8), push: 3 }
  const planets = [], place = { left, hole, planets, tee: { x: left + 100, y: rnd(130, H - 60) } }
  for (let i = 0; i < 30 && planets.length < Math.min(4, number / 3); i++) {
    const p = { x: left + rnd(200, W - 180), y: rnd(120, H - 40), r: rnd(24, 46), push: 1, color: 'purple' }
    if (number > 4 && chance(0.3)) { p.push = -1; p.color = 'foe' } // the grumpy ones push
    if (dist(p, hole) > p.r + 70 && planets.every((q) => dist(p, q) > p.r + q.r + 40)) planets.push(p)
  }
  place.bodies = [...planets, hole] // all that has gravity
  const good = []
  for (let i = 0; i < 105; i++) { // 35 directions, each at 3 speeds
    const a = (Math.floor(i / 3) - 17) * 0.07, speed = 240 + i % 3 * 80
    const shot = fling(place, place.tee, Math.cos(a) * speed, Math.sin(a) * speed, 6)
    if (shot.end === 'sunk') good.push(shot)
  }
  const least = Math.max(3, 14 - number * 2)
  if (good.length < least || good.length > least * 4) return null // too hard, or too easy
  const { route } = good.sort((a, b) => b.turned - a.turned)[0] // the bendiest way in gets a star, as a hint
  place.star = route.slice(route.length * 0.4).find((p) => p.y > 115 && p.y < H - 25 && dist(p, hole) > 90)
  return place.star ? place : null
}

function arrive() {
  if (!next) return after(0.1, arrive)
  old = course; course = next; next = null; pulls = 0
  tween(camera, { x: course.left + W / 2 }, 0.8, 'inout')
  tween(comet, { ...course.tee, size: 62 }, 0.8, 'inout'); after(0.8, tee)
}

function tee() {
  Object.assign(comet, { ...course.tee, vx: 1, vy: 0, turned: 0, bends: 0, ice: 1, size: 20 }); mode = 'aim'
  tween(comet, { size: 62 }, 0.3, 'back')
}

const canPull = () => shots > 0 && (mode === 'aim' || mode === 'fly')
function aim() {
  const dx = input.fromX - input.x + camera.x - grip, dy = input.fromY - input.y
  const size = Math.max(1, Math.hypot(dx, dy)), k = POWER * Math.min(1, LONGEST / size)
  return { vx: dx * k, vy: dy * k, power: Math.min(1, size / LONGEST) }
}

function shoot() {
  const { vx, vy, power } = aim()
  if (mode === 'aim') { mode = 'fly'; ghost = [] } else mode = 'saved'
  Object.assign(comet, { vx, vy, age: 0 }); shots--; pulls++
  sfx('launch', 0.7 + power); burst(comet.x, comet.y, 'hero', 12)
}

function miss(why, sound) {
  mode = 'wait'; comet.size = 0
  sfx(sound); shake(0.4); burst(comet.x, comet.y, 'foe', 20)
  pop(why, clamp(comet.x, course.left + 70, course.left + W - 70), clamp(comet.y, 120, H - 30), 'foe', 26)
  after(0.5, () => { if (shots > 0) tee(); else gameOver(`Hole ${holes + 1}. Widest bend: ${widest} degrees`) })
}

function sink() {
  const { x, y } = course.hole, ace = pulls === 1
  mode = 'wait'; holes++
  addScore(10 * (1 + comet.bends) * (ace ? 2 : 1), x, y - 70)
  shots = Math.min(5, shots + (ace ? 2 : 1)) // only a hole in one leaves you with more than before
  if (ace) pop('Hole in one! x2', x - 150, y + 20, 'good', 26)
  sfx(ace ? 'level' : 'power'); burst(x, y, 'gold', 20 + comet.bends * 6)
  tween(comet, { x, y, size: 0 }, 0.4); after(0.8, arrive)
}

function fly(dt) {
  glide(comet, course, input.hold && canPull() ? dt * 0.1 : dt) // pulling again in the air slows time
  const { x, y, bends, turned } = comet
  ghost.push([x, y]); trail(x, y, bends > 5 ? 'foe' : bends > 2 ? 'gold' : 'hero', 11 + bends)
  widest = Math.max(widest, Math.round(turned * 180 / Math.PI))
  if (turned > (bends + 1) * BEND) {
    comet.bends++
    note(TUNE[Math.min(bends, TUNE.length - 1)], 0.4, 'bell')
    pop(bends === 7 ? 'Full circle! x9' : 'x' + (bends + 2), x, y - 24, 'gold', 22 + bends * 2)
  }
  if (course.star && dist(comet, course.star) < 28) {
    course.star = null; shots = Math.min(5, shots + 1)
    pop('+1 shot', x, y + 30, 'good'); sfx('gem')
  }
  const end = fate(comet, course)
  if (end === 'sunk') sink()
  if (end === 'crash') miss('Bonk!', 'crash')
  if (end === 'lost') miss('Lost in space', 'hurt')
}

function update(dt) {
  if (!next) next = makeCourse(holes + 2, course.left + W) // one try a frame, so the game never stutters
  if (input.tap) { grip = camera.x; sfx(mode === 'fly' ? 'whoosh' : 'click', 0.6) }
  if (input.release && canPull() && aim().power > 0.15) shoot() // a shorter pull is a change of mind
  if (mode === 'fly' || mode === 'saved') fly(dt)
  if (mode === 'aim') comet.ice -= dt / ramp(16, 6, 120) // it melts on the tee, so nobody can wait for ever
  if (mode === 'aim' && comet.ice <= 0) { shots--; pulls++; miss('Melted!', 'drip') }
}

shape('hero', () => { // it looks right, so an angle of 0 is a comet flying right
  poly([[-50, -6], [-20, -26], [4, -25], [4, 25], [-34, 18], [-24, 6]], 'foe')
  poly([[-36, 2], [-14, -17], [4, -17], [4, 17], [-20, 10]], 'gold')
  circle(0, 0, 25, 'hero')
  for (const x of [4, 18]) { circle(x, -6, 8, 'paper'); circle(x + 3, -6, 4, 'ink') }
  pie(11, 6, 7, 0, Math.PI, 'ink')
})

function drawPlanet({ x, y, r, push, color }) {
  const k = (time * 0.5 * push + 999) % 1 // the ring runs inwards for a pull and outwards for a push
  ring(x, y, r + 40 * (1 - k), color, 4, { alpha: 0.7 * k })
  circle(x, y, r, color); circle(x - r * 0.15, y - r * 0.2, r * 0.78, 'paper', { alpha: 0.13 })
  const look = angle(x, y, comet.x, comet.y), near = dist(x, y, comet.x, comet.y) < r + 60
  for (const side of [-1, 1]) { // the eyes follow the comet
    const ex = x + side * r * 0.34, ey = y - r * 0.12
    circle(ex, ey, r * 0.25, 'paper')
    circle(ex + Math.cos(look) * r * 0.11, ey + Math.sin(look) * r * 0.11, r * 0.13, 'ink')
    if (push < 0) line(ex - side * r * 0.2, ey - r * 0.2, ex + side * r * 0.25, ey - r * 0.42, 'ink', 4)
  }
  pie(x, y + r * 0.4, r * 0.22, 0, near ? TAU : Math.PI, 'ink') // ooh!
}

function drawCourse({ hole: { x, y, r }, planets, star }) {
  planets.forEach(drawPlanet); glow(x, y, r * 4, 'foe')
  sprite('flag', x + 9, y - r - 24, 52, { angle: wave(0.3, 0.05) })
  for (let i = 0; i < 66; i++) { // three arms of dots, winding in
    const a = time * 3 + i % 3 / 3 * TAU + i * 0.03, far = r * (1.8 - i * 0.012)
    circle(x + Math.cos(a) * far, y + Math.sin(a) * far, r * (0.22 - i * 0.002), i % 3 ? 'foe' : 'gold')
  }
  circle(x, y, r, 'ink')
  if (star) sprite('star', star.x, star.y + wave(0.6, 3), 34, { glow: 10, angle: wave(0.3, 0.2) })
}

function draw() {
  const left = camera.x - W / 2
  glow(left + W * 0.3, H, 300, 'ground')
  for (const d of dust) circle(left + (d.x - left * d.deep + W * 99) % W, d.y, 0.6 + d.deep * 3, 'silver')
  for (const place of [old, course]) if (place) drawCourse(place) // the old one is still sliding away
  path(ghost, 'paper', 2, { alpha: 0.25 })
  if (mode === 'aim') circle(comet.x, comet.y, 14 + 26 * comet.ice, 'hero', { alpha: 0.2 })
  let face = comet
  if (input.hold && canPull()) {
    face = aim()
    if (mode === 'fly') dark(0.4, [{ x: comet.x, y: comet.y, r: 260 }])
    line(comet.x, comet.y, comet.x - face.vx * 0.18, comet.y - face.vy * 0.18, 'paper', 5)
    const seconds = face.power < 0.15 ? 0 : Math.max(0.4, 1.1 - holes * 0.05) // later holes show less of the way
    const dots = fling(course, comet, face.vx, face.vy, seconds).route
    dots.forEach((d, i) => { if (i % 4 === 3) circle(d.x, d.y, 4.5 - i / dots.length * 2.5, 'gold') })
  }
  const back = face.vx < 0 // mirrored when it flies left, so its face is never upside down
  const x = clamp(comet.x, left + 12, left + W - 12), y = clamp(comet.y, 12, H - 12) // if out of sight, at the edge
  sprite('hero', x, y, comet.size, { flip: back, angle: Math.atan2(face.vy, face.vx) + (back ? Math.PI : 0) })
  stat('hole', holes + 1); stat('comet', shots)
}
