// The cabinet maker. Every game becomes a plywood cabinet, drawn in cabinet projection (the furniture
// maker's drawing: the front stays true, the depth goes off up and to the right at half size). The
// front being true is what lets a live picture sit in the glass.
import { cut, pickBody } from './bodies.js';
import { boardPath, ROOM } from './boards.js';
import { coat as pickCoat, contrast, dice, mix, PLY, tidy } from './colour.js';
import { controls } from './controls.js';
import { lettering, letterSize } from './lettering.js';
import { sideArt } from './sideart.js';
import { circle, figure } from './sprites.js';
import { esc } from '../dom.js';
import { number } from '../words.js';

const DX = 0.5,
  DY = 0.22; // how far a step back into the room moves things right, and up
const P = (x, y, z) => [x + z * DX, -(y + z * DY)];
const pt = ([x, y]) => `${x.toFixed(1)} ${y.toFixed(1)}`;
const poly = (points) => `M${points.map(pt).join('L')}Z`;
const shape = (points, fill) => `<path d="${poly(points)}" fill="${fill}"/>`;

export const POTS = ['#C2331F', '#1F4FA3', '#2E7D4F', '#E08A00', '#26203A']; // the five colours of a kick plate
/** A kick plate's strokes, given in 0..1000 both ways, as paths on a board w by h. */
export const strokes = (plate, w, h) =>
  (Array.isArray(plate) ? plate : [])
    .map((s) => {
      const p = (s?.p ?? []).map(Number).filter(Number.isFinite);
      if (p.length < 2) return '';
      let d = '';
      for (let i = 0; i + 1 < p.length; i += 2)
        d += `${i ? 'L' : 'M'}${((p[i] * w) / 1000).toFixed(1)} ${((p[i + 1] * h) / 1000).toFixed(1)}`;
      return `<path d="${d}${p.length === 2 ? 'l.1 0' : ''}" stroke="${POTS[s.c] ?? POTS[4]}"/>`;
    })
    .join('');

/** Profile strips that face us, neighbours of one role joined up. A strip that faces the floor is left out. */
function bandsOf(points) {
  const bands = [];
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1],
      b = points[i];
    if (b.role === 'under' || b.y + b.z * DY <= a.y + a.z * DY + 0.05) continue;
    const last = bands.at(-1);
    if (last?.role === b.role && last.end === i - 1) {
      last.points.push(b);
      last.end = i;
    } else bands.push({ role: b.role, points: [a, b], end: i });
  }
  return bands;
}

/**
 * spec: { seed, shape, title, view, controls, colors, cast, plate, by, top }. `shape` is the seed the
 *   carpentry comes from: a changed game has its parent's. `top` undefined leaves the score plate off.
 * level: 'full', 'small' (for a roomful) or 'toy' (the silhouette, painted).
 * Returns { back, front } (svg either side of the live glass), `box` (the drawing's view box) and `glass`.
 */
