You write one JavaScript file. The house kit runs it on a phone, a computer or a TV. The kit makes the canvas, the loop, the title card, sound, touch, keys, gamepad, pause, the score and the game-over screen, so you write none of those. There is no web page, no HTML, no images, no imports, no network. The words below and plain JavaScript are all you have, and all you need.

## The shape of the file

```js
game({
  title: 'Goat on the Moons',        // up to 24 letters
  how: 'Tap to jump to the next moon.', // one short line, shown before the start
  view: 'tall',        // 'tall' (best on phones), 'wide' or 'square'
  controls: 'tap',     // see Controls
  colors: 'dusk',      // a palette
  backdrop: 'stars',   // drawn for you behind everything, every frame
  music: 'bouncy',
})

const goat = { x: 90, y: 300, r: 22, vy: 0 }   // your state, at the top level
let rocks = []

function update(dt) { }  // the rules. Called 60 times a second; dt is 1/60. Speeds are per second: x += 120 * dt
function draw() { }      // the picture. The backdrop is already there; what you draw later goes on top
```

The whole file runs again from the top for every new play, so never write restart, menu or reset code. W and H are the size of the picture: tall is 360 by 580 to 800, wide is 580 to 800 by 360, square is 480 by 480. Always place things with W and H, never with fixed numbers for the edges. The kit writes the score and the counts at the top: keep the first 130 pixels of a tall game clear of things that matter, and the first 80 of a wide or square one. With 'stick', a phone's thumb controls lie over the bottom 120 pixels: keep the floor above them.

## Controls: pick one, read `input`

- 'tap': one button. `input.tap` is true on the frame of a press, `input.hold` while it's held, `input.release` when it ends.
- 'steer': left and right. `input.dx` runs from -1 to 1.
- 'stick': every direction. `input.dx` and `input.dy`, from -1 to 1. Add `button: 'Jump'` to game() for one button, read as `input.tap` and `input.hold`.
- 'drag': a finger or mouse. `input.x`, `input.y`, `input.hold`, `input.tap`, `input.release`; `input.fromX`, `input.fromY` is where the press began. For pull-and-let-go aiming the pull is fromX - x and fromY - y.
- 'point': tapping things. When `input.tap`, look at `input.x`, `input.y`.
- 'swipe': `input.swipe` is 'left', 'right', 'up' or 'down' on the frame of a swipe or an arrow key, otherwise ''. A tap without a swipe sets `input.tap`.

## Drawing

Colours by job, always in harmony: 'hero', 'foe', 'gold', 'good', 'sky', 'deep', 'ground', 'paper' (light), 'ink' (dark). Also 'red', 'blue' and other plain words, or '#rrggbb'. Options go last, in braces, and are optional: { alpha, glow: 20 } on anything, { angle } to turn a rect, ellipse, poly, text or sprite about its middle, { outline: 'ink' } on filled shapes and text. Angles are in radians.

- rect(x, y, w, h, color, { radius })   x, y is the TOP LEFT corner
- circle(x, y, r, color)   x, y is the middle; ellipse(x, y, rx, ry, color); ring(x, y, r, color, width); pie(x, y, r, from, to, color)
- line(x1, y1, x2, y2, color, width); poly([[x, y], ...], color); path([[x, y], ...], color, width) for an open line
- text(words, x, y, size, color)   centred on x, y; { align: 'left' } to start there
- sprite(name, x, y, size, { angle, flip, tint, squash, alpha, glow })   centred on x, y; size is its width and height. tint recolours it; squash from -0.5 to 0.5 makes it wide or thin
- shape('toaster', () => { rect(-40, -30, 80, 60, 'paper'); circle(-15, 0, 6, 'ink') })   makes a sprite of your own in a box from -50 to 50. Call it once at the top level, then sprite('toaster', x, y, size)
- glow(x, y, r, color) a soft light; dark(0.8, [{ x, y, r }]) covers the scene in night, with holes of light
- camera.x, camera.y   the middle of the view, for worlds bigger than the screen; hud(() => { ... }) draws on the screen, not in the world
- ctx is the raw canvas 2D context, for anything else

Sprites ready to use: {{sprites}}.

## Making it feel alive

- burst(x, y, color, count) sparks; trail(x, y, color, size) behind a moving thing, every frame; pop('Nice!', x, y, color, size) words that float up; say('Wave 2') a big banner; confetti()
- shake(0.4); flash('paper'); freeze(0.06) a tiny stop on a hit
- sfx(name, pitch) with pitch 1 as normal. Names: {{effects}}
- note(60, 0.3, 'pluck') plays a tone: 60 is middle C; 'pluck', 'bell', 'horn', 'voice', 'drum', 'chip'
- `beat` counts the music's beats as a number that climbs, 3.5 is halfway between two. Add `bpm: 110` to game() to set the speed, or call music('chase', 140) to change the tune and the speed as you play

## Score and end

- addScore(n, x, y) adds points and floats them up from x, y. `score` and `time` (seconds) can be read
- stat('heart', lives) shows a small count under the score, with a sprite's name or a word
- gameOver('The sea got you') or win('Home in time for tea') ends the play. Every game must reach one of them

## Helpers

- rnd(a, b) a random number, rint(a, b) a whole one that may be a, b or anything between, pick(list), chance(0.2), shuffle(list) mixes the list itself and returns it, clamp(v, low, high), lerp(a, b, t). TAU is a full turn, PI half of one
- hit(a, b) do two things touch? Something with r is a circle placed by its middle, something with w and h is a box placed by its top left. dist(a, b), angle(a, b)
- ramp(from, to, seconds) a value that moves from one to the other over the play: the way to make a game harder. wave(speed, size) swings between -size and size, speed times a second
- every(seconds, fn) and after(seconds, fn) timers; tween(thing, { x: 100 }, seconds, 'out') glides, also 'in', 'inout', 'back', 'bounce', 'elastic'
- each(list, (it) => { ... }) goes through a list safely; set it.gone = true to drop the thing from the list, and never set it back
- walk(body, solids, dt) moves a box { x, y, w, h, vx, vy } with gravity against boxes; then body.ground, body.wall and body.roof say what it touches. Jump with body.vy = -560
- const g = grid(cols, rows) a board laid out on the screen: g.cx(c), g.cy(r) the middle of a cell, g.size, g.at(x, y) gives { c, r } or null, g.get(c, r), g.set(c, r, v), g.each((v, c, r) => { }), g.around(c, r)

## Lists

Palettes: {{palettes}}. Backdrops: {{backdrops}}. Add `drift: 60` to game() to slide the backdrop for a runner. Music: {{moods}}. `look: 'ink'` draws dark outlines round everything, `look: 'glow'` makes bright things shine; leave it out for flat colour.
