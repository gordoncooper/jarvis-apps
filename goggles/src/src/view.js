// view.js: the goggles themselves. Each new picture goes through the watcher; each screen refresh draws the last picture
// and the lamps where that picture had them.
import { createEye } from './gfx/eye.js';
import { createLamps } from './gfx/lamp.js';
import { createPace } from './gfx/pace.js';
import { BASE, CAP, GLASS, glassAt } from './gfx/shape.js';
import { createWax } from './gfx/wax.js';
import { createWords } from './gfx/words.js';
import { createWatcher } from './track/watcher.js';
import { inverse } from './track/homography.js';
import { nodeOf } from './data/cluster.js';
import { codeOf, codeText } from './ui/codes.js';
import { quiet } from './ui/say.js';

const mix = (a, b, k) => a + (b - a) * k, clamp = (v, a, b) => Math.max(a, Math.min(b, v));

/** What a lamp needs, for one machine. */
export function createLampOf() {
  const wax = createWax();
  let on = 0, load = 0, node = null, last = null;
  return {
    /** Cold and dark, to come on again. */
    cool() { on = 0; wax.melt(); },
    set(n) { if (n === last) return; last = n; node = n; if (n?.state) wax.set(n); },
    /** `lit` from 0 to 1 while it comes on. */
    look(t, dt, { lit = 1, yaw = 0, alpha = 1, pick = null, words }) {
      if (!node) return null;
      wax.step(t, dt);
      // off when the machine is silent; low when cluster-read is, for then nothing is known of any of them
      const alive = node.state && !quiet(node), full = alive ? 1 : node.state !== 'silent' && node.late > 0 ? 0.45 : 0, ease = 1 - Math.exp(-dt / 0.35);
      on += (full * lit - on) * ease;
      load += (Math.sqrt(node.cpu ?? 0) - load) * ease;
      const net = (v) => (v ? clamp(Math.log10((v * 8) / 1e4) / 5, 0.04, 1) : 0);
      return { blobs: node.state ? wax.list(yaw) : [], pool: node.state ? wax.pool : 0, on, load, yaw, alpha, pick, words, time: t, gpu: node.gpus?.some((g) => g.taken) ? 2 : node.gpus?.some((g) => g.taken === false) ? 1 : 0, net: alive ? [net(node.rx), net(node.tx)] : [0, 0] };
    },
    get node() { return node; },
  };
}