export function cabinet(spec, { level = 'full', bench = false, patches = 0, wet = false, parent = null } = {}) {
  const pal = tidy(spec.colors),
    r = dice(`${spec.seed} art`),
    toy = level === 'toy',
    full = level === 'full';
  const coat = pickCoat(pal, dice(`${spec.seed} paint`)),
    body = cut(pickBody(spec.view, spec.controls, spec.shape ?? spec.seed), spec.view);
  const { points, depth: D, height: H, width: w } = body,
    id = `c${++made}`,
    base = body.legs ?? body.feet ?? points[0].y;
  const bands = bandsOf(points),
    band = (role) => bands.find((b) => b.role === role);
  const bandPath = (b) => poly([...b.points.map((q) => P(0, q.y, q.z)), ...[...b.points].reverse().map((q) => P(w, q.y, q.z))]);
  const flat = `M${[...points.map((q) => [q.z, q.y]), ...body.back].map(([z, y]) => `${z.toFixed(1)} ${(-y).toFixed(1)}`).join('L')}Z`;
  const sideways = `matrix(${DX} ${-DY} 0 1 ${w} 0)`; // lays a flat side drawing back into the room
  const clip = (inner, cls) => `<g class="${cls}" clip-path="url(#${id}s)"><g transform="${sideways}">${inner}</g></g>`;
  const wholeSide = (fill) => `<rect x="-60" y="${-H - 60}" width="${D + 160}" height="${H + 100}" fill="${fill}"/>`;

  /* ---------- paint, and the bare timber under it ---------- */
  const paint = {
    kick: mix(coat.side, pal.ink, 0.45),
    belly: coat.front,
    ledge: mix(coat.trim, '#ffffff', 0.2),
    lip: coat.trim,
    panel: mix(coat.trim, pal.ink, 0.1),
    screen: mix(pal.ink, coat.side, 0.12),
    head: coat.front,
    dome: mix(coat.front, '#ffffff', 0.06),
    top: mix(coat.front, '#ffffff', 0.22),
  };
  const bare = { kick: PLY.dark, belly: PLY.face, screen: '#6B4A2C', head: PLY.face, dome: PLY.face };
  const stripes = (b) => {
    // an awning, or the scallops along its edge
    const a = b.points[0],
      z = b.points.at(-1),
      n = 7,
      step = (w + 8) / n;
    return [...Array(n)]
      .map((_, i) => {
        const x = -4 + i * step,
          fill = i % 2 ? pal.paper : coat.front;
        if (b.role === 'awning') return shape([P(x, a.y, a.z), P(x + step, a.y, a.z), P(x + step, z.y, z.z), P(x, z.y, z.z)], fill);
        const [X, Y] = P(x, z.y, z.z);
        return `<path d="M${X} ${Y - 0.4}h${step}v5a${step / 2} ${step / 2} 0 0 1 ${-step} 0Z" fill="${mix(fill, pal.ink, 0.14)}"/>`;
      })
      .join('');
  };
  const striped = (b) => b.role === 'awning' || b.role === 'valance';
  const sweep = () => {
    // one bold shape across the belly
    const b = band('belly');
    if (!b || toy) return '';
    const lo = P(0, b.points[0].y, b.points[0].z),
      hi = P(0, b.points.at(-1).y, b.points.at(-1).z),
      h = lo[1] - hi[1];
    const d = [
      `M${lo[0] - 5} ${lo[1]}V${lo[1] - h * 0.45}Q${w * 0.5} ${lo[1] - h * 1.2} ${w + 20} ${lo[1] - h * 0.35}V${lo[1] + 4}Z`,
      [...Array(9)].map((_, i) => circle((i * w) / 7, lo[1] + 1, w / 12)).join(''),
      `M${lo[0] - 5} ${lo[1] + 2}L${w * 0.34} ${hi[1] - 6}H${w * 0.66}L${w + 12} ${lo[1] + 2}Z`,
      `M${lo[0] - 5} ${lo[1]}V${lo[1] - h * 0.3}H${w + 20}V${lo[1] - h * 0.16}H${lo[0] - 5}`,
    ][Math.floor(r() * 4)];
    return `<clipPath id="${id}b"><path d="${bandPath(b)}"/></clipPath><path clip-path="url(#${id}b)" fill="${mix(
      coat.front,
      coat.side,
      0.5,
    )}" d="${d}"/>`;
  };
  const timber = (b) =>
    bench ? `<g class="raw raw-${striped(b) ? 'head' : b.role}"><path d="${bandPath(b)}" fill="${bare[b.role] ?? PLY.light}"/></g>` : '';
  const strip = (b) =>
    `${timber(b)}<g class="paint paint-${striped(b) ? 'head' : b.role}">` +
    `${striped(b) ? stripes(b) : `<path d="${bandPath(b)}" fill="${paint[b.role]}"/>${b.role === 'belly' ? sweep() : ''}`}</g>`;

  /* ---------- edges: painted plywood shows its layers ---------- */
  const line = (x) => `M${points.map((q) => pt(P(x, q.y, q.z))).join('L')}`;
  const edge = (x) =>
    `<path d="${line(x)}" fill="none" stroke="${PLY.dark}" stroke-width="4.2" stroke-linejoin="round" stroke-linecap="round"/>` +
    `<path d="${line(x)}" fill="none" stroke="${PLY.light}" stroke-width="2.6" stroke-linejoin="round" stroke-linecap="round"/>`;

  /* ---------- what it stands on ---------- */
  let under = '',
    over = '';
  if (body.legs) {
    const leg = (x, z, lean, fill) => {
      const [X, Y] = P(x, base, z),
        foot = Y + base;
      return (
        `<path d="M${X - 5} ${Y - 1}H${X + 5}L${X + lean + 2.2} ${foot}H${X + lean - 2.2}Z" fill="${fill}"/>` +
        `<path d="M${X + lean - 2.8} ${foot - 5}h5.4l-.6 5h-4.4Z" fill="${coat.trim}"/>`
      );
    };
    under = leg(12, D - 14, -5, PLY.edge) + leg(w - 10, D - 14, 7, PLY.edge);
    over = leg(12, 8, -8, PLY.dark) + leg(w - 12, 8, 8, PLY.dark);
  }
  if (body.feet) {
    const foot = (x, z) => {
      const [X, Y] = P(x, 0, z);
      return `<rect x="${X - 6}" y="${Y - base - 1}" width="12" height="${base + 1}" rx="2" fill="${pal.ink}"/>`;
    };
    under = foot(14, D - 10) + foot(w - 4, D - 10) + foot(12, 16) + foot(w - 12, 16);
  }
  if (body.fins) {
    const fin = (x, way) =>
      shape([P(x, 74, D * 0.4), P(x + way * 27, 0, D * 0.4), P(x + way * 14, 0, D * 0.4), P(x, 16, D * 0.4)], coat.trim);
    under += fin(3, -1);
    over += fin(w - 2, 1);
  }
  if (body.plinth) {
    const y = body.plinth,
      box = [-44, 118];
    under =
      shape([P(-6, 0, box[0]), P(w + 6, 0, box[0]), P(w + 6, y, box[0]), P(-6, y, box[0])], coat.side) +
      shape([P(-6, y, box[0]), P(w + 6, y, box[0]), P(w + 6, y, box[1]), P(-6, y, box[1])], mix(coat.side, '#ffffff', 0.24)) +
      shape([P(w + 6, 0, box[0]), P(w + 6, y, box[0]), P(w + 6, y, box[1]), P(w + 6, 0, box[1])], mix(coat.side, pal.ink, 0.4));
    const wheel = (z) =>
      `<g transform="translate(${pt(P(w + 0.5, 0, z))}) matrix(${DX} ${-DY} 0 1 0 ${-y - 13})">` +
      `<circle r="15" fill="${pal.ink}"/><circle r="7" fill="${coat.trim}"/><circle r="2.4" fill="${pal.ink}"/></g>`;
    over += wheel(6) + wheel(82);
    for (const x of [8, w - 25])
      under += `<rect x="${P(x, 0, -24)[0]}" y="${P(0, y, -24)[1] - 14}" width="17" height="14" rx="5" fill="${pal.ink}"/>`;
  }
  const shadow =
    `<path class="shade" d="${poly([P(0, 0, points[0].z), P(w, 0, points[0].z), P(w + 58, 0, D * 0.8), P(w + 34, 0, D), P(0, 0, D)])}"` +
    ' fill="#1B1430" opacity=".22"/>';

  /* ---------- the glass ---------- */
  const [s0, s1] = band('screen').points,
    tilt = (t) => [s0.y + (s1.y - s0.y) * t, s0.z + (s1.z - s0.z) * t],
    rim = 0.055;
  const A = P(9, ...tilt(rim)),
    Z = P(9, ...tilt(1 - rim)),
    gw = body.glassW,
    corners = [A, [A[0] + gw, A[1]], [Z[0] + gw, Z[1]], Z];
  const glass = { x: A[0], y: Z[1], w: gw, h: A[1] - Z[1], skew: (-Math.atan((Z[0] - A[0]) / (A[1] - Z[1])) * 180) / Math.PI };

  /* ---------- plates: the score to beat, and the maker's own painting ---------- */
  const scorePlate = () => {
    if (!full || spec.top === undefined) return '';
    const [y0, y1] = body.belly,
      mid = band('belly')?.points ?? band('lip').points,
      z = mid[Math.floor(mid.length / 2)].z;
    const table = !band('panel'),
      [cx, cy] = P(w * (table ? 0.64 : 0.5), (y0 + y1) / 2, z),
      ph = y1 - y0,
      pw = table ? w * 0.62 : Math.min(w * 0.78, 78),
      t = spec.top,
      thin = ph < 18;
    // About how wide it comes out, in font sizes: a long name is written smaller, and never over the edge.
    const wide = (text) => [...text].reduce((n, c) => n + (c > '\u2e7f' ? 1 : /[MWmw@%]/.test(c) ? 0.7 : 0.45), 0);
    const words = (y, size, fill, text, more = '', moreText = '') =>
      `<text y="${(y * ph).toFixed(1)}" font-family="Chicle" font-size="${Math.min(size * ph, (pw - 8) / wide(text + moreText)).toFixed(1)}" ` +
      `text-anchor="middle" fill="${fill}">${esc(text)}${more}</text>`;
    const said = !t
      ? thin
        ? words(0.2, 0.62, '#B5291B', 'no scores yet')
        : words(-0.06, 0.34, '#26203A', 'no scores yet') + words(0.33, 0.36, '#B5291B', 'be the first')
      : thin
        ? words(0.22, 0.66, '#B5291B', `${t.name} `, `<tspan fill="#26203A">${number(t.score)}</tspan>`, number(t.score))
        : words(-0.08, 0.38, '#B5291B', `Top: ${t.name}`) + words(0.35, 0.46, '#26203A', number(t.score));
    return (
      `<g class="plate" transform="translate(${cx} ${cy})">` +
      `<rect x="${-pw / 2 + 1.4}" y="${-ph / 2 + 1.6}" width="${pw}" height="${ph}" rx="4" fill="${pal.ink}" opacity=".35"/>` +
      `<rect x="${-pw / 2}" y="${-ph / 2}" width="${pw}" height="${ph}" rx="4" fill="#FFF6E3"/>` +
      `<rect x="${-pw / 2 + 1.6}" y="${-ph / 2 + 1.6}" width="${pw - 3.2}" height="${
        ph - 3.2
      }" rx="2.6" fill="none" stroke="#26203A" stroke-width=".9"/>${said}</g>`
    );
  };
  const kickPlate = () => {
    if (!full) return '';
    const [y0, y1, z] = body.foot,
      kw = w - 12,
      kh = y1 - y0,
      [x, y] = P(6, y1, z),
      painted = spec.plate?.length;
    const aw = Math.min(kw, kh * 4.9); // painted on a board of 100 by 21; a wider one leaves wood at the ends
    const art = painted
      ? `<g transform="translate(${
          (kw - aw) / 2
        } 0)" fill="none" stroke-width="${(kh * 0.1).toFixed(2)}" stroke-linecap="round" stroke-linejoin="round">${strokes(
          spec.plate,
          aw,
          kh,
        )}</g>`
      : `<g transform="translate(${kw / 2} ${kh / 2})">${lettering(spec.by ?? '', kw * 0.7, kh * 0.72, { fill: '#26203A', hand: 'bounce' })}</g>`;
    return (
      `<g class="k-kick" transform="translate(${x.toFixed(1)} ${y.toFixed(1)})"><rect x="1" y="1.4"
      width="${kw}" height="${kh}" fill="${pal.ink}" opacity=".4"/>` + `<rect width="${kw}" height="${kh}" fill="${PLY.light}"/>${art}</g>`
    );
  };

  /* ---------- the sign, taller when the title is long ---------- */
  const font = r() < 0.4 ? 'Shrikhand' : 'Chicle',
    hand = ['arc', 'bounce', 'swell', 'slant'][Math.floor(r() * 4)];
  const kind = body.signs[Math.floor(r() * body.signs.length)],
    [share, signH, signY, signZ] = body.sign,
    sw = w * share,
    [iw, ih, dip] = ROOM[kind];
  const size = (k) => letterSize(spec.title, sw * iw, signH * ih * k, font);
  const grow = toy || size(1) >= 20 ? 1 : [1, 1.4, 1.65].reduce((m, k) => (size(k) * k ** -0.25 > size(m) * m ** -0.25 ? k : m));
  const sh = signH * grow,
    [sx, sy] = P(w / 2, signY + (signH * (grow - 1)) / 2, signZ),
    board = boardPath(kind, sw, sh);
  const letters = toy
    ? ''
    : lettering(spec.title, sw * iw, sh * ih, {
        font,
        fill: coat.letters,
        hand: kind === 'arch' ? 'arc' : hand,
        shade: contrast(coat.letters, coat.board) > 3 ? mix(coat.board, coat.letters, 0.28) : pal.ink,
      });
  const post = (x) => `M${sx + x} ${sy}V${P(0, (body.posts ?? 0) - 2, 58)[1]}`;
  const sign =
    `${body.posts ? `<path d="${post(-sw * 0.3)}${post(sw * 0.3)}" stroke="${PLY.edge}" stroke-width="5"/>` : ''}` +
    `<g class="k-board" transform="translate(${sx.toFixed(1)} ${sy.toFixed(1)})"><path
    d="${board}" transform="translate(4 -1.8)" fill="${PLY.edge}"/>` +
    `<path d="${board}" transform="translate(2 -.9)" fill="${PLY.dark}"/>${bench ? `<path d="${board}" fill="${PLY.light}"/>` : ''}` +
    `<g class="paint paint-board"><path d="${board}" fill="${coat.trim}"/><path d="${board}" transform="scale(${1 - 5 / sw} ${
      1 - 5 / sh
    })" fill="${coat.board}"/></g>` +
    `<g transform="translate(0 ${dip})">${letters}</g></g>`;

  /* ---------- a plywood figure of the hero on top, clear of the sign ---------- */
  const cast = spec.cast ?? [],
    figY = Math.min(P(0, H, D * 0.5)[1] - 17, sy - sh / 2 - 13),
    figX = P(w * (0.3 + r() * 0.42), 0, D * 0.5)[0],
    turn = r() < 0.3 ? -1 : 1;
  const topper =
    cast[0] && !toy && !body.posts && !body.awning
      ? `<g class="k-topper" transform="translate(${figX.toFixed(1)} ${figY.toFixed(1)}) scale(${0.52 * turn} .52)"><g>${figure(
          cast[0],
          pal,
          {
            cutout: true,
          },
        )}</g></g>`
      : '';
  const aerial = body.aerial
    ? `<path d="M${pt(P(w * 0.5, H, 30))}l-26 -34M${pt(P(w * 0.5, H, 30))}l22 -38" stroke="${pal.ink}" stroke-width="2.6" stroke-linecap="round"/>`
    : '';

  /* ---------- fittings ---------- */
  const pp = (band('panel') ?? band('lip')).points,
    [px, py] = P(w * (band('panel') ? 0.5 : 0.23), (pp[0].y + pp.at(-1).y) / 2, (pp[0].z + pp.at(-1).z) / 2);
  const lamps = !body.plinth
    ? ''
    : `<g class="k-lamps">${[16, w - 16]
        .map((x) => {
          const [X, Y] = P(x, 43, -28);
          return `<circle cx="${X}" cy="${Y}" r="9.5" fill="${pal.ink}"/><circle cx="${X}" cy="${Y}" r="7.5" fill="${pal.gold}"/><circle cx="${
            X - 2
          }" cy="${Y - 2}" r="3" fill="${pal.paper}"/>`;
        })
        .join('')}</g>`;
  const handle = !body.handle
    ? ''
    : `<path class="k-lamps" d="M${pt(P(w - 4.5, 100, 12))}v30" stroke="${coat.trim}" stroke-width="4.5" stroke-linecap="round"/>`;
  const stool = !(body.stool && full)
    ? ''
    : (() => {
        const [X, Y] = P(w + 6, 0, -40),
          t = Y - 27;
        return (
          `<ellipse cx="${X + 6}" cy="${Y}" rx="17" ry="5" fill="rgba(0,0,0,.18)"/><path d="M${X - 2.5} ${t}h5V${Y - 2}h-5Z" fill="${pal.ink}"/>` +
          `<ellipse cx="${X}" cy="${Y - 1}" rx="12" ry="4" fill="${pal.ink}"/><path d="M${X - 17}
          ${t}v6a17 6 0 0 0 34 0v-6Z" fill="${mix(pal.gold, pal.ink, 0.32)}"/>` +
          `<ellipse cx="${X}" cy="${t}" rx="17" ry="6" fill="${pal.gold}"/>`
        );
      })();
  const patch = (x, y, i, turn, pw, ph) =>
    `<g class="patch patch-${i}" transform="translate(${x.toFixed(1)} ${y.toFixed(1)}) rotate(${turn})"><g>` +
    `<rect x="${-pw / 2 + 1}" y="${-ph / 2 + 1.4}" width="${pw}" height="${ph}" fill="${pal.ink}" opacity=".35"/>` +
    `<rect x="${-pw / 2}" y="${-ph / 2}" width="${pw}" height="${ph}" fill="${PLY.light}"/>` +
    `<path d="M${-pw / 2} -2q${pw / 4} -3 ${pw / 2} 0t${pw / 2} 0M${-pw / 2} 3q${pw / 4} -2 ${pw / 2}
    0t${pw / 2} 0" stroke="${PLY.dark}" stroke-width=".7" fill="none"/>` +
    `<path d="${[
      [-1, -1],
      [1, -1],
      [1, 1],
      [-1, 1],
    ]
      .map(([a, b]) => circle(a * (pw / 2 - 2.6), b * (ph / 2 - 2.6), 1.5))
      .join('')}" fill="${PLY.edge}"/></g></g>`;
  const patched = [
    () => patch(P(w * 0.74, 0, s1.z)[0], P(0, s1.y, s1.z)[1] + 9, 0, 9, 34, 18),
    () => patch(...P(w, H * 0.5, D * 0.4), 1, -30, 26, 15),
    () => patch(w * 0.24, -tilt(0.02)[0] - 6, 2, -12, 30, 17),
  ]
    .slice(0, patches)
    .map((f) => f())
    .join('');
  const torn = !parent
    ? ''
    : (() => {
        // a changed game was built from its parent: the old paint still shows at the foot
        const old = tidy(parent.colors),
          was = pickCoat(old, dice(`${parent.seed} paint`));
        const rip = 'l14 6l10 -9l12 7l9 -10l13 8l8 -7l12 9l10 -8l14 9l9 -6l30 8V40Z';
        return `<path d="M-60 40V${-H * 0.13}${rip}" fill="${mix(coat.side, pal.paper, 0.7)}"/><path d="M-60
          40V${-H * 0.115}${rip}" fill="${was.side}"/>`;
      })();
  const grain = () =>
    [...Array(9)]
      .map(
        (_, i) =>
          `<path d="M-40 ${(-H * (i + 0.5)) / 9}q30 ${6 - r() * 12} 60 0t60 0t60 0" stroke="${PLY.dark}" fill="none" opacity=".55"/>`,
      )
      .join('');
  const art = toy ? '' : sideArt({ pal, coat, depth: D, height: H, r, cast: full ? cast : cast.slice(0, 2) });

  /* ---------- put together, back to front ---------- */
  const back =
    `<defs><clipPath id="${id}s"><path d="${flat}" transform="${sideways}"/></clipPath></defs>${full ? shadow : ''}` +
    `<g class="k-legs">${under}</g><g class="k-edge">${edge(0)}</g>${bands
      .filter((b) => !striped(b))
      .map(strip)
      .join('')}` +
    `<g class="k-hole">${shape(corners, mix(pal.ink, '#000000', 0.2))}</g>${bench ? clip(wholeSide(PLY.face) + grain(), 'raw raw-side') : ''}` +
    `${toy ? clip(wholeSide(coat.side), '') : clip(art + torn, 'paint paint-side')}<g class="k-legs">${over}</g><g class="k-edge">${edge(w)}</g>`;
  const front =
    `${topper}${aerial}${bands.filter(striped).map(strip).join('')}${sign}${lamps}${handle}${kickPlate()}${scorePlate()}` +
    `<g class="k-controls" transform="translate(${px.toFixed(1)} ${py.toFixed(1)})">${controls(spec.controls, w, coat, pal)}</g>${stool}${patched}` +
    (wet ? wetPaint(P(w + 26, 0, -8), coat.front) : '');
  const lead = cast[0] ?? 'star',
    left = body.plinth ? 34 : body.fins ? 30 : 14,
    top = Math.min(P(0, H, D)[1] - 6, sy - sh / 2 - 6, topper ? figY - 30 : 0, aerial ? P(0, H, 30)[1] - 42 : 0);
  return {
    back,
    front,
    glass,
    body,
    coat,
    pal,
    art,
    box: [
      -left,
      top,
      left + w + D * DX + (body.plinth ? 22 : body.fins ? 14 : 8) + (wet ? 22 : 0),
      -top + (body.stool || body.plinth ? 14 : 7),
    ],
    lines: `<path d="${bands.map(bandPath).join('')}"/><path d="${poly(corners)}"/><path d="${flat}" transform="${sideways}"/>`, // the blueprint
    shadowOf:
      `<path d="${bands.map(bandPath).join('')}"/><path d="${flat}" transform="${sideways}"/><path d="${board}" transform="translate(${sx}
      ${sy})"/>` +
      `${topper ? `<g transform="translate(${figX} ${figY}) scale(.52)">${figure(lead, pal)}</g>` : ''}<g transform="translate(${px}
      ${py})">${controls(spec.controls, w, coat, pal)}</g>`,
  };
}
let made = 0;

