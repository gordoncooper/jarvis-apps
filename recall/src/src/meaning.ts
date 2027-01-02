// The meaning of every piece in memory, as whole numbers of 8 bits, and the exact search over them.

const ROWS = 8192;

export class Meanings {
  dims = 0;
  n = 0;
  private blocks: Int8Array[] = [];
  private pieces = new Int32Array(0);
  private sources = new Int32Array(0);
  private scales = new Float32Array(0);
  private rows = new Map<number, number>();
  private free: number[] = [];

  clear(): void { this.dims = 0; this.n = 0; this.blocks = []; this.pieces = new Int32Array(0); this.sources = new Int32Array(0); this.scales = new Float32Array(0); this.rows.clear(); this.free = []; }
  get size(): number { return this.rows.size; }

  add(piece: number, source: number, v: Float16Array): void {
    if (!this.dims) this.dims = v.length;
    if (v.length !== this.dims) return;
    let row = this.rows.get(piece) ?? this.free.pop();
    if (row === undefined) {
      row = this.n++;
      if (row >= this.pieces.length) {
        this.blocks.push(new Int8Array(ROWS * this.dims));
        this.pieces = grown(this.pieces, Int32Array); this.sources = grown(this.sources, Int32Array); this.scales = grown(this.scales, Float32Array);
      }
    }
    const block = this.blocks[Math.floor(row / ROWS)], from = (row % ROWS) * this.dims;
    this.scales[row] = shrink(v, block, from);
    this.pieces[row] = piece;
    this.sources[row] = source;
    this.rows.set(piece, row);
  }

  drop(piece: number): void {
    const row = this.rows.get(piece);
    if (row === undefined) return;
    this.rows.delete(piece);
    this.pieces[row] = 0;
    this.free.push(row);
  }

  move(piece: number, source: number): void { const row = this.rows.get(piece); if (row !== undefined) this.sources[row] = source; }

  /** The `k` nearest, best first, from the sources in `allowed` and of them `only` these pieces, and how all of them lie, so near can be told from far. */
  search(query: Float32Array, k: number, allowed: Set<number> | null, only: Set<number> | null = null): { top: [piece: number, near: number][]; mean: number; spread: number; count: number; near: (piece: number) => number | undefined } {
    const { dims, pieces, sources, scales } = this;
    const q = new Int8Array(dims), scale = shrink(query, q, 0);
    const all = new Float32Array(this.n);
    let sum = 0, squares = 0, count = 0;
    for (let row = 0; row < this.n; ) {
      const block = this.blocks[Math.floor(row / ROWS)], end = Math.min(this.n, row - (row % ROWS) + ROWS);
      for (let at = (row % ROWS) * dims; row < end; row++, at += dims) {
        if (!pieces[row] || (allowed && !allowed.has(sources[row])) || (only && !only.has(pieces[row]))) { all[row] = -2; continue; }
        let dot = 0;
        for (let i = 0; i < dims; i += 4) dot += block[at + i] * q[i] + block[at + i + 1] * q[i + 1] + block[at + i + 2] * q[i + 2] + block[at + i + 3] * q[i + 3];
        const near = dot * scales[row] * scale;
        all[row] = near; sum += near; squares += near * near; count++;
      }
    }
    const mean = count ? sum / count : 0, spread = count > 1 ? Math.sqrt(Math.max(1e-9, squares / count - mean * mean)) : 1;
    // The k best, in a heap with the worst of them on top.
    const heap = new Int32Array(Math.min(k, count));
    let held = 0;
    const worse = (a: number, b: number) => all[heap[a]] < all[heap[b]];
    const down = (at: number) => {
      for (;;) {
        const l = at * 2 + 1, r = l + 1;
        let low = at;
        if (l < held && worse(l, low)) low = l;
        if (r < held && worse(r, low)) low = r;
        if (low === at) return;
        [heap[at], heap[low]] = [heap[low], heap[at]];
        at = low;
      }
    };
    for (let row = 0; row < this.n; row++) {
      if (all[row] === -2) continue;
      if (held < heap.length) { heap[held++] = row; if (held === heap.length) for (let i = held >> 1; i >= 0; i--) down(i); }
      else if (all[row] > all[heap[0]]) { heap[0] = row; down(0); }
    }
    const top = [...heap.subarray(0, held)].map((row): [number, number] => [pieces[row], all[row]]).sort((a, b) => b[1] - a[1]);
    return { top, mean, spread, count, near: (piece) => { const row = this.rows.get(piece); return row === undefined || all[row] === -2 ? undefined : all[row]; } };
  }
}

/** Numbers to the range -127 to 127 by their own largest, and the scale that undoes it. */
function shrink(v: ArrayLike<number>, out: Int8Array, from: number): number {
  let most = 1e-9;
  for (let i = 0; i < v.length; i++) { const a = Math.abs(v[i]); if (a > most) most = a; }
  for (let i = 0; i < v.length; i++) out[from + i] = Math.round((v[i] / most) * 127);
  return most / 127;
}

function grown<T extends Int32Array | Float32Array>(old: T, Kind: new (n: number) => T): T {
  const next = new Kind(old.length + ROWS);
  next.set(old);
  return next;
}

/** A model's answer as it's kept: at most `most` numbers, of length 1, padded so four at a time comes out even. */
export function unit(v: ArrayLike<number>, most: number): Float32Array {
  const n = Math.min(v.length, most);
  let sum = 0;
  for (let i = 0; i < n; i++) sum += v[i] * v[i];
  const by = sum > 0 && Number.isFinite(sum) ? 1 / Math.sqrt(sum) : 0;
  const out = new Float32Array(Math.ceil(n / 4) * 4);
  for (let i = 0; i < n; i++) out[i] = v[i] * by;
  return out;
}

export function dot(a: ArrayLike<number>, b: ArrayLike<number>): number {
  let sum = 0;
  for (let i = 0; i < Math.min(a.length, b.length); i++) sum += a[i] * b[i];
  return sum;
}
