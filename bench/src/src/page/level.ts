// The spirit level: its bubble is the range a lead may truly be in, and its two lines are LEVEL. Drawn as SVG from numbers.
import { lead, LEVEL } from '../shared/stats';
import { drawn, esc, wide } from './dom';

export type Who = 'a' | 'b';
/** The first model is a round blue check, the second a square orange one, everywhere on the page. */
const PAINT = { a: '#2459b8', b: '#ee6a1e' }, INK = '#16241f', WHITE = '#f6f9f4';

const f = (n: number) => +n.toFixed(2);
type Stop = [at: number, colour: string, opacity?: number];
const stops = (a: Stop[]) => a.map(([o, c, p]) => `<stop offset="${o}" stop-color="${c}"${p === undefined ? '' : ` stop-opacity="${p}"`}/>`).join('');
const down = (id: string, a: Stop[]) => `<linearGradient id="${id}" x1="0" y1="0" x2="0" y2="1">${stops(a)}</linearGradient>`;
const along = (id: string, a: Stop[]) => `<linearGradient id="${id}" x1="0" y1="0" x2="1" y2="0">${stops(a)}</linearGradient>`;

/** The materials, once per page: enamel, ground steel, the fluid and what floats in it. */
export const materials = () => drawn(`<svg class="defs" aria-hidden="true"><defs>
  <pattern id="hammer" width="210" height="210" patternUnits="userSpaceOnUse"><image href="/textures/hammer.webp" width="210" height="210"/></pattern>
  <pattern id="ground" width="256" height="48" patternUnits="userSpaceOnUse"><image href="/textures/steel.webp" width="256" height="48"/></pattern>
  <pattern id="knurl" width="5" height="5" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
    <rect width="5" height="5" fill="#8f9a97"/><path d="M0 0H5M0 0V5" stroke="#3f4a47" stroke-width="1.5"/><path d="M1.6 1.6H5M1.6 1.6V5" stroke="#e8edea" stroke-width=".9"/></pattern>
  ${down('fluid', [[0, '#69723a'], [0.09, '#a4ad58'], [0.3, '#cbd284'], [0.62, '#e0e5ab'], [0.84, '#f1f4d0'], [0.94, '#bfc67c'], [1, '#7a8347']])}
  ${along('fluidEnds', [[0, '#3a4212', 0.75], [0.035, '#3a4212', 0.12], [0.09, '#3a4212', 0], [0.91, '#3a4212', 0], [0.965, '#3a4212', 0.12], [1, '#3a4212', 0.75]])}
  ${down('air', [[0, '#b9c08c'], [0.16, '#f7faec'], [0.55, '#ffffff'], [0.86, '#eef3dc'], [1, '#c2c998']])}
  ${down('air-a', [[0, '#0f3277'], [0.2, '#2459b8'], [0.6, '#336bcb'], [0.88, '#5f8fe0'], [1, '#1f50a8']])}
  ${down('air-b', [[0, '#a83f05'], [0.2, '#e5611a'], [0.6, '#f27427'], [0.88, '#f99351'], [1, '#d4560c']])}
  ${down('tube', [[0, '#4c5653'], [0.1, '#9aa5a1'], [0.27, '#f2f5f3'], [0.42, '#d3dad7'], [0.72, '#9ba6a2'], [0.92, '#5d6865'], [1, '#39433f']])}
  ${down('well', [[0, '#060a09'], [0.5, '#131d1a'], [1, '#33433d']])}
  ${down('cast', [[0, '#fff', 0.2], [0.12, '#fff', 0.05], [0.6, '#000', 0], [1, '#000', 0.34]])}
  ${down('edge', [[0, '#fff', 0.85], [0.3, '#fff', 0.05], [0.75, '#1b2623', 0.15], [1, '#1b2623', 0.6]])}
  ${along('turned', [[0, '#04102b', 0.62], [0.14, '#04102b', 0.2], [0.32, '#fff', 0.3], [0.46, '#fff', 0.06], [0.75, '#04102b', 0.18], [1, '#04102b', 0.66]])}
  ${along('flat', [[0, '#fff', 0.35], [0.045, '#fff', 0.05], [0.2, '#fff', 0.02], [0.3, '#fff', 0.14], [0.42, '#fff', 0.03], [0.75, '#3d1500', 0.06], [0.95, '#3d1500', 0.16], [1, '#101a17', 0.45]])}
  <radialGradient id="roller" cx=".36" cy=".3" r=".8">${stops([[0, '#fbfdfc'], [0.35, '#c9d1ce'], [0.75, '#7d8986'], [1, '#3a4541']])}</radialGradient>
  <filter id="soft" x="-20%" y="-60%" width="140%" height="220%"><feGaussianBlur stdDeviation="7"/></filter>
</defs></svg>`);