export function createView(canvas, { host, onPick, onSeen, onError, probe }) {
  const gl = canvas.getContext('webgl2', { alpha: false, antialias: false, powerPreference: 'high-performance', preserveDrawingBuffer: !!probe });
  if (!gl) return null;
  const eye = createEye(gl), lamps = createLamps(gl), words = createWords(gl), watcher = createWatcher(eye, { onError });
  let source = null, machines = new Map(), read = false, raf = 0, prev = 0, seenAt = 0, down = 0, shown = [], pick = null, pace = createPace(), taken = 0;
  const kept = new Map(), others = new Map();                // lamps by machine; stand-ins for codes with no machine

  const who = (text) => {
    const w = nodeOf(text, host);
    if (!w) return null;
    if (w.node && machines.has(w.node)) return machines.get(w.node);
    const name = w.node || 'Another Goggles', lines = w.other ? ['This code is for', w.other] : read ? ['No such machine', 'in this cluster'] : ['No readings yet'], key = name + lines;
    if (!others.has(key)) others.set(key, { name, lines });
    return others.get(key);
  };

  /** A lamp and the names on its larger blobs. `r` is device pixels to a CSS pixel. */
  function lay(view, at, up, px, r, look) {
    lamps.draw(view, { at, up, size: px }, look);
    for (const b of look.on > 0.4 ? look.blobs : []) {
      if (!b.name || b.w * px < 17 * r) continue;
      // as wide as the blob lets it be, up to 15 px; it fades below 11 and is gone at 10
      const n = words.name(b.name, b.heat < 0.34 || b.kind === 1), high = Math.min(19 * r, (1.84 * b.w * px) / n.ratio, 1.1 * b.h * px), seen = clamp(high / r / 1.27 - 10, 0, 1);
      if (seen) lamps.name(view, [at[0] + (-up[1] * b.x + up[0] * b.y) * px, at[1] + (up[0] * b.x + up[1] * b.y) * px], up, high, n, seen * look.alpha * Math.min(1, look.on * 1.6 - 0.6));
    }
  }

  const full = () => Math.max(1, Math.min(window.devicePixelRatio || 1, 2));
  /** The part of that it draws at, never less than a pixel for each of the page's own. */
  const fine = () => Math.max(1 / full(), pace.ratio);
  function size() {
    const r = full() * fine(), w = Math.round(canvas.clientWidth * r), h = Math.round(canvas.clientHeight * r);
    if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
    return r;
  }

  function frame(now) {
    raf = requestAnimationFrame(frame);
    const t0 = performance.now(), dt = Math.min(0.1, (now - prev) / 1000 || 0), t = now / 1000, r = size(), view = [canvas.width, canvas.height];
    prev = now;
    if (!source || !view[0]) return;
    const fresh = source.fresh();
    if (fresh) {
      const [w, h] = source.size(canvas.clientWidth, canvas.clientHeight);
      if (source.paint) eye.draw(w, h, source.paint); else eye.take(source.el, w, h);
      watcher.see(now, seenAt ? (now - seenAt) / 1000 : 0);
      seenAt = now;
    }
    const t1 = performance.now();
    if (!eye.w) return;
    const scale = Math.max(view[0] / eye.w, view[1] / eye.h), fit = { scale, x: (view[0] - eye.w * scale) / 2, y: (view[1] - eye.h * scale) / 2 };
    const list = watcher.tracker.list().map((c) => ({ c, node: who(c.key) })).filter((l) => l.node);
    // the machine the phone points at gets the most room
    const mid = ({ c }) => Math.hypot(fit.x + c.x * scale - view[0] / 2, (fit.y + c.y * scale - view[1] * 0.56) * 0.6), most = view[1] * (view[0] > view[1] ? 0.52 : 0.47) / CAP.hi;
    const front = list.reduce((a, b) => (!a || mid(b) < mid(a) * (kept.get(b.node.name)?.front ? 1.25 : 1) ? b : a), null);
    down += ((list.length ? 1 : 0) - down) * (1 - Math.exp(-dt / 0.35));
    const order = [...list].sort((a, b) => mid(a) - mid(b)).map((l) => l.c);
    shown = list.map(({ c, node }) => {
      let k = kept.get(node.name);
      if (!k) kept.set(node.name, (k = { lamp: createLampOf(), born: now, near: 0, seen: 0, least: 54 }));
      // new here, or back after a while: they come on one after another, from the middle out
      if (now - k.seen > 1500) { k.born = now + 170 * order.indexOf(c); k.near = 0; k.melt = true; }
      k.seen = now; k.front = front?.node === node;
      k.near += ((k.front ? 1 : 0) - k.near) * (1 - Math.exp(-dt / 0.18));
      k.lamp.set(node);
      if (k.melt && now >= k.born) { k.lamp.cool(); k.melt = false; }
      const lit = clamp((now - k.born) / 700, 0, 1), grow = 1 - (1 - clamp((now - k.born) / 320, 0, 1)) ** 3;
      // as large as the box is, but never too small to read, nor too tall for the screen. From far off the one the phone
      // points at then covers a part of its neighbours, and the others give each other more room
      const apart = Math.min(...list.map((o) => (o.c === c ? Infinity : Math.hypot(o.c.x - c.x, o.c.y - c.y)))) * scale / r, least = mix(clamp(0.9 * apart, 42, 54), clamp(1.25 * apart, 62, 84), k.near);
      k.least += (least - k.least) * (1 - Math.exp(-dt / 0.25));
      const px = Math.min(Math.max(c.size * scale, k.least * r), Math.max(most, 54 * r)) * mix(0.6, 1, grow);
      k.small = px < (k.small ? 81 : 76) * r;
      return { c, node, k, px, at: [fit.x + c.x * scale, fit.y + c.y * scale], look: k.lamp.look(t, dt, { lit, yaw: c.yaw, alpha: c.alpha * grow, pick: pick?.node === node.name ? pick.key : null, words: words.of(node, k.small) }) };
    }).sort((a, b) => a.k.near - b.k.near);
    const lit = shown.map((s) => {
      const m = inverse(s.c.H), l = s.look.load;
      return m && { plane: m, color: [mix(0.62, 1.5, l), mix(0.30, 0.68, l), mix(1.25, 0.34, l)], power: s.look.on * s.look.alpha * mix(0.5, 0.85, l) };
    }).filter(Boolean);
    const paint = (up = shown) => {
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.viewport(0, 0, ...view);
      lamps.picture(eye.pic, [eye.w, eye.h], view, fit, down, lit);
      for (const s of up) lay(view, s.at, s.c.up, s.px, r, s.look);
    };
    paint();
    onSeen?.(shown, list);
    if (!fresh) return;
    const done = performance.now(), took = done - t0;
    pace.push(took, done);
    taken++;
    probe?.({ gl, eye, watcher, shown, fit, view, paint, track: t1 - t0, took });
  }

  return {
    gl, watcher, eye,
    set source(s) { source = s; seenAt = 0; watcher.forget(); pace = createPace(); }, get source() { return source; },
    start() { if (!raf) { prev = performance.now(); raf = requestAnimationFrame(frame); } },
    pause() { cancelAnimationFrame(raf); raf = 0; },
    setMachines(list) {
      // the tracker tells neighbours apart by all of their codes, also those it hasn't seen yet
      watcher.tracker.know(list.filter((n) => !machines.has(n.name)).map((n) => { const text = codeText(n.name, host); return { text, ...codeOf(text) }; }));
      read = true; machines = new Map(list.map((n) => [n.name, n]));
    },
    set pick(p) { pick = p; },
    repaint: () => words.stale(),
    /** How it keeps up: pictures since it opened, ms for one on the page and in the reader, and the part of the width drawn. */
    timings: () => ({ taken, page: pace.ms, reader: watcher.readMs, fine: fine() }),
    /** One lamp by itself, for the list: onto a 2D canvas. */
    portrait(ctx, lamp, t, dt, pick) {
      const { width: w, height: h } = ctx.canvas, px = h / (CAP.hi - BASE.lo + 0.3);
      if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.viewport(0, 0, w, h);
      gl.clearColor(0.051, 0.027, 0.086, 1);
      gl.clear(gl.COLOR_BUFFER_BIT);
      const node = lamp.node, look = lamp.look(t, dt, { yaw: 0.25 * Math.sin(t * 0.3), pick, words: words.of(node) });
      lay([w, h], [w * 0.46, h + (BASE.lo - 0.12) * px], [0, -1], px, w / (ctx.canvas.clientWidth || w), look);
      ctx.drawImage(canvas, 0, 0);
      return look;
    },
    shown: () => shown,
    /** A finger at x, y in CSS pixels: the pod under it, or the machine, or nothing. */
    tap(x, y) {
      const r = canvas.width / canvas.clientWidth, X = x * r, Y = y * r;
      for (const s of [...shown].reverse()) {
        const dx = X - s.at[0], dy = Y - s.at[1], [ux, uy] = s.c.up, q = [(-uy * dx + ux * dy) / s.px, (ux * dx + uy * dy) / s.px], slack = (12 * r) / s.px;
        if (q[1] < BASE.lo - slack || q[1] > CAP.hi + slack || Math.abs(q[0]) > Math.max(BASE.wide, glassAt(q[1])) + slack) continue;
        const best = q[1] > GLASS.lo - slack && s.node.pods ? hit(s.look.blobs, q, slack) : null;
        return onPick(s.node, best);
      }
      return onPick(null, null);
    },
  };
}

/** The blob at a point, or the nearest one a finger could have meant. */
export function hit(blobs, [x, y], slack) {
  let best = null, least = 1;
  for (const b of blobs) { const d = Math.hypot((x - b.x) / (b.w + slack), (y - b.y) / (b.h + slack)); if (d < least) { least = d; best = b.key; } }
  return best;
}
