// It shows turns taken on the beat: the frogs sing a phrase, `beat` says where in it we are, the player sings it back.
game({
  title: 'The Frog Choir',
  how: 'Hear the song. Swipe it back on the beat.',
  view: 'tall', controls: 'swipe',
  colors: 'night', backdrop: 'stars',
  music: 'sneaky', bpm: 104,
})

const PERFECT = 0.06, CLOSE = 0.13 // how far off the beat a note may land, in seconds
const LAG = 0.03 // hands and speakers run a touch late, so the middle of the window does too
const PATIENCE = 4 // spoilt songs before the heron is awake
const shore = Math.round(H * 0.36), strip = shore + 46 // the far bank, and the song written out below it
const top = shore + 138, low = H - 80, middle = (top + low) / 2, big = H * 0.13 // where the frogs sit, and their size

// One frog for each way to swipe. Together their notes are one chord, so no song can sound wrong.
const frogs = {
  down: { note: 57, color: 'cyan', x: W / 2, y: low, turn: Math.PI },
  left: { note: 60, color: 'violet', x: 64, y: middle, turn: -Math.PI / 2 },
  right: { note: 64, color: 'hero', x: W - 64, y: middle, turn: Math.PI / 2 },
  up: { note: 69, color: 'pink', x: W / 2, y: top, turn: 0 },
}
const scale = [frogs.down, frogs.left, frogs.right, frogs.up] // from the lowest note to the highest
for (const f of scale) { f.size = 0; f.sing = 0 }

// Each set brings one new thing. In a song x is a note, . a rest, and * a gold note: sing any frog, or leave it.
const SETS = [
  { say: 'Faster!', beats: 4, songs: ['x...x...', 'x.x.x...', 'x.x.x.x.'] },
  { say: 'Gold? Sing any!', beats: 4, songs: ['x.x.x.*.', 'x.*.x.x.', 'x.xx..x*'] },
  { say: 'Quick!', beats: 2, songs: ['x.x.', 'x.xx', 'xxx.', 'x.x*', 'xxx.', 'x*xx'] },
  { say: 'By heart!', beats: 4, hidden: true, songs: ['x.x.x...', 'x.xx..x.', 'x.x.xx*.'] },
  { say: 'Off the beat!', beats: 4, songs: ['x..x..x.', '.x.x.x.*', 'x..xx.x.'] },
  { say: 'Sing out!', beats: 4, songs: ['xxx.x.*.', 'x.xx*xx.', 'xx.xxxx.'] },
]
let tempo = 104, set = SETS[0], setsDone = 0, songsDone = 0
let start = 4, lastBeat = -1 // a round starts on this beat: the frogs take set.beats, and then you take as many
let song = [], spoilt = false
let choir = [] // small frogs on the bank, one for each clean song. They make every note worth more
const heron = { wake: 0, up: 0, lunge: 0 }

function newSong() {
  const pattern = set.songs[songsDone], last = pattern.lastIndexOf('x')
  let step = rint(0, 3)
  song = []; spoilt = false
  for (let slot = 0; slot < pattern.length; slot++) {
    if (pattern[slot] === '.') continue
    const move = pick([-1, -1, 1, 1, 2, 0]) // mostly small steps, as tunes go
    if (slot === last) step = step < 2 ? 3 : 0 // but the last note leaps home
    else step += step + move < 0 || step + move > 3 ? -move : move
    song.push({ at: slot / 2, frog: pattern[slot] === 'x' ? scale[step] : null, heard: false, sung: '' })
  }
}

function nextRound() {
  if (!spoilt && choir.length < 8) {
    choir.push({ down: 50 })
    tween(choir[choir.length - 1], { down: 0 }, 0.4, 'back')
    note(scale[choir.length % 4].note + 12, 0.6, 'bell')
  }
  if (!spoilt && song.every((n) => n.sung === 'perfect' || !n.frog)) {
    pop('Perfect song!', W / 2, strip - 90)
    heron.wake = Math.max(0, heron.wake - 1)
    tween(heron, { up: heron.wake }, 0.6)
  }
  start += set.beats * 2; songsDone++
  if (songsDone === set.songs.length) nextSet()
  newSong()
}

