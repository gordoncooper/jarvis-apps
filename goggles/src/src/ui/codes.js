// ui/codes.js: a machine's code, and how large it has to be.
import qrcode from '../vendor/qrcode-generator/qrcode.mjs';

export const codeText = (node, host = location.host) => `https://${host}/#node=${node}`;

const made = new Map();
/**
 * A machine's code, with the strongest error correction that takes no more squares than the weakest: it bears a cable or a
 * glare across it, and two machines' codes differ in more squares.
 */
export function codeOf(text) {
  if (!made.has(text)) { if (made.size > 200) made.clear(); made.set(text, strongest(text)); }
  return made.get(text);
}

function strongest(text) {
  const least = make(text, 'L');
  for (const level of text.length < 1000 ? ['H', 'Q', 'M'] : []) { const c = make(text, level); if (c.n === least.n) return c; }
  return least;
}

function make(text, level) {
  const q = qrcode(0, level);
  q.addData(text);
  q.make();
  const n = q.getModuleCount();
  return { n, dark: Uint8Array.from({ length: n * n }, (_, i) => +q.isDark(Math.floor(i / n), i % n)) };
}

/**
 * How large one square of a code must be, in mm. A phone's picture is 1920 pixels long and sees 1.45 m of what is 1 m
 * away (a 24 mm lens, the widest a main camera has). Turned 45° away, a code's squares shrink to 0.7 of their width, and
 * the reader needs 1.9 pixels of that (measured: test/reach.mjs).
 */
export const REACH = 2, ANGLE = 45, SEEN = 1.45, NEED = 1.9;
export const squareFor = (reach = REACH) => (((SEEN * 1000) / 1920) * reach * NEED) / Math.cos((ANGLE * Math.PI) / 180);