// ---------------------------------------------------------------- the two models' checks

let letters = { a: '', b: '' };
/** Each check carries its model's first letter, unless both would carry the same one. */
export function letterFor(a: string, b: string) {
  const [x, y] = [a, b].map((s) => (s.match(/[\p{L}\p{N}]/u)?.[0] ?? '').toUpperCase());
  letters = x === y ? { a: '1', b: '2' } : { a: x!, b: y! };
}
const check = (who: Who | 'tie', size: number, rim: string, at?: [number, number]) => {
  const body = who === 'tie' ? `<circle cx="20" cy="20" r="17.5" fill="#9aa6a2" stroke="${rim}" stroke-width="2.4"/>`
    : who === 'b' ? `<rect x="2.5" y="2.5" width="35" height="35" rx="1.5" fill="${PAINT.b}" stroke="${rim}" stroke-width="2.4"/>`
      : `<circle cx="20" cy="20" r="18" fill="${PAINT.a}" stroke="${rim}" stroke-width="2.4"/>`;
  const letter = who === 'tie' ? '' : `<text x="20" y="32" text-anchor="middle" font-size="23" font-weight="800" fill="${who === 'b' ? INK : '#fff'}">${esc(letters[who])}</text>`;
  return `<svg ${at ? `x="${f(at[0])}" y="${f(at[1])}"` : 'class="check"'} width="${size}" height="${size}" viewBox="0 0 40 40" aria-hidden="true">` +
    `${body}<circle cx="20" cy="8" r="2.7" fill="${INK}" stroke="${rim}" stroke-width=".9"/>${letter}</svg>`;
};
/** A model's check, on a dark plate or a pale wall. */
export const tag = (who: Who | 'tie', size: number, dark = false) => drawn(check(who, size, dark ? WHITE : INK));

// ---------------------------------------------------------------- a vial

const leader = (r: { low: number; high: number }): Who | null => { const w = lead(r.low, r.high); return w === 'close' ? null : w; };

function bubble(x0: number, x1: number, cy: number, r: number, who: Who | null) {
  const rb = r * 0.68, y = cy - r * 0.13, w = Math.max(rb, x1 - x0), rx = Math.min(rb * 1.15, w / 2), t = y - rb, u = y + rb, k = 0.42;
  const b = x0 + w, a = x0;
  const d = `M${f(a + rx)} ${f(t)}H${f(b - rx)}C${f(b - rx * k)} ${f(t)} ${f(b)} ${f(y - rb * 0.55)} ${f(b)} ${f(y)}S${f(b - rx * k)} ${f(u)} ${f(b - rx)} ${f(u)}` +
    `H${f(a + rx)}C${f(a + rx * k)} ${f(u)} ${f(a)} ${f(y + rb * 0.55)} ${f(a)} ${f(y)}S${f(a + rx * k)} ${f(t)} ${f(a + rx)} ${f(t)}Z`;
  const inner = rx * 0.55, shine = Math.max(0, w - 2 * inner - rb * 0.6), q = rb * 0.5, glow = w - rx * 1.5;
  return `<path d="${d}" fill="#27310f" opacity=".28" transform="translate(0 ${f(r * 0.13)})"/>` +
    `<path d="${d}" fill="url(#air${who ? `-${who}` : ''})" stroke="${who === 'a' ? '#0a2352' : who === 'b' ? '#6e2500' : '#27310f'}" stroke-width="${f(Math.max(1.3, r * 0.085))}"/>` +
    (glow > 4 ? `<rect x="${f(a + rx * 0.75)}" y="${f(y - q * 0.55)}" width="${f(glow)}" height="${f(q * 2.4)}" rx="${f(q * 1.2)}" fill="#fff" opacity="${who ? 0.16 : 0.6}"/>` : '') +
    `<path d="M${f(a + inner + rb * 0.2)} ${f(t + rb * 0.4)}h${f(shine * 0.42)}" stroke="#fff" stroke-width="${f(rb * 0.2)}" stroke-linecap="round" opacity="${who ? 0.85 : 1}"/>`;
}