function nextSet() {
  songsDone = 0; setsDone++
  set = SETS[setsDone % SETS.length]
  say(set.say)
  tempo = Math.min(180, tempo + 6)
  music('sneaky', tempo)
  start = beat + 8 // a new tempo counts its beats anew, so look for the next bar once it has
  after(0.05, () => { start = Math.ceil(beat / 4 + 0.2) * 4 })
}

function sing(frog) {
  note(frog.note, 0.4, 'voice')
  note(frog.note, 0.2, 'pluck') // a crisp start, so the ear can tell exactly when
  frog.sing = 1; tween(frog, { sing: 0 }, 0.45)
}

// Your swipe looks for a note that this frog could sing now. `now` counts beats from the start of your turn.
function answer(frog, now) {
  const late = (n) => (now - n.at) * 60 / tempo - LAG
  const n = song.find((n) => !n.sung && (n.frog === frog || !n.frog) && Math.abs(late(n)) < CLOSE)
  if (!n && now < 0) return sing(frog) // humming along while you listen is free
  if (!n) return spoil(frog.x, frog.y, frog)
  const perfect = Math.abs(late(n)) < PERFECT
  n.sung = perfect ? 'perfect' : 'close'
  sing(frog)
  if (perfect) note(frog.note + 12, 0.5, 'bell')
  if (choir.length > 2) note(scale[(scale.indexOf(frog) + 2) % 4].note, 0.4, 'voice') // the choir joins in
  burst(frog.x, frog.y - 20, perfect ? 'gold' : frog.color, perfect ? 18 : 5)
  addScore((perfect ? 50 : 10) * (n.frog ? 1 : 3) * (choir.length + 1), frog.x, frog.y + big * 0.3)
  if (!perfect) pop(late(n) < 0 ? 'early' : 'late', markX(n.at), strip - 46)
}

// A sour note or a missed one: half the choir dives and the heron stirs, but only once in a song.
function spoil(x, y, frog) {
  if (frog) { frog.sing = -0.8; tween(frog, { sing: 0 }, 0.3) } // it ducks
  burst(x, y, 'foe', 8)
  sfx('hurt', 0.8)
  note(56, 0.4, 'horn') // the only note that isn't in the chord
  if (spoilt) return
  spoilt = true; shake(0.4)
  choir.splice(Math.floor(choir.length / 2))
  heron.wake++; tween(heron, { up: heron.wake }, 0.4, 'back')
  pop('!', W - 116, shore - 90 - heron.wake * 20)
  if (heron.wake < PATIENCE) return
  tween(heron, { lunge: 1 }, 0.5, 'in')
  for (const f of scale) tween(f, { size: 0 }, 0.5, 'in')
  after(0.5, () => { sfx('splash'); gameOver('You woke the heron') })
}

function update(dt) {
  if (Math.floor(beat) !== lastBeat) {
    lastBeat = Math.floor(beat)
    const f = scale[lastBeat - start + 4] // four beats before a set the frogs count it in, low to high
    if (f) { tween(f, { size: big }, 0.3, 'back'); sing(f) }
    if (!heron.wake && lastBeat % 2) pop('z', W - 116, shore - 84)
  }
  const now = beat - start - set.beats // below 0 the frogs are singing, from 0 it's your turn
  for (const n of song) {
    if (!n.heard && now + set.beats >= n.at) {
      n.heard = true
      n.frog ? sing(n.frog) : sfx('chime')
    }
    if (n.frog && !n.sung && (now - n.at) * 60 / tempo > CLOSE + LAG) {
      n.sung = 'missed'
      spoil(markX(n.at), strip)
    }
  }
  if (input.swipe) answer(frogs[input.swipe], now)
  if (now >= set.beats) nextRound()
}

function markX(at) { return 46 + (W - 62) * at / set.beats }

