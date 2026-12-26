// Palettes: nine colours each, by the job they do, so a game that says 'hero' and 'foe' always
// goes together. Backdrops: a living scene behind the game, in the palette's colours.
K.palettes = {
  dusk: {
    sky: '#4b3f8f',
    deep: '#241a4f',
    ground: '#6d4c9f',
    hero: '#ffd166',
    foe: '#ff5d6c',
    gold: '#ffe9a8',
    good: '#5ce0b0',
    paper: '#fff6e3',
    ink: '#150f2e',
  },
  night: {
    sky: '#1d2b5e',
    deep: '#0c1433',
    ground: '#31457f',
    hero: '#ffc145',
    foe: '#ff6b57',
    gold: '#ffe98a',
    good: '#6fe3c1',
    paper: '#f4f1de',
    ink: '#070b1d',
  },
  space: {
    sky: '#191a45',
    deep: '#0a0a24',
    ground: '#3c3f8c',
    hero: '#56e0e0',
    foe: '#ff4f79',
    gold: '#ffe45e',
    good: '#8dff9e',
    paper: '#eef4ff',
    ink: '#05051a',
  },
  candy: {
    sky: '#ffd3e0',
    deep: '#ff9ebb',
    ground: '#c86fc9',
    hero: '#e8366f',
    foe: '#4a2a8a',
    gold: '#ffb800',
    good: '#19b394',
    paper: '#fffaf2',
    ink: '#3a1440',
  },
  forest: {
    sky: '#a9d8b8',
    deep: '#2f6b4f',
    ground: '#6b4a2f',
    hero: '#e8622c',
    foe: '#5b2a6e',
    gold: '#ffc93c',
    good: '#4f9d45',
    paper: '#f6f3e0',
    ink: '#14291f',
  },
  meadow: {
    sky: '#a8e0ff',
    deep: '#4fa3d9',
    ground: '#5cab4a',
    hero: '#e6452e',
    foe: '#5a3a8c',
    gold: '#ffc61a',
    good: '#2f8f5b',
    paper: '#fffdf0',
    ink: '#1a2b3c',
  },
  ocean: {
    sky: '#3fb0c9',
    deep: '#0f4c75',
    ground: '#d9b26f',
    hero: '#ff8a3c',
    foe: '#3a1b52',
    gold: '#ffe066',
    good: '#7be495',
    paper: '#f2fbff',
    ink: '#08283d',
  },
  beach: {
    sky: '#9fe3e0',
    deep: '#2a9db0',
    ground: '#f0cf8e',
    hero: '#f2545b',
    foe: '#1f3b57',
    gold: '#ffb627',
    good: '#3bab6b',
    paper: '#fff8e7',
    ink: '#15303d',
  },
  desert: {
    sky: '#ffcf8f',
    deep: '#e8895a',
    ground: '#b5613c',
    hero: '#1f7a8c',
    foe: '#8c1c3a',
    gold: '#fff07a',
    good: '#4c8c4a',
    paper: '#fff5e1',
    ink: '#3b1c1a',
  },
  lava: {
    sky: '#5a1420',
    deep: '#25060f',
    ground: '#8f2418',
    hero: '#ffd23f',
    foe: '#ff6a13',
    gold: '#fff1a8',
    good: '#6be3c0',
    paper: '#fff1e6',
    ink: '#160309',
  },
  ice: {
    sky: '#d6f0fb',
    deep: '#7dbfe0',
    ground: '#4d86b8',
    hero: '#e4405f',
    foe: '#2b2f77',
    gold: '#f7a823',
    good: '#1fa08a',
    paper: '#ffffff',
    ink: '#14294a',
  },
  autumn: {
    sky: '#f6c177',
    deep: '#c96a3b',
    ground: '#6e3b2a',
    hero: '#2a6f73',
    foe: '#7a1f3d',
    gold: '#ffee93',
    good: '#7d9b3a',
    paper: '#fff4df',
    ink: '#2e1513',
  },
  city: {
    sky: '#33375e',
    deep: '#191b36',
    ground: '#565b86',
    hero: '#ff9f43',
    foe: '#ee4266',
    gold: '#ffd93d',
    good: '#4fd1a5',
    paper: '#f3f1ea',
    ink: '#0d0e20',
  },
  spooky: {
    sky: '#3b2a57',
    deep: '#170f28',
    ground: '#4f6b3c',
    hero: '#ff9130',
    foe: '#b9f05c',
    gold: '#ffe27a',
    good: '#b48cff',
    paper: '#f1ead9',
    ink: '#0c0716',
  },
  kitchen: {
    sky: '#ffe3a9',
    deep: '#f2b872',
    ground: '#4b8f8c',
    hero: '#d7382f',
    foe: '#4a3b61',
    gold: '#f79d1e',
    good: '#5a9c3f',
    paper: '#fffbf0',
    ink: '#33201c',
  },
  toybox: {
    sky: '#ffe08a',
    deep: '#ffb84d',
    ground: '#2f6fb5',
    hero: '#e23d36',
    foe: '#35266b',
    gold: '#ffffff',
    good: '#1f9e77',
    paper: '#fffdf6',
    ink: '#241a3d',
  },
};