/** Etched on the glass, so they pass in front of the bubble. */
function marks(mid: number, unit: number, cy: number, r: number, scale: number, step: number, minor: number) {
  const line = (v: number, len: number, w: number, o: number) =>
    `<path d="M${f(mid + v * unit)} ${f(cy + r * 0.96)}q${f(r > 18 ? (v / scale) * r * 0.07 : 0)} ${f(-r * len * 0.96)} 0 ${f(-r * len * 1.92)}" fill="none" stroke="${INK}" stroke-width="${w}" opacity="${o}"/>`;
  let s = '';
  for (let v = minor; v < scale + 0.01; v += minor) for (const q of [v, -v]) s += v % step === 0 ? line(q, 0.3, 1.3, 0.85) : line(q, 0.17, 1, 0.6);
  // On a small vial the two lines would run together, so they stand at least three pixels apart from the middle.
  const half = Math.max(LEVEL * unit, 3) / unit;
  s += `<rect x="${f(mid - half * unit)}" y="${f(cy - r * 0.97)}" width="${f(2 * half * unit)}" height="${f(r * 1.94)}" fill="${INK}" opacity=".13"/>`;
  return s + line(half, 1, f(Math.max(1.7, r * 0.085)), 1) + line(-half, 1, f(Math.max(1.7, r * 0.085)), 1);
}

const glass = (x0: number, x1: number, cy: number, r: number, within: string) => {
  const w = x1 - x0, p = Math.max(3, r * 0.17), tube = `x="${f(x0)}" y="${f(cy - r)}" width="${f(w)}" height="${f(2 * r)}" rx="${f(r)}"`;
  return `<rect x="${f(x0 - p)}" y="${f(cy - r - p)}" width="${f(w + 2 * p)}" height="${f(2 * (r + p))}" rx="${f(r + p)}" fill="url(#well)"/>` +
    `<path d="M${f(x0 + r)} ${f(cy + r + p)}H${f(x1 - r)}" stroke="#fff" opacity=".35"/><rect ${tube} fill="url(#fluid)"/><rect ${tube} fill="url(#fluidEnds)"/>${within}` +
    `<rect x="${f(x0 + r * 0.8)}" y="${f(cy - r * 0.86)}" width="${f(w - r * 1.6)}" height="${f(r * 0.15)}" rx="${f(r * 0.075)}" fill="#fff" opacity=".55"/>` +
    `<rect ${tube} fill="none" stroke="#1a2413" stroke-opacity=".65"/>`;
};
/** The steel cover, shut over a vial that has nothing to show yet. */
const cover = (x0: number, x1: number, cy: number, r: number, text: string, size: number) => {
  const p = Math.max(3, r * 0.17), w = x1 - x0, R = r + p * 0.35, k = text ? r : Math.min(w * 0.1, r * 2.2);
  const band = (x: number) => ['knurl', 'cast'].map((fill) => `<rect x="${f(x)}" y="${f(cy - R)}" width="${f(k)}" height="${f(2 * R)}" fill="url(#${fill})"/>`).join('') +
    `<path d="M${f(x)} ${f(cy - R)}v${f(2 * R)}M${f(x + k)} ${f(cy - R)}v${f(2 * R)}" stroke="#2b3532" stroke-width="1.2"/>`;
  return `<rect x="${f(x0 - p)}" y="${f(cy - r - p)}" width="${f(w + 2 * p)}" height="${f(2 * (r + p))}" rx="${f(r * 0.4)}" fill="url(#well)"/>` +
    `<rect x="${f(x0)}" y="${f(cy - R)}" width="${f(w)}" height="${f(2 * R)}" rx="${f(r * 0.22)}" fill="url(#tube)"/>${band(x0 + r * 0.6)}${band(x1 - r * 0.6 - k)}` +
    (text ? `<text x="${f((x0 + x1) / 2)}" y="${f(cy + size * 0.36)}" text-anchor="middle" font-size="${f(size)}" font-weight="600" fill="#111b18">${esc(text)}</text>` : '');
};

