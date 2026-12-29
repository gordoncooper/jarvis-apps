/** A cover for each app: its own icon on a plate, or else a print cut from its name, the same one every time. */

import { h, s } from './dom.js';

const INK = '#13212b', PAPER = '#fbfaf5', RED = '#e2452a', YELLOW = '#f3b61b', GREEN = '#12594b', BLUE = '#2246a6', PINK = '#f29aa8', PLUM = '#56284f', SKY = '#86cbdd', ORANGE = '#ef7d25', MOSS = '#55742c';
// ground, first ink, second ink, lettering
const PRINTS = [
  [RED, YELLOW, INK, PAPER], [YELLOW, BLUE, RED, INK], [GREEN, PINK, YELLOW, PAPER], [BLUE, SKY, ORANGE, PAPER], [PINK, PLUM, RED, INK],
  [PLUM, ORANGE, PINK, PAPER], [PAPER, RED, BLUE, INK], [MOSS, YELLOW, PAPER, PAPER], [INK, SKY, RED, PAPER], [ORANGE, INK, PAPER, INK],
];

/** A run of numbers in [0, 1) that a name always starts the same way (FNV-1a into mulberry32). */
export function dice(name) {
  let seed = 0x811c9dc5;
  for (const char of name) seed = Math.imul(seed ^ char.codePointAt(0), 0x01000193);
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let mixed = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    mixed = (mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed)) ^ mixed;
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 4294967296;
  };
}

const grid = (cells, draw) => Array.from({ length: cells * cells }, (_, index) => draw(index % cells, Math.floor(index / cells), index));
const turned = (x, y, size, turns, shape) => {
  shape.setAttribute('transform', `translate(${x} ${y}) rotate(${turns * 90} ${size / 2} ${size / 2})`);
  return shape;
};

// Each fills a square of 200 with two inks.
const CUTS = {
  tiles: (roll, a, b) => grid(4, (x, y) => turned(x * 50, y * 50, 50, Math.floor(roll() * 4), s('path', { d: 'M0 0H50A50 50 0 0 1 0 50Z', fill: roll() < 0.62 ? a : b }))),
  rings: (roll, a, b) => {
    const [x, y] = [roll() < 0.5 ? 0 : 200, roll() < 0.5 ? 40 : 200];
    return [235, 200, 165, 130, 95, 60, 28].map((r, index) => s('circle', { cx: x, cy: y, r, fill: 'none', 'stroke-width': 17, stroke: index % 3 === 1 ? b : a }));
  },
  sun: (roll, a, b) => {
    const count = 9 + Math.floor(roll() * 4) * 2;
    const at = (angle, r) => `${100 + r * Math.cos(angle)} ${200 + r * Math.sin(angle)}`;
    return [...Array.from({ length: count }, (_, index) => (index % 2 ? null : s('path', { d: `M100 200L${at(-Math.PI + (index * Math.PI) / count, 260)}L${at(-Math.PI + ((index + 1) * Math.PI) / count, 260)}Z`, fill: a }))).filter(Boolean),
      s('circle', { cx: 100, cy: 200, r: 62, fill: b })];
  },
  scales: (roll, a, b) => Array.from({ length: 6 }, (_, row) => Array.from({ length: 6 }, (_, column) => {
    const cx = column * 50 - (row % 2 ? 25 : 0), cy = 10 + row * 38, lit = roll() < 0.24;
    return s('g', {}, s('circle', { cx, cy, r: 25, fill: lit ? b : a }), s('circle', { cx, cy, r: 11, fill: lit ? a : b }));
  })).flat(),
  pipes: (roll, a, b) => Array.from({ length: 5 }, (_, index) => {
    const tall = 50 + Math.floor(roll() * 7) * 20;
    return s('path', { d: `M${index * 40 + 3} 200V${200 - tall + 17}a17 17 0 0 1 34 0V200Z`, fill: roll() < 0.3 ? b : a });
  }),
  moons: (roll, a, b) => grid(3, (x, y) => {
    const [cx, cy] = [36 + x * 64, 36 + y * 64];
    return s('g', { transform: `rotate(${Math.floor(roll() * 8) * 45} ${cx} ${cy})` }, s('circle', { cx, cy, r: 26, fill: a }), s('path', { d: `M${cx} ${cy - 26}a26 26 0 0 1 0 52Z`, fill: b }));
  }),
  flags: (roll, a, b) => grid(4, (x, y) => turned(x * 50, y * 50, 50, Math.floor(roll() * 4), s('path', { d: 'M0 0H50V50Z', fill: (x + y) % 3 === 0 ? b : a }))),
  hills: (roll, a, b) => [s('circle', { cx: 55 + roll() * 90, cy: 62, r: 34, fill: b }), ...[0, 1, 2, 3].map((layer) => {
    const y = 88 + layer * 30, lift = 18 + roll() * 26, side = roll() < 0.5 ? 1 : -1;
    return s('path', { d: `M0 ${y}C60 ${y - lift * side} 130 ${y + lift * side} 200 ${y}V200H0Z`, fill: layer % 2 ? b : a });
  })],
};

/** About how wide Besley sets a word, in ems. */
const widthOf = (word) => [...word].reduce((sum, letter) => sum + (/[mwMW]/.test(letter) ? 1 : /[A-Z]/.test(letter) ? 0.84 : /[fijlrt.\-']/.test(letter) ? 0.46 : 0.67), 0.1);

/** The cover as an element; its lettering is part of the picture, so the page names the app beside it too. */
export function cover({ name, title, icon }, { copies = 1 } = {}) {
  // This start gives the apps this repository began with covers unlike their neighbours'.
  const roll = dice(`6671 ${name}`);
  const [ground, a, b, letters] = PRINTS[Math.floor(roll() * PRINTS.length)];
  const cut = Object.values(CUTS)[Math.floor(roll() * Object.keys(CUTS).length)];
  // Nothing uses this one any more, but without it every print would change.
  roll();
  const art = s('svg', { viewBox: '0 0 200 200', class: 'cover-art' });
  if (icon) {
    art.append(s('circle', { cx: 100, cy: 100, r: 80, fill: a }), s('circle', { cx: 100, cy: 100, r: 66, fill: PAPER }));
  } else {
    art.append(...cut(roll, a, b));
  }
  const longest = Math.max(...title.split(/\s+/).map(widthOf));
  const element = h('div', { class: `cover${copies > 1 ? ' cover-many' : ''}${copies > 2 ? ' cover-more' : ''}`, 'aria-hidden': 'true' },
    h('div', { class: 'cover-front' },
      h('div', { class: 'cover-title' }, title),
      h('div', { class: 'cover-pane' }, art, icon ? h('img', { class: 'cover-icon', src: iconAddress(icon), alt: '' }) : null)));
  element.style.setProperty('--ground', ground);
  element.style.setProperty('--letters', letters);
  // The longest word spans the cover, within reason.
  element.style.setProperty('--size', `${Math.min(17.5, Math.max(8, 82 / longest))}cqw`);
  return element;
}

const addresses = new Map();

/** An icon as an image of its own, where a picture from someone's repository can neither run code nor load anything. */
function iconAddress(icon) {
  if (!addresses.has(icon)) addresses.set(icon, URL.createObjectURL(new Blob([icon], { type: 'image/svg+xml' })));
  return addresses.get(icon);
}
