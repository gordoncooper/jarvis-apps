// Turns speech as it comes into the speaker's own rate. A browser would do that for each stretch by itself, and be heard
// at every seam; this goes on where the last one ended.

const HALF = 16;                                  // samples it looks at on either side

// Give it sound, 16-bit; it returns what's ready, as floats. `last`: nothing comes after it.
export function createResampler(from, to) {
  if (from === to) return pcm => Float32Array.from(pcm, x => x / 32768);
  const over = (a, b) => (b ? over(b, a % b) : a), shared = over(from, to), up = to / shared, down = from / shared, cutoff = Math.min(1, to / from) * 0.94;
  // A windowed sinc for each place between two samples that comes up.
  const kernels = Array.from({ length: up }, (_, phase) => {
    const kernel = Float32Array.from({ length: 2 * HALF }, (_, n) => { const x = n - HALF + 1 - phase / up, window = 0.5 + 0.5 * Math.cos(Math.PI * x / HALF); return (x ? Math.sin(Math.PI * x * cutoff) / (Math.PI * x) : cutoff) * window; });
    const sum = kernel.reduce((a, b) => a + b, 0);
    return kernel.map(x => x / sum);
  });
  let kept = new Float32Array(HALF - 1), at = 0;  // at: the next place, in steps of 1/up of a sample
  return (pcm, last = false) => {
    const all = new Float32Array(kept.length + pcm.length + (last ? HALF : 0));
    all.set(kept); for (let i = 0; i < pcm.length; i++) all[kept.length + i] = pcm[i] / 32768;
    const out = new Float32Array(Math.max(0, Math.ceil(((all.length - 2 * HALF + 1) * up - at) / down)));
    for (let i = 0; i < out.length; i++, at += down) {
      const first = Math.floor(at / up), kernel = kernels[at % up];
      let sum = 0; for (let n = 0; n < 2 * HALF; n++) sum += all[first + n] * kernel[n];
      out[i] = sum;
    }
    const gone = Math.min(all.length, Math.floor(at / up)); kept = all.slice(gone); at -= gone * up;
    return out;
  };
}