/** How far each way a vial has to reach, in round numbers, to hold these ranges. */
export const reach = (from: number, ranges: { low: number; high: number }[]) => {
  const most = Math.max(...ranges.map((r) => Math.max(-r.low, r.high)), 0);
  return [from, 40, 60].find((n) => n >= from && most <= n) ?? 100;
};

export interface Vial { scale: number; step: number; minor: number; range?: { low: number; high: number; says?: Who | null } | null; shut?: string; r?: number }
/** A small vial as wide as its place. */
export function vial(width: number, v: Vial): SVGSVGElement {
  const r = v.r ?? 13, p = 4, height = 2 * r + 2 * p, cy = r + p, x0 = p, x1 = width - p, mid = width / 2, unit = (x1 - x0 - r * 1.3) / 2 / v.scale;
  const { range } = v, who = range ? (range.says !== undefined ? range.says : leader(range)) : null;
  const inside = range ? bubble(mid + range.low * unit, mid + range.high * unit, cy, r, who) + marks(mid, unit, cy, r, v.scale, v.step, v.minor) : '';
  return drawn(`<svg width="${width}" height="${height}" aria-hidden="true">${range ? glass(x0, x1, cy, r, inside) : cover(x0, x1, cy, r, v.shut ?? '', Math.min(15, r * 1.15))}</svg>`);
}
/** The figures over a column of vials. */
export function scaleOver(width: number, scale: number, r = 13): SVGSVGElement {
  const mid = width / 2, unit = (width - 8 - r * 1.3) / 2 / scale, size = 14, step = scale > 60 ? 40 : 20;
  let s = `<text x="${f(mid)}" y="14" text-anchor="middle">level</text>`;
  for (let v = step; v < scale; v += step) for (const q of [v, -v]) s += `<text x="${f(mid + q * unit)}" y="14" text-anchor="middle">${v}</text><path d="M${f(mid + q * unit)} 18v5"/>`;
  return drawn(`<svg width="${width}" height="24" font-size="${size}" font-weight="500" fill="${WHITE}" stroke-width="1.2" aria-hidden="true"><g stroke="none">${s.replace(/<path[^>]*>/g, '')}</g><g stroke="${WHITE}">${(s.match(/<path[^>]*>/g) ?? []).join('')}</g></svg>`);
}

// ---------------------------------------------------------------- the big level on its two stacks

export interface Standing { a: number; b: number; low: number; high: number }

/** The level lies across two stacks of gauge blocks, ten right answers to a block, so the scores themselves tilt it. */
export class Rig {
  private g!: ReturnType<Rig['measure']>;
  private moving = 0;
  private at: Standing | null = null;

  constructor(readonly host: HTMLElement, private readonly names: { a: string; b: string }, private readonly shut = false) {}