// Plain colour words are tuned to sit beside the palettes; anything else is CSS.
K.hues = {
  red: '#e4483b',
  orange: '#f28c38',
  yellow: '#f7c948',
  green: '#57b368',
  teal: '#2ba6a0',
  cyan: '#5fd0d8',
  blue: '#3f88c5',
  navy: '#22305e',
  purple: '#8e5bbf',
  violet: '#8e5bbf',
  pink: '#f08cae',
  magenta: '#d94f9c',
  brown: '#8a5a3b',
  tan: '#d8b384',
  beige: '#efe0c2',
  grey: '#8d93a5',
  gray: '#8d93a5',
  silver: '#c3c8d4',
  white: '#fffdf5',
  black: '#17141f',
  lime: '#a5d94c',
  maroon: '#7d2334',
  lightblue: '#a9d6f0',
  skyblue: '#a9d6f0',
  darkgreen: '#2c6b46',
  darkblue: '#22305e',
  lightgreen: '#9fdc9a',
};

K.mix = (a, b, t) => {
  const p = (h) => {
    h = h.slice(1);
    if (h.length === 3) h = [...h].map((v) => v + v).join('');
    return [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16) || 0);
  };
  const x = p(a),
    y = p(b);
  return (
    '#' +
    x
      .map((v, i) =>
        Math.round(v + (y[i] - v) * t)
          .toString(16)
          .padStart(2, '0'),
      )
      .join('')
  );
};

