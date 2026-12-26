// Puts a cabinet on the page: svg behind, a live canvas in the glass, svg in front. Everything is
// measured in --u, the CSS length of one centimetre of cabinet, so a layout sizes it with one number.
import { near, palettes } from '/sprites.js';
import { CONTROLS } from '../words.js';
import { cut, pickBody } from './bodies.js';
import { cabinet } from './cabinet.js';
import { still, reel } from './reels.js';
import { castOf, paintable } from './cast.js';

const u = (n) => `calc(var(--u) * ${n.toFixed(2)})`;
const svg = (inner, cls, box) =>
  `<svg class="${cls}" viewBox="${box.map((n) => n.toFixed(1)).join(' ')}" aria-hidden="true" focusable="false">${inner}</svg>`;

/** Draw `spec` into `el`. picture: 'moving', 'still' or null for dark glass. Returns the drawing. */
export function stand(el, spec, { picture = 'moving', ...more } = {}) {
  const c = cabinet(spec, more),
    [x, y, w, h] = c.box,
    g = c.glass;
  el.classList.add('cabinet');
  el.dataset.body = c.body.name;
  el.style.width = u(w);
  el.style.height = u(h);
  el.style.setProperty('--wide', w.toFixed(0));
  el.style.setProperty('--tall', h.toFixed(0));
  el.innerHTML =
    svg(c.back, 'cab-back', c.box) +
    (more.level === 'toy'
      ? ''
      : `<canvas class="glass" style="left:${u(g.x - x)};top:${u(g.y -
        y)};width:${u(g.w)};height:${u(g.h)};transform:skewX(${g.skew.toFixed(3)}deg)" aria-hidden="true"></canvas>`) +
    svg(c.front, 'cab-front', c.box);
  if (picture && more.level !== 'toy') (picture === 'still' ? still : reel)(el.querySelector('canvas'), spec);
  return c;
}

/** A silhouette for the picture rail and other small places. */
export function toy(spec) {
  const c = cabinet(spec, { level: 'toy' });
  return svg(c.back + c.front, 'toy', c.box);
}

/** A game as the cabinet maker wants it, its cast read from its code. */
export async function specOf(game, games, more = {}) {
  return { ...plainSpec(game, games), ...(await castOf(game)), ...more };
}

/** The same without the cast, at once. `games` (a Map by id) finds the parent whose carpentry a changed game keeps. */
export function plainSpec(game, games = new Map()) {
  return {
    id: game.id,
    seed: seedOf(game),
    shape: seedOf(rootOf(game, games)),
    title: game.title,
    view: game.view,
    controls: game.controls,
    colors: game.colors,
    plate: game.plate,
    by: game.house ? 'House' : game.maker,
    top: game.top ?? null,
    reel: game.reel,
    cast: [],
  };
}
/** What a cabinet's looks are drawn from. A build has the same request, maker and parent as the game it
 *  becomes, so what you watch being built is what you get. */
export const seedOf = (g) => (g.house ? g.id : `${g.maker}|${g.parent ?? ''}|${g.request}`);

const rootOf = (g, games) => {
  for (let i = 0; i < 20 && g.parent && games.has(g.parent); i++) g = games.get(g.parent);
  return g;
};
/** How wide a cabinet will be, in units, before anyone builds it. */
export function spanOf(game, games) {
  const b = cut(pickBody(game.view, game.controls, seedOf(rootOf(game, games))), game.view);
  return Math.round(b.width + b.depth * 0.5 + (b.plinth ? 40 : 14));
}

/**
 * A build as the cabinet maker wants it: the plan, corrected by whatever its code has said since (`told`,
 * from readCode), and where neither knows, what it's being made from. null while nothing is known.
 */
export function specOfJob(job, games, told = {}) {
  const parent = job.parent && games.get(job.parent),
    // no plan came, but the file has begun to say what it is
    plan = job.plan ?? (parent && { ...parent, cast: [] }) ?? (told.title && { view: 'tall', controls: 'tap', colors: 'dusk' });
  if (!plan) return null;
  const palette = (name) => palettes[near(String(name), Object.keys(palettes))],
    one = (v, list, or) => (list.includes(v) ? v : or);
  const parts = (plan.cast ?? [])
    .map((c) => ({ name: c.sprite || c.what, hero: c.job === 'hero' }))
    .sort((a, b) => Number(b.hero) - Number(a.hero))
    .map((c) => c.name);
  return {
    id: job.id,
    seed: seedOf(job),
    shape: seedOf(rootOf(job, games)),
    title: told.title || plan.title || 'A new game',
    view: one(told.view, ['tall', 'wide', 'square'], plan.view),
    controls: one(told.controls, Object.keys(CONTROLS), plan.controls),
    colors:
      (told.colors && palette(told.colors)) || (typeof plan.colors === 'object' ? plan.colors : palette(plan.colors)) || palettes.dusk,
    backdrop: told.backdrop ?? plan.backdrop,
    plate: job.plate,
    by: job.maker,
    reel: null,
    cast: paintable([...new Set([...parts, ...(told.cast ?? [])])]).slice(0, 6),
  };
}
