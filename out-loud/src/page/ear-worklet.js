// On the audio thread: the microphone, and what Jarvis is playing, as 32 ms of 16 kHz sound and its loudness. Nothing
// slow happens here, or an old tablet's speaker crackles; telling speech from noise is ear-worker.js's.

const RATE = 16000, FRAME = 512, SLICE = 128, LOBES = 8, PHASES = 32;

class Ear extends AudioWorkletProcessor {
  constructor() {
    super();
    this.to = null;
    this.port.onmessage = ({ data }) => { this.to = data.port; };
    this.ratio = sampleRate / RATE;
    // A low-pass that turns any rate into 16 kHz: one row of weights per fraction of a sample.
    const reach = this.reach = Math.ceil(LOBES * Math.max(1, this.ratio)), cut = Math.min(1, 1 / this.ratio) * 0.92;
    this.rows = Array.from({ length: PHASES }, (_, p) => Float32Array.from({ length: reach * 2 }, (_, i) => {
      const x = i - reach + 1 - p / PHASES, edge = x / reach;
      return Math.abs(edge) >= 1 ? 0 : cut * (x ? Math.sin(Math.PI * x * cut) / (Math.PI * x * cut) : 1) * (0.5 + 0.5 * Math.cos(Math.PI * edge));
    }));
    this.past = new Float32Array(reach * 2 + 128);
    this.next = reach;                  // where in `past` the next sample at 16 kHz falls
    this.playedPower = 0; this.playedCount = 0;
    this.fresh();
  }
  fresh() { this.frame = new Float32Array(FRAME); this.heard = new Float32Array(4); this.played = new Float32Array(4); this.at = 0; }
  process(inputs) {
    const mic = inputs[0][0], own = inputs[1][0], { past, reach } = this;
    past.copyWithin(0, 128);
    if (mic) past.set(mic, past.length - 128); else past.fill(0, past.length - 128);
    if (own) for (const x of own) this.playedPower += x * x;
    this.playedCount += 128;
    this.next -= 128;
    while (this.next + reach < past.length) {
      const whole = Math.floor(this.next), row = this.rows[Math.floor((this.next - whole) * PHASES)];
      let sum = 0;
      for (let i = 0, from = whole - reach + 1; i < row.length; i++) sum += row[i] * past[from + i];
      this.frame[this.at] = sum;
      this.heard[this.at >> 7] += sum * sum;
      this.next += this.ratio;
      if (++this.at % SLICE === 0) {
        this.played[(this.at >> 7) - 1] = Math.sqrt(this.playedPower / Math.max(1, this.playedCount));
        this.playedPower = this.playedCount = 0;
      }
      if (this.at === FRAME) {
        for (let i = 0; i < 4; i++) this.heard[i] = Math.sqrt(this.heard[i] / SLICE);
        this.to?.postMessage({ frame: this.frame, heard: this.heard, played: this.played }, [this.frame.buffer]);
        this.fresh();
      }
    }
    return true;
  }
}
// A second try at starting (ear.js) finds it there already.
try { registerProcessor('ear', Ear); } catch { /* the same one */ }
