// Moving pictures behind the glass: a game's own recording, or, for one that was never filmed, its
// backdrop with its cast bobbing about. One slow clock turns them all, and only those in sight.
import { backdrops, near } from '/sprites.js';
import { dice, mix, tidy } from './colour.js';
import { paint } from './sprites.js';
import { calm } from '../dom.js';

const SIZE = { tall: [180, 320], square: [240, 240], wide: [320, 180] },
  FPS = 8,
  KEEP = 24;
const running = new Map(),
  pictures = new Map();

/** The film strip for a game, once it has loaded. The oldest ones are let go. */
function strip(id) {
  let img = pictures.get(id);
  if (img) {
    pictures.delete(id);
    pictures.set(id, img);
    return img.complete && img.naturalWidth ? img : null;
  }
  img = new Image();
  img.decoding = 'async';
  img.src = `/reel/${encodeURIComponent(id)}`;
  pictures.set(id, img);
  if (pictures.size > KEEP) pictures.delete(pictures.keys().next().value);
  img.onload = () => {
    for (const [c, o] of running)
      if (o.spec.id === id) {
        show(c, o);
        if (o.still) running.delete(c);
      }
  };
  return null;
}

const scenes = new Map();
/** A backdrop with the cast in front, for a build on the bench and for games with no film. */
function scene(g, w, h, t, spec) {
  const pal = tidy(spec.colors),
    name = near(spec.backdrop ?? '', Object.keys(backdrops)) ?? 'plain',
    key = `${name}|${spec.seed}|${pal.sky}`;
  if (!scenes.has(key)) {
    if (scenes.size > 40) scenes.clear();
    scenes.set(key, backdrops[name](dice(spec.seed), pal));
  }
  g.save();
  g.scale(0.5, 0.5);
  scenes.get(key)(g, w * 2, h * 2, t, t * 40, 0);
  g.restore();
  const at = [
      [0.5, 0.7, 0.42],
      [0.28, 0.4, 0.22],
      [0.74, 0.3, 0.2],
      [0.2, 0.84, 0.2],
      [0.8, 0.86, 0.22],
      [0.5, 0.16, 0.18],
    ],
    size = Math.min(w, h);
  (spec.cast ?? [])
    .slice(0, 6)
    .map((n, i) => [n, i])
    .reverse()
    .forEach(([n, i]) => {
      const [x, y, s] = at[i],
        bob = Math.sin(t * (1.6 + i * 0.3) + i * 2);
      paint(g, n, pal, w * x + bob * 3, h * y + Math.abs(bob) * -h * 0.025, size * s, { rot: bob * 0.08, sy: 1 + bob * 0.04 });
    });
}

function show(c, o) {
  const g = (o.g ??= c.getContext('2d')),
    [w, h] = SIZE[o.spec.view] ?? SIZE.tall,
    film = o.spec.reel,
    img = film && strip(o.spec.id);
  g.setTransform(c.width / w, 0, 0, c.height / h, 0, 0);
  if (img) {
    const n = o.still ? Math.floor(film.frames / 3) : Math.floor(o.t * FPS) % film.frames,
      cols = film.cols || 1;
    g.drawImage(img, (n % cols) * film.w, Math.floor(n / cols) * film.h, film.w, film.h, 0, 0, w, h);
  } else if (film) {
    g.fillStyle = mix(tidy(o.spec.colors).sky, '#000000', 0.3);
    g.fillRect(0, 0, w, h);
  } else scene(g, w, h, o.t, o.spec);
  g.fillStyle = 'rgba(0,0,0,.22)';
  g.fillRect(0, 0, w, h * 0.025); // the shade of the sign, and a streak of window
  g.fillStyle = 'rgba(255,255,255,.07)';
  g.beginPath();
  g.moveTo(w * 0.62, 0);
  g.lineTo(w * 0.86, 0);
  g.lineTo(w * 0.3, h);
  g.lineTo(w * 0.06, h);
  g.fill();
}

const eyes = new IntersectionObserver(
  (all) =>
    all.forEach((e) => {
      const o = running.get(e.target);
      if (o) o.seen = e.isIntersecting;
    }),
  { rootMargin: '40px' },
);
let timer = null;
function turn() {
  if (!running.size) {
    clearInterval(timer);
    timer = null;
    return;
  }
  if (document.hidden || reels.held) return;
  for (const [c, o] of running) {
    if (!c.isConnected) {
      running.delete(c);
      eyes.unobserve(c);
      continue;
    }
    if (!o.seen || o.still || calm.matches) continue;
    o.t += 1 / FPS;
    show(c, o);
  }
}
/** Hold them all, while a game is being played. */
export const reels = { held: false };

function start(c, spec, stay) {
  const o = { spec, t: dice(spec.seed)() * 9, seen: true, still: stay };
  running.set(c, o);
  eyes.observe(c);
  requestAnimationFrame(() => {
    const d = Math.min(devicePixelRatio || 1, 1.75);
    c.width = Math.max(48, c.clientWidth * d);
    c.height = Math.max(48, c.clientHeight * d);
    show(c, o);
    if (stay && (!spec.reel || pictures.get(spec.id)?.complete)) {
      running.delete(c);
      eyes.unobserve(c);
    }
  });
  timer ??= setInterval(turn, 1000 / FPS);
}
export const reel = (canvas, spec) => start(canvas, spec, false);
export const still = (canvas, spec) => start(canvas, spec, true);
/** The bench: change what is known about a build while its glass runs. */
export const retell = (canvas, more) => {
  const o = running.get(canvas);
  if (o) {
    Object.assign(o.spec, more);
    show(canvas, o);
  }
};