  private measure(scale: number) {
    const W = this.host.clientWidth, big = wide() && !this.shut;
    const s = big ? { unit: 4.85, block: 150, D: Math.min(960, W - 250), over: 86, height: 160, r: 16, rail: 9, vr: 31, num: 18, lab: 20, tag: 28, air: 8 }
      : { unit: 1.9, block: 86, D: Math.min(W - 144, 460), over: 46, height: 112, r: 11, rail: 6, vr: 21, num: 13, lab: 15, tag: 20, air: 10 };
    const e = s.r * 0.3, x0 = -s.over + (big ? 26 : 15), x1 = s.D + s.over - (big ? 26 : 15);
    return { ...s, big, W, scale, e, x0, x1, xL: (W - s.D) / 2, mid: s.D / 2, ppu: (x1 - x0 - s.vr * 1.5) / 2 / scale, top: -e - s.height,
      cy: -e - s.height + s.rail + (big ? 37 : 25) + s.vr, base: this.shut ? s.r * 2 + e + s.height + 10 : Math.ceil(100 * s.unit + 2 * s.r + s.height + s.air) };
  }

  /** Lay it out for the width there is. The tallest stack sets the height, so a poor pair doesn't leave a hole. */
  build(to: Standing | null) {
    const g = (this.g = this.measure(to ? reach(30, [to]) : 30));
    if (to) g.base = Math.ceil(Math.max(to.a, to.b, 30) * g.unit + 2 * g.r + g.height + g.air + Math.abs(to.b - to.a) * g.unit * (g.over / g.D));
    const L = -g.over, len = g.D + 2 * g.over, line = g.cy + g.vr + (g.big ? 32 : 22), step = { 60: 20, 100: 25 }[g.scale] ?? 10;
    const rail = (y: number) => ['ground', 'edge'].map((fill) => `<rect x="${L}" y="${f(y)}" width="${len}" height="${g.rail}" rx="1.5" fill="url(#${fill})"/>`).join('');
    const roll = (x: number) => `<path d="M${f(x - g.r * 1.7)} ${f(-g.e)}h${f(g.r * 3.4)}l${f(-g.r * 0.7)} ${f(g.r * 0.75)}h${f(-g.r * 2)}z" fill="#25312d"/>` +
      `<circle cx="${f(x)}" r="${g.r}" fill="url(#roller)" stroke="#27322f"/><circle cx="${f(x)}" r="${f(g.r * 0.2)}" fill="#27322f"/>`;
    const body = ['hammer', 'cast'].map((fill) => `<rect x="${L + 3}" y="${f(g.top + 2)}" width="${len - 6}" height="${g.height - 4}" fill="url(#${fill})"/>`).join('');
    const figures = this.shut ? '' : Array.from({ length: g.scale / step }, (_, i) => (i + 1) * step).flatMap((n) => [n, -n]).map((n) =>
      `<text x="${f(g.mid + n * g.ppu)}" y="${f(g.cy - g.vr - (g.big ? 11 : 8))}" text-anchor="middle" font-size="${g.num}" font-weight="600">${Math.abs(n)}</text>`).join('') +
      `<text x="${f(g.mid)}" y="${f(g.cy - g.vr - (g.big ? 11 : 8))}" text-anchor="middle" font-size="${g.num}" font-weight="600">level</text>`;
    // Long names give way to their checks, which say the same, on both sides alike. Under a shut cover nobody is ahead.
    const room = (g.x1 - g.x0) / 2 - g.tag - 14, tail = this.shut ? '' : ' ahead', fits = (n: string) => `${n}${tail}`.length * g.lab * 0.52 < room;
    const both = fits(this.names.a) && fits(this.names.b), say = (n: string) => (both ? `${n}${tail}` : tail.trim());
    const labels = `${check('a', g.tag, WHITE, [g.x0, line - g.tag * 0.76])}<text x="${f(g.x0 + g.tag + 7)}" y="${f(line)}" font-size="${g.lab}" font-weight="600">${esc(say(this.names.a))}</text>` +
      `${check('b', g.tag, WHITE, [g.x1 - g.tag, line - g.tag * 0.76])}<text x="${f(g.x1 - g.tag - 7)}" y="${f(line)}" text-anchor="end" font-size="${g.lab}" font-weight="600">${esc(say(this.names.b))}</text>`;
    this.host.replaceChildren(drawn(`<svg width="${g.W}" height="${g.base}" viewBox="0 0 ${g.W} ${g.base}" aria-hidden="true">
      <g filter="url(#soft)" opacity=".3" fill="${INK}"><g class="under"></g><g class="tilt"><rect x="${L + 6}" y="${f(g.top + 14)}" width="${len}" height="${g.height}" rx="4"/></g></g>
      <g class="stacks"></g>
      <g class="tilt" fill="${WHITE}">${roll(0)}${roll(g.D)}${body}${rail(g.top)}${rail(-g.e - g.rail)}
        ${this.shut ? cover(g.x0, g.x1, g.cy, g.vr, '', 0) : glass(g.x0, g.x1, g.cy, g.vr, `<g class="bubble"></g>${marks(g.mid, g.ppu, g.cy, g.vr, g.scale, step, step / (g.big ? (step === 25 ? 5 : 10) : 2))}`)}
        ${figures}${labels}</g></svg>`));
    if (to && this.at) this.draw(this.at);
    else this.draw(to ?? { a: 0, b: 0, low: 0, high: 0 });
  }

