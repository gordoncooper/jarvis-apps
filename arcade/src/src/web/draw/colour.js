// Colour. A game brings nine colours; coat() decides which of them its cabinet wears.
const channels = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
const hex = (a) =>
  '#' +
  a
    .map((v) =>
      Math.max(0, Math.min(255, Math.round(v)))
        .toString(16)
        .padStart(2, '0'),
    )
    .join('');
const linear = (v) => ((v /= 255) <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);

export const mix = (a, b, t) => {
  const x = channels(a),
    y = channels(b);
  return hex(x.map((v, i) => v + (y[i] - v) * t));
};
export const light = (h) => {
  const [r, g, b] = channels(h).map(linear);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
export const contrast = (a, b) => {
  const x = light(a),
    y = light(b);
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
};

/** Oklab: distances in it match what eyes say. */
const lab = (h) => {
  const [r, g, b] = channels(h).map(linear);
  const l = Math.cbrt(0.4122 * r + 0.5363 * g + 0.0515 * b),
    m = Math.cbrt(0.2119 * r + 0.6807 * g + 0.1074 * b);
  const s = Math.cbrt(0.0883 * r + 0.2817 * g + 0.63 * b);
  return [0.2105 * l + 0.7936 * m - 0.0041 * s, 1.978 * l - 2.4286 * m + 0.4506 * s, 0.0259 * l + 0.7828 * m - 0.8087 * s];
};
export const apart = (a, b) => {
  const x = lab(a),
    y = lab(b);
  return Math.hypot(...x.map((v, i) => (v - y[i]) * (i ? 1.6 : 1)));
};
const vivid = (h) => {
  const [, a, b] = lab(h);
  return Math.hypot(a, b);
};
const best = (list, f) => list.reduce((m, v) => (f(v) > f(m) ? v : m));

const PLAIN = {
  sky: '#4b3f8f',
  deep: '#241a4f',
  ground: '#6d4c9f',
  hero: '#ffd166',
  foe: '#ff5d6c',
  gold: '#ffe9a8',
  good: '#5ce0b0',
  paper: '#fff6e3',
  ink: '#150f2e',
};
/** Colours end up in markup, so only plain hex gets through; anything else takes the standby's place. */
export const tidy = (colors) =>
  Object.fromEntries(
    Object.entries(PLAIN).map(([k, or]) => {
      const v = String(colors?.[k] ?? '');
      if (/^#[0-9a-f]{3}$/i.test(v)) return [k, '#' + [...v.slice(1)].map((c) => c + c).join('')];
      return [k, /^#[0-9a-f]{6}/i.test(v) ? v.slice(0, 7) : or];
    }),
  );

const WALL = '#F3B93A';
/** Front, side, trim, sign board and its letters. `r` lets two games with the same palette differ. */
export function coat(pal, r = () => 0) {
  const lean = { hero: 0.05, foe: 0.01, ground: 0.06, sky: 0.06, good: -0.02, deep: 0.05 };
  const worth = (k) => {
    const L = lab(pal[k])[0];
    return vivid(pal[k]) * 1.5 + Math.min(apart(pal[k], WALL), 0.42) * 1.4 + lean[k] - (L < 0.5 ? 0.5 - L : 0) * 1.3 - (L > 0.86 ? 0.3 : 0);
  };
  const ranked = Object.keys(lean).sort((a, b) => worth(b) - worth(a)),
    good = ranked.filter((k) => worth(ranked[0]) - worth(k) < 0.13);
  const front = pal[good[Math.floor(r() * good.length)]];
  const side = best([pal.sky, pal.deep, pal.ground], (c) => Math.min(apart(c, front), 0.3) + (c === pal.sky ? 0.12 : 0));
  const trim = best([pal.gold, pal.hero, pal.paper], (c) => Math.min(apart(c, front), 0.35) + (c === pal.gold ? 0.05 : 0));
  const board = best([pal.paper, pal.ink, pal.gold, pal.deep], (c) => Math.min(apart(c, front), 0.4) + (c === pal.paper ? 0.06 : 0));
  const letters = best([pal.foe, pal.hero, pal.ink, pal.paper, pal.deep], (c) => (contrast(c, board) >= 4.5 ? 0.5 : 0) + vivid(c));
  return { front, side, trim, board, letters };
}

/** Small seeded chance, so a game always gets the same cabinet. */
export const dice = (seed) => {
  let h = 2166136261;
  for (const ch of String(seed)) h = Math.imul(h ^ ch.codePointAt(0), 16777619);
  return () => {
    h += 0x6d2b79f5;
    let t = Math.imul(h ^ (h >>> 15), 1 | h);
    t ^= t + Math.imul(t ^ (t >>> 7), 61 | t);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
};

// Timber, the same everywhere.
export const PLY = { face: '#E6BC7E', light: '#F1D3A0', dark: '#B97F45', edge: '#8E5B2C' };