/** Something new stands beside a folding sign and a paint tin. */
const wetPaint = ([x, y], colour) =>
  `<g class="wet" transform="translate(${x} ${y})"><path d="M-20 1L-12 -4H40L24 1Z" fill="#1B1430" opacity=".22"/>` +
  `<path d="M-10 -40H20L28 -4H0Z" fill="${PLY.edge}"/><path d="M-15 -42H15L20 0H-20Z" fill="#FFFDF6"/><path d="M-15 -42H15L15.8 -36H-15.8Z"
  fill="#D9412B"/>` +
  ['Wet', 'paint']
    .map((t, i) => `<text y="${-22 + i * 13}" font-family="Chicle" font-size="14" text-anchor="middle" fill="#B5291B">${t}</text>`)
    .join('') +
  `</g><g transform="translate(${x + 36} ${y + 3})"><path d="M-9 -15V-1a9 3 0 0 0 18 0V-15Z" fill="#8FA3AD"/><path d="M-9 -11V-4a9 3 0 0 0 18
  0V-11Z" fill="${colour}"/>` +
  `<ellipse cy="-15" rx="9" ry="3" fill="${mix(colour, '#ffffff', 0.25)}"/><path d="M-9 -15C-9 -26 9 -26 9 -15" fill="none" stroke="#26203A"
  stroke-width="1.2"/>` +
  `<path d="M2 -15L12 -34" stroke="${PLY.dark}" stroke-width="3" stroke-linecap="round"/></g>`;
