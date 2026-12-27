// hopeless: breaks however often it is sent back
game({ title: 'Doomed Goat', how: 'Tap to jump.', view: 'tall', controls: 'tap', colors: 'lava', backdrop: 'cave', music: 'tense' })
const goat = { x: 90, y: 300, vy: 0 }
let rocks = []
function update(dt) {
  if (input.tap) goat.vy = -300
  goat.y += goat.vy * dt
  if (time > 1.5) rocks[0].x -= 1 // there never is a rock
  if (goat.y < 0) { addScore(1); gameOver() }
}
function draw() { sprite('goat', goat.x, goat.y, 60) }
