// It shows the stick with one button, a night with holes of light in it, and foes that each have a mind of their own.
game({
  title: 'Moth Season',
  how: 'Let the moths crowd in, then flare! Fire jumps from moth to moth.',
  view: 'tall', controls: 'stick', button: 'Flare',
  colors: 'spooky', backdrop: 'grid', music: 'sneaky',
})

// The feel of the game, all in one place. Wax goes from 1 down to 0: it is your life, your light and your height.
const NIGHT = 170 // seconds till dawn
const FLOOR = H - 125 // the lowest anyone stands: on a phone the thumbs are below
const SPEED = 190
const FLARE_COST = 0.07, SPARK_WAX = 0.04 // what a flare burns, and what a spark gives back
const JUMP = 56 // how far fire jumps from one moth to the next
const SCALE = [0, 3, 5, 7, 10] // notes that fit the music, for a chain that climbs

const me = { x: W / 2, y: H * 0.72, r: 13, vx: 0, vy: 0, wax: 1, heat: 1, blaze: 0 }
let moths = [], sparks = []
let chain = 0, best = 0 // moths burnt by this flare, and by the best one yet

// Heat comes back slowly after a flare, so hammering the button gets you next to nothing.
const light = () => (70 + 90 * me.wax) * (0.6 + 0.4 * me.heat) + 150 * me.blaze + wave(me.wax < 0.2 ? 5 : 1, 4)
const reach = () => 30 + 60 * me.heat

// Each kind of moth has a mind of its own: it sets the speed and gives back the spot to fly to.
const minds = {
  plain(m) { // follows the light
    m.speed = ramp(50, 165, 150) * m.pace
    return me
  },
  hawk(m) { // circles at the edge of the light, stops, then leaps at you
    m.speed = m.wait < 0.7 ? 10 : 170
    if (m.wait < 0) {
      m.wait = rnd(3, 5)
      m.vx = Math.cos(angle(m, me)) * 460
      m.vy = Math.sin(angle(m, me)) * 460
      sfx('whoosh', 1.5)
    }
    const a = time + m.seed
    return { x: me.x + Math.cos(a) * light(), y: me.y + Math.sin(a) * light() }
  },
  thief(m) { // only cares for sparks, and carries every one it eats
    if (!sparks.length) return minds.plain(m)
    m.speed = 120
    if (hit(m, sparks[0])) { sparks[0].gone = true; m.eaten++; m.r = Math.min(28, m.r + 2); sfx('eat', 1.4) }
    return sparks[0]
  },
}
const tints = { plain: 'foe', hawk: 'red', thief: 'cyan' }

function addMoth(kind) {
  const a = rnd(0, TAU) // from anywhere outside the room
  const m = { kind, x: W / 2 + Math.cos(a) * W, y: H / 2 + Math.sin(a) * H * 0.6, r: 14, vx: 0, vy: 0 }
  moths.push({ ...m, pace: rnd(0.8, 1.2), seed: rnd(0, 99), wait: rnd(3, 5), full: 0, lit: false, fire: 1, eaten: 0 })
}
function addSpark(x, y) {
  sparks.push({ x: clamp(x, 24, W - 24), y: clamp(y, 125, FLOOR), r: 14, left: 7 })
}

for (let i = 0; i < 4; i++) addMoth('plain')
every(0.5, () => { if (moths.length < 36 && chance(ramp(0.4, 1, 70))) addMoth('plain') })
every(3, () => { if (sparks.length < 3) addSpark(rnd(0, W), rnd(0, H)) })
every(0.7, () => { if (me.wax < 0.2) sfx('tick', 0.7) })
after(20, () => { say('Hawk moths!'); every(6, () => addMoth('hawk')) })
after(45, () => { say('Spark thieves!'); every(8, () => addMoth('thief')) })
after(NIGHT - 20, () => say('Almost dawn!'))

