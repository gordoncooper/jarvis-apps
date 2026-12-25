// Is someone speaking? Silero VAD v6 (MIT, https://github.com/snakers4/silero-vad), 16 kHz, 32 ms at a time.
//
// The network is small enough to write out: a spectrum, four convolutions, one LSTM cell. Upstream runs it through
// ONNX Runtime, whose web build is over 10 MB to load and compile on an old tablet, for well under a million
// multiplications a frame. test/vad.test.ts holds this to what upstream's own runtime says about the same recording.

export const FRAME = 512;                          // samples in, 32 ms
const BEFORE = 64, WINDOW = 256, HOP = 128, BINS = 129, CELL = 128;
const TAKEN = BEFORE + FRAME, PADDED = TAKEN + 64;
// [channels in, channels out, stride], each three wide
const LAYERS = [[BINS, 128, 1], [128, 64, 2], [64, 64, 2], [64, 128, 1]];

const half = h => {
  const sign = h & 0x8000 ? -1 : 1, exponent = (h >> 10) & 31, fraction = h & 1023;
  return sign * (exponent ? 2 ** (exponent - 15) * (1 + fraction / 1024) : 2 ** -14 * (fraction / 1024));
};
const sigmoid = x => 1 / (1 + Math.exp(-x));

export function createVad(weights) {
  const halves = new Uint16Array(weights);
  let at = 0;
  const take = n => Float32Array.from(halves.subarray(at, at += n), half);
  const layers = LAYERS.map(([from, to, stride]) => ({ from, to, stride, weight: take(from * to * 3), bias: take(to) }));
  const fromInput = take(4 * CELL * CELL), fromHidden = take(4 * CELL * CELL), biasInput = take(4 * CELL), biasHidden = take(4 * CELL);
  const outWeight = take(CELL), outBias = take(1)[0];

  // A Hann-windowed Fourier transform, as the two matrices upstream ships.
  const cosine = new Float32Array(BINS * WINDOW), sine = new Float32Array(BINS * WINDOW);
  for (let k = 0; k < BINS; k++) for (let n = 0; n < WINDOW; n++) {
    const hann = 0.5 - 0.5 * Math.cos(2 * Math.PI * n / WINDOW), turn = 2 * Math.PI * (k * n % WINDOW) / WINDOW;
    cosine[k * WINDOW + n] = Math.cos(turn) * hann; sine[k * WINDOW + n] = -Math.sin(turn) * hann;
  }

  const sound = new Float32Array(PADDED), hidden = new Float32Array(CELL), cell = new Float32Array(CELL), gates = new Float32Array(4 * CELL);
  // Everything in time order: [step * channels + channel], with an empty step before and after.
  const spectrum = new Float32Array(BINS * 6), steps = [4, 2, 1, 1];
  const outs = layers.map((layer, n) => new Float32Array(layer.to * (steps[n] + 2)));

  function convolve(layer, input, stepsIn, output) {
    const { from, to, stride, weight, bias } = layer;
    for (let step = 0, start = 0; start < stepsIn; step++, start += stride) for (let c = 0; c < to; c++) {
      let sum = bias[c], w = c * from * 3;
      const a = start * from, b = a + from, d = b + from;   // the step before, this one, the next
      for (let i = 0; i < from; i++, w += 3) sum += weight[w] * input[a + i] + weight[w + 1] * input[b + i] + weight[w + 2] * input[d + i];
      output[(step + 1) * to + c] = sum > 0 ? sum : 0;
    }
  }

  return {
    // How likely it is, 0 to 1, that these 512 samples (-1 to 1) are speech, given all since the last reset.
    step(frame) {
      sound.copyWithin(0, FRAME, TAKEN);
      sound.set(frame, BEFORE);
      for (let i = 0; i < 64; i++) sound[TAKEN + i] = sound[TAKEN - 2 - i];
      for (let step = 0; step < 4; step++) for (let k = 0; k < BINS; k++) {
        let re = 0, im = 0;
        for (let n = 0, w = k * WINDOW, s = step * HOP; n < WINDOW; n++, w++, s++) { re += cosine[w] * sound[s]; im += sine[w] * sound[s]; }
        spectrum[(step + 1) * BINS + k] = Math.sqrt(re * re + im * im);
      }
      let input = spectrum, count = 4;
      for (let n = 0; n < layers.length; n++) { convolve(layers[n], input, count, outs[n]); input = outs[n]; count = steps[n]; }

      for (let g = 0; g < 4 * CELL; g++) {
        let sum = biasInput[g] + biasHidden[g];
        for (let i = 0, w = g * CELL; i < CELL; i++, w++) sum += fromInput[w] * input[CELL + i] + fromHidden[w] * hidden[i];
        gates[g] = sum;
      }
      let sum = outBias;
      for (let i = 0; i < CELL; i++) {
        cell[i] = sigmoid(gates[CELL + i]) * cell[i] + sigmoid(gates[i]) * Math.tanh(gates[2 * CELL + i]);
        hidden[i] = sigmoid(gates[3 * CELL + i]) * Math.tanh(cell[i]);
        if (hidden[i] > 0) sum += outWeight[i] * hidden[i];
      }
      return sigmoid(sum);
    },
    reset() { sound.fill(0); hidden.fill(0); cell.fill(0); },
  };
}
