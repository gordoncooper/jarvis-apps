// Shows the figure as finely as this device can at 60 frames a second, and finds out for itself how fine that is: on a
// phone, a laptop or a wall-sized screen, whatever its size, and again when the window changes or moves to another one.
import { createFigure } from './figure.js';

const CALM = 30, STILL = ['asleep', 'ready', 'trouble'];   // frames a second while little moves; the rest is 60
const MOST = 9_000_000;                           // points of the page itself, enough for a 4K screen
const LEAN = 0.2;                                 // below this it isn't the points that cost too much, but the light

export function createStage(home, now) {
  const calm = matchMedia('(prefers-reduced-motion: reduce)');
  let canvas, figure, watch, points = [1, 1], costs = [], moved = 0, drawn = 0, rate = 60, frames = 0;
  // How fine, 0 to 1, and what it goes by: how often a frame came late, and how long it has been since one did. It starts
  // with the least, for it can't know what it's on, and is up within seconds where that's nothing.
  let level = 0, lean = true, climbing = true, late = 0, since = 0, tried = 0, patience = 4000, usual = 16, rest = 0;

  // ---- its size: every point of the window, wherever the browser says how many that is

  function size() {
    if (!figure) return;
    const box = home.getBoundingClientRect(), [w, h] = points, fine = Math.min(1, Math.sqrt(MOST / (w * h)));
    const width = Math.max(2, Math.round(w * fine)), height = Math.max(2, Math.round(h * fine));
    if (canvas.width !== width || canvas.height !== height) { canvas.width = width; canvas.height = height; }
    // On a phone on its side the figure stands beside the words, but its room goes on behind them.
    figure.resize(width, height, innerWidth ? clamp((box.left + box.width / 2) / innerWidth, 0.2, 0.8) : 0.5);
    tried = 0; patience = 4000; rest = 0; climbing = true;
  }
  function measure(entry) {
    // The browser knows best how many points there are, but where a phone is only played it leaves out how sharp that is.
    const exact = entry?.devicePixelContentBoxSize?.[0], ratio = devicePixelRatio || 1, about = canvas.clientWidth * ratio;
    points = exact && Math.abs(exact.inlineSize - about) < 2 ? [exact.inlineSize, exact.blockSize] : [about, canvas.clientHeight * ratio];
    if (points[0] > 1 && points[1] > 1) size();
  }
  function make() {
    try { figure?.destroy(); } catch { /* its context is gone */ }
    watch?.disconnect(); canvas?.remove();
    canvas = home.appendChild(document.createElement('canvas')); canvas.style.cssText = 'position:fixed;inset:0;width:100%;height:100%';
    canvas.addEventListener('webglcontextlost', () => setTimeout(make, 500), { once: true });
    try { figure = createFigure(canvas, { reducedMotion: calm.matches }); } catch (error) { figure = null; console.warn('no figure:', error.message); return; }
    measure();
    watch = new ResizeObserver(([entry]) => measure(entry));
    try { watch.observe(canvas, { box: 'device-pixel-content-box' }); } catch { watch.observe(canvas); }
  }

  // ---- how fine it draws: fewer points before fewer frames, and up again when there's room, in steps too small to see

  const clamp = (x, a, b) => x < a ? a : x > b ? b : x;
  // A screen with few points gets each one drawn finer than it can show, or thin pleats would break up on it.
  const finest = () => clamp(560 / (figure.unit || 560), 1, 2);
  const scale = () => finest() * (0.32 + 0.68 * clamp((level - LEAN) / (1 - LEAN), 0, 1));
  function judge(gap, at) {
    const hurried = rate === 60, chip = figure.chip;                  // what a frame costs the graphics chip, where the browser tells
    if (rest) { if (at - tried > 60_000) { rest = 0; tried = at; } return; }
    if (hurried) {
      usual += (Math.min(gap, 1000) - usual) * 0.2;
      const slow = gap > 25 && (chip === null || chip > 7);
      late = slow ? late + (gap > 120 ? 11 : gap > 60 ? 4 : 1) : Math.max(0, late - 0.4); if (slow) since = at;
      if (late > 10) {
        if (at - tried < 3000) patience = Math.min(patience * 2, 240_000);
        // Not even the least is little enough: leave most of the time to the page, which has to listen.
        if (level === 0 && usual > 60) rest = Math.min(2500, usual * 6);
        level = Math.max(0, level - (usual > 45 ? 0.3 : 0.1)); late = 0; tried = at; climbing = false;
      }
    }
    // Where the browser doesn't tell, it tries a little more now and then, and waits longer each time that was too much.
    const room = chip === null ? hurried && at - Math.max(since, tried) > (climbing ? 400 : patience) : chip < 8.5 && at - since > 400 && at - tried > 250;
    if (room && level < 1) { level = Math.min(1, level + (chip !== null ? clamp((8.5 / chip - 1) * 0.08, 0.02, 0.2) : climbing ? 0.12 : 0.05)); tried = at; }
    if (level === 1) climbing = false;
    lean = level < (lean ? LEAN + 0.12 : LEAN);
  }

  // ---- a finger or a pointer over it: it's told where, for as long as that moves

  let finger = null, stirred = 0;
  const point = event => { finger = { x: event.clientX / innerWidth, y: event.clientY / innerHeight, held: event.buttons > 0 }; stirred = performance.now(); };
  addEventListener('pointermove', point, { passive: true }); addEventListener('pointerdown', point, { passive: true });
  const gone = event => { if (event.type !== 'pointerup' || event.pointerType !== 'mouse') finger = null; else if (finger) finger.held = false; };
  for (const end of ['pointerup', 'pointercancel', 'blur']) addEventListener(end, gone, { passive: true });
  document.documentElement.addEventListener('pointerleave', gone, { passive: true });

  function step(at) {
    requestAnimationFrame(step);
    if (!figure) return;
    // On a screen that shows 120 a second, every other one will do.
    const input = now(), gap = at - drawn, slow = STILL.includes(input.state);
    rate = slow && moved < 1.2 && !finger && !climbing ? CALM : 60;
    if (gap < (rate === 60 ? 10 : 1000 / rate - 4) || gap < rest) return;
    const began = performance.now(), pointer = finger && (finger.held || began - stirred < 5000) ? { ...finger, on: 1 } : null;
    moved = figure.frame(at / 1000, Math.min(0.1, gap / 1000), { state: input.state, user: input.user, voice: input.voice, pointer, scale: scale(), most: lean ? 1 : finest(), lean });
    costs.push(performance.now() - began); if (costs.length > 240) costs.shift();
    judge(gap, at); drawn = at; frames++;
  }
  document.addEventListener('visibilitychange', () => { drawn = performance.now(); });
  make();
  calm.addEventListener?.('change', make);
  requestAnimationFrame(step);
  return {
    get costs() { return costs; }, get frames() { return frames; }, get scale() { return figure ? scale() : 0; }, get lean() { return lean; }, get chip() { return figure?.chip ?? null; },
    get points() { return figure ? [canvas.width * canvas.height, Math.round(figure.drawn(scale()))] : [0, 0]; }, get size() { return [canvas.width, canvas.height]; },
  };
}
