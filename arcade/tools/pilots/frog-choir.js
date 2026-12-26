// A decent singer: some 40 ms off the beat, worse when it's fast, and now and then asleep.
const SLOPPY = 0.05, DOZE = 0.004
let aim = null, slip = 0, asleep = false, daring = true
function $pilot(input, dt) {
  const n = song.find((n) => !n.sung && !n.left)
  if (!n || start > beat) return
  if (n !== aim) {
    aim = n
    slip = LAG + (rnd(-1, 1) + rnd(-1, 1)) * SLOPPY * tempo / 110
    asleep = chance(DOZE * (tempo / 100) ** 5)
    daring = chance(0.85) // goes for most gold notes
  }
  const late = (beat - start - set.beats - n.at) * 60 / tempo
  if (late < slip) return
  if (asleep || !n.frog && !daring || late > CLOSE + LAG) { n.left = true; return }
  const who = n.frog || pick(scale)
  input.swipe = Object.keys(frogs).find((way) => frogs[way] === who)
}