function flare() {
  if (me.heat < 0.4) { sfx('drip', 0.6); burst(me.x, me.y - 40, 'paper', 4); return } // only a puff of smoke
  for (const m of moths) if (dist(m, me) < reach()) ignite(m)
  me.wax -= FLARE_COST * me.heat
  me.heat = 0; tween(me, { heat: 1 }, 2, 'in')
  me.blaze = 1; tween(me, { blaze: 0 }, 0.7)
  sfx('launch', 1.4); shake(0.2); freeze(0.05); burst(me.x, me.y - 24, 'hero', 24)
}

function ignite(m) {
  if (m.lit) return
  m.lit = true
  chain++
  best = Math.max(best, chain)
  addScore(chain * 10)
  note(57 + SCALE[chain % 5] + 12 * Math.floor(chain / 5), 0.3, 'pluck')
  pop(chain, m.x, m.y - 14); burst(m.x, m.y, 'gold', 8)
}

function burn(m, dt) {
  m.fire -= 2 * dt
  // Fire takes a moment to jump, so a line of moths burns like a fuse.
  if (m.fire < 0.8) for (const o of moths) if (dist(m, o) < JUMP) ignite(o)
  if (m.fire > 0) return
  m.gone = true
  for (let i = 0; i <= m.eaten; i++) addSpark(m.x + i * 14, m.y)
}

function fly(m, dt) {
  m.wait -= dt; m.full -= dt
  // They flutter, and one that has just had a bite turns away for a while.
  const a = angle(m, minds[m.kind](m)) + Math.sin(time * 5 + m.seed) * 0.7 + (m.full > 0 ? PI : 0)
  m.vx = lerp(m.vx, Math.cos(a) * m.speed, 3 * dt)
  m.vy = lerp(m.vy, Math.sin(a) * m.speed, 3 * dt)
  for (const o of moths) if (o !== m && dist(m, o) < 34) { m.vx += (m.x - o.x) * 9 * dt; m.vy += (m.y - o.y) * 9 * dt }
  m.x += m.vx * dt; m.y += m.vy * dt
  if (m.full > 0 || !hit(m, me)) return
  m.full = 3
  me.wax -= ramp(0.03, 0.18, 100)
  sfx('hurt'); shake(0.4); burst(me.x, me.y - 20, 'foe', 12)
}

function update(dt) {
  me.vx = lerp(me.vx, input.dx * SPEED, 12 * dt)
  me.vy = lerp(me.vy, input.dy * SPEED, 12 * dt)
  me.x = clamp(me.x + me.vx * dt, 20, W - 20)
  me.y = clamp(me.y + me.vy * dt, 125, FLOOR)
  me.wax -= ramp(0.01, 0.1, NIGHT) * dt
  if (input.tap) flare()
  each(moths, (m) => { if (m.lit) burn(m, dt); else fly(m, dt) })
  each(sparks, (s) => {
    s.left -= dt
    if (s.left < 0) s.gone = true
    if (dist(s, me) > 36) return
    s.gone = true
    me.wax = Math.min(1, me.wax + SPARK_WAX)
    sfx('coin', 0.7 + me.wax); burst(s.x, s.y, 'gold', 8)
  })
  if (!moths.some((m) => m.lit)) {
    if (chain >= 6) say(`${chain} in one flare!`)
    chain = 0
  }
  if (me.wax <= 0) gameOver(`Burnt out. Best flare: ${best} moths`)
  if (time > NIGHT) { addScore(1000); win(`Dawn! Best flare: ${best} moths`) }
}

shape('rug', () => {
  circle(0, 0, 50, 'maroon')
  ring(0, 0, 45, 'hero', 1.5)
  for (let a = 0; a < TAU; a += TAU / 12) circle(Math.cos(a) * 38, Math.sin(a) * 38, 3, 'hero')
  circle(0, 0, 14, 'red')
})

