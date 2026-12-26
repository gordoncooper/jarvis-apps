// The house kit: everything a game needs but the game. It owns the canvas, the clock, touch, keys,
// gamepad, sound, the title card, the score and the end, and in a trial it plays the game itself.
// A game is run again from the top of its file for every play, so none can carry old state over.
// kit.md is what a game may use; the page talks to it over one port (see `hello` at the bottom).

K.main = (meta, factory, lock) => {
  if (window.parent === window) return; // only ever inside the arcade's frame
  const win = window,
    doc = document,
    page = win.parent,
    TAU = Math.PI * 2;
  const raf = win.requestAnimationFrame.bind(win),
    clockNow = win.performance.now.bind(win.performance);
  // Bound here, before any game runs. A game may replace what every function and list inherits, `call` too, and would be
  // handed whatever the kit passes through it: so nothing of the page may go that way later on.
  const make = Document.prototype.createElement.bind(doc);
  const makeCanvas = (w, h) => {
    const c = make('canvas');
    c.width = Math.max(1, w);
    c.height = Math.max(1, h);
    return c;
  };
  const bitmap = win.createImageBitmap?.bind(win);
  const pads = win.navigator.getGamepads?.bind(win.navigator),
    vibrate = win.navigator.vibrate?.bind(win.navigator),
    takeKeys = win.focus.bind(win),
    touchy = win.matchMedia?.('(pointer: coarse)').matches ?? false;
  const Channel = win.MessageChannel,
    unique = win.crypto.getRandomValues(new Uint32Array(1))[0];
  const view = makeCanvas(1, 1),
    screen = view.getContext('2d', { alpha: false });
  doc.body.append(view);
  // Read through their own getters, since lock() takes the names away.
  const getter = (o, k) => {
    for (let p = o; p; p = Object.getPrototypeOf(p)) {
      const d = Object.getOwnPropertyDescriptor(p, k);
      if (d) return d.get ? d.get.bind(o) : () => o[k];
    }
    return () => undefined;
  };
  const [wide_, high_, dots_] = ['innerWidth', 'innerHeight', 'devicePixelRatio'].map((k) => getter(win, k)),
    hidden = getter(doc, 'hidden');
  const size = () => [wide_() || 1, high_() || 1, dots_() || 1];
  let [cw, ch, dpr] = size();
  const sound = K.sound();
  const FACE = 'Chicle',
    face = (px) => `${px}px ${FACE}, "Trebuchet MS", system-ui, sans-serif`;
  if (K.font && win.FontFace) {
    const f = new FontFace(
      FACE,
      Uint8Array.from(win.atob(K.font), (c) => c.charCodeAt(0)),
    );
    doc.fonts.add(f);
    f.load().catch(() => {});
  }

  let port = null,
    opts = {},
    trial = false; // trial: the robot is playing, hidden
  const tell = (t, more, move) => port?.postMessage({ t, ...more }, move || []);

  /* ---------- one play ---------- */
  let G = null; // the running game: { update, draw, score, pilot }
  let cfg = {},
    pal = K.palettes.dusk,
    W = 360,
    H = 640,
    S = 1,
    OX = 0,
    OY = 0;
  let state = 'loading'; // loading, ready, play, paused, ending, over, broken
  let g = screen,
    live = {},
    backdrop = null,
    loops = 0,
    plays = 0;
  let clock = 0,
    beats = 0,
    bpm = 120,
    usedAdd = false,
    endText = '',
    endWon = false,
    endT = 0;
  let parts,
    timers,
    tweens,
    pops,
    banner,
    stats,
    custom,
    camera,
    shake,
    flashC,
    flashT,
    hold,
    drift,
    slide,
    rng = K.random(1),
    marks,
    passed;
  const calm = () => opts.calm || false;

  const fit = () => {
    if (trial) return;
    [cw, ch, dpr] = size();
    dpr = Math.min(dpr, cw * ch > 9e5 ? 1.5 : 2.5);
    const w = Math.round(cw * dpr),
      h = Math.round(ch * dpr);
    if (view.width !== w || view.height !== h) {
      view.width = w;
      view.height = h;
    }
    place();
  };
  const place = () => {
    const vw = view.width,
      vh = view.height;
    S = Math.min(vw / W, vh / H);
    OX = (vw - W * S) / 2;
    OY = (vh - H * S) / 2;
    if (OY > 0 && W >= H) OY *= 0.7;
  };
  // A tall game gets the whole phone, so W is fixed and H is whatever this screen allows (a wide one the reverse).
  const measure = (kind) => {
    const r = view.height / view.width,
      lim = (v) => Math.round(Math.min(800, Math.max(580, v)));
    if (kind === 'wide') {
      H = 360;
      W = 1 / r >= 1.5 ? lim(360 / r) : 640;
    } else if (kind === 'square') {
      W = 480;
      H = 480;
    } else {
      W = 360;
      H = r >= 1.5 ? lim(360 * r) : 640;
    }
  };

  /* ---------- colours, numbers and options ---------- */
  const colour = (c, or = 'paper') => pal[c] || K.hues[c] || (typeof c === 'string' && c ? c : pal[or]);
  const good = (fn, names, vals) => {
    for (let i = 0; i < vals.length; i++)
      if (typeof vals[i] !== 'number' || !Number.isFinite(vals[i])) {
        if (trial)
          throw new TypeError(`${fn}() needs a number for ${names[i]}, but got ${typeof vals[i] === 'string' ? `"${vals[i]}"` : vals[i]}`);
        return false;
      }
    return true;
  };
  // Trailing arguments may come in any order: a string is the colour, a number the size, an object the rest.
  const extras = (list, numKey, o = {}) => {
    const keys = [].concat(numKey);
    for (const a of list)
      if (typeof a === 'string') {
        if (o.color === undefined) o.color = a;
        else if (/^(left|center|right)$/.test(a)) o.align = a;
      } else if (typeof a === 'number') {
        const k = keys.shift();
        if (k) o[k] = a;
      } else if (typeof a === 'boolean') o.fill = a;
      else if (a && typeof a === 'object') o = { ...o, ...a };
    if (o.colour !== undefined) o.color = o.colour;
    return o;
  };
  const paint = (o, or) => {
    // fill, outline and see-through, the same for every shape; path is already begun
    const a = o.alpha;
    if (a !== undefined) {
      g.save();
      g.globalAlpha *= Math.min(1, Math.max(0, +a || 0));
    }
    const line = o.outline === undefined ? (cfg.look === 'ink' ? 'ink' : null) : o.outline === true ? 'ink' : o.outline;
    if (o.glow) halo(o.gx, o.gy, (o.gr || 10) + (o.glow === true ? 14 : +o.glow || 0), o.color, 0.55);
    if (line) {
      g.strokeStyle = colour(line);
      g.lineWidth = (o.outlineWidth || 3) * 2;
      g.lineJoin = 'round';
      g.stroke();
    }
    g.fillStyle = colour(o.color, or);
    g.fill();
    if (a !== undefined) g.restore();
  };

  /* ---------- drawing ---------- */
  const halos = new Map();
  const halo = (x, y, r, c, a) => {
    c = colour(c, 'gold');
    let h = halos.get(c);
    if (!h) {
      h = makeCanvas(64, 64);
      const x2 = h.getContext('2d'),
        f = x2.createRadialGradient(32, 32, 0, 32, 32, 32);
      x2.fillStyle = c;
      x2.fillRect(0, 0, 1, 1);
      f.addColorStop(0, c);
      f.addColorStop(1, 'transparent');
      x2.clearRect(0, 0, 64, 64);
      x2.globalAlpha = 1;
      x2.fillStyle = f;
      x2.fillRect(0, 0, 64, 64);
      if (halos.size > 40) halos.clear();
      halos.set(c, h);
    }
    const was = g.globalCompositeOperation,
      al = g.globalAlpha;
    g.globalCompositeOperation = 'lighter';
    g.globalAlpha = al * Math.min(1, Math.max(0, a));
    g.drawImage(h, x - r, y - r, r * 2, r * 2);
    g.globalCompositeOperation = was;
    g.globalAlpha = al;
  };
  const rect = (x, y, w, h, ...m) => {
    if (!good('rect', ['x', 'y', 'width', 'height'], [x, y, w, h])) return;
    const o = extras(m, 'radius');
    if (w < 0) {
      x += w;
      w = -w;
    }
    if (h < 0) {
      y += h;
      h = -h;
    }
    if (o.angle) {
      g.save();
      g.translate(x + w / 2, y + h / 2);
      g.rotate(+o.angle || 0);
      x = -w / 2;
      y = -h / 2;
    }
    g.beginPath();
    const r = Math.min(+o.radius || 0, w / 2, h / 2);
    if (r > 0) g.roundRect(x, y, w, h, r);
    else g.rect(x, y, w, h);
    o.gx = x + w / 2;
    o.gy = y + h / 2;
    o.gr = Math.max(w, h) / 2;
    paint(o, 'hero');
    if (o.angle) g.restore();
  };
  const circle = (x, y, r, ...m) => {
    if (!good('circle', ['x', 'y', 'radius'], [x, y, r])) return;
    const o = extras(m);
    g.beginPath();
    g.arc(x, y, Math.max(0, r), 0, TAU);
    o.gx = x;
    o.gy = y;
    o.gr = r;
    paint(o, 'hero');
  };
  const ellipse = (x, y, rx, ry, ...m) => {
    if (!good('ellipse', ['x', 'y', 'rx', 'ry'], [x, y, rx, ry])) return;
    const o = extras(m, 'angle');
    g.beginPath();
    g.ellipse(x, y, Math.abs(rx), Math.abs(ry), +o.angle || 0, 0, TAU);
    o.gx = x;
    o.gy = y;
    o.gr = rx;
    paint(o, 'hero');
  };
  const pie = (x, y, r, from, to, ...m) => {
    if (!good('pie', ['x', 'y', 'radius', 'from', 'to'], [x, y, r, from, to])) return;
    const o = extras(m),
      turn = +o.angle || 0;
    g.beginPath();
    g.moveTo(x, y);
    g.arc(x, y, Math.max(0, r), from + turn, to + turn);
    g.closePath();
    o.gx = x;
    o.gy = y;
    o.gr = r;
    paint(o, 'hero');
  };
  const stroked = (o, width) => {
    g.save();
    if (o.alpha !== undefined) g.globalAlpha *= Math.min(1, Math.max(0, +o.alpha || 0));
    g.lineCap = g.lineJoin = 'round';
    if (o.glow) {
      // a wider, fainter stroke under the line
      g.save();
      g.globalCompositeOperation = 'lighter';
      g.globalAlpha *= 0.3;
      g.strokeStyle = colour(o.color);
      for (const more of [1, 0.5]) {
        g.lineWidth = width + (o.glow === true ? 14 : +o.glow || 0) * more;
        g.stroke();
      }
      g.restore();
    }
    if (cfg.look === 'ink' && o.outline !== false) {
      g.strokeStyle = pal.ink;
      g.lineWidth = width + 6;
      g.stroke();
    }
    g.strokeStyle = colour(o.color);
    g.lineWidth = width;
    g.stroke();
    g.restore();
  };
  const ring = (x, y, r, ...m) => {
    if (!good('ring', ['x', 'y', 'radius'], [x, y, r])) return;
    const o = extras(m, 'width');
    g.beginPath();
    g.arc(x, y, Math.max(0, r), 0, TAU);
    stroked(o, o.width || 4);
  };
  const line = (x1, y1, x2, y2, ...m) => {
    if (!good('line', ['x1', 'y1', 'x2', 'y2'], [x1, y1, x2, y2])) return;
    const o = extras(m, 'width');
    g.beginPath();
    g.moveTo(x1, y1);
    g.lineTo(x2, y2);
    stroked(o, o.width || 4);
  };
  const flat = (pts) =>
    typeof pts?.[0] === 'number'
      ? pts.reduce((a, v, i) => (i % 2 ? a[a.length - 1].push(v) : a.push([v]), a), [])
      : (pts || []).map((p) => (Array.isArray(p) ? p : [p?.x, p?.y]));
  const poly = (pts, ...m) => {
    const P = flat(pts);
    if (P.length < 2) return;
    for (const p of P) if (!good('poly', ["a point's x", "a point's y"], p)) return;
    const o = extras(m, 'width'),
      [xs, ys] = [P.map((p) => p[0]), P.map((p) => p[1])],
      [left, right, top, bottom] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
    o.gx = (left + right) / 2;
    o.gy = (top + bottom) / 2;
    o.gr = Math.max(right - left, bottom - top) / 2;
    g.save();
    if (o.angle) {
      g.translate(o.gx, o.gy);
      g.rotate(+o.angle || 0);
      g.translate(-o.gx, -o.gy);
    }
    g.beginPath();
    P.forEach((p, i) => (i ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1])));
    if (o.open) stroked(o, o.width || 4);
    else {
      g.closePath();
      paint(o, 'hero');
    }
    g.restore();
  };
  const path = (pts, ...m) => poly(pts, ...m, { open: true });

  const lum = (h) => {
    if (!/^#[0-9a-f]{6}$/i.test(h)) return 0.5;
    const n = parseInt(h.slice(1), 16);
    return ((n >> 16) * 0.3 + ((n >> 8) & 255) * 0.59 + (n & 255) * 0.11) / 255;
  };
  const text = (str, x, y, ...m) => {
    if (!good('text', ['x', 'y'], [x, y])) return;
    const o = extras(m, 'size'),
      px = Math.max(6, Math.min(200, +o.size || 24));
    str = String(str);
    g.save();
    if (o.alpha !== undefined) g.globalAlpha *= Math.min(1, Math.max(0, +o.alpha || 0));
    if (o.angle) {
      g.translate(x, y);
      g.rotate(+o.angle || 0);
      x = 0;
      y = 0;
    }
    g.font = face(px);
    g.textAlign = /^(left|right|center)$/.test(o.align) ? o.align : 'center';
    g.textBaseline = 'middle';
    g.lineJoin = 'round';
    const c = colour(o.color),
      max = +o.max || W * 1.2,
      rows = str.split('\n');
    if (o.glow) halo(x, y, px * 0.9 + (o.glow === true ? 14 : +o.glow || 0), o.color, 0.5);
    rows.forEach((row, i) => {
      const Y = y + (i - (rows.length - 1) / 2) * px * 1.1 + px * 0.04;
      if (o.outline !== false && px >= 15) {
        g.strokeStyle = o.outline && o.outline !== true ? colour(o.outline) : lum(c) > 0.5 ? pal.ink : pal.paper;
        g.lineWidth = px * 0.2;
        g.strokeText(row, x, Y, max);
      }
      g.fillStyle = c;
      g.fillText(row, x, Y, max);
    });
    g.restore();
  };
  const textWidth = (str, px = 24) => {
    g.save();
    g.font = face(px);
    const w = g.measureText(String(str)).width;
    g.restore();
    return w;
  };

  /* ---------- sprites ---------- */
  const paths = {},
    inks = new Map();
  const list = (name) => paths[name] || (paths[name] = K.sprites[name].map(([f, d, w]) => [f, new Path2D(d), w]));
  const names = Object.keys(K.sprites),
    known = Object.create(null);
  const drawing = (name) => {
    if (known[name] !== undefined) return known[name];
    const w = String(name)
      .toLowerCase()
      .replace(/[^a-z0-9]/g, '');
    const one = w.replace(/s$/, ''),
      has = (o, k) => Object.hasOwn(o, k);
    return (known[name] = has(K.sprites, w) ? w : has(K.alias, w) ? K.alias[w] : has(K.alias, one) ? K.alias[one] : K.near(name, names));
  };
  const lay = (x, shapes, tint) => {
    const main = shapes[0][0],
      c = (k) => (tint && k === main ? colour(tint) : colour(k));
    x.lineCap = x.lineJoin = 'round';
    if (cfg.look === 'ink') {
      x.strokeStyle = pal.ink;
      for (const [, p, w] of shapes) {
        x.lineWidth = (w || 0) + 9;
        x.stroke(p);
      }
    }
    for (const [k, p, w] of shapes)
      if (w) {
        x.lineWidth = w;
        x.strokeStyle = c(k);
        x.stroke(p);
      } else {
        x.fillStyle = c(k);
        x.fill(p);
      }
  };
  // Drawn once per size and colour, then stamped.
  const stamp = (name, px, tint) => {
    const s = Math.min(512, Math.max(16, Math.ceil(px / 12) * 12)),
      key = `${name}|${s}|${tint || ''}`;
    let c = inks.get(key);
    if (!c) {
      const m = Math.ceil(s * 0.08);
      c = makeCanvas(s + m * 2, s + m * 2);
      const x = c.getContext('2d');
      x.translate(m, m);
      x.scale(s / 100, s / 100);
      lay(x, list(name), tint);
      c.pad = m / s;
      if (inks.size > 160) inks.clear();
      inks.set(key, c);
    }
    return c;
  };
  // Something nobody has drawn becomes a round little creature in a colour of its own.
  const stranger = (name) => {
    const r = K.random(name),
      c = ['hero', 'foe', 'good', 'gold'][Math.floor(r() * 4)],
      ear = r();
    circle(0, 6, 40, c);
    if (ear < 0.4) {
      circle(-26, -26, 12, c);
      circle(26, -26, 12, c);
    } else if (ear < 0.7)
      (poly(
        [
          [-34, -16],
          [-26, -46],
          [-8, -30],
        ],
        c,
      ),
        poly(
          [
            [34, -16],
            [26, -46],
            [8, -30],
          ],
          c,
        ));
    circle(-14, 0, 9, 'paper');
    circle(14, 0, 9, 'paper');
    circle(-12, 1, 4.5, 'ink');
    circle(16, 1, 4.5, 'ink');
    pie(0, 16, 12, 0, Math.PI, 'ink');
  };
  let deep = 0;
  const sprite = (name, x, y, ...m) => {
    if (!good('sprite', ['x', 'y'], [x, y])) return;
    const o = extras(m, ['size', 'angle']);
    let sz = o.size ?? 48;
    if (typeof sz !== 'number' || !Number.isFinite(sz)) {
      good('sprite', ['size'], [sz]);
      return;
    }
    const q = Math.min(0.6, Math.max(-0.6, +o.squash || 0)),
      tint = o.tint || o.color,
      mine = custom[name],
      id = mine ? null : drawing(name);
    g.save();
    if (o.alpha !== undefined) g.globalAlpha *= Math.min(1, Math.max(0, +o.alpha || 0));
    if (o.glow) halo(x, y, sz * (0.75 + (o.glow === true ? 0 : +o.glow / 100 || 0)), tint || 'gold', 0.6);
    g.translate(x, y);
    if (o.angle) g.rotate(+o.angle || 0);
    g.scale((o.flip || o.flipX ? -1 : 1) * (1 + q), (o.flipY ? -1 : 1) * (1 - q));
    if (id) {
      const c = stamp(id, sz * S * (camera.zoom || 1), tint),
        p = sz * c.pad;
      g.drawImage(c, -sz / 2 - p, -sz / 2 - p, sz + p * 2, sz + p * 2);
    } else if (deep < 4) {
      g.scale(sz / 100, sz / 100);
      deep++;
      try {
        if (mine) mine(tint);
        else stranger(String(name));
      } finally {
        deep--;
      }
    }
    g.restore();
  };
  const shape = (name, fn) => {
    if (typeof fn === 'function') custom[name] = fn;
  };

  /* ---------- fireworks ---------- */
  const add = (p) => {
    if (parts.length < 420) parts.push(p);
  };
  const burst = (x, y, ...m) => {
    if (!good('burst', ['x', 'y'], [x, y])) return;
    const o = extras(m, ['count', 'speed']),
      n = Math.min(80, Math.max(1, +o.count || 14)),
      v = +o.speed || 170;
    for (let i = 0; i < n; i++) {
      const a = rng() * TAU,
        s = v * (0.25 + rng() * 0.9);
      add({
        x,
        y,
        vx: Math.cos(a) * s,
        vy: Math.sin(a) * s,
        r: (+o.size || 5) * (0.5 + rng()),
        c: o.color || (i % 3 ? 'gold' : 'paper'),
        t: 0,
        d: (+o.time || 0.55) * (0.6 + rng() * 0.7),
        gy: o.gravity ?? 260,
        sq: i % 2,
      });
    }
    if (n > 6) add({ x, y, vx: 0, vy: 0, r: (+o.size || 5) * 5, c: o.color || 'paper', t: 0, d: 0.22, ring: 1, gy: 0 });
  };
  const trail = (x, y, ...m) => {
    if (!good('trail', ['x', 'y'], [x, y])) return;
    const o = extras(m, 'size');
    add({ x, y, vx: 0, vy: 0, r: +o.size || 6, c: o.color || 'paper', t: 0, d: +o.time || 0.4, gy: 0, a: 0.7, back: 1 });
  };
  const confetti = (n = 90) => {
    for (let i = 0; i < n; i++)
      add({
        x: camera.x + (rng() - 0.5) * W,
        y: camera.y - H * (0.5 + rng() * 0.5),
        vx: (rng() - 0.5) * 90,
        vy: 90 + rng() * 170,
        r: 4 + rng() * 5,
        c: ['hero', 'gold', 'good', 'foe', 'paper'][i % 5],
        t: 0,
        d: 2.6,
        gy: 70,
        sq: 1,
        spin: rng() * 9,
      });
  };
  const pop = (str, x, y, ...m) => {
    if (typeof x !== 'number') {
      x = W / 2;
      y = H / 3;
    }
    if (!good('pop', ['x', 'y'], [x, y])) return;
    const o = extras(m, 'size');
    if (pops.length < 30) pops.push({ s: String(str), x, y, t: 0, c: o.color || 'gold', z: +o.size || 24 });
  };
  const say = (str, secs = 1.3) => {
    banner = { s: String(str), t: 0, d: Math.min(6, Math.max(0.5, +secs || 1.3)) };
  };
  const spend = (dt) => {
    for (const p of parts) {
      p.t += dt;
      p.vy += p.gy * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
    }
    if (parts.length) parts = parts.filter((p) => p.t < p.d);
    for (const p of pops) p.t += dt;
    pops = pops.filter((p) => p.t < 0.9);
    if (banner && (banner.t += dt) > banner.d) banner = null;
    shake = Math.max(0, shake - dt * 2.4);
    flashT = Math.max(0, flashT - dt * 4);
  };
  const sparks = (back) => {
    for (const p of parts)
      if (!!p.back === back) {
        const k = 1 - p.t / p.d;
        g.globalAlpha = (p.a || 1) * (p.ring ? k : 1);
        g.fillStyle = g.strokeStyle = colour(p.c);
        if (p.ring) {
          g.lineWidth = 5 * k;
          g.beginPath();
          g.arc(p.x, p.y, p.r * (1.6 - k), 0, TAU);
          g.stroke();
        } else if (p.sq) {
          const r = p.r * (p.spin ? 1 : k);
          g.save();
          g.translate(p.x, p.y);
          g.rotate((p.spin || 3) * p.t * 2);
          g.fillRect(-r, -r * (p.spin ? 0.55 : 1), r * 2, r * 2 * (p.spin ? 0.55 : 1));
          g.restore();
        } else {
          g.beginPath();
          g.arc(p.x, p.y, p.r * k, 0, TAU);
          g.fill();
        }
      }
    g.globalAlpha = 1;
  };

  // Night with holes in it: dark(0.9, [{ x, y, r }]).
  let shade = null;
  const dark = (amount = 0.8, holes = []) => {
    const w = Math.ceil(W / 3),
      h = Math.ceil(H / 3);
    if (!shade || shade.width !== w || shade.height !== h) shade = makeCanvas(w, h);
    const x = shade.getContext('2d');
    x.globalCompositeOperation = 'source-over';
    x.clearRect(0, 0, w, h);
    x.globalAlpha = Math.min(1, Math.max(0, +amount || 0));
    x.fillStyle = pal.ink;
    x.fillRect(0, 0, w, h);
    x.globalAlpha = 1;
    x.globalCompositeOperation = 'destination-out';
    for (const l of [].concat(holes)) {
      const r = (l.r || 60) / 3,
        X = (l.x - camera.x + W / 2) / 3,
        Y = (l.y - camera.y + H / 2) / 3;
      if (!Number.isFinite(X + Y + r) || r <= 0) continue;
      const f = x.createRadialGradient(X, Y, r * 0.25, X, Y, r);
      f.addColorStop(0, '#000');
      f.addColorStop(1, 'transparent');
      x.fillStyle = f;
      x.fillRect(X - r, Y - r, r * 2, r * 2);
    }
    g.save();
    base();
    g.drawImage(shade, 0, 0, W, H);
    g.restore();
  };
  const hud = (fn) => {
    g.save();
    base();
    try {
      fn();
    } finally {
      g.restore();
    }
  };

  /* ---------- helpers ---------- */
  const rnd = (a = 1, b) => (b === undefined ? rng() * a : a + rng() * (b - a));
  const rint = (a, b) => {
    if (b === undefined) {
      b = a;
      a = 0;
    }
    return Math.floor(a + rng() * (b - a + 1));
  };
  const pick = (...a) => {
    const l = a.length > 1 ? a : typeof a[0] === 'string' ? a : a[0] || [];
    return l[Math.floor(rng() * l.length)];
  };
  const shuffle = (l) => {
    for (let i = l.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      [l[i], l[j]] = [l[j], l[i]];
    }
    return l;
  };
  const chance = (p) => rng() < p;
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
  const lerp = (a, b, t) => a + (b - a) * t;
  const mid = (o) => (o && o.w !== undefined && o.r === undefined ? [o.x + o.w / 2, o.y + o.h / 2] : [o?.x, o?.y]);
  const four = (a) => (a.length >= 4 ? a : [...mid(a[0]), ...mid(a[1])]);
  const dist = (...a) => {
    const [x, y, u, v] = four(a);
    return Math.hypot(u - x, v - y);
  };
  const angle = (...a) => {
    const [x, y, u, v] = four(a);
    return Math.atan2(v - y, u - x);
  };
  const hit = (a, b, slack = 0) => {
    if (!a || !b) return false;
    const box = (o) => o.r === undefined && o.w !== undefined;
    if (box(a) && box(b)) return a.x < b.x + b.w + slack && b.x < a.x + a.w + slack && a.y < b.y + b.h + slack && b.y < a.y + a.h + slack;
    if (box(a)) return hit(b, a, slack);
    const r = (a.r || 0) + slack;
    if (box(b)) return Math.hypot(a.x - clamp(a.x, b.x, b.x + b.w), a.y - clamp(a.y, b.y, b.y + b.h)) < Math.max(r, 0.01);
    return Math.hypot(a.x - b.x, a.y - b.y) < r + (b.r || 0);
  };
  const ramp = (a, b, secs = 60) => a + (b - a) * Math.min(1, clock / secs);
  const wave = (speed = 1, size = 1, shift = 0) => Math.sin(clock * speed * TAU + shift) * size;
  const EASE = {
    linear: (t) => t,
    in: (t) => t * t,
    out: (t) => 1 - (1 - t) ** 2,
    inout: (t) => (t < 0.5 ? 2 * t * t : 1 - (2 - 2 * t) ** 2 / 2),
    back: (t) => 1 + 2.7 * (t - 1) ** 3 + 1.7 * (t - 1) ** 2,
    bounce: (t) => {
      const n = 7.5625,
        d = 2.75;
      if (t < 1 / d) return n * t * t;
      if (t < 2 / d) return n * (t -= 1.5 / d) * t + 0.75;
      if (t < 2.5 / d) return n * (t -= 2.25 / d) * t + 0.9375;
      return n * (t -= 2.625 / d) * t + 0.984375;
    },
    elastic: (t) => (t <= 0 ? 0 : t >= 1 ? 1 : 2 ** (-10 * t) * Math.sin(((t * 10 - 0.75) * TAU) / 3) + 1),
  };
  const ease = (t, kind = 'out') => (EASE[kind] || EASE.out)(clamp(+t || 0, 0, 1));
  const every = (secs, fn) => {
    if (typeof secs === 'function') [secs, fn] = [fn, secs];
    const t = { left: typeof secs === 'function' ? secs() : +secs || 0.02, secs, fn, again: true };
    timers.push(t);
    return t;
  };
  const after = (secs, fn) => {
    if (typeof secs === 'function') [secs, fn] = [fn, secs];
    const t = { left: +secs || 0, fn };
    timers.push(t);
    return t;
  };
  const stop = (t) => {
    if (t) t.off = true;
  };
  const tween = (o, to, secs = 0.3, kind = 'out', done) => {
    if (typeof kind === 'function') [kind, done] = ['out', kind];
    if (!o || !to) return;
    const from = {};
    for (const k in to) from[k] = +o[k] || 0;
    tweens.push({ o, to, from, t: 0, d: Math.max(0.001, +secs || 0.3), k: EASE[kind] || EASE.out, done });
  };
  const each = (l, fn) => {
    if (!Array.isArray(l)) return;
    for (const it of [...l]) fn(it, l.indexOf(it));
    for (let i = l.length - 1; i >= 0; i--) {
      const it = l[i];
      if (it && (it.gone || it.dead)) l.splice(i, 1);
    }
  };
  const remove = (l, it) => {
    const i = l.indexOf(it);
    if (i >= 0) l.splice(i, 1);
  };
  // Gravity, floors, walls and ceilings for a box { x, y, w, h, vx, vy }. Says whether it stands.
  const walk = (b, solids, dt, o = {}) => {
    b.vx = +b.vx || 0;
    b.vy = Math.min(o.max ?? 900, (+b.vy || 0) + (o.gravity ?? 1500) * dt);
    b.ground = false;
    b.wall = 0;
    b.roof = false;
    b.on = null;
    const n = Math.max(1, Math.ceil((Math.max(Math.abs(b.vx), Math.abs(b.vy)) * dt) / Math.max(4, Math.min(b.w, b.h) / 2))),
      t = dt / n;
    for (let i = 0; i < n; i++) {
      b.x += b.vx * t;
      for (const s of solids)
        if (!s.oneWay && !s.gone && hit(b, s)) {
          if (b.vx > 0) {
            b.x = s.x - b.w;
            b.wall = 1;
          } else if (b.vx < 0) {
            b.x = s.x + s.w;
            b.wall = -1;
          }
          b.vx = 0;
        }
      const foot = b.y + b.h;
      b.y += b.vy * t;
      for (const s of solids)
        if (!s.gone && hit(b, s)) {
          if (b.vy > 0 && (!s.oneWay || foot <= s.y + 1)) {
            b.y = s.y - b.h;
            b.vy = 0;
            b.ground = true;
            b.on = s;
          } else if (b.vy < 0 && !s.oneWay) {
            b.y = s.y + s.h;
            b.vy = 0;
            b.roof = true;
          }
        }
    }
    return b.ground;
  };
  const grid = (cols, rows, o = {}) => {
    const top = o.top ?? (W < H ? 130 : 86), // under the score
      bottom = o.bottom ?? 40,
      size = o.size || Math.floor(Math.min((W - 24) / cols, (H - top - bottom) / rows)),
      x = o.x ?? (W - size * cols) / 2,
      y = o.y ?? top + (H - top - bottom - size * rows) / 2;
    const cells = Array.from({ length: rows }, () => Array(cols).fill(o.fill ?? null)),
      has = (c, r) => c >= 0 && r >= 0 && c < cols && r < rows;
    const me = {
      cols,
      rows,
      size,
      x,
      y,
      w: size * cols,
      h: size * rows,
      cells,
      has,
      cx: (c) => x + (c + 0.5) * size,
      cy: (r) => y + (r + 0.5) * size,
      get: (c, r) => (has(c, r) ? cells[r][c] : undefined),
      set: (c, r, v) => {
        if (has(c, r)) cells[r][c] = v;
      },
      at: (px, py) => {
        const c = Math.floor((px - x) / size),
          r = Math.floor((py - y) / size);
        return has(c, r) ? { c, r } : null;
      },
      each: (fn) => {
        for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) fn(cells[r][c], c, r);
      },
      around: (c, r, diagonal) =>
        [
          [1, 0],
          [-1, 0],
          [0, 1],
          [0, -1],
          ...(diagonal
            ? [
                [1, 1],
                [1, -1],
                [-1, 1],
                [-1, -1],
              ]
            : []),
        ]
          .map(([a, b]) => ({ c: c + a, r: r + b }))
          .filter((p) => has(p.c, p.r)),
    };
    return me;
  };

  /* ---------- hands: touch, mouse, keys and gamepad become one `input` ---------- */
  const keys = new Set(),
    ptr = { x: 180, y: 320, sx: 0, sy: 0, down: false, id: null, moved: false, t: 0 },
    stick = { id: null, x: 0, y: 0, dx: 0, dy: 0 },
    holds = new Set(); // every finger, key and button now pressing, so none can be left behind
  let tapped = false,
    carried = false, // the press that started the play is still down
    flick = '',
    buzz = 0,
    usesTouch = touchy,
    cursor = 0,
    padWas = false,
    padDirs = '',
    robot = null;
  const raw = { x: 180, y: 320, fromX: 180, fromY: 320, tap: false, hold: false, release: false, dx: 0, dy: 0, swipe: '' };
  const toView = (x, y) => [(x * dpr - OX) / S, (y * dpr - OY) / S];
  const KEY = {
    ArrowLeft: 'left',
    KeyA: 'left',
    ArrowRight: 'right',
    KeyD: 'right',
    ArrowUp: 'up',
    KeyW: 'up',
    ArrowDown: 'down',
    KeyS: 'down',
    Space: 'a',
    Enter: 'a',
    KeyX: 'a',
    KeyJ: 'a',
    NumpadEnter: 'a',
  };
  const scheme = () => cfg.controls;
  const act = () => {
    // a press on a card: start, or carry on
    if (state === 'ready' && clockNow() - shown > 180) begin();
    else if (state === 'paused') resume();
    else if (state === 'over') tell('press');
  };
  let shown = 0;
  const on = (type, fn) => win.addEventListener(type, fn, { passive: false });
  const push = (who) => {
    holds.add(who);
    tapped = true;
  };
  // Holding on from the title card counts as holding, in a game of one button. It's no tap, and letting go is no release.
  const carry = (who) => {
    act();
    if (state !== 'play' || scheme() !== 'tap') return;
    holds.add(who);
    carried = true;
  };
  on('pointerdown', (e) => {
    e.preventDefault(); // which also stops the press from bringing the keyboard here
    takeKeys();
    usesTouch = e.pointerType !== 'mouse';
    cursor = 0;
    sound.wake();
    if (state !== 'play') return carry(e.pointerId);
    const [x, y] = toView(e.clientX, e.clientY),
      c = scheme();
    if (c === 'stick' && usesTouch) {
      const side = e.clientX < cw * (cfg.button ? 0.6 : 1);
      if (side && stick.id === null) {
        stick.id = e.pointerId;
        stick.x = e.clientX;
        stick.y = e.clientY;
        stick.dx = stick.dy = 0;
        return;
      }
      return push(e.pointerId);
    }
    // A second finger is a second press; steering and swiping follow whichever finger came last.
    if (ptr.id !== null && c !== 'steer' && c !== 'swipe') return push(e.pointerId);
    Object.assign(ptr, { x, y, sx: x, sy: y, down: true, id: e.pointerId, moved: false });
    if (c !== 'swipe' && c !== 'steer') push(e.pointerId);
  });
  on('pointermove', (e) => {
    if (e.pointerId === stick.id) {
      const r = 46,
        dx = e.clientX - stick.x,
        dy = e.clientY - stick.y,
        d = Math.hypot(dx, dy);
      stick.dx = d < 6 ? 0 : dx / Math.max(r, d);
      stick.dy = d < 6 ? 0 : dy / Math.max(r, d);
      if (d > r * 1.5) {
        stick.x += dx * (1 - (r * 1.5) / d);
        stick.y += dy * (1 - (r * 1.5) / d);
      }
      return;
    }
    if (ptr.id !== null && e.pointerId !== ptr.id) return;
    [ptr.x, ptr.y] = toView(e.clientX, e.clientY);
    if (e.pointerType === 'mouse') cursor = 0;
    if (ptr.down && scheme() === 'swipe' && !ptr.moved) {
      const dx = ptr.x - ptr.sx,
        dy = ptr.y - ptr.sy;
      if (Math.hypot(dx, dy) > 22) {
        ptr.moved = true;
        flick = Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 'right' : 'left') : dy > 0 ? 'down' : 'up';
      }
    }
  });
  const lift = (e) => {
    if (e.pointerId === stick.id) {
      stick.id = null;
      stick.dx = stick.dy = 0;
    }
    holds.delete(e.pointerId);
    if (e.pointerId === ptr.id) {
      ptr.id = null;
      ptr.down = false;
      if (scheme() === 'swipe' && !ptr.moved && e.type === 'pointerup') tapped = true;
    }
  };
  on('pointerup', lift);
  on('pointercancel', lift);
  const key = (code, down, again) => {
    if ((code === 'Escape' || code === 'KeyP') && down && !again)
      return state === 'play' ? pause() : state === 'paused' ? resume() : tell('leave');
    const k = KEY[code];
    if (!k) return;
    if (!down) {
      keys.delete(code);
      holds.delete(code);
      return;
    }
    if (again || keys.has(code)) return;
    sound.wake();
    if (state !== 'play') return k === 'a' && carry(code);
    keys.add(code);
    usesTouch = false;
    cursor = 1;
    if (k === 'a') push(code);
    else flick = k;
  };
  on('keydown', (e) => {
    if (KEY[e.code] || e.code === 'Escape') e.preventDefault();
    key(e.code, true, e.repeat);
  });
  on('keyup', (e) => key(e.code, false));
  const letGo = () => {
    keys.clear();
    holds.clear();
    ptr.down = false;
    ptr.id = stick.id = null;
    stick.dx = stick.dy = 0;
    tapped = carried = false;
    flick = '';
  };
  on('blur', () => {
    letGo();
  });
  on('contextmenu', (e) => e.preventDefault());
  on('touchstart', (e) => e.preventDefault());
  doc.addEventListener('visibilitychange', () => {
    if (hidden() && state === 'play' && !trial) pause();
  });
  on('resize', () => {
    const tallBefore = ch > cw;
    fit();
    if (state === 'ready' && ch > cw !== tallBefore) ready(); // turned before the start: set out for the new shape
  });
  // Some browsers throw where others say there are none. One refusal is an answer: it isn't asked again.
  let refused = !pads;
  const listPads = () => {
    if (refused) return [];
    try {
      return pads() || [];
    } catch {
      refused = true;
      return [];
    }
  };
  let beginsWas = false;
  const gamepad = () => {
    let dx = 0,
      dy = 0,
      a = false,
      begins = false; // the Start button
    if (!trial)
      for (const p of listPads())
        if (p?.connected) {
          const b = (i) => p.buttons[i]?.pressed;
          const ax = p.axes[0] || 0,
            ay = p.axes[1] || 0;
          dx += Math.abs(ax) > 0.2 ? ax : 0;
          dy += Math.abs(ay) > 0.2 ? ay : 0;
          dx += (b(15) ? 1 : 0) - (b(14) ? 1 : 0);
          dy += (b(13) ? 1 : 0) - (b(12) ? 1 : 0);
          a ||= b(0) || b(1) || b(2) || b(3);
          begins ||= b(9);
        }
    if (begins && !beginsWas) {
      if (state === 'play') pause();
      else act();
    }
    beginsWas = begins;
    return [clamp(dx, -1, 1), clamp(dy, -1, 1), a];
  };
  const pollPad = () => {
    const [dx, dy, a] = gamepad();
    if (a && !padWas) {
      if (state === 'play') {
        push('pad');
        cursor = 1;
        usesTouch = false;
      } else act();
    }
    if (!a) holds.delete('pad');
    padWas = a;
    const d = Math.abs(dx) > 0.6 ? (dx > 0 ? 'right' : 'left') : Math.abs(dy) > 0.6 ? (dy > 0 ? 'down' : 'up') : '';
    if (d && d !== padDirs) flick = d;
    padDirs = d;
    return [dx, dy];
  };
  let padNow = [0, 0];
  const world = (x, y) => [
    (clamp(x, 0, W) - W / 2) / (camera.zoom || 1) + camera.x,
    (clamp(y, 0, H) - H / 2) / (camera.zoom || 1) + camera.y,
  ];
  const read = (dt) => {
    const was = raw.hold;
    if (robot) {
      robot(dt);
      raw.release = was && !raw.hold;
      return;
    }
    const down = (k) => {
      for (const c of keys) if (KEY[c] === k) return 1;
      return 0;
    };
    let dx = down('right') - down('left') + padNow[0] + stick.dx,
      dy = down('down') - down('up') + padNow[1] + stick.dy;
    if (scheme() === 'steer' && ptr.down) dx += ptr.x < W / 2 ? -1 : 1;
    const n = Math.hypot(dx, dy);
    if (n > 1) {
      dx /= n;
      dy /= n;
    }
    if (cursor && /drag|point/.test(scheme()) && n) {
      ptr.x = clamp(ptr.x + dx * 340 * dt, 0, W);
      ptr.y = clamp(ptr.y + dy * 340 * dt, 0, H);
    }
    raw.dx = dx;
    raw.dy = dy;
    [raw.x, raw.y] = world(ptr.x, ptr.y);
    raw.tap = tapped;
    raw.hold = holds.size > 0 || tapped;
    raw.release = was && !raw.hold && !carried;
    if (!raw.hold || tapped) carried = false;
    if (tapped && !ptr.down) [ptr.sx, ptr.sy] = [ptr.x, ptr.y]; // a key presses where the cursor is
    if (raw.hold || raw.release) {
      // The finger may be beside the board, where x and y stop at its edge. The pull from start to finger is always the true one.
      raw.fromX = raw.x - (ptr.x - ptr.sx) / (camera.zoom || 1);
      raw.fromY = raw.y - (ptr.y - ptr.sy) / (camera.zoom || 1);
    }
    raw.swipe = flick;
    tapped = false;
    flick = '';
  };
  // What a game sees. Words other kits use work too; in a trial, a word that means nothing is an error.
  const words = {
    action: 'tap',
    fire: 'tap',
    jump: 'tap',
    press: 'tap',
    pressed: 'tap',
    click: 'tap',
    clicked: 'tap',
    a: 'tap',
    space: 'tap',
    held: 'hold',
    holding: 'hold',
    isDown: 'hold',
    released: 'release',
    let: 'release',
    startX: 'fromX',
    startY: 'fromY',
    mx: 'x',
    my: 'y',
    horizontal: 'dx',
    vertical: 'dy',
    axisX: 'dx',
    axisY: 'dy',
  };
  const input = new Proxy(
    {},
    {
      get: (_, k) => {
        if (typeof k !== 'string') return undefined;
        if (Object.hasOwn(raw, k)) return raw[k];
        if (Object.hasOwn(words, k)) return raw[words[k]];
        if (k === 'left') return raw.dx < -0.4;
        if (k === 'right') return raw.dx > 0.4;
        if (k === 'up') return raw.dy < -0.4;
        if (k === 'down') return raw.dy > 0.4;
        if (trial && k !== 'toJSON')
          throw new TypeError(`input has no "${k}". It has x, y, tap, hold, release, dx, dy, swipe, fromX, fromY`);
        return undefined;
      },
      set: () => true,
    },
  );

  /* ---------- the game's own words ---------- */
  // A game may add to `score` itself, use addScore, or keep a `score` of its own: all three count.
  const score = () => {
    const ours = +live.getScore() || 0,
      own = +G?.score?.() || 0;
    return own && own !== ours ? own : ours;
  };
  const addScore = (n = 1, x, y, ...m) => {
    if (state === 'ending') return;
    n = +n || 0;
    usedAdd = true;
    live.setScore((+live.getScore() || 0) + n);
    marks.bump = 1;
    if (typeof x === 'number' && typeof y === 'number') pop((n > 0 ? '+' : '') + n, x, y, ...m);
  };
  const stat = (label, value) => {
    label = String(label);
    if (value === undefined || value === null) stats.delete(label);
    else if (stats.has(label) || stats.size < 4) stats.set(label, value);
  };
  const end = (won, msg) => {
    if (state !== 'play') return;
    state = 'ending';
    endWon = won;
    endText = msg && typeof msg !== 'object' ? String(msg).slice(0, 60) : '';
    endT = 0;
    if (won) {
      confetti();
      sound.sfx('win');
    } else {
      shake = Math.max(shake, 0.8);
      flashC = 'foe';
      flashT = 0.5;
      sound.sfx('lose');
    }
    sound.music(null);
    sound.hush();
    letGo();
    if (vibrate && usesTouch && !trial)
      try {
        vibrate(won ? [40, 60, 40] : 120);
      } catch {}
  };
  const settings = (o) => {
    if (!o || typeof o !== 'object') return;
    const s = (v, d) => (typeof v === 'string' ? v.toLowerCase().trim() : d);
    cfg.title = String(o.title ?? meta.title ?? 'Untitled').slice(0, 40);
    cfg.how = String(o.how ?? '').slice(0, 120);
    cfg.button = o.button ? String(o.button).slice(0, 10) : '';
    cfg.look = s(o.look, 'flat');
    cfg.controls = K.near(s(o.controls, 'tap'), K.controls) || 'tap';
    cfg.view = K.near(s(o.view, 'tall'), ['tall', 'wide', 'square']) || 'tall';
    if (o.colors && typeof o.colors === 'object') {
      cfg.colors = 'dusk';
      pal = {
        ...K.palettes.dusk,
        ...Object.fromEntries(Object.entries(o.colors).filter(([k, v]) => k in K.palettes.dusk && /^#[0-9a-f]{3,8}$/i.test(v))),
      };
    } else {
      cfg.colors = K.near(s(o.colors ?? o.palette, 'dusk'), Object.keys(K.palettes)) || 'dusk';
      pal = K.palettes[cfg.colors];
    }
    cfg.backdrop = K.near(s(o.backdrop, 'plain'), Object.keys(K.backdrops)) || 'plain';
    backdrop = K.backdrops[cfg.backdrop](K.random(cfg.title), pal);
    inks.clear();
    const d = o.drift;
    drift = Array.isArray(d) ? [+d[0] || 0, +d[1] || 0] : [+d || 0, 0];
    cfg.music = o.music ? s(o.music, '') : '';
    cfg.bpm = +o.bpm || 0;
  };
  const scope = {
    game: settings,
    rect,
    circle,
    ellipse,
    pie,
    ring,
    line,
    poly,
    path,
    text,
    textWidth,
    sprite,
    shape,
    glow: (x, y, r = 40, c = 'gold', a = 0.6) => {
      if (good('glow', ['x', 'y', 'radius'], [x, y, r])) halo(x, y, r, c, a);
    },
    dark,
    hud,
    clear: (c) => {
      g.save();
      base();
      g.fillStyle = colour(c, 'sky');
      g.fillRect(-OX / S - 1, -OY / S - 1, view.width / S + 2, view.height / S + 2);
      g.restore();
    },
    burst,
    trail,
    confetti,
    pop,
    say,
    shake: (n = 0.4) => {
      if (!calm()) shake = Math.min(1, Math.max(shake, +n || 0.4));
    },
    flash: (c = 'paper') => {
      if (!calm()) {
        flashC = c;
        flashT = 0.6;
      }
    },
    freeze: (s = 0.06) => {
      hold = Math.min(0.4, Math.max(hold, +s || 0.06));
    },
    sfx: (n, p) => sound.sfx(n, p),
    note: (n, s, k, v) => sound.note(n, s, k, v),
    music: (n, b) => {
      const r = sound.music(n, b, cfg.title);
      if (r) bpm = r;
      else if (b) bpm = b;
    },
    addScore,
    gameOver: (m) => end(false, m),
    win: (m) => end(true, m),
    stat,
    input,
    get camera() {
      return camera;
    },
    rnd,
    rint,
    pick,
    shuffle,
    chance,
    clamp,
    lerp,
    dist,
    angle,
    hit,
    ramp,
    wave,
    ease,
    every,
    after,
    stop,
    tween,
    each,
    remove,
    walk,
    grid,
    mix: (a, b, t) => K.mix(colour(a), colour(b), t),
    drift: (x = 0, y = 0) => {
      drift = [+x || 0, +y || 0];
    },
  };
  // The canvas itself, for anything the kit lacks, with the palette's names for colours.
  const pen = (() => {
    const o = {},
      P = CanvasRenderingContext2D.prototype;
    for (const k of Object.getOwnPropertyNames(P)) {
      if (k === 'canvas' || k === 'constructor') continue;
      const d = Object.getOwnPropertyDescriptor(P, k);
      if (typeof d.value === 'function') o[k] = (...a) => g[k](...a);
      else if (d.get)
        Object.defineProperty(o, k, {
          get: () => g[k],
          set: (v) => {
            g[k] = /^(fill|stroke)Style$|^shadowColor$/.test(k) && typeof v === 'string' ? colour(v) : v;
          },
        });
    }
    o.canvas = Object.freeze({
      get width() {
        return W;
      },
      get height() {
        return H;
      },
    });
    return Object.freeze(o);
  })();
  const surface = () => {
    const s = Object.create(null);
    for (const k of Object.keys(scope)) s[k] = scope[k];
    for (const k in K.also) s[k] = scope[K.also[k]];
    const ms =
      (f) =>
      (fn, t = 0, ...a) =>
        f(Math.max(0.01, t / 1000), () => fn(...a));
    return Object.assign(s, {
      W,
      H,
      PI: Math.PI,
      TAU,
      ctx: pen,
      camera,
      setTimeout: ms(after),
      setInterval: ms(every),
      clearTimeout: stop,
      clearInterval: stop,
      performance: { now: () => clock * 1000 },
      console: { log() {}, warn() {}, error() {}, info() {}, debug() {} },
      wire: (w) => {
        live = w;
      },
    });
  };
  const loop = () => {
    if (++loops > 3e6) {
      loops = 0;
      throw new Error('a loop never ends: it ran three million times in one frame');
    }
  };

  /* ---------- the clock ---------- */
  const STEP = 1 / 60;
  // Fresh everything, then the game's file from its first line.
  const load = (seed) => {
    parts = [];
    timers = [];
    tweens = [];
    pops = [];
    stats = new Map();
    banner = null;
    custom = Object.create(null);
    shake = flashT = hold = 0;
    drift = [0, 0];
    slide = [0, 0];
    marks = { bump: 0, toast: null };
    passed = 0;
    rng = K.random(seed);
    Math.random = rng;
    clock = beats = 0;
    usedAdd = false;
    loops = 0;
    bpm = 120;
    cfg = {};
    camera = { x: 0, y: 0, zoom: 1 };
    letGo();
    Object.assign(raw, { tap: false, hold: false, release: false, dx: 0, dy: 0, swipe: '' });
    settings({ title: meta.title });
    measure(meta.view || 'tall');
    place();
    camera.x = W / 2;
    camera.y = H / 2;
    ptr.x = raw.x = W / 2;
    ptr.y = raw.y = H / 2;
    G = factory(surface(), loop);
    if (cfg.view !== (meta.view || 'tall')) {
      meta.view = cfg.view;
      return load(seed);
    } // the first look at the file says which way up it is
    live.setTime(0);
    return undefined;
  };
  const step = (dt) => {
    loops = 0;
    beats += (dt * bpm) / 60; // added up, so a change of tempo doesn't make the beat jump
    live.setBeat(beats);
    if (hold > 0) {
      hold -= dt; // the world stands still, and a press made now is read when it moves again
      return;
    }
    read(dt);
    clock += dt;
    live.setTime(clock);
    slide[0] += drift[0] * dt;
    slide[1] += drift[1] * dt;
    for (const t of [...timers]) {
      if (t.off) continue;
      t.left -= dt;
      if (t.left <= 0) {
        if (t.again) t.left += Math.max(0.01, typeof t.secs === 'function' ? +t.secs() || 0.1 : +t.secs || 0.02);
        else t.off = true;
        t.fn();
        if (state !== 'play') return;
      }
    }
    timers = timers.filter((t) => !t.off);
    for (const w of [...tweens]) {
      w.t += dt;
      const k = w.k(Math.min(1, w.t / w.d));
      for (const p in w.to) w.o[p] = w.from[p] + (w.to[p] - w.from[p]) * k;
      if (w.t >= w.d) {
        w.over = true;
        w.done?.();
      }
    }
    tweens = tweens.filter((w) => !w.over);
    if (state === 'play' && G.update) G.update(dt);
    spend(dt);
  };
  const base = () => g.setTransform(S, 0, 0, S, OX, OY);
  const paintBackdrop = (vw, vh) => backdrop(g, vw, vh, clock + 7, slide[0] + camera.x - W / 2, slide[1] + camera.y - H / 2);
  const scene = () => {
    loops = 0;
    const vw = view.width / S,
      vh = view.height / S,
      ox = OX / S,
      oy = OY / S;
    g = screen;
    g.globalAlpha = 1;
    g.globalCompositeOperation = 'source-over';
    g.setTransform(S, 0, 0, S, 0, 0);
    paintBackdrop(vw, vh);
    if (scene.bare) return;
    base();
    g.save();
    const j = calm() ? 0 : shake * shake * 16;
    if (j) g.translate((rng2() - 0.5) * j, (rng2() - 0.5) * j);
    g.translate(W / 2, H / 2);
    g.scale(camera.zoom || 1, camera.zoom || 1);
    g.translate(-camera.x, -camera.y);
    sparks(true);
    g.save();
    if (G.draw) G.draw();
    g.restore();
    g.globalAlpha = 1;
    g.globalCompositeOperation = 'source-over';
    sparks(false);
    for (const p of pops) {
      const k = p.t / 0.9;
      text(p.s, p.x, p.y - 34 * EASE.out(k), p.z * (k < 0.15 ? 0.6 + k * 3.4 : 1.1 - k * 0.1), p.c, { alpha: k > 0.7 ? (1 - k) / 0.3 : 1 });
    }
    g.restore();
    if (cfg.look === 'glow') bloom();
    if (oy > 1 || ox > 1) frame(vw, vh, ox, oy);
    if (flashT > 0) {
      base();
      g.globalAlpha = flashT * 0.6;
      g.fillStyle = colour(flashC);
      g.fillRect(-ox, -oy, vw, vh);
      g.globalAlpha = 1;
    }
  };
  let r2 = 1;
  const rng2 = () => (r2 = (r2 * 16807) % 2147483647) / 2147483647;
  let soft = null;
  const bloom = () => {
    const w = Math.ceil(view.width / 8),
      h = Math.ceil(view.height / 8);
    if (!soft || soft[0].width !== w || soft[0].height !== h) soft = [makeCanvas(w, h), makeCanvas(Math.ceil(w / 3), Math.ceil(h / 3))];
    const [a, b] = soft,
      A = a.getContext('2d'),
      B = b.getContext('2d');
    A.drawImage(view, 0, 0, w, h);
    B.drawImage(a, 0, 0, b.width, b.height);
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.globalCompositeOperation = 'lighter';
    g.globalAlpha = 0.28;
    g.imageSmoothingQuality = 'high';
    g.drawImage(a, 0, 0, view.width, view.height);
    g.globalAlpha = 0.4;
    g.drawImage(b, 0, 0, view.width, view.height);
    g.globalAlpha = 1;
    g.globalCompositeOperation = 'source-over';
  };
  // A game that doesn't fill the screen sits in a window on its own backdrop, which goes on outside it, dimmed.
  const frame = (vw, vh, ox, oy) => {
    g.save();
    g.setTransform(S, 0, 0, S, 0, 0);
    g.beginPath();
    g.rect(0, 0, vw, vh);
    g.rect(ox, oy, W, H);
    g.clip('evenodd');
    paintBackdrop(vw, vh);
    g.globalAlpha = 0.55;
    g.fillStyle = pal.ink;
    g.fillRect(0, 0, vw, vh);
    g.restore();
    g.setTransform(S, 0, 0, S, 0, 0);
    g.strokeStyle = pal.hero;
    g.lineWidth = 4;
    g.strokeRect(ox - 2, oy - 2, W + 4, H + 4);
  };

  const icon = (name) => K.sprites[name] || K.alias[name];
  const overlay = () => {
    // the score, and whatever the game says beside it
    base();
    const top = Math.max(0, (opts.top || 0) * dpr - OY) / S + 8,
      sc = score();
    marks.bump = Math.max(0, marks.bump - 0.08);
    if (state === 'ready') return;
    if (usedAdd || sc || state !== 'play')
      text(Math.round(sc).toLocaleString('en'), W / 2, top + 22, 38 * (1 + marks.bump * 0.16), 'paper');
    const said = [...stats];
    let x = W / 2 - said.reduce((n, [l, v]) => n + chip(l, v), -8) / 2;
    for (const [l, v] of said) x += chip(l, v, x, top + 58);
    if (banner) {
      const b = banner,
        k = Math.min(1, b.t / 0.18),
        o = Math.min(1, (b.d - b.t) / 0.2);
      text(b.s, W / 2, H * 0.3, Math.min(46, (W * 1.55) / Math.max(5, b.s.length)) * (0.5 + EASE.back(k) * 0.5), 'gold', {
        alpha: o,
        max: W - 24,
      });
    }
    if (marks.toast) {
      marks.toast.t += 1 / 60;
      const k = marks.toast.t;
      if (k > 2) marks.toast = null;
      else
        text(marks.toast.s, W / 2, top + (stats.size ? 92 : 64) - EASE.back(Math.min(1, k * 5)) * 6, 20, 'good', {
          alpha: Math.min(1, (2 - k) * 3, k * 8),
        });
    }
  };
  const chip = (label, v, x, y) => {
    const hearts = icon(label) && Number.isInteger(v) && v >= 0 && v <= 5,
      pic = icon(label),
      str = hearts ? '' : typeof v === 'number' ? String(Math.round(v * 10) / 10) : String(v ?? ''),
      lw = pic ? (hearts ? Math.max(1, v) * 20 : 22) : textWidth(label, 16) + 6,
      w = lw + (str ? textWidth(str, 18) : 0) + 8;
    if (x === undefined) return w;
    if (pic) for (let i = 0; i < (hearts ? v : 1); i++) sprite(label, x + 10 + i * 20, y, 19);
    else text(label, x, y, 16, 'gold', { align: 'left' });
    if (str) text(str, x + lw, y, 18, 'paper', { align: 'left' });
    return w;
  };
  const pads2 = () => {
    // the thumbs' own controls, only where a thumb is
    if (!usesTouch || state !== 'play' || cfg.controls !== 'stick') return;
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    const low = ch - 68 - (opts.bottom || 0),
      hx = stick.id === null ? 88 : stick.x,
      hy = stick.id === null ? low : stick.y;
    g.globalAlpha = stick.id === null ? 0.35 : 0.55;
    g.fillStyle = pal.ink;
    g.beginPath();
    g.arc(hx, hy, 50, 0, TAU);
    g.fill();
    g.globalAlpha = stick.id === null ? 0.5 : 0.9;
    g.fillStyle = pal.paper;
    g.beginPath();
    g.arc(hx + stick.dx * 40, hy + stick.dy * 40, 24, 0, TAU);
    g.fill();
    if (cfg.button) {
      const bx = cw - 78,
        on2 = holds.size > 0;
      g.globalAlpha = on2 ? 0.95 : 0.6;
      g.fillStyle = pal.ink;
      g.beginPath();
      g.arc(bx, low + 4, 44, 0, TAU);
      g.fill();
      g.fillStyle = pal.hero;
      g.beginPath();
      g.arc(bx, low + (on2 ? 4 : 0), 38, 0, TAU);
      g.fill();
      g.globalAlpha = 1;
      g.font = face(19);
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.fillStyle = lum(pal.hero) > 0.5 ? pal.ink : pal.paper;
      g.fillText(cfg.button, bx, low + (on2 ? 5 : 1), 66);
    }
    g.globalAlpha = 1;
  };
  const point = () => {
    if (cursor && state === 'play' && /drag|point/.test(cfg.controls)) {
      base();
      ring(ptr.x, ptr.y, 13 + (holds.size ? -3 : 0), 'ink', 6);
      ring(ptr.x, ptr.y, 13 + (holds.size ? -3 : 0), 'paper', 3);
    }
  };

  /* ---------- cards: before, between and after ---------- */
  const HINT = {
    tap: ['Tap', 'Space, or click'],
    steer: ['Hold left or right', 'Left and right arrows'],
    stick: ['Thumb on the left to move', 'Arrow keys'],
    drag: ['Drag', 'Mouse, or arrows and Space'],
    point: ['Tap', 'Mouse, or arrows and Space'],
    swipe: ['Swipe', 'Arrow keys'],
  };
  const finger = (x, y, down) => {
    if (down) ring(x, y, 20, 'paper', 3);
    circle(x, y, down ? 12 : 15, 'paper', { outline: 'ink' });
  };
  const gesture = (t, y) => {
    const x = W / 2,
      k = (t % 1.6) / 1.6,
      c = cfg.controls;
    if (c === 'tap' || c === 'point') finger(x + (c === 'point' ? ((Math.floor(t / 1.6) % 3) - 1) * 46 : 0), y, k > 0.45 && k < 0.75);
    else if (c === 'steer') {
      const l = Math.floor(t / 1.6) % 2;
      for (const s of [-1, 1])
        poly(
          [
            [x + s * 74, y],
            [x + s * 56, y - 13],
            [x + s * 56, y + 13],
          ],
          s < 0 === !l ? 'gold' : 'paper',
          { outline: 'ink' },
        );
      finger(x + (l ? 30 : -30), y, k > 0.2);
    } else {
      const a = c === 'stick' ? t * 2.4 : c === 'swipe' ? (Math.floor(t / 1.6) * Math.PI) / 2 : 0.7,
        r = c === 'stick' ? 20 : EASE.inout(Math.min(1, k * 1.5)) * 44 - 22;
      if (c !== 'stick') line(x - Math.cos(a) * 22, y - Math.sin(a) * 22, x + Math.cos(a) * r, y + Math.sin(a) * r, 'gold', 5);
      else circle(x, y, 32, 'ink', { alpha: 0.5 });
      finger(x + Math.cos(a) * r, y + Math.sin(a) * r, k < 0.7);
    }
  };
  const wrapped = (str, px, max) => {
    const out = [];
    let row = '';
    for (const w of String(str).split(/\s+/)) {
      if (row && textWidth(row + ' ' + w, px) > max) {
        out.push(row);
        row = w;
      } else row = row ? row + ' ' + w : w;
    }
    if (row) out.push(row);
    return out;
  };
  const veil = (a) => {
    base();
    g.globalAlpha = a;
    g.fillStyle = pal.ink;
    g.fillRect(-OX / S, -OY / S, view.width / S, view.height / S);
    g.globalAlpha = 1;
  };
  const card = (now) => {
    const t = (now - shown) / 1000,
      k = EASE.back(Math.min(1, t * 3)),
      wide = W - 44;
    if (state === 'ready') {
      veil(0.5);
      base();
      const rows = wrapped(cfg.title, 50, wide),
        how = wrapped(cfg.how, 21, wide),
        low = W > H, // a wide view has little height: everything sits closer
        top = H * (low ? 0.2 : 0.3);
      text(rows.join('\n'), W / 2, top - (1 - k) * 60, 50, 'gold', { max: wide });
      const y2 = top + rows.length * 29 + (low ? 18 : 26) + how.length * 12,
        y3 = Math.min(H * (low ? 0.62 : 0.72), y2 + how.length * 13 + (low ? 46 : 62));
      text(how.join('\n'), W / 2, y2, 21, 'paper');
      gesture(t, y3);
      const [touch, keys2] = HINT[cfg.controls];
      text(
        usesTouch
          ? touch + (cfg.button && cfg.controls === 'stick' ? `, right for ${cfg.button.toLowerCase()}` : '')
          : keys2 + (cfg.button && cfg.controls === 'stick' ? `, Space to ${cfg.button.toLowerCase()}` : ''),
        W / 2,
        y3 + (low ? 44 : 54),
        18,
        'paper',
      );
      // A phone held upright shows a wide game as a strip.
      if (low && usesTouch && ch > cw) text('Turn your phone for a bigger picture', W / 2, H + 60, 30, 'gold', { max: wide });
      text(usesTouch ? 'Tap to start' : 'Press Space to start', W / 2, H - (low ? 30 : 46), 26 + Math.sin(t * 5) * 1.5, 'hero');
    }
    if (state === 'paused') {
      veil(0.55);
      base();
      text('Paused', W / 2, H * 0.42, 54, 'gold');
      text(usesTouch ? 'Tap to carry on' : 'Space to carry on', W / 2, H * 0.42 + 52, 22, 'paper');
    }
    if (state === 'ending' || state === 'over') {
      const e = Math.min(1, endT / 0.5);
      veil(0.45 * e);
      base();
      const s = EASE.bounce(Math.min(1, endT / 0.7)),
        title = endWon ? 'You did it!' : 'Game over';
      if (endT > 0.25) {
        text(title, W / 2, H * 0.36 * s, 56, endWon ? 'good' : 'gold', { max: wide });
        if (endText && endT > 0.7) text(wrapped(endText, 21, wide).join('\n'), W / 2, H * 0.36 + 58, 21, 'paper');
      }
      if (endWon) {
        sparks(false);
      }
    }
    if (state === 'broken') {
      veil(0.7);
      base();
      text('Oh no, it broke', W / 2, H * 0.4, 40, 'gold', { max: wide });
    }
  };

  /* ---------- states ---------- */
  let last = 0,
    behind = 0;
  const crash = (err) => {
    const where = spot(err),
      message = String(err?.message || err).slice(0, 300),
      kind = String(err?.name || 'Error');
    state = 'broken';
    shown = clockNow();
    sound.hush();
    tell('broke', { message: `${kind}: ${message}`, line: where, at: Math.round(clock * 10) / 10 });
  };
  const spot = (err) => {
    // which line of the game's own file
    for (const m of String(err?.stack || '').matchAll(/:(\d+):\d+\)?\s*$/gm)) {
      const n = +m[1] - meta.line;
      if (n >= 1 && n <= meta.lines) return n;
    }
    return null;
  };
  const tick = (now) => {
    raf(tick);
    let dt = Math.min(0.1, (now - last) / 1000 || 0);
    last = now;
    if (Math.abs(dt - STEP) < 0.002) dt = STEP;
    padNow = pollPad();
    try {
      if (state === 'play') {
        behind += dt;
        let n = 0;
        while (behind >= STEP - 1e-4 && n++ < 5 && state === 'play') {
          step(STEP);
          behind -= STEP;
        }
        if (behind > STEP * 2) behind = 0;
        sound.tick(beats, Math.min(1, 0.2 + clock / 45));
        pass();
      } else if (state === 'ending' || state === 'over') {
        endT += dt;
        spend(dt * (endT < 0.6 ? 0.35 : 1));
        if (state === 'ending' && endT > 1.25) {
          state = 'over';
          tell('over', { score: Math.round(score()), won: endWon, text: endText, secs: Math.round(clock) });
        }
        if (opts.mode === 'demo' && endT > 3) show();
      }
      if (state !== 'loading') {
        scene();
        overlay();
        pads2();
        point();
        if (state !== 'play') card(now);
      }
    } catch (e) {
      if (state === 'broken') {
        state = 'loading';
        return;
      }
      crash(e);
    }
  };
  let told = -1;
  const pass = () => {
    const sc = Math.round(score());
    if (sc !== told) {
      told = sc;
      tell('score', { score: sc });
    }
    const r = opts.rivals || [];
    while (passed < r.length && sc > r[passed].score) {
      const one = r[passed++];
      if (passed === r.length || r.slice(passed).every((o) => o.score > one.score)) {
        marks.toast = { s: passed === r.length ? `You passed ${one.name}! Top score!` : `You passed ${one.name}!`, t: 0 };
        sound.sfx('chime');
        if (passed === r.length) confetti(40);
      }
    }
  };
  const ready = () => {
    fit();
    try {
      load(`${unique}-${plays}`);
      state = 'ready';
    } catch (e) {
      crash(e);
    }
    shown = clockNow();
  };
  const begin = () => {
    if (state !== 'ready') return;
    plays++;
    state = 'play';
    behind = 0;
    told = -1;
    sound.wake();
    sound.sfx('whoosh');
    if (cfg.music) {
      const r = sound.music(cfg.music, cfg.bpm, cfg.title);
      if (r) bpm = r;
    } else if (cfg.bpm) bpm = cfg.bpm;
    tell('start');
  };
  const pause = () => {
    if (state !== 'play') return;
    state = 'paused';
    shown = clockNow();
    sound.hush();
    letGo();
    tell('paused');
  };
  const resume = () => {
    if (state !== 'paused') return;
    state = 'play';
    behind = 0;
    sound.wake();
    tell('resumed');
  };

  /* ---------- the robot: plays hidden, as fast as it can, and says what went wrong ---------- */
  const hands = (seed) => {
    // a restless player for each way of controlling a game
    const r = K.random(seed),
      c = cfg.controls;
    let left = 0,
      tx = W / 2,
      ty = H / 2,
      down = false,
      dx = 0,
      dy = 0,
      tap = false,
      sw = '';
    return (dt) => {
      left -= dt;
      tap = false;
      sw = '';
      if (left <= 0) {
        if (c === 'tap') {
          down = !down;
          tap = down;
          left = down ? 0.04 + r() * 0.4 : 0.08 + r() * 0.7;
        } else if (c === 'steer') {
          dx = Math.floor(r() * 3) - 1;
          left = 0.1 + r() * 0.6;
          if (r() < 0.15) {
            down = !down;
            tap = down;
          }
        } else if (c === 'stick') {
          const a = r() * TAU,
            still = r() < 0.15;
          dx = still ? 0 : Math.cos(a);
          dy = still ? 0 : Math.sin(a);
          left = 0.15 + r() * 0.7;
          down = r() < 0.5;
          tap = down;
        } else if (c === 'swipe') {
          sw = pick4(r);
          tap = r() < 0.15;
          down = false;
          left = 0.15 + r() * 0.5;
          dx = sw === 'right' ? 1 : sw === 'left' ? -1 : 0;
          dy = sw === 'down' ? 1 : sw === 'up' ? -1 : 0;
        } else {
          const was = down;
          if (c === 'point' || !was) {
            tx = 10 + r() * (W - 20);
            ty = 60 + r() * (H - 80);
          } else {
            tx = 10 + r() * (W - 20);
            ty = 60 + r() * (H - 80);
          }
          down = c === 'point' ? true : !was;
          tap = down;
          left = c === 'point' ? 0.12 + r() * 0.3 : 0.2 + r() * 0.5;
          if (c === 'point' || (down && !was)) {
            ptr.x = tx;
            ptr.y = ty;
          }
        }
      } else if (c === 'point') down = false;
      const k = Math.min(1, dt * 9);
      ptr.x += (tx - ptr.x) * k;
      ptr.y += (ty - ptr.y) * k;
      [raw.x, raw.y] = world(ptr.x, ptr.y);
      if (tap) {
        raw.fromX = raw.x;
        raw.fromY = raw.y;
      }
      raw.tap = tap;
      raw.hold = down;
      raw.dx = dx;
      raw.dy = dy;
      raw.swipe = sw;
    };
  };
  const show = () => {
    if (state === 'broken') return;
    if (state !== 'ready') ready();
    robot = player(`demo-${plays}`);
    begin();
  };
  const player = (seed) =>
    G.pilot
      ? (dt) => {
          still();
          G.pilot(raw, dt);
        }
      : hands(seed); // tools/try.mjs hands in a player of its own, for filming
  const pick4 = (r) => ['left', 'right', 'up', 'down'][Math.floor(r() * 4)];
  const still = () => {
    raw.tap = raw.hold = false;
    raw.dx = raw.dy = 0;
    raw.swipe = '';
  };
  const breathe = (() => {
    const c = new Channel();
    let go = null;
    c.port1.onmessage = () => go?.();
    return () =>
      new Promise((y) => {
        go = y;
        c.port2.postMessage(0);
      });
  })();
  const sees = () => {
    const c = sees.c || (sees.c = makeCanvas(24, 32)),
      x = c.getContext('2d', { willReadFrequently: true });
    x.drawImage(view, 0, 0, 24, 32);
    return x.getImageData(0, 0, 24, 32).data;
  };
  const differ = (a, b, by = 10) => {
    let n = 0;
    for (let i = 0; i < a.length; i += 4)
      if (Math.abs(a[i] - b[i]) + Math.abs(a[i + 1] - b[i + 1]) + Math.abs(a[i + 2] - b[i + 2]) > by) n++;
    return n;
  };
  // The picture is 360 by `long`, one way up or the other.
  const rig = (long, seed, wide) => {
    const [a, b] = [wide ? 270 : 300, ((wide ? 270 : 300) * long) / 360];
    view.width = wide ? b : a;
    view.height = wide ? a : b;
    load(seed);
    state = 'play';
    if (cfg.bpm) bpm = cfg.bpm;
  };
  const tryOut = async (o = {}) => {
    const began = clockNow(),
      budget = o.budget || 9000,
      problems = [],
      runs = [];
    let spent = 0,
      steps = 0,
      moved = 0,
      looked = 0,
      blank = 0,
      peeked = 0,
      stopped = false;
    const plan = [
      { idle: true, max: 14, h: 640 },
      { max: 80, h: 640 },
      { max: 80, h: 800 }, // the longest screen, and the shortest
      { max: 80, h: 580 },
      { max: 60, h: 640 },
    ];
    trial = true;
    for (let i = 0; i < plan.length && !stopped; i++) {
      const p = plan[i],
        run = { seed: `try-${i}`, h: p.h, secs: 0, ended: false, score: 0, idle: !!p.idle };
      let was = null,
        lastBreath = clockNow();
      try {
        rig(p.h, run.seed);
        if (W > H) rig(p.h, run.seed, true);
        robot = p.idle ? still : player(run.seed);
        scene();
        for (let n = 0; n < p.max * 60 && state === 'play'; n++) {
          const t0 = clockNow();
          step(STEP);
          const look = n < 4 || n % 12 === 0;
          if (look) {
            scene();
            overlay();
          }
          spent += clockNow() - t0;
          steps += look ? 1 : 0.2;
          if (look && state === 'play' && n % 48 === 24) {
            // what the game itself put on the backdrop, and whether that has changed
            scene.bare = true;
            scene();
            scene.bare = false;
            const bare = sees();
            scene();
            const now = sees(),
              ink = Int16Array.from(now, (v, k) => (k % 4 < 3 ? v - bare[k] : 0)),
              seen = differ(now, bare, 14);
            looked++;
            if (seen < 3) blank++;
            if (was && differ(ink, was, 14) >= 2) moved++;
            was = ink;
          }
          if (clockNow() - lastBreath > 10) {
            if (clockNow() - peeked > 240 && bitmap) {
              peeked = clockNow();
              scene();
              overlay();
              const pic = await bitmap(view, { resizeWidth: 96, resizeHeight: Math.round((96 * view.height) / view.width) }).catch(
                () => null,
              );
              if (pic) tell('peek', { play: i, of: plan.length, secs: Math.round(clock), pic }, [pic]);
            } else tell('alive');
            await breathe();
            lastBreath = clockNow();
            if (clockNow() - began > budget) {
              stopped = true;
              break;
            }
          }
        }
        run.ended = state === 'ending';
      } catch (e) {
        const c = { message: `${e?.name || 'Error'}: ${e?.message || e}`, line: spot(e) };
        problems.push({
          kind: /never ends/.test(c.message) ? 'stuck' : 'crash',
          message: String(c.message).slice(0, 300),
          line: c.line,
          at: Math.round(clock * 10) / 10,
          idle: run.idle,
        });
        run.broke = true;
      }
      run.secs = clock;
      try {
        run.score = score();
      } catch {}
      runs.push(run);
      if (run.broke) break;
    }
    const real = runs.filter((r) => !r.broke),
      ended = real.filter((r) => r.ended);
    if (!problems.length) {
      if (!G?.draw && !G?.update)
        problems.push({
          kind: 'empty',
          message: 'There is no update() and no draw(): both must be functions at the top level of the file.',
        });
      else if (looked > 2 && blank > looked * 0.8)
        problems.push({ kind: 'blank', message: 'The screen stays empty: draw() puts nothing on it that can be seen.' });
      else if (looked > 4 && moved === 0)
        problems.push({ kind: 'frozen', message: 'Nothing on the screen ever changes, whatever the player does.' });
      else if (real.length > 2 && ended.length === real.length && ended.every((r) => r.secs < 1.6))
        problems.push({
          kind: 'instant',
          message: `The game ends by itself after ${Math.max(...ended.map((r) => r.secs)).toFixed(1)} seconds, before anyone can play.`,
        });
      else if (steps > 100 && spent / steps > 34)
        problems.push({
          kind: 'slow',
          message: `Each frame takes ${Math.round(spent / steps)} ms; it must stay under 10. Look for lists that only ever grow.`,
        });
    }
    const report = {
      ok: !problems.length,
      problems,
      endless: !problems.length && real.length > 2 && !ended.length,
      plays: real.map((r) => [Math.round(r.score), Math.round(r.secs)]), // score and seconds of each, for whoever tunes a game
      secs: Math.round(real.reduce((n, r) => n + r.secs, 0)),
      title: cfg.title,
      how: cfg.how,
      view: cfg.view,
      controls: cfg.controls,
      colors: pal,
      frame: Math.round((spent / Math.max(1, steps)) * 10) / 10,
    };
    let reel = null;
    if (report.ok)
      try {
        reel = await film(real.filter((r) => !r.idle && r.h === 640));
      } catch {}
    robot = null;
    tell('report', { report, reel }, reel ? [reel.pic] : []);
    state = 'loading';
    trial = false;
  };
  // The same seed plays the same game, so the best few seconds can be played again for the camera.
  const film = async (runs) => {
    const best = runs.sort((a, b) => (b.score > 0) - (a.score > 0) || Math.min(b.secs, 20) - Math.min(a.secs, 20))[0];
    if (!best || !bitmap) return null;
    rig(best.h, best.seed);
    const [fw, fh] = W > H ? [320, 180] : W === H ? [240, 240] : [180, 320];
    view.width = fw * 1.5;
    view.height = fh * 1.5;
    place();
    inks.clear();
    robot = player(best.seed);
    const N = 24,
      cols = 6,
      sheet = makeCanvas(fw * cols, (fh * N) / cols),
      x = sheet.getContext('2d');
    let from = Math.round(clamp(best.secs * 0.4, 1.2, Math.max(1.2, best.secs - 3.2)) * 60),
      got = 0;
    x.imageSmoothingQuality = 'high';
    for (let n = 0; got < N && n < from + N * 8 + 8; n++) {
      if (state === 'play') step(STEP);
      else spend(STEP);
      if (n >= from && (n - from) % 8 === 0) {
        scene();
        overlay();
        x.drawImage(view, (got % cols) * fw, Math.floor(got / cols) * fh, fw, fh);
        got++;
      }
      if (n % 40 === 39) await breathe();
    }
    return { pic: await bitmap(sheet), w: fw, h: fh, frames: got, cols };
  };

  /* ---------- the page: one port, handed over once ---------- */
  const hello = (e) => {
    if (e.source !== page || port || !e.ports?.[0] || e.data?.arcade !== 1) return;
    e.stopImmediatePropagation();
    port = e.ports[0];
    opts = e.data;
    sound.level(opts.muted);
    port.onmessage = ({ data: m }) => {
      try {
        if (m?.t === 'again') {
          if (Array.isArray(m.rivals)) opts.rivals = m.rivals;
          if (state !== 'loading') {
            ready();
            if (state === 'ready') begin();
          }
        } else if (m?.t === 'pause') pause();
        else if (m?.t === 'resume') resume();
        else if (m?.t === 'mute') sound.level(m.muted);
        else if (m?.t === 'key') key(String(m.code), !!m.down, !!m.again);
      } catch {}
    };
    if (opts.mode === 'trial') {
      tryOut(opts);
      return;
    }
    fit();
    ready();
    if (state === 'ready') tell('ready', { title: cfg.title, how: cfg.how, view: cfg.view, controls: cfg.controls, colors: pal });
    raf(tick);
    if (opts.mode === 'demo') show(); // the robot plays, for anyone passing by
  };
  win.addEventListener('message', hello);
  page.postMessage({ arcade: 1, t: 'here' }, '*');
  lock(); // from here on there is no way out, and no game code has run yet
};
