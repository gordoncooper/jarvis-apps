// Shows the figure as finely as this device can at 60 frames a second, and finds out for itself how fine that is: on a
// phone, a laptop or a wall-sized screen, whatever its size, and again when the window changes or moves to another one.
import { createFigure } from './figure.js';

const CALM = 30, STILL = ['asleep', 'ready', 'trouble'];   // frames a second while little moves; the rest is 60
const MOST = 9_000_000;                           // points of the page itself, enough for a 4K screen
const TRIAL = 1500, AGAIN = 600_000;              // ms: how long a step up is watched, and a light that was too much left alone

export function createStage(home, now, draw = createFigure) {
  const calm = matchMedia('(prefers-reduced-motion: reduce)');
  let canvas, figure, watch, points = [1, 1], costs = [], moved = 0, drawn = 0, rate = 60, frames = 0;
  // How fine, 0 to 1, and what it goes by: how often a frame came late, and how long it has been since one did. It starts
  // with the least, for it can't know what it's on, and is up within seconds where that's nothing.
  let level = 0, climbing = true, late = 0, since = 0, tried = 0, stepped = 0, patience = 4000, usual = 16;
  // The full light costs several times the lean one, however many points there are. So it comes last. Once it was too much
  // it's `dark` until the window or the screen changes, or until long after, when nobody is talking. `pace`: what a frame
  // took before it came, by which it's judged.
  let lean = true, dark = 0, rest = AGAIN, pace = 0;
  // How long a frame lasts on this screen: a phone that saves its battery shows only 30 a second.
  let beat = 1000 / 60;
  // Without a graphics chip a frame takes the page's own time, and the page has to listen. Then it's a picture, not a film.
  // Most browsers say so (`soft`). Where one doesn't, it shows, and it's tried again now and then.
  let still = false, stuck = 0, shown = null, due = 0, again = 0, wait = 20_000;

  // ---- its size: every point of the window, wherever the browser says how many that is

  function size() {
    if (!figure) return;
    const box = home.getBoundingClientRect(), [w, h] = points, fine = Math.min(1, Math.sqrt(MOST / (w * h)));
    const width = Math.max(2, Math.round(w * fine)), height = Math.max(2, Math.round(h * fine));
    if (canvas.width !== width || canvas.height !== height) { canvas.width = width; canvas.height = height; }
    // On a phone on its side the figure stands beside the words, but its room goes on behind them.
    figure.resize(width, height, innerWidth ? clamp((box.left + box.width / 2) / innerWidth, 0.2, 0.8) : 0.5);
    tried = drawn; dark = 0; rest = AGAIN; patience = 4000; climbing = true; beat = 1000 / 60; still = figure.soft; shown = null; again = Infinity; stuck = 0; wait = 20_000;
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
    try { figure = draw(canvas, { reducedMotion: calm.matches }); } catch (error) { figure = null; console.warn('no figure:', error.message); return; }
    measure();
    watch = new ResizeObserver(([entry]) => measure(entry));
    try { watch.observe(canvas, { box: 'device-pixel-content-box' }); } catch { watch.observe(canvas); }
  }

  // ---- how fine it draws: fewer points before fewer frames, and up again when there's room, in steps too small to see

  const clamp = (x, a, b) => x < a ? a : x > b ? b : x;
  // A screen with few points gets each one drawn finer than it can show, or thin pleats would break up on it.
  const finest = () => clamp(560 / (figure.unit || 560), 1, 2);
  const scale = () => finest() * (0.32 + 0.68 * level);
  function judge(gap, at, idle) {
    const hurried = rate === 60, chip = figure.chip;                  // what a frame costs the graphics chip, where the browser tells
    stuck = gap > 120 && (chip === null || chip > 60) ? stuck + 1 : Math.max(0, stuck - 0.25);
    if (level === 0 && stuck >= 4) { still = true; shown = null; again = at + wait; wait = Math.min(wait * 2, 300_000); return; }
    if (hurried) {
      usual += (Math.min(gap, 1000) - usual) * 0.2; if (usual < beat * 0.8) beat = Math.max(1000 / 60, usual);
      const slow = gap > (lean ? beat * 1.5 : pace * 1.15) && (chip === null || chip > 7);
      // One frame that hangs says nothing: the page may have been busy.
      late = slow ? late + (gap > 60 ? 4 : 1) : Math.max(0, late - 0.4); if (slow) since = at;
      if (late > 10) {
        const before = at - tried; late = 0; tried = at;
        // Where it had held, once says nothing either.
        if (!lean) { if (before < 5000) { lean = climbing = true; dark = at + rest; rest = Math.min(rest * 2, 3_600_000); } }
        // Late however little it draws, and always by the same: then it's the screen that shows no more.
        else if (level === 0 && usual < 45) { beat = usual; climbing = true; dark = 0; } else {
          if (at - stepped < 3000) patience = Math.min(patience * 2, 240_000);
          level = Math.max(0, level - (usual > beat * 2.7 ? 0.3 : 0.1)); climbing = false;
        }
      }
    }
    // Where the browser doesn't tell, it tries a little more now and then, and waits longer each time that was too much.
    const room = chip === null ? hurried && at - Math.max(since, tried) > (climbing ? 400 : patience) : chip < 8.5 && at - since > 400 && at - tried > 250;
    if (room && level < 1) { level = Math.min(1, level + (chip !== null ? clamp((8.5 / chip - 1) * 0.08, 0.02, 0.2) : climbing ? 0.12 : 0.05)); tried = stepped = at; }
    else if (lean && level === 1 && (dark ? idle && at > dark : room)) { lean = false; climbing = true; tried = at; pace = Math.max(beat, usual); }
    if ((level === 1 || chip !== null) && at - tried > TRIAL) climbing = false;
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
    drawn ||= at - beat;                            // what came before the first frame isn't a late one
    if (!figure) return;
    const input = now();
    if (still) {
      if (input.state !== shown) { shown = input.state; due = at + 900; }
      if (at > again) { still = false; stuck = 3.5; drawn = tried = at; } else if (due && at > due) {
        for (let i = 0; i < 25; i++) figure.frame(at / 1000, 0.1, { state: shown, user: 0, voice: 0, draw: false });
        figure.frame(at / 1000, 0.01, { state: shown, user: 0, voice: 0, scale: scale(), most: 1, lean }); due = 0; frames++;
      }
      return;
    }
    // On a screen that shows 120 a second, every other one will do.
    const gap = at - drawn, slow = STILL.includes(input.state);
    rate = slow && moved < 1.2 && !finger && !climbing ? CALM : 60;
    if (gap < (rate === 60 ? 10 : 1000 / rate - 4)) return;
    const began = performance.now(), pointer = finger && (finger.held || began - stirred < 5000) ? { ...finger, on: 1 } : null;
    moved = figure.frame(at / 1000, Math.min(0.1, gap / 1000), { state: input.state, user: input.user, voice: input.voice, pointer, scale: scale(), most: finest(), lean });
    costs.push(performance.now() - began); if (costs.length > 240) costs.shift();
    judge(gap, at, slow); drawn = at; frames++;
  }
  document.addEventListener('visibilitychange', () => { drawn = performance.now(); });
  make();
  calm.addEventListener?.('change', make);
  requestAnimationFrame(step);
  return {
    get costs() { return costs; }, get frames() { return frames; }, get scale() { return figure ? scale() : 0; }, get lean() { return lean; }, get still() { return still; }, get chip() { return figure?.chip ?? null; },
    get points() { return figure ? [canvas.width * canvas.height, Math.round(figure.drawn(scale()))] : [0, 0]; }, get size() { return [canvas.width, canvas.height]; },
  };
}
