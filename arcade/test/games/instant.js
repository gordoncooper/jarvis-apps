// instant: over before anyone can play
game({ title: 'Hasty Goat', how: 'Tap to jump.', view: 'tall', controls: 'tap', colors: 'desert', backdrop: 'desert', music: 'chase' })
const goat = { x: 100, y: 300, r: 20 }, wolf = { x: 130, y: 300, r: 30 }
function update(dt) {
  goat.x += 60 * dt
  if (input.tap) addScore(1)
  if (time > 0.4 && hit(goat, wolf)) gameOver('Eaten')
}
function draw() { sprite('goat', goat.x, goat.y, 60); circle(wolf.x, wolf.y, wolf.r, 'foe') }