  /** 66 right in 100 is six blocks and a six. Round blocks and square ones, so the stacks differ without their colour. */
  private stack(x: number, score: number, who: Who) {
    const g = this.g, X = x - g.block / 2, round = who === 'a', lip = g.big ? 2.4 : 1.3, rim = round ? 0 : g.big ? 7 : 4;
    let s = '', y = g.base;
    for (let n = 0; n < score - 0.05; n += 10) {
      const v = Math.min(10, score - n), h = v * g.unit, top = y - h, H = Math.max(0.6, h - 0.8), rx = round ? Math.min(H / 2.4, g.unit * 1.2) : 0.8;
      const box = `x="${f(X)}" y="${f(top + 0.4)}" width="${g.block}" height="${f(H)}" rx="${f(rx)}"`, size = Math.min(g.unit * (g.big ? 5.6 : 6.2), h * 0.8);
      s += `<rect ${box} fill="url(#ground)"/>`;
      if (H > 2 * lip + 1) s += `<rect x="${f(X + rim)}" y="${f(top + 0.4 + lip)}" width="${f(g.block - 2 * rim)}" height="${f(H - 2 * lip)}" fill="${PAINT[who]}"/>`;
      s += `<rect ${box} fill="url(#${round ? 'turned' : 'flat'})"/><path d="M${f(X + rx)} ${f(top + h - 0.5)}h${f(g.block - 2 * rx)}" stroke="#0c1311" opacity=".6"/>`;
      if (h > (g.big ? 20 : 13)) s += `<text x="${f(x)}" y="${f(top + h / 2 + size * 0.36)}" text-anchor="middle" font-size="${f(size)}" font-weight="600" fill="${round ? '#fff' : INK}">${Math.round(v)}</text>`;
      y = top;
    }
    return s;
  }

  private draw(s: Standing) {
    const g = this.g, tilt = (Math.asin(Math.max(-1, Math.min(1, ((s.b - s.a) * g.unit) / g.D))) * 180) / Math.PI, y = g.base - s.a * g.unit - g.r;
    for (const t of this.host.querySelectorAll('.tilt')) t.setAttribute('transform', `translate(${f(g.xL)} ${f(y)}) rotate(${(-tilt).toFixed(3)})`);
    if (this.shut) return;
    this.host.querySelector('.stacks')!.innerHTML = this.stack(g.xL, s.a, 'a') + this.stack(g.xL + g.D, s.b, 'b');
    this.host.querySelector('.under')!.innerHTML = [[g.xL, s.a], [g.xL + g.D, s.b]].map(([x, n]) =>
      `<rect x="${f(x! - g.block / 2 + 8)}" y="${f(g.base - n! * g.unit + 6)}" width="${g.block}" height="${f(n! * g.unit)}"/>`).join('');
    this.host.querySelector('.bubble')!.innerHTML = bubble(g.mid + s.low * g.ppu, g.mid + s.high * g.ppu, g.cy, g.vr, leader(s));
    this.at = s;
  }