function drawRoom() {
  rect(0, 0, W, 90, 'ground')
  rect(0, FLOOR + 30, W, H, 'ink')
  for (const y of [88, FLOOR + 30]) rect(0, y, W, 8, 'paper')
  sprite('chest', W - 130, 86, 56)
  sprite('rug', W / 2, H * 0.6, 250)
}

// A window and the light it throws on the floor: silver at first, and gold when dawn comes.
function drawWindow(color, alpha) {
  for (const [i, j] of [[0, 0], [1, 0], [0, 1], [1, 1]]) {
    const x = 34 + i * 58 + j * 36, y = 170 + j * 68
    rect(20 + i * 34, 10 + j * 34, 30, 30, color, { alpha })
    poly([[x, y], [x + 52, y], [x + 86, y + 62], [x + 34, y + 62]], color, { alpha: alpha * 0.4 })
  }
}

function drawCandle() {
  const tall = 16 + 32 * me.wax
  const top = me.y + 18 - tall
  const run = Math.sin(time * 20) * Math.hypot(me.vx, me.vy) * 0.025
  for (const side of [-1, 1]) ellipse(me.x + side * 7, me.y + 19 + side * run, 7, 4, 'good')
  rect(me.x - 14, top, 28, tall, 'paper', { radius: 8 })
  for (const side of [-1, 1]) circle(me.x + side * 5 + input.dx * 4, top + 12, 3, 'ink')
  const f = 6 + 8 * me.heat + 14 * me.blaze + wave(6, 1)
  poly([[me.x - f * 0.85, top - f], [me.x - me.vx * 0.07, top - f * 3], [me.x + f * 0.85, top - f]], 'hero')
  circle(me.x, top - f * 0.8, f * 0.9, 'hero')
  circle(me.x, top - f * 0.6, f * 0.5, 'gold')
}

// Out in the dark only a moth's eyes show, or the fire on it.
function drawEyes(m) {
  if (m.lit) { glow(m.x, m.y, 70, 'hero'); circle(m.x, m.y, 16 * m.fire, 'gold'); return }
  const alpha = clamp((dist(m, me) - light() * 0.5) / 50, 0, 1)
  for (const side of [-1, 1]) circle(m.x + side * 6, m.y - 4, 3.5, tints[m.kind], { alpha })
  if (m.kind === 'hawk' && m.wait < 0.7) text('!', m.x, m.y - 26, 32, 'red')
}

function draw() {
  drawRoom()
  for (const m of moths) {
    const squash = Math.sin(time * 26 + m.seed) * 0.35
    ellipse(m.x, m.y + 26, 12, 5, 'ink', { alpha: 0.4 })
    sprite('moth', m.x, m.y, m.r * 3, { squash, tint: tints[m.kind], angle: m.vx / 400 })
  }
  const holes = [{ x: me.x, y: me.y - 14, r: light() }]
  for (const s of sparks) holes.push({ x: s.x, y: s.y, r: 40 })
  for (const m of moths) if (m.lit) holes.push({ x: m.x, y: m.y, r: 130 * m.fire })
  dark(clamp((NIGHT - time) / 20, 0.6, 0.88), holes) // what is drawn after this shines through the dark
  drawWindow('good', 0.25)
  drawWindow('gold', clamp(time / NIGHT - 0.6, 0, 0.4) * 2)
  circle(W - 45, 42, 27, 'good', { alpha: 0.35 })
  pie(W - 45, 42, 22, -PI / 2, -PI / 2 + TAU * time / NIGHT, 'gold', { alpha: 0.6 }) // the clock on the wall
  glow(me.x, me.y - 20, light(), 'hero')
  ring(me.x, me.y, reach(), 'gold', 2, { alpha: 0.25 })
  if (me.blaze > 0) ring(me.x, me.y, 110 * (1 - me.blaze), 'gold', 14 * me.blaze)
  for (const s of sparks) sprite('spark', s.x, s.y, 28 * clamp(s.left, 0.3, 1) + wave(2, 3), { angle: time, glow: 10 })
  for (const m of moths) drawEyes(m)
  drawCandle()
}
