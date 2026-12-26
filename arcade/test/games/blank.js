// blank: runs, scores and ends, and draws everything off the screen
game({ title: 'Invisible Goat', how: 'Tap to jump.', view: 'tall', controls: 'tap', colors: 'ice', backdrop: 'snow', music: 'calm' })
const goat = { x: -900, y: 300, vy: 0 }
function update(dt) {
  if (input.tap) { goat.vy = -300; score += 1 }
  goat.y += goat.vy * dt
  if (time > 30) gameOver()
}
function draw() { sprite('goat', goat.x, goat.y, 60) }
