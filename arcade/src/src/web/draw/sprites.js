// The cast. One list of drawings, served from the kit, paints the games and the cabinets alike.
import { sprites, alias, near } from '/sprites.js';
import { esc } from '../dom.js';

const names = Object.keys(sprites),
  found = new Map();
export const has = (name) => names.includes(name);

/** The drawing for a name, found the way the kit finds it; null when there is none. */
export function drawing(name) {
  if (!found.has(name)) {
    const w = String(name)
      .toLowerCase()
      .replace(/[^a-z0-9]/g, '');
    found.set(name, has(w) ? w : has(alias[w]) ? alias[w] : near(name, names));
  }
  return found.get(name);
}

export const circle = (x, y, r) => `M${x - r} ${y}a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0 ${-2 * r} 0Z`;

// Someone we have no drawing for is a toy block with their first letter on it.
const BLOCK = [
  ['gold', 'M10 10H90V90H10Z'],
  ['hero', 'M18 18H82V82H18Z'],
];
const letter = (name, ink) =>
  `<text x="50" y="69" font-family="Chicle" font-size="58" text-anchor="middle" fill="${ink}">` +
  `${esc([...String(name)][0] ?? '?').toUpperCase()}</text>`;

/** SVG markup, drawn from -50 to 50 so it can be placed by its middle. cutout: a painted plywood figure. */
export function figure(name, pal, { cutout = false } = {}) {
  const known = drawing(name),
    shapes = known ? sprites[known] : BLOCK,
    colour = (k) => pal[k] ?? pal.hero;
  const body =
    shapes
      .map(([k, d, w]) =>
        w
          ? `<path d="${d}" fill="none" stroke="${colour(k)}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round"/>`
          : `<path d="${d}" fill="${colour(k)}"/>`,
      )
      .join('') + (known ? '' : letter(name, pal.ink));
  let ply = '';
  if (cutout) {
    const d = shapes
      .filter((s) => !s[2])
      .map((s) => s[1])
      .join('');
    ply =
      `<g stroke-linejoin="round" stroke-width="11"><path d="${d}" transform="translate(4 -1.6)" fill="#A9713B" stroke="#A9713B"/>` +
      `<path d="${d}" fill="#F0D09B" stroke="#F0D09B"/></g>`;
  }
  return `<g transform="translate(-50 -50)">${ply}${body}</g>`;
}

const paths = new Map();
/** The same drawing on a canvas, centred on x, y. */
export function paint(ctx, name, pal, x, y, size, { rot = 0, sx = 1, sy = 1 } = {}) {
  const known = drawing(name) ?? '';
  if (!paths.has(known))
    paths.set(
      known,
      (sprites[known] ?? BLOCK).map(([k, d, w]) => [k, new Path2D(d), w]),
    );
  const s = size / 100;
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(rot);
  ctx.scale(s * sx, s * sy);
  ctx.translate(-50, -50);
  ctx.lineCap = ctx.lineJoin = 'round';
  for (const [k, p, w] of paths.get(known)) {
    if (w) {
      ctx.lineWidth = w;
      ctx.strokeStyle = pal[k] ?? pal.hero;
      ctx.stroke(p);
    } else {
      ctx.fillStyle = pal[k] ?? pal.hero;
      ctx.fill(p);
    }
  }
  ctx.restore();
}
