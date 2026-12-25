// gfx/words.js: what stands on a lamp's foot, painted once for each new reading.
import { PLATE } from './shape.js';
import { texture } from './gl.js';
import { ago, gpu, percent, quiet, speed, state } from '../ui/say.js';

const W = 512, H = Math.round((W * (PLATE.hi - PLATE.lo)) / (2 * PLATE.x)), CREAM = '#fff0d6', DIM = 'rgba(255,240,214,.66)';
const NAME = 'Righteous, system-ui, sans-serif', TEXT = '"Figtree Variable", system-ui, sans-serif';

export function createWords(gl) {
  const c = document.createElement('canvas'), g = c.getContext('2d'), made = new Map();
  c.width = W; c.height = H;

  const fit = (text, size, most, font, weight = 400) => { do g.font = `${weight} ${size}px ${font}`; while (g.measureText(text).width > most && (size -= 2) > 20); return size; };
  function put(text, x, y, size, font, color, { weight = 400, most = 490, align = 'center' } = {}) {
    fit(text, size, most, font, weight);
    g.fillStyle = color; g.textAlign = align;
    g.fillText(text, x, y);
  }

  function paint(n) {
    g.clearRect(0, 0, W, H);
    if (!n.state) {                                          // a code of ours, and no such machine, or nothing read yet
      put(n.name, W / 2, 190, 100, NAME, CREAM);
      n.lines.forEach((l, i) => put(l, W / 2, 290 + i * 54, 44, TEXT, DIM, { weight: 600 }));
      return;
    }
    put(n.name, W / 2, 104, 112, NAME, CREAM);
    if (quiet(n)) {
      // dark words on a light plate: nothing else here looks like this
      const mute = n.state === 'silent';
      g.fillStyle = CREAM;
      g.beginPath(); g.roundRect(8, 146, W - 16, 196, 26); g.fill();
      put(mute ? 'Not answering' : 'No new reading', W / 2, 224, 66, TEXT, '#1c1226', { weight: 800, most: 470 });
      put(mute && !n.everHeard ? 'never heard from' : `for ${ago(mute ? n.silentFor : n.late)}`, W / 2, 302, 56, TEXT, '#1c1226', { weight: 600, most: 470 });
      if (n.everHeard) { put('The wax shows what', W / 2, 420, 46, TEXT, DIM, { weight: 600 }); put('was last read', W / 2, 476, 46, TEXT, DIM, { weight: 600 }); }
      return;
    }
    const word = state(n), size = fit(word, 56, 440, TEXT, 700), w = g.measureText(word).width, card = gpu(n), low = card ? 0 : 16;
    g.fillStyle = n.state === 'ready' ? (n.cordoned ? '#ffc44d' : '#7ff0b2') : '#ff6b57';
    g.beginPath(); g.arc(W / 2 - w / 2 - 14, 161, 15, 0, 7); g.fill();
    put(word, W / 2 + 16, 161 + size * 0.34, size, TEXT, n.state === 'ready' ? CREAM : '#ffb3a6', { weight: 700 });
    for (const [x, v, label] of [[W * 0.25, n.cpu, 'CPU'], [W * 0.75, n.mem, 'Memory']]) {
      put(percent(v), x, 302 + low, 118, NAME, CREAM, { most: 246 });
      put(label, x, 354 + low, 50, TEXT, DIM, { weight: 650 });
    }
    put(`↓ ${speed(n.rx)}  ↑ ${speed(n.tx)}`, W / 2, 430 + 2 * low, 48, TEXT, CREAM, { weight: 650, most: 500 });
    if (card) put(card, W / 2, 500, 50, TEXT, /free/.test(card) ? DIM : '#8ff7d2', { weight: 750 });
  }

  return {
    /** A texture with a machine's words; painted again only when they changed. */
    of(n) {
      const key = n.state ? [n.state, state(n), percent(n.cpu), percent(n.mem), speed(n.rx), speed(n.tx), gpu(n)].join('|') : n.lines.join('|');
      let m = made.get(n.name);
      if (m?.key === key) return m.tex;
      if (!m) made.set(n.name, (m = { tex: texture(gl, { min: gl.LINEAR_MIPMAP_LINEAR }) }));
      m.key = key;
      paint(n);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, m.tex);
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, c);
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
      gl.generateMipmap(gl.TEXTURE_2D);
      return m.tex;
    },
    /** Paint everything again, once the fonts are there. */
    stale() { for (const m of made.values()) m.key = null; },
  };
}
