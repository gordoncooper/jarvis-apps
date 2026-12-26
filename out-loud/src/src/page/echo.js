// Is the microphone hearing someone, or only Jarvis's own voice out of the speaker? A phone that can't cancel its echo
// hears a copy of what it plays, a moment later: the two rise and fall together. Someone talking over it doesn't.

const SLICES = 128, LAGS = 44;                     // 8 ms slices: about a second of both, up to 350 ms apart

export function createEcho() {
  const mic = new Float32Array(SLICES), out = new Float32Array(SLICES + LAGS);
  const slide = (list, more) => { list.copyWithin(0, more.length); list.set(more, list.length - more.length); };
  return {
    // Loudness of the microphone and of the speaker, four slices each. Returns how alike they are, 0 to 1, and 0 until
    // the speaker has played for half a second: any two voices that start together look alike at first.
    frame(heard, played) {
      slide(mic, heard); slide(out, played);
      let sounding = 0; for (let i = LAGS; i < out.length; i++) if (out[i] > 0.004) sounding++;
      if (sounding < SLICES / 2) return 0;
      let mean = 0; for (const x of mic) mean += x / SLICES;
      let power = 0; for (const x of mic) power += (x - mean) ** 2;
      let best = 0;
      for (let lag = 0; lag <= LAGS; lag++) {
        const from = LAGS - lag;
        let m = 0; for (let i = 0; i < SLICES; i++) m += out[from + i] / SLICES;
        let both = 0, own = 0;
        for (let i = 0; i < SLICES; i++) { const d = out[from + i] - m; both += d * (mic[i] - mean); own += d * d; }
        if (own > 1e-7) best = Math.max(best, both / Math.sqrt(own * power + 1e-12));
      }
      return best;
    },
  };
}
// Alike enough that it's the same voice. An echo is, in 19 frames of 20. Two people talking at once are too, by chance,
// in one of 200, and for as long as half a second, so no single frame settles it (see turns.js).
export const SAME = 0.85;
