// Shows the figure, no faster or finer than the device can: an old tablet gets fewer pixels before it gets fewer frames.
import { createFigure } from './figure.js';

const MOST = 1_800_000;                           // pixels drawn, however sharp the screen is
const RATE = { ready: 30, asleep: 15, trouble: 30 };   // frames a second when little moves; the rest is as fast as it goes

export function createStage(home, now) {
  const calm = matchMedia('(prefers-reduced-motion: reduce)');
  let canvas, figure, scale = 1, slow = 0, drawn = 0;
  const costs = [];

  function size() {
    const { clientWidth: w, clientHeight: h } = home, fine = Math.min(devicePixelRatio || 1, Math.sqrt(MOST / (w * h))) * scale;
    canvas.width = Math.round(w * fine); canvas.height = Math.round(h * fine);
    figure.resize(canvas.width, canvas.height);
  }
  function make() {
    try { figure?.destroy(); } catch { /* its context is gone */ }
    canvas?.remove();
    canvas = home.appendChild(document.createElement('canvas'));
    canvas.addEventListener('webglcontextlost', () => setTimeout(make, 500), { once: true });
    try { figure = createFigure(canvas, { reducedMotion: calm.matches }); size(); } catch (error) { figure = null; console.warn('no figure:', error.message); }
  }
  function step(at) {
    requestAnimationFrame(step);
    const input = now(), gap = at - drawn, quiet = RATE[input.state];
    if (!figure || (quiet && gap < 1000 / quiet - 4)) return;
    const began = performance.now();
    figure.frame(at / 1000, Math.min(0.1, gap / 1000), { state: input.state, user: input.user, voice: input.voice, draw: true });
    costs.push(performance.now() - began); if (costs.length > 240) costs.shift();
    drawn = at;
    // Frames that keep coming late mean too many pixels.
    slow = !quiet && gap > 24 && gap < 400 ? slow + 1 : Math.max(0, slow - 0.5);
    if (slow > 40 && scale > 0.5) { scale *= 0.8; slow = 0; size(); }
  }
  make();
  addEventListener('resize', () => figure && size());
  calm.addEventListener?.('change', make);
  requestAnimationFrame(step);
  return { get costs() { return costs; }, get scale() { return scale; } };
}