  /** From level to where it stands: the stacks rise, and the bubble swings after them. */
  settle(to: Standing, still: boolean) {
    cancelAnimationFrame(this.moving);
    this.at = null;
    this.build(to);
    if (still) return;
    const half = (to.high - to.low) / 2, same = Math.min(to.a, to.b), from: Standing = { a: same, b: same, low: -half, high: half }, t0 = performance.now();
    const step = (now: number) => {
      const t = Math.max(0, (now - t0) / 1000), ease = 1 - (1 - Math.min(1, t / 0.7)) ** 3, late = Math.max(0, t - 0.08);
      const swing = 1 - Math.exp(-3.1 * late) * (Math.cos(6.2 * late) + 0.5 * Math.sin(6.2 * late)), mid = ((to.low + to.high) / 2) * swing;
      if (t > 2.4) return this.draw(to);
      this.draw({ a: from.a + (to.a - from.a) * ease, b: from.b + (to.b - from.b) * ease, low: mid - half, high: mid + half });
      this.moving = requestAnimationFrame(step);
    };
    this.draw(from);
    this.moving = requestAnimationFrame(step);
  }
}

// ---------------------------------------------------------------- the steel rule: seconds

export interface Lane { first: number; thinks: number; total: number }
/** Two answers against a rule in seconds: the wait is empty, thinking is hatched, the words are solid. */
export function steelRule(width: number, lanes: Record<Who, Lane | null>): { svg: SVGSVGElement; move: (t: number) => void } {
  const big = wide(), most = Math.max(lanes.a?.total ?? 0, lanes.b?.total ?? 0, 0.5), whole = [1, 2, 5, 10, 20, 30, 60, 120, 300].find((n) => n >= most * 1.04) ?? Math.ceil(most * 1.04);
  const bar = big ? 26 : 20, tall = big ? 46 : 38, y0 = 8 + bar, H = y0 + tall + bar + 8, unit = (width - 14) / whole, X = (s: number) => 2 + s * unit;
  const each = [0.1, 0.2, 0.5, 1, 2, 5, 10, 20, 50].find((s) => s * unit >= (big ? 38 : 30))!, minor = each / 5;
  let s = '';
  for (let i = 0; i * minor <= whole + 1e-6; i++) {
    const x = X(i * minor), major = i % 5 === 0, n = major ? (big ? 14 : 11) : big ? 7 : 5;
    s += `<path d="M${f(x)} ${y0}v${n}M${f(x)} ${y0 + tall}v${-n}" stroke="${INK}" stroke-width="${major ? 1.4 : 0.8}"/>`;
    if (major) s += `<text x="${f(i ? x : x + 2)}" y="${y0 + tall / 2 + 5}" text-anchor="${i ? 'middle' : 'start'}" font-size="${big ? 16 : 13}" font-weight="600" fill="${INK}">${+(i * minor).toFixed(1)}${i ? '' : ' s'}</text>`;
  }
  const lane = (who: Who, y: number) => {
    const l = lanes[who];
    if (!l) return '';
    const h = bar - 2, wait = X(l.first - l.thinks), word = X(l.first), end = X(l.total), r = who === 'a' ? Math.min(h / 2, (end - word) / 2) : 0;
    const box = (a: number, b: number, fill: string) => (b - a < 0.5 ? '' : `<rect x="${f(a)}" y="${y + 1}" width="${f(b - a)}" height="${h}" fill="${fill}" stroke="${INK}" stroke-width="1.5"/>`);
    const text = (a: number, b: number, t: string, fill: string) => (b - a > t.length * (big ? 8.5 : 7.5) + 14 ? `<text x="${f(a + 8)}" y="${y + bar / 2 + 5}" font-size="${big ? 16 : 14}" font-weight="600" fill="${fill}">${t}</text>` : '');
    return box(X(0), wait, '#f4f7f1') + text(X(0), wait, 'waiting', INK) + box(wait, word, 'url(#knurl)') +
      `<path d="M${f(word)} ${y + 1}H${f(end - r)}${r ? `a${f(r)} ${f(h / 2)} 0 0 1 0 ${h}` : `v${h}`}H${f(word)}z" fill="${PAINT[who]}" stroke="${INK}" stroke-width="1.5"/>` + text(word, end, 'words', who === 'a' ? '#fff' : INK);
  };
  const svg = drawn(`<svg width="${width}" height="${H}" aria-hidden="true"><rect y="${y0}" width="${width}" height="${tall}" fill="url(#ground)"/><path d="M0 ${y0 + 0.5}H${width}M0 ${y0 + tall - 0.5}H${width}" stroke="#4d5a56"/>` +
    `${s}${lane('a', y0 - bar - 1)}${lane('b', y0 + tall + 1)}<g class="hand"><path d="M0 2V${H - 2}" stroke="${INK}" stroke-width="2"/><path d="M-6 0H6L0 9zM-6 ${H}H6L0 ${H - 9}z" fill="${INK}"/></g></svg>`);
  const hand = svg.querySelector('.hand')!;
  return { svg, move: (t) => hand.setAttribute('transform', `translate(${f(X(Math.min(t, whole)))} 0)`) };
}

