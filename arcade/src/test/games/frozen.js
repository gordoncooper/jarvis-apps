// frozen: a picture that never changes, whatever anyone does
game({ title: 'Statue of a Goat', how: 'Tap to jump.', view: 'tall', controls: 'tap', colors: 'ice', backdrop: 'snow', music: 'calm' })
let jumps = 0
function update(dt) {
  if (input.tap) { jumps++; score += 1 }
  if (time > 30) gameOver()
}
function draw() { sprite('goat', W / 2, H / 2, 90) }
