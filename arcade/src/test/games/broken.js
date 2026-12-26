// broken: one slip in it, on the line marked below
game({ title: 'Goat on the Moons', how: 'Tap to jump to the next moon. Hold to jump higher.', view: 'tall', controls: 'tap', colors: 'dusk', backdrop: 'stars', music: 'bouncy', drift: 30 })
const goat = { x: 90, y: 300, r: 22, vy: 0, squash: 0 }
let moons = [{ x: 90, y: 420, r: 40 }]
let lives = 3
every(1.1, () => moons.push({ x: W + 60, y: rnd(300, H - 100), r: rnd(28, 46) }))
function update(dt) {
  const speed = ramp(120, 260, 60)
  each(moons, (m) => {
    m.x -= speed * dt
    if (m.x < -60) m.gone = true
    if (hit(goat, m) && goat.vy > 0) {
      goat.vy = -420; goat.squash = 0.4
      tween(goat, { squash: 0 }, 0.3)
      addScore(1, goat.x, goat.y - 30); sfx('bounce', 1 + time / 60); burst(goat.x, goat.y + 20, 'gold', 12)
    }
  })
  if (input.tap) { goat.vy = -360; sfx('jump') }
  goat.speed.y += 900 * dt // broken
  goat.y += goat.vy * dt
  trail(goat.x, goat.y, 'hero', 8)
  if (goat.y > H + 40) { lives--; shake(0.6); sfx('hurt'); goat.y = 100; goat.vy = 0; if (lives <= 0) gameOver('The goat fell off') }
}
function draw() {
  each(moons, (m) => sprite('moon', m.x, m.y, m.r * 2))
  sprite('goat', goat.x, goat.y, 60, { squash: goat.squash, angle: goat.vy / 2000 })
  sprite('toaster', 300, 200, 60)
  stat('heart', lives)
}