/** Whole numbers as counter wheels. */
export const wheels = (n: number) => String(n).split('');

/** One tick for each question, a row for each pass or so. */
export function ticks(width: number, done: number, of: number): SVGSVGElement {
  const rows = Math.max(1, Math.min(6, Math.ceil(of / (width / 3)))), per = Math.ceil(of / rows), dx = width / per;
  let on = '', off = '';
  for (let i = 0; i < of; i++) {
    const row = Math.floor(i / per), x = ((i % per) + 0.5) * dx, y = row * 21, d = `M${f(x)} ${y + (i % 10 === 9 ? 0 : 4)}V${y + 15}`;
    if (i < done) on += d; else off += d;
  }
  return drawn(`<svg width="${width}" height="${rows * 21}" fill="none" stroke-width="${f(dx * 0.5)}" aria-hidden="true"><path d="${off || 'M0 0'}" stroke="#0e1614" opacity=".75"/><path d="${on || 'M0 0'}" stroke="${WHITE}"/></svg>`);
}

/** Picks as checks on a rail. */
export function pegs(width: number, a: number, neither: number, b: number): SVGSVGElement {
  const all: (Who | 'tie')[] = [...Array(a).fill('a'), ...Array(neither).fill('tie'), ...Array(b).fill('b')], gaps = Number(a > 0 && neither + b > 0) + Number(neither > 0 && b > 0);
  const size = Math.min(28, (width - gaps * 12) / Math.max(1, all.length) - 3), step = Math.min(size + 6, (width - gaps * 12) / Math.max(1, all.length));
  let x = 0, s = '';
  all.forEach((w, i) => {
    if (i && w !== all[i - 1]) x += 12;
    s += `<path d="M${f(x + size / 2)} 4v9" stroke="#0c1311" stroke-width="2"/>${check(w, size, WHITE, [x, 10])}`;
    x += step;
  });
  return drawn(`<svg width="${width}" height="${f(size + 12)}" aria-hidden="true"><rect width="${width}" height="6" rx="1" fill="url(#ground)"/><rect width="${width}" height="6" rx="1" fill="url(#edge)"/>${s}</svg>`);
}