function draw() {
  const now = beat - start - set.beats, mine = now > -0.3
  const pulse = 1 - beat % 1 // 1 on the beat, then falling: everything breathes with it
  for (let x = 4; x < W; x += 32) line(x, shore, x + Math.sin(time + x) * 6, shore - 50 - x * 5 % 37, 'ground', 5)
  choir.forEach((c, i) => sprite('frog', 24 + i * 25, shore - 14 + c.down - pulse * 5 * (i % 2), 38))
  rect(0, shore, W, H - shore, 'sky')
  if (mine) rect(0, shore, W, H - shore, 'ground', { alpha: clamp(now * 2 + 0.6, 0, 0.8) }) // it lights up for you
  for (let y = strip + 50; y < H; y += 50) ellipse(y * 5 % W, y, 60 + wave(0.2, 9), 4, mine ? 'sky' : 'ground')
  text('x' + (choir.length + 1), 34 + choir.length * 25, shore - 14, 26, 'good')
  drawStrip(now, mine)
  drawHeron()
  for (const f of scale) drawFrog(f, now, pulse)
  text(mine ? 'Sing!' : 'Listen', W / 2, middle + 6, 36 + pulse * 4, mine ? 'gold' : 'paper')
}

// The song, written out as it's heard: left to right is time, up is a higher note
shape('arrow', () => poly([[-44, 34], [0, -46], [44, 34]], 'ink'))
function drawStrip(now, mine) {
  rect(10, strip - 34, W - 20, 68, mine ? 'deep' : 'ink', { radius: 20, outline: mine ? 'gold' : 'ground' })
  for (let i = 0; i < set.beats; i++) line(markX(i), strip - 22, markX(i), strip + 22, 'ground', 3)
  for (const n of song) {
    if (!n.heard) continue
    const x = markX(n.at), y = strip + (n.frog ? 15 - scale.indexOf(n.frog) * 10 : 0)
    if (n.sung === 'perfect') sprite('star', x, y, 30)
    else if (n.sung) circle(x, y, 7, n.sung === 'missed' ? 'foe' : 'paper')
    else if (!n.frog) { ring(x, y, 15 + wave(2, 2), 'gold', 3); sprite('star', x, y, 20) }
    else if (set.hidden && mine) text('?', x, strip, 30, 'paper')
    else { circle(x, y, 13, n.frog.color); sprite('arrow', x, y, 17, { angle: n.frog.turn }) }
  }
  const x = markX(Math.max(0, now + set.beats) % set.beats)
  line(x, strip - 28, x, strip + 28, 'paper', 3)
  sprite('spark', x, strip - 32, 30, { glow: 20 })
}

// A ring closes round the frog that is wanted next, and shuts on the beat
function drawFrog(f, now, pulse) {
  const y = f.y - f.sing * 22, next = song.find((n) => n.frog === f && !n.sung), wait = next ? next.at - now : 9
  sprite('lily', f.x, f.y + big * 0.32, big * 1.35)
  sprite('frog', f.x, y, f.size, { tint: f.color, squash: pulse * 0.05 - f.sing * 0.12 })
  if (f.sing > 0.05) circle(f.x, y + big * 0.22, f.size * 0.32 * f.sing, 'paper', { outline: f.color })
  if (wait < 1 && !set.hidden) ring(f.x, f.y, big * (0.55 + Math.max(0, wait) / 2), f.color, 5, { alpha: 1 - wait })
}

// The nearer she is to waking, the taller she stands
function drawHeron() {
  const x = W - 66 - heron.up * 8, y = shore - 56 + Math.sin(time * 2) * 2
  const hx = x - 40 - heron.lunge * 70, hy = y - 6 - heron.up * 22 + heron.lunge * 230
  const bend = (t) => [lerp(x - 20, hx, t) + Math.sin(t * 6) * 9, lerp(y - 4, hy, t)] // a neck like an S
  for (const leg of [-4, 10]) line(x + leg, y, x + leg, shore, 'foe', 4)
  path([0, 0.2, 0.4, 0.6, 0.8, 1].map(bend), 'paper', 13)
  ellipse(x, y, 40, 22, 'paper', { angle: 0.35 })
  poly([[hx - 6, hy - 8], [hx - 52, hy + 8], [hx - 4, hy + 9]], 'foe')
  circle(hx, hy, 14, 'paper')
  if (heron.up < 0.5) line(hx - 8, hy, hx + 1, hy, 'ink', 3)
  else circle(hx - 4, hy - 2, 2 + heron.up * 1.5, 'foe', { outline: 'ink' })
}

newSong()