// Each backdrop makes itself once from a seed, then paints a w x h view at time t, slid by (sx, sy).
K.backdrops = (() => {
  const { mix } = K,
    TAU = Math.PI * 2;
  const sky = (g, w, h, a, b, mid) => {
    const f = g.createLinearGradient(0, 0, 0, h);
    f.addColorStop(0, a);
    if (mid) f.addColorStop(0.55, mid);
    f.addColorStop(1, b);
    g.fillStyle = f;
    g.fillRect(0, 0, w, h);
  };
  const wrap = (v, n) => ((v % n) + n) % n;
  const disc = (g, x, y, r) => {
    g.beginPath();
    g.arc(x, y, r, 0, TAU);
    g.fill();
  };
  // Ridges repeat every `span`; `f(x)` gives the height of the land at x.
  const ridge = (g, w, h, slide, step, f) => {
    g.beginPath();
    g.moveTo(-2, h + 2);
    for (let x = -2; x <= w + step; x += step) g.lineTo(x, h - f(x + slide));
    g.lineTo(w + 2, h + 2);
    g.closePath();
    g.fill();
  };
  const hum = (r, n) => {
    const k = [...Array(n)].map((_, i) => [(((i + 1) * TAU) / 900) * (1 + Math.floor(r() * 2)), r() * TAU, 1 / (i + 1)]);
    return (x) => k.reduce((s, [f, p, a]) => s + Math.sin(x * f + p) * a, 0) / 2 + 0.5;
  };
  // Things strewn on a tile that repeats: [x, y, size, spin]
  const strew = (r, n, w, h) => [...Array(n)].map(() => [r() * w, r() * h, r(), r()]);

  return {
    stars: (r, p) => {
      const far = strew(r, 90, 800, 800),
        moon = [0.2 + r() * 0.6, 0.14 + r() * 0.14, 26 + r() * 22];
      return (g, w, h, t, sx, sy) => {
        sky(g, w, h, p.deep, p.sky);
        g.fillStyle = mix(p.sky, p.ground, 0.5);
        disc(g, w * 0.78 - wrap(sx * 0.04, w * 2) + w * 0.3, h * 0.82 - sy * 0.04, h * 0.3);
        g.fillStyle = p.paper;
        for (const [x, y, s, k] of far) {
          const d = 0.08 + s * 0.3,
            z = 1 + s * 1.8;
          g.globalAlpha = 0.35 + 0.55 * Math.abs(Math.sin(t * (0.4 + k) + k * 9));
          const X = wrap(x - sx * d, 800),
            Y = wrap(y - sy * d, 800);
          if (X < w && Y < h) g.fillRect(X, Y, z, z);
        }
        g.globalAlpha = 1;
        g.fillStyle = mix(p.gold, p.sky, 0.15);
        const mx = wrap(w * moon[0] - sx * 0.03, w + 120) - 60,
          my = h * moon[1] - sy * 0.03;
        disc(g, mx, my, moon[2]);
        g.fillStyle = mix(p.gold, p.sky, 0.32);
        disc(g, mx - moon[2] * 0.3, my + moon[2] * 0.2, moon[2] * 0.2);
        disc(g, mx + moon[2] * 0.35, my - moon[2] * 0.25, moon[2] * 0.14);
      };
    },
    hills: (r, p) => {
      const a = hum(r, 3),
        b = hum(r, 3),
        c = hum(r, 4),
        cl = strew(r, 6, 900, 1);
      return (g, w, h, t, sx, sy) => {
        sky(g, w, h, mix(p.sky, p.deep, 0.25), mix(p.sky, p.paper, 0.45));
        g.fillStyle = mix(p.gold, p.sky, 0.25);
        disc(g, w * 0.72, h * 0.2 - sy * 0.02, 34);
        g.fillStyle = mix(p.paper, p.sky, 0.2);
        for (const [x, y, s] of cl) {
          const X = wrap(x - sx * 0.1 - t * 4, 1000) - 80,
            Y = h * (0.08 + y * 0.3),
            k = 12 + s * 14;
          disc(g, X, Y, k);
          disc(g, X + k, Y - k * 0.4, k * 0.9);
          disc(g, X + k * 2, Y, k * 0.8);
          g.fillRect(X, Y, k * 2, k * 0.8);
        }
        g.fillStyle = mix(p.sky, p.deep, 0.45);
        ridge(g, w, h, sx * 0.15, 14, (x) => h * 0.3 + a(x) * h * 0.16 + sy * 0.05);
        g.fillStyle = mix(p.ground, p.sky, 0.45);
        ridge(g, w, h, sx * 0.3, 14, (x) => h * 0.17 + b(x) * h * 0.15 + sy * 0.1);
        g.fillStyle = mix(p.ground, p.ink, 0.12);
        ridge(g, w, h, sx * 0.55, 12, (x) => h * 0.05 + c(x) * h * 0.11 + sy * 0.2);
      };
    },
    mountains: (r, p) => {
      const pk = [0, 1].map((l) => [...Array(9)].map((_, i) => [i * 130 + r() * 60, 0.3 + r() * 0.5 - l * 0.16, 90 + r() * 80]));
      return (g, w, h, t, sx, sy) => {
        sky(g, w, h, mix(p.sky, p.deep, 0.35), mix(p.sky, p.paper, 0.5));
        pk.forEach((layer, l) =>
          layer.forEach(([x, ht, wd]) => {
            const X = wrap(x - sx * (0.12 + l * 0.18), 1170) - 170,
              top = h - h * ht * 0.75 + sy * 0.06 * (l + 1);
            g.fillStyle = mix(p.sky, p.deep, 0.5 + l * 0.35);
            g.beginPath();
            g.moveTo(X - wd, h);
            g.lineTo(X, top);
            g.lineTo(X + wd, h);
            g.fill();
            g.fillStyle = mix(p.paper, p.sky, 0.1 + l * 0.1);
            const k = 0.24;
            g.beginPath();
            g.moveTo(X, top);
            g.lineTo(X + wd * k, top + (h - top) * k);
            g.lineTo(X + wd * k * 0.3, top + (h - top) * k * 0.75);
            g.lineTo(X - wd * k * 0.3, top + (h - top) * k * 1.1);
            g.lineTo(X - wd * k, top + (h - top) * k);
            g.fill();
          }),
        );
      };
    },
    city: (r, p) => {
      const row = (n, lo, hi) => {
        let x = 0;
        const out = [];
        while (x < 1000) {
          const w = 34 + r() * 44;
          out.push([x, w, lo + r() * (hi - lo), [...Array(18)].map(() => r() < 0.42)]);
          x += w;
        }
        return [out, x];
      };
      const back = row(0, 0.28, 0.55),
        front = row(0, 0.12, 0.34);
      return (g, w, h, t, sx, sy) => {
        sky(g, w, h, p.deep, mix(p.sky, p.foe, 0.18), p.sky);
        g.fillStyle = mix(p.gold, p.sky, 0.12);
        disc(g, w * 0.24, h * 0.16, 24);
        for (const [[row, span], d, tone, lit] of [
          [back, 0.14, mix(p.sky, p.deep, 0.55), 0.3],
          [front, 0.34, mix(p.deep, p.ink, 0.35), 0.85],
        ])
          for (const [x, bw, bh, on] of row) {
            const X = wrap(x - sx * d + 90, span) - 90;
            if (X > w) continue;
            const top = h - h * bh + sy * d * 0.3;
            g.fillStyle = tone;
            g.fillRect(X, top, bw + 1, h - top + 2);
            g.fillStyle = mix(tone, p.gold, lit);
            const cw = bw / 3;
            on.forEach((v, i) => {
              if (v) g.fillRect(X + cw * (i % 3) + cw * 0.28, top + 12 + Math.floor(i / 3) * 20, cw * 0.44, 9);
            });
          }
      };
    },
    sea: (r, p) => (g, w, h, t, sx, sy) => {
      sky(g, w, h, mix(p.sky, p.paper, 0.35), p.sky);
      g.fillStyle = mix(p.gold, p.sky, 0.2);
      disc(g, w * 0.7, h * 0.22, 30);
      for (let i = 0; i < 5; i++) {
        g.fillStyle = mix(p.sky, p.deep, 0.3 + i * 0.17);
        const base = h * (0.5 - i * 0.1),
          a = 5 + i * 2;
        ridge(
          g,
          w,
          h,
          sx * (0.1 + i * 0.1) + t * (8 + i * 7) * (i % 2 ? -1 : 1),
          9,
          (x) => base + Math.sin(x / (22 + i * 7)) * a + sy * 0.05 * i,
        );
      }
    },
    underwater: (r, p) => {
      const bub = strew(r, 26, 800, 900),
        weed = strew(r, 14, 900, 1),
        a = hum(r, 3);
      return (g, w, h, t, sx, sy) => {
        sky(g, w, h, mix(p.sky, p.paper, 0.12), p.deep);
        g.fillStyle = p.paper;
        for (let i = 0; i < 4; i++) {
          g.globalAlpha = 0.06 + 0.03 * Math.sin(t * 0.6 + i);
          g.beginPath();
          const x = w * (i * 0.3 - 0.05) + Math.sin(t * 0.2 + i) * 20;
          g.moveTo(x, 0);
          g.lineTo(x + 50, 0);
          g.lineTo(x + 10, h);
          g.lineTo(x - 90, h);
          g.fill();
        }
        g.globalAlpha = 0.4;
        for (const [x, y, s] of bub)
          disc(g, wrap(x - sx * 0.2 + Math.sin(t + y) * 6, 820), wrap(y - t * (14 + s * 26) - sy * 0.2, 900) - 40, 1.5 + s * 4);
        g.globalAlpha = 1;
        g.fillStyle = mix(p.ground, p.deep, 0.55);
        ridge(g, w, h, sx * 0.3, 14, (x) => h * 0.06 + a(x) * h * 0.07);
        g.strokeStyle = mix(p.good, p.deep, 0.45);
        g.lineWidth = 7;
        g.lineCap = 'round';
        for (const [x, , s, k] of weed) {
          const X = wrap(x - sx * 0.3, 960) - 30,
            n = 40 + s * 70,
            q = Math.sin(t * 0.9 + k * 9) * 12;
          g.beginPath();
          g.moveTo(X, h);
          g.quadraticCurveTo(X - q, h - n * 0.5, X + q, h - n);
          g.stroke();
        }
      };
    },
    clouds: (r, p) => {
      const cl = [0, 1, 2].map((l) => strew(r, 6, 900, 800));
      return (g, w, h, t, sx, sy) => {
        sky(g, w, h, p.sky, mix(p.sky, p.paper, 0.6));
        cl.forEach((layer, l) => {
          g.fillStyle = mix(p.paper, p.sky, 0.55 - l * 0.22);
          for (const [x, y, s] of layer) {
            const d = 0.1 + l * 0.15,
              X = wrap(x - sx * d - t * (3 + l * 4), 1050) - 110,
              Y = wrap(y - sy * d, 860) - 30,
              k = 14 + s * 16 + l * 5;
            disc(g, X, Y, k);
            disc(g, X + k * 1.1, Y - k * 0.5, k * 1.1);
            disc(g, X + k * 2.3, Y, k * 0.9);
            g.fillRect(X, Y, k * 2.3, k * 0.9);
          }
        });
      };
    },
    forest: (r, p) => {
      const rows = [0, 1, 2].map((l) => [...Array(12)].map((_, i) => [i * 80 + r() * 50, 0.7 + r() * 0.6]));
      return (g, w, h, t, sx, sy) => {
        sky(g, w, h, mix(p.sky, p.paper, 0.25), mix(p.sky, p.deep, 0.3));
        rows.forEach((row, l) => {
          g.fillStyle = mix(p.sky, p.deep, 0.35 + l * 0.3);
          for (const [x, s] of row) {
            const d = 0.1 + l * 0.18,
              X = wrap(x - sx * d, 960) - 60,
              H = h * (0.62 - l * 0.13) * s,
              W = 30 + l * 12,
              y = h + sy * d * 0.4;
            g.beginPath();
            for (let i = 0; i < 3; i++) {
              const a = y - H + i * H * 0.24,
                k = W * (0.55 + i * 0.25);
              g.moveTo(X, a);
              g.lineTo(X + k, a + H * 0.4);
              g.lineTo(X - k, a + H * 0.4);
            }
            g.fill();
            g.fillRect(X - 4, y - H * 0.3, 8, H * 0.3);
          }
        });
        g.fillStyle = mix(p.deep, p.ink, 0.3);
        g.fillRect(0, h - h * 0.04, w, h * 0.05);
      };
    },
    desert: (r, p) => {
      const a = hum(r, 2),
        b = hum(r, 3),
        cac = strew(r, 7, 1000, 1);
      return (g, w, h, t, sx, sy) => {
        sky(g, w, h, p.sky, mix(p.sky, p.paper, 0.5));
        g.fillStyle = mix(p.gold, p.paper, 0.2);
        disc(g, w * 0.3, h * 0.24, 44);
        g.fillStyle = mix(p.sky, p.deep, 0.6);
        ridge(g, w, h, sx * 0.15, 16, (x) => h * 0.24 + a(x) * h * 0.14);
        g.fillStyle = mix(p.ground, p.ink, 0.25);
        for (const [x, , s] of cac) {
          const X = wrap(x - sx * 0.35, 1060) - 30,
            k = 26 + s * 30,
            y = h * 0.87;
          g.beginPath();
          g.roundRect(X - 5, y - k, 10, k + 20, 5);
          g.roundRect(X - 18, y - k * 0.7, 7, k * 0.35, 4);
          g.roundRect(X - 18, y - k * 0.42, 18, 7, 4);
          g.roundRect(X + 11, y - k * 0.85, 7, k * 0.35, 4);
          g.roundRect(X, y - k * 0.56, 18, 7, 4);
          g.fill();
        }
        g.fillStyle = p.ground;
        ridge(g, w, h, sx * 0.4, 14, (x) => h * 0.08 + b(x) * h * 0.07);
      };
    },
    cave: (r, p) => {
      const top = hum(r, 5),
        bot = hum(r, 5),
        gems = strew(r, 16, 900, 1);
      return (g, w, h, t, sx, sy) => {
        sky(g, w, h, mix(p.deep, p.ink, 0.3), mix(p.sky, p.deep, 0.35));
        for (const [x, y, s, k] of gems) {
          g.fillStyle = k > 0.5 ? p.good : p.gold;
          g.globalAlpha = 0.25 + 0.3 * Math.abs(Math.sin(t * 0.7 + k * 9));
          const X = wrap(x - sx * 0.15, 920) - 10,
            Y = h * (0.15 + y * 0.7),
            z = 3 + s * 5;
          g.beginPath();
          g.moveTo(X, Y - z);
          g.lineTo(X + z * 0.7, Y);
          g.lineTo(X, Y + z);
          g.lineTo(X - z * 0.7, Y);
          g.fill();
        }
        g.globalAlpha = 1;
        g.fillStyle = mix(p.deep, p.ink, 0.55);
        ridge(g, w, h, sx * 0.35, 10, (x) => h * 0.04 + bot(x * 2.4) * h * 0.13);
        g.save();
        g.scale(1, -1);
        g.translate(0, -h);
        ridge(g, w, h, sx * 0.35 + 300, 10, (x) => h * 0.03 + top(x * 2.8) * h * 0.15);
        g.restore();
      };
    },
    grid: (r, p) => (g, w, h, t, sx, sy) => {
      g.fillStyle = p.deep;
      g.fillRect(0, 0, w, h);
      const s = 40;
      g.fillStyle = mix(p.deep, p.sky, 0.55);
      const ox = wrap(-sx, s * 2),
        oy = wrap(-sy, s * 2);
      for (let y = -2; y < h / s + 2; y++) for (let x = -2; x < w / s + 2; x++) if ((x + y) & 1) g.fillRect(x * s + ox, y * s + oy, s, s);
    },
    dots: (r, p) => (g, w, h, t, sx, sy) => {
      g.fillStyle = p.sky;
      g.fillRect(0, 0, w, h);
      const s = 34;
      g.fillStyle = mix(p.sky, p.deep, 0.35);
      const ox = wrap(-sx, s),
        oy = wrap(-sy, s * 2);
      g.beginPath();
      for (let y = -2; y * s + oy < h + s; y++)
        for (let x = -1; x * s + ox < w + s; x++) {
          const X = x * s + ox + (y & 1 ? s / 2 : 0),
            Y = y * s + oy,
            k = 4 + 2.5 * Math.sin(t * 0.9 + (X + Y) * 0.012);
          g.moveTo(X + k, Y);
          g.arc(X, Y, k, 0, TAU);
        }
      g.fill();
    },
    rays: (r, p) => (g, w, h, t) => {
      g.fillStyle = p.sky;
      g.fillRect(0, 0, w, h);
      g.fillStyle = mix(p.sky, p.deep, 0.3);
      const R = Math.hypot(w, h),
        n = 12;
      g.beginPath();
      for (let i = 0; i < n; i++) {
        const a = (i / n) * TAU + t * 0.06;
        g.moveTo(w / 2, h * 0.5);
        g.lineTo(w / 2 + Math.cos(a) * R, h * 0.5 + Math.sin(a) * R);
        g.lineTo(w / 2 + Math.cos(a + TAU / n / 2) * R, h * 0.5 + Math.sin(a + TAU / n / 2) * R);
      }
      g.fill();
    },
    rain: (r, p) => {
      const city = K.backdrops.city(r, p),
        d = strew(r, 70, 900, 900);
      return (g, w, h, t, sx, sy) => {
        city(g, w, h, t, sx, sy);
        g.strokeStyle = mix(p.paper, p.sky, 0.3);
        g.globalAlpha = 0.4;
        g.lineWidth = 1.5;
        g.beginPath();
        for (const [x, y, s] of d) {
          const X = wrap(x - sx * 0.5 - t * 90, 920) - 10,
            Y = wrap(y + t * (520 + s * 260), 900) - 30,
            k = 10 + s * 12;
          if (X < w + 10 && Y < h) {
            g.moveTo(X, Y);
            g.lineTo(X - k * 0.17, Y + k);
          }
        }
        g.stroke();
        g.globalAlpha = 1;
      };
    },
    snow: (r, p) => {
      const land = K.backdrops.mountains(r, p),
        d = strew(r, 60, 900, 900);
      return (g, w, h, t, sx, sy) => {
        land(g, w, h, t, sx, sy);
        g.fillStyle = p.paper;
        for (const [x, y, s, k] of d) {
          const X = wrap(x - sx * 0.4 + Math.sin(t * (0.5 + k) + k * 9) * 18, 920) - 10,
            Y = wrap(y + t * (26 + s * 40) - sy * 0.3, 900) - 10;
          if (X < w && Y < h) disc(g, X, Y, 1.4 + s * 2.6);
        }
      };
    },
    room: (r, p) => (g, w, h, t, sx) => {
      g.fillStyle = p.sky;
      g.fillRect(0, 0, w, h);
      g.fillStyle = mix(p.sky, p.deep, 0.3);
      const s = 44;
      for (let x = -wrap(sx * 0.3, s * 2); x < w; x += s * 2) g.fillRect(x, 0, s, h);
      const f = h * 0.8;
      g.fillStyle = mix(p.ground, p.ink, 0.1);
      g.fillRect(0, f, w, h - f);
      g.fillStyle = p.paper;
      g.fillRect(0, f - 8, w, 8);
      g.fillStyle = mix(p.ground, p.ink, 0.3);
      for (let i = 1; i < 4; i++) g.fillRect(0, f + ((h - f) * i * i) / 12, w, 2);
    },
    plain: (r, p) => (g, w, h) => sky(g, w, h, p.sky, mix(p.sky, p.deep, 0.6)),
  };
})();
