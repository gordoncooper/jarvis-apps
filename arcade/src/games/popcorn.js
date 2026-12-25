// It shows a board made with grid(): tapping a cell, its neighbours, and a chain reaction that unrolls with after().
game({
  title: 'Rattlepan',
  how: 'Tap to warm a kernel. A red one pops, and so does every red one it touches. Let none burn!',
  view: 'tall',
  controls: 'point',
  colors: 'kitchen',
  backdrop: 'rays',
  music: 'party',
})

const COLS = 7, ROWS = 8
const RED = 2, BURNT = 3   // heat: 0 asleep, 1 awake, 2 red and ready to pop, 3 burnt
const TAP = 1              // a tap warms a kernel by a whole colour
const NUDGE = 0.1          // a pop warms the ones beside it a little
const LUMPS = 5            // so many burnt ones in the pan at once and the smoke alarm goes off
const FILM = 120           // seconds until the film starts
const SIZE = 50            // a little more than a cell, so they sit close

const g = grid(COLS, ROWS)
const flames = [], flying = [], heap = []
let lumps = 0, best = 0

// One body, four faces: colour, eyes and mouth all say how hot a kernel is. `eye` is drawn twice, at x and at -x.
function kernelShape(name, color, mouth, eye) {
  shape(name, () => {
    circle(0, -8, 33, color)
    poly([[-33, -6], [33, -6], [17, 38], [-17, 38]], color)
    ellipse(0, 38, 17, 9, 'paper')
    ellipse(-17, -24, 5, 9, 'paper', { alpha: 0.6, angle: 0.6 })
    eye(-13)
    eye(13)
    ellipse(0, 15, 7, mouth, 'ink')
  })
}
kernelShape('asleep', '#ffdc7d', 0, (x) => line(x - 5, -2, x + 5, -2, 'ink', 4))
kernelShape('awake', 'orange', 2, (x) => circle(x, -4, 5, 'ink'))
kernelShape('red', 'red', 9, (x) => {
  circle(x, -6, 10, 'paper')
  circle(x, -6, 5, 'ink')
})
kernelShape('burnt', '#6b5b66', 2, (x) => {
  line(x - 5, -9, x + 5, 1, 'ink', 4)
  line(x + 5, -9, x - 5, 1, 'ink', 4)
})
const LOOKS = ['asleep', 'awake', 'red']

function addKernel(c, r, heat) {
  const k = { c, r, x: g.cx(c), y: g.cy(r), heat, size: 0, squash: 0, popping: false, burnt: false }
  if (time === 0) k.size = SIZE   // the first ones lie there already, for the title card
  tween(k, { size: SIZE }, 0.35, 'back')
  g.set(c, r, k)
}

// Fills the cells that lie between two distances from the middle of the pan, and lights a flame.
function pour(from, to) {
  g.each((v, c, r) => {
    const far = Math.hypot(c - (COLS - 1) / 2, r - (ROWS - 1) / 2)
    if (far >= from && far < to) addKernel(c, r, rnd(0, 2.1))
  })
  flames.push({ x: W / 2, y: g.y + g.h / 2 })
  if (time > 0) { say('More corn! More fire!'); sfx('launch') }
}

// A tap and a popping neighbour do the same thing: a red one pops, any other gets warmer.
// `chain` is shared by everything that one tap sets off.
function touch(k, chain, warmth) {
  if (k.popping) return
  k.squash = 0.35
  tween(k, { squash: 0 }, 0.3)
  if (k.heat < RED) { k.heat = Math.min(RED, k.heat + warmth); return }
  k.popping = true
  chain.waiting++
  after(rnd(0.05, 0.13), () => popKernel(k, chain))
}

function popKernel(k, chain) {
  chain.waiting--
  chain.count++
  g.set(k.c, k.r, null)
  after(rnd(1, 1.6), () => addKernel(k.c, k.r, rnd(0, 1)))
  // The 3rd pop of a chain pays 9, the 30th pays 900: one long chain is worth dozens of short ones.
  if (!k.burnt) addScore(chain.count * chain.count, k.x, k.y)
  else { lumps--; pop('Phew!', k.x, k.y) }
  sfx('pop', 0.7 + chain.count * 0.05)
  note(50 + chain.count, 0.25, 'pluck')
  burst(k.x, k.y, 'gold', 7)
  shake(0.1 + chain.count * 0.015)
  if (chain.count % 10 === 0) { freeze(0.08); sfx('gem') }
  const p = { x: k.x, y: k.y, vx: rnd(-110, 110), vy: rnd(-620, -260), angle: 0, spin: rnd(-6, 6), size: 24 }
  p.look = k.burnt ? 'burnt' : 'popcorn'
  p.floor = H - rnd(0, Math.min(65, heap.length))   // the heap grows as it fills
  flying.push(p)
  tween(p, { size: 52 }, 0.3, 'back')
  for (const spot of g.around(k.c, k.r)) {
    const next = g.get(spot.c, spot.r)
    if (next) touch(next, chain, NUDGE)
  }
  if (chain.waiting === 0) endChain(chain.count)
}

