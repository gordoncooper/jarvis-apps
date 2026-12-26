// The town's only source of chance. Its state is four numbers, saved with everything else, so a day
// lived twice from the same start comes out the same.

export type Seed = [number, number, number, number];

export class Rng {
  constructor(readonly s: Seed) {}

  static from(seed: number): Rng {
    const rng = new Rng([seed >>> 0, 0x9e3779b9, 0x243f6a88, 0xb7e15162]);
    for (let i = 0; i < 16; i++) rng.next();
    return rng;
  }

  /** 0 up to 1. */
  next(): number {
    const s = this.s;
    const t = (((s[0] + s[1]) | 0) + s[3]) | 0;
    s[3] = (s[3] + 1) | 0;
    s[0] = s[1] ^ (s[1] >>> 9);
    s[1] = (s[2] + (s[2] << 3)) | 0;
    s[2] = (s[2] << 21) | (s[2] >>> 11);
    s[2] = (s[2] + t) | 0;
    return (t >>> 0) / 4294967296;
  }

  /** A whole number from a to b, both included. */
  int(a: number, b: number): number { return a + Math.floor(this.next() * (b - a + 1)); }
  chance(p: number): boolean { return this.next() < p; }
  pick<T>(list: readonly T[]): T { return list[Math.floor(this.next() * list.length)]!; }

  /** One of the list, each as likely as its weight; undefined when nothing weighs anything. */
  weigh<T>(list: readonly T[], weight: (item: T) => number): T | undefined {
    const weights = list.map((item) => Math.max(0, weight(item)));
    let left = this.next() * weights.reduce((a, b) => a + b, 0);
    for (let i = 0; i < list.length; i++) {
      left -= weights[i]!;
      if (left < 0 && weights[i]! > 0) return list[i];
    }
    return undefined;
  }
}
