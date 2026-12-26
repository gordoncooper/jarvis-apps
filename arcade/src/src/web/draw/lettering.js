// Sign lettering. Sets a title into a box as a sign painter would: big words fill the width, little
// ones ("on the") shrink to catchwords, every letter is placed by hand. Any language, any length.
import { esc } from '../dom.js';

const ctx = document.createElement('canvas').getContext('2d');
const SMALL = /^(a|an|the|on|of|to|in|at|and|with|for|by|from|&)$/i;
// Letters in these scripts join or run right to left, so their words are set whole.
const WHOLE = /[\p{Script=Arabic}\p{Script=Hebrew}\p{Script=Devanagari}\p{Script=Bengali}\p{Script=Thai}\p{Script=Tamil}]/u;
const RTL = /[\p{Script=Arabic}\p{Script=Hebrew}]/u;
const STANDBY = '"Arial Black","Noto Sans",sans-serif';
const cutter = typeof Intl.Segmenter === 'function' ? new Intl.Segmenter(undefined, { granularity: 'grapheme' }) : null;
const letters = (word) => (WHOLE.test(word) ? [word] : cutter ? [...cutter.segment(word)].map((s) => s.segment) : [...word]);

const sizes = new Map();
/** Width, height above and below the line, for a font one unit tall. */
function measure(text, font) {
  const key = `${font}|${text}`;
  if (!sizes.has(key)) {
    ctx.font = `100px ${font},${STANDBY}`;
    const m = ctx.measureText(text);
    sizes.set(key, { w: m.width / 100, up: m.actualBoundingBoxAscent / 100, down: m.actualBoundingBoxDescent / 100 });
    if (sizes.size > 4000) sizes.clear();
  }
  return sizes.get(key) ?? { w: 0.5, up: 0.7, down: 0.1 };
}

function groups(title) {
  const words = title
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .flatMap((w) => {
      // a very long word is broken once, with a hyphen
      const l = letters(w);
      if (l.length < 15) return [w];
      const half = Math.ceil(l.length / 2);
      return [l.slice(0, half).join('') + '-', l.slice(half).join('')];
    });
  const out = [];
  for (const w of words) {
    const small = SMALL.test(w),
      last = out.at(-1);
    if (small && last?.small) last.t += ' ' + w;
    else out.push({ t: w, small });
  }
  if (out.every((g) => g.small))
    out.forEach((g) => {
      g.small = false;
    });
  return out;
}

/** Every way to break n groups into up to four lines. */
function* breaks(list) {
  for (let mask = 0; mask < 1 << (list.length - 1); mask++) {
    const lines = [[list[0]]];
    for (let i = 1; i < list.length; i++)
      if ((mask >> (i - 1)) & 1) lines.push([list[i]]);
      else lines.at(-1).push(list[i]);
    if (lines.length <= 4) yield lines;
  }
}

function layout(title, w, h, font) {
  const all = groups(title),
    words =
      all.length > 7
        ? [
            ...all.slice(0, 6),
            {
              t: all
                .slice(6)
                .map((g) => g.t)
                .join(' '),
              small: false,
            },
          ]
        : all;
  let win = null;
  if (!words.length) return null;
  for (const lines of breaks(words)) {
    let rows = lines.map((l) => {
      const solo = l.every((g) => g.small),
        m = measure(l.map((g) => g.t).join(' '), font);
      const wide = l.reduce((s, g) => s + measure(g.t, font).w * (g.small && !solo ? 0.56 : 1), 0) + (l.length - 1) * 0.2;
      return { l, solo, wide, up: m.up, down: m.down, size: solo ? 0 : w / wide };
    });
    const loud = rows.filter((r) => !r.solo);
    if (!loud.length) continue;
    const cap = Math.min(...loud.map((r) => r.size)) * 1.55; // one line may shout, but not drown the others
    rows.forEach((r) => {
      r.size = r.solo ? Math.min((w * 0.6) / r.wide, cap * 0.36) : Math.min(r.size, cap);
    });
    const gap = 0.1,
      tall = rows.reduce((t, r) => t + (r.up + r.down * 0.75 + gap) * r.size, 0);
    if (tall > h) rows = rows.map((r) => ({ ...r, size: (r.size * h) / tall }));
    const score = Math.min(...rows.filter((r) => !r.solo).map((r) => r.size)) * (1 - 0.04 * lines.length);
    if (!win || score > win.score) win = { rows, score, tall: Math.min(tall, h), gap };
  }
  return win;
}
/** How big the smallest loud word gets: signs use it to ask for a taller board. */
export const letterSize = (title, w, h, font) => layout(title, w, h, font)?.score ?? 0;

// How a hand strays from the line: [drop, turn, scale] for a letter at u (-1..1), the i-th of n.
const HANDS = {
  arc: (u, i, n, size, h) => [u * u * h * 0.09, u * 7, 1],
  bounce: (u, i, n, size) => [(i % 2 ? 1 : -1) * size * 0.045, (i % 2 ? 1 : -1) * 3, 1],
  swell: (u, i, n, size) => {
    const v = n > 1 ? Math.abs((i / (n - 1)) * 2 - 1) : 1;
    return [v * size * 0.05, 0, 0.9 + v * 0.2];
  },
  slant: (u, i, n, size, h) => [-u * h * 0.06, -3, 1],
};

/** SVG markup centred on 0,0. */
export function lettering(title, w, h, { font = 'Chicle', fill = '#fff', shade = null, hand = 'arc' } = {}) {
  const set = layout(title, w, h, font);
  if (!set) return '';
  const top = [],
    under = [];
  let y = -set.tall / 2;
  for (const row of set.rows) {
    y += row.up * row.size;
    let x = (-row.wide * row.size) / 2;
    for (const g of RTL.test(title) ? [...row.l].reverse() : row.l) {
      const small = g.small && !row.solo,
        size = row.size * (small ? 0.56 : 1),
        all = letters(g.t);
      let past = '',
        last = 0;
      all.forEach((ch, i) => {
        past += ch;
        const to = measure(past, font).w,
          cx = x + ((last + to) / 2) * size;
        last = to;
        const [drop, turn, k] = g.small ? [0, 0, 1] : HANDS[hand](cx / (w / 2), i, all.length, size, h);
        const at = (dx, dy) =>
          `<text transform="translate(${(cx + dx).toFixed(2)} ${(y + drop + dy).toFixed(2)}) rotate(${turn.toFixed(1)})" ` +
          `font-size="${(size * k).toFixed(2)}">${esc(ch)}</text>`;
        top.push(at(0, 0));
        if (shade) under.push(at(size * 0.05, size * 0.06));
      });
      x += last * size + 0.2 * row.size;
    }
    y += (row.down * 0.75 + set.gap) * row.size;
  }
  const family = `font-family="${font},${STANDBY.replaceAll('"', "'")}" text-anchor="middle"`;
  const shadow = shade
    ? `<g ${family} fill="${shade}" stroke="${shade}" stroke-width="${(set.score * 0.07).toFixed(2)}" stroke-linejoin="round">${under.join('')}</g>`
    : '';
  return `<g class="k-letters">${shadow}<g ${family} fill="${fill}">${top.join('')}</g></g>`;
}