function endChain(count) {
  if (count >= 10) {
    say(count > best ? `${count}! Your longest!` : `${count} in one go!`)
    sfx('power')
  }
  best = Math.max(best, count)
}

function burn(k) {
  k.burnt = true
  k.heat = RED - NUDGE * 2   // two pops beside it loosen it, a third throws it out of the pan
  lumps++
  sfx('hurt')
  shake(0.5)
  burst(k.x, k.y, 'ink', 16)
  if (lumps >= LUMPS) gameOver(`The smoke alarm went off! Longest chain: ${best}`)
}

// Flames wander under the pan, and what is above one heats fast.
function wander(flame) {
  tween(flame, { x: rnd(g.x + 50, g.x + g.w - 50), y: rnd(g.y + 50, g.y + g.h - 50) }, 3, 'inout')
}

pour(0, 2.7)                               // 26 kernels, then 34, then all 44
after(20, () => pour(2.7, 3.25))
after(45, () => pour(3.25, 3.7))
every(3, () => flames.forEach(wander))
after(FILM - 10, () => say('Ten seconds! Pop the lot!'))

function update(dt) {
  const cell = input.tap && g.at(input.x, input.y)
  const k = cell && g.get(cell.c, cell.r)
  if (k && k.burnt) { sfx('knock'); burst(k.x, k.y, 'silver', 5) }
  else if (k) {
    sfx('click', 1 + k.heat * 0.3)
    touch(k, { count: 0, waiting: 0 }, TAP)
  }

  const cooking = ramp(1, 3.5, FILM), burning = ramp(0.5, 4, FILM)   // red ones are patient at first
  let busy = false
  g.each((k) => {
    if (k && k.popping) busy = true   // the film waits for the last chain
    if (!k || k.burnt || k.popping) return
    let warmth = 0.09
    for (const flame of flames) warmth += 0.12 * clamp(1 - dist(k, flame) / 140, 0, 1)
    k.heat += warmth * (k.heat < RED ? cooking : burning) * dt
    if (k.heat >= BURNT) burn(k)
  })

  each(flying, (p) => {
    p.vy += 1100 * dt
    p.x = clamp(p.x + p.vx * dt, 10, W - 10)
    p.y += p.vy * dt
    p.angle += p.spin * dt
    if (p.vy > 0 && p.y > p.floor) { p.gone = true; heap.push(p) }
  })
  if (heap.length > 90) heap.shift()

  if (time > FILM && !busy) win(`The film starts! Longest chain: ${best}`)
}

function draw() {
  rect(W / 2 - 30, g.y + g.h, 60, H, 'hero', { radius: 20 })
  rect(W / 2 - 36, g.y + g.h, 72, 34, 'silver', { radius: 8 })
  rect(g.x - 11, g.y - 5, g.w + 22, g.h + 24, 'ink', { radius: 122, alpha: 0.35 })
  rect(g.x - 11, g.y - 11, g.w + 22, g.h + 22, 'silver', { radius: 122 })
  rect(g.x - 3, g.y - 3, g.w + 6, g.h + 6, 'ink', { radius: 114 })
  for (const flame of flames) glow(flame.x, flame.y, 130, 'red')
  g.each((k) => { if (isRed(k)) drawJoins(k) })
  g.each((k) => { if (k) drawKernel(k) })
  for (const p of heap) sprite(p.look, p.x, p.y, p.size, { angle: p.angle })
  for (const p of flying) sprite(p.look, p.x, p.y, p.size, { angle: p.angle })
  stat('heart', LUMPS - lumps)
  stat('clock', `${Math.ceil(FILM - time)}s`)
}

function isRed(k) {
  return k && !k.burnt && k.heat >= RED
}

// A thick line joins red neighbours, so the chain that one tap would set off can be seen before it goes.
function drawJoins(k) {
  for (const next of [g.get(k.c + 1, k.r), g.get(k.c, k.r + 1)]) {
    if (isRed(next)) line(k.x, k.y, next.x, next.y, 'hero', 12)
  }
}

function drawKernel(k) {
  if (k.burnt) { sprite('burnt', k.x, k.y, k.size); return }
  const late = clamp(k.heat - RED, 0, 1)   // 0: turned red just now, 1: burns
  const x = k.x + (late ? wave(9, 0.5 + late * 2.5) : 0)
  if (late) glow(x, k.y, 36, 'gold')
  sprite(LOOKS[Math.min(2, Math.floor(k.heat))], x, k.y, k.size, { squash: k.squash })
  if (late > 0.5) {   // it darkens and smokes: a fair warning
    const puff = (time * 1.4 + k.c * 0.37) % 1
    sprite('burnt', x, k.y, k.size, { squash: k.squash, alpha: late - 0.3 })
    circle(x + 4, k.y - 20 - puff * 24, 5 + puff * 6, 'paper', { alpha: 0.9 - puff * 0.9 })
  }
}
