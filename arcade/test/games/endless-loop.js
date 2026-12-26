// endless-loop: looks for a free place that doesn't exist
game({ title: 'Lost Goat', how: 'Tap to jump.', view: 'tall', controls: 'tap', colors: 'forest', backdrop: 'forest', music: 'calm' })
const goat = { x: 100, y: 300, r: 20 }
let rocks = [{ x: 100, y: 300, r: 9000 }]
function update(dt) {
  if (input.tap) addScore(1)
  if (time > 2) { let spot; do spot = { x: rnd(W), y: rnd(H), r: 10 }; while (rocks.some((r) => hit(r, spot))); rocks.push(spot) }
  if (time > 60) gameOver()
}
function draw() { sprite('goat', goat.x + wave(1, 20), goat.y, 60) }
