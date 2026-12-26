// The painted side of a cabinet: one big motif, then the game's own cast on top. Drawn flat, in
// the profile's own units (across = depth, up = minus), so the same art can be seen square on.
import { mix } from './colour.js';
import { circle, figure } from './sprites.js';

const MOTIFS = {
  sun({ W, H, a, b, wash }) {
    const x = W / 2,
      y = -H * 0.6,
      rays = [...Array(12)]
        .map((_, i) => {
          const t = (i / 12) * Math.PI * 2,
            u = t + 0.16,
            end = (v) => `${(x + Math.cos(v) * 260).toFixed(1)} ${(y + Math.sin(v) * 260).toFixed(1)}`;
          return `M${x} ${y}L${end(t)}L${end(u)}Z`;
        })
        .join('');
    return (
      `<path d="${rays}" fill="${wash}"/><path d="${circle(x, y, 42)}" fill="${b}"/>` +
      `<path d="M-60 ${-H * 0.2}Q${x} ${-H * 0.34} ${W + 60} ${-H * 0.16}V40H-60Z" fill="${a}"/>`
    );
  },
  swoosh({ W, H, a, b, wash, good }) {
    const band = (fill, o) =>
      `<path d="M-60 ${-H * 0.05 - o}C${W * 0.9} ${-H * 0.1 - o} ${W * 0.1} ${-H * 0.55 - o} ${W + 60} ${-H * 0.78 - o}V${-H * 0.78 - o + 18}` +
      `C${W * 0.3} ${-H * 0.5 - o} ${W * 1.1} ${-H * 0.06 - o} -60 ${10 - o}Z" fill="${fill}"/>`;
    return band(a, 0) + band(b, 24) + band(good, 40) + `<path d="${circle(W * 0.5, -H * 0.62, 34)}" fill="${wash}"/>`;
  },
  rings({ W, H, a, b, wash, side }) {
    return (
      [
        [64, wash],
        [50, a],
        [38, b],
        [27, side],
      ]
        .map(([r, f]) => `<path d="${circle(W * 0.5, -H * 0.6, r)}" fill="${f}"/>`)
        .join('') + `<path d="M-60 ${-H * 0.22}H${W + 60}V${-H * 0.19}H-60ZM-60 ${-H * 0.16}H${W + 60}V${-H * 0.1}H-60Z" fill="${a}"/>`
    );
  },
  hills({ W, H, a, b, wash }) {
    return (
      `<path d="${circle(W * 0.66, -H * 0.74, 30)}" fill="${b}"/>` +
      `<path d="M-60 ${-H * 0.4}Q${W * 0.3} ${-H * 0.62} ${W * 0.8} ${-H * 0.4}T${W + 80} ${-H * 0.4}V40H-60Z" fill="${wash}"/>` +
      `<path d="M-60 ${-H * 0.24}Q${W * 0.6} ${-H * 0.5} ${W + 60} ${-H * 0.2}V40H-60Z" fill="${a}"/>`
    );
  },
  diamonds({ W, H, a, b, wash }) {
    let s = '';
    for (let i = -1; i < 11; i++)
      for (let j = -1; j < 4; j++) s += `<path d="M${j * 40} ${-i * 30 - 30}l20 15l-20 15l-20 -15Z" fill="${(i + j + 3) % 3 ? wash : a}"/>`;
    return s + `<path d="${circle(W * 0.5, -H * 0.58, 44)}" fill="${b}"/>`;
  },
  scallops({ W, H, a, b, wash, side }) {
    let s = '';
    for (let i = 0; i < 10; i++) {
      const y = -i * 20 - 6,
        row = [-2, -1, 0, 1, 2, 3, 4].map((j) => circle(j * 32 + (i % 2 ? 16 : 0), y, 20)).join('');
      s = `<path d="${row}" fill="${[a, wash, side, b][i % 4]}"/>` + s;
    }
    return s + `<path d="${circle(W * 0.5, -H * 0.68, 40)}" fill="${side}"/>`;
  },
  slices({ W, H, a, b, wash }) {
    return (
      `<path d="M-60 ${-H * 0.9}L${W + 60} ${-H * 0.62}V${-H * 0.44}L-60 ${-H * 0.72}Z" fill="${wash}"/>` +
      `<path d="M-60 ${-H * 0.5}L${W + 60} ${-H * 0.22}V40H-60Z" fill="${a}"/><path d="${circle(W * 0.5, -H * 0.6, 36)}" fill="${b}"/>` +
      `<path d="M-60 ${-H * 0.24}L${W + 60} ${H * 0.04}V40H-60Z" fill="${b}"/>`
    );
  },
};
const KINDS = Object.keys(MOTIFS);

/** The hero goes large in the middle, the rest where a sign painter would tuck them. */
const spots = (W, H) => [
  [W * 0.5, -H * 0.6, 74],
  [W * 0.5, -H * 0.27, 50],
  [W * 0.52, -H * 0.86, 40],
  [W * 0.3, -H * 0.1, 30],
  [W * 0.78, -H * 0.11, 28],
  [W * 0.2, -H * 0.42, 24],
];

export function sideArt({ pal, coat, depth: W, height: H, r, cast }) {
  const motif = MOTIFS[KINDS[Math.floor(r() * KINDS.length)]]({
    W,
    H,
    side: coat.side,
    a: mix(coat.side, coat.front, 0.85),
    b: coat.trim,
    good: pal.good,
    wash: mix(coat.side, pal.paper, 0.16),
  });
  const at = spots(W, H),
    figures = cast
      .slice(0, at.length)
      .map((name, i) => {
        const [x, y, size] = at[i];
        return `<g class="cast cast-${i}" transform="translate(${x} ${y}) scale(${size / 100})"><g>${figure(name, pal)}</g></g>`;
      })
      .join('');
  return `<rect x="-60" y="${-H - 60}" width="${W + 160}" height="${H + 100}" fill="${coat.side}"/><g class="motif">${motif}</g>${figures}`;
}
