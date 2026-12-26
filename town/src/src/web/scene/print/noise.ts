// Chance that comes out the same every time, and one small tiling texture of it for the shaders.

import { DataTexture, LinearFilter, LinearMipmapLinearFilter, RepeatWrapping, RGBAFormat, UnsignedByteType } from "three";

/** A small seeded generator (mulberry32). */
export function seeded(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const ease = (t: number) => t * t * (3 - 2 * t);

/** Value noise that tiles over `cells`. */
function layer(size: number, cells: number, rnd: () => number): Float32Array {
  const grid = Float32Array.from({ length: cells * cells }, rnd);
  const out = new Float32Array(size * size);
  const at = new Int32Array(size);
  const next = new Int32Array(size);
  const part = new Float32Array(size);
  for (let i = 0; i < size; i++) { const f = (i / size) * cells; at[i] = Math.floor(f) % cells; next[i] = (Math.floor(f) + 1) % cells; part[i] = ease(f - Math.floor(f)); }
  for (let y = 0; y < size; y++) {
    const r0 = at[y]! * cells;
    const r1 = next[y]! * cells;
    const ty = part[y]!;
    for (let x = 0; x < size; x++) {
      const tx = part[x]!;
      const a = grid[r0 + at[x]!]! * (1 - tx) + grid[r0 + next[x]!]! * tx;
      const b = grid[r1 + at[x]!]! * (1 - tx) + grid[r1 + next[x]!]! * tx;
      out[y * size + x] = a + (b - a) * ty;
    }
  }
  return out;
}

const spread = (v: Float32Array) => {
  let lo = Infinity;
  let hi = -Infinity;
  for (const x of v) { if (x < lo) lo = x; if (x > hi) hi = x; }
  for (let i = 0; i < v.length; i++) v[i] = (v[i]! - lo) / (hi - lo);
  return v;
};

/** r: broad swells. g: finer lumps. b: paper fibre. a: how unevenly the ink took. */
export function* noiseTexture(into: (t: DataTexture) => void): Generator<void> {
  const size = 256;
  const rnd = seeded(20);
  function* mixLayers(parts: readonly (readonly [number, number])[]): Generator<void, Float32Array> {
    const out = new Float32Array(size * size);
    for (const [cells, weight] of parts) {
      const l = layer(size, cells, rnd);
      for (let i = 0; i < out.length; i++) out[i] = out[i]! + l[i]! * weight;
      yield;
    }
    return spread(out);
  }
  const r = yield* mixLayers([[4, 1], [8, 0.5], [16, 0.25], [32, 0.12]]);
  const g = yield* mixLayers([[16, 1], [32, 0.6], [64, 0.3]]);
  const fibre = yield* mixLayers([[64, 0.5], [128, 1], [256, 0.9]]);
  const take = yield* mixLayers([[32, 0.35], [128, 0.8], [256, 1]]);
  const data = new Uint8Array(size * size * 4);
  for (let i = 0; i < size * size; i++) {
    data[i * 4] = r[i]! * 255;
    data[i * 4 + 1] = g[i]! * 255;
    data[i * 4 + 2] = fibre[i]! * 255;
    data[i * 4 + 3] = take[i]! * 255;
  }
  const t = new DataTexture(data, size, size, RGBAFormat, UnsignedByteType);
  t.wrapS = t.wrapT = RepeatWrapping;
  t.magFilter = LinearFilter;
  t.minFilter = LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.needsUpdate = true;
  into(t);
}
