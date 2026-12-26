// gfx/words.js: what stands on a lamp's foot, painted once for each new reading.
import { PLATE } from './shape.js';
import { texture } from './gl.js';
import { ago, gpu, percent, quiet, since, speed, state } from '../ui/say.js';

const W = 512, H = Math.round((W * (PLATE.hi - PLATE.lo)) / (2 * PLATE.x)), CREAM = '#fff0d6', DIM = 'rgba(255,240,214,.66)';
const NAME = 'Righteous, system-ui, sans-serif', TEXT = '"Figtree Variable", system-ui, sans-serif';

export function createWords(gl) {
  const c = document.createElement('canvas'), g = c.getContext('2d'), made = new Map();
  const d = document.createElement('canvas');
  c.width = W; c.height = H;

  /** A texture by id, painted again on `from` when its key has changed. Those not looked at for longest go. */
  function keep(id, key, from, draw) {
    let m = made.get(id);
    if (m) made.delete(id); else m = { tex: texture(gl, { min: gl.LINEAR_MIPMAP_LINEAR }) };
    made.set(id, m);
    if (m.key === key) return m;
    m.key = key;
    draw();
    m.ratio = from.width / from.height;
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, m.tex);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, from);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    gl.generateMipmap(gl.TEXTURE_2D);
    if (made.size > 160) { const [old, { tex }] = made.entries().next().value; made.delete(old); gl.deleteTexture(tex); }
    return m;
  }

  const fit = (text, size, most, font, weight = 400) => { do g.font = `${weight} ${size}px ${font}`; while (g.measureText(text).width > most && (size -= 2) > 20); return size; };
  function put(text, x, y, size, font, color, { weight = 400, most = 490, align = 'center' } = {}) {
    fit(text, size, most, font, weight);
    g.fillStyle = color; g.textAlign = align;
    g.fillText(text, x, y, most);
  }

  const IN = '#59f2ff', OUT = '#ffb84d';                    // the cord's two lights, and its two arrows
  function traffic(n, y, size) {
    const parts = [['↓ ', IN], [speed(n.rx), CREAM], ['   ↑ ', OUT], [speed(n.tx), CREAM]];
    fit(parts.map((p) => p[0]).join(''), size, 500, TEXT, 700);
    let x = W / 2 - g.measureText(parts.map((p) => p[0]).join('')).width / 2;
    g.textAlign = 'left';
    for (const [s, color] of parts) { g.fillStyle = color; g.fillText(s, x, y); x += g.measureText(s).width; }
  }
  /** From further off: the name, whether it is Ready, and two numbers. */
  function far(n) {
    put(n.short || n.name, W / 2, 128, 142, NAME, CREAM);
    const word = state(n), size = fit(word, 76, 430, TEXT, 750), w = g.measureText(word).width;
    g.fillStyle = n.state === 'ready' ? (n.cordoned ? '#ffc44d' : '#7ff0b2') : '#ff6b57';
    g.beginPath(); g.arc(W / 2 - w / 2 - 18, 202, 19, 0, 7); g.fill();
    put(word, W / 2 + 20, 202 + size * 0.34, size, TEXT, n.state === 'ready' ? CREAM : '#ffb3a6', { weight: 750 });
    for (const [x, v, label] of [[W * 0.25, n.cpu, 'CPU'], [W * 0.75, n.mem, 'Memory']]) {
      put(percent(v), x, 392, 132, NAME, CREAM, { most: 232 });
      put(label, x, 470, 72, TEXT, 'rgba(255,240,214,.8)', { weight: 700, most: 250 });
    }
  }

  function paint(n, small) {
    g.clearRect(0, 0, W, H);
    if (!n.state) {                                          // a code of ours, and no such machine, or nothing read yet
      put(n.name, W / 2, 190, 100, NAME, CREAM);
      n.lines.forEach((l, i) => put(l, W / 2, 290 + i * 54, 44, TEXT, DIM, { weight: 600 }));
      return;
    }
    if (small && !quiet(n)) return far(n);
    put(n.short || n.name, W / 2, 104, 112, NAME, CREAM);
    if (quiet(n)) {
      // dark words on a light plate: nothing else here looks like this
      const mute = n.state === 'silent';
      g.fillStyle = CREAM;
      g.beginPath(); g.roundRect(8, 146, W - 16, 196, 26); g.fill();
      put(mute ? 'Not answering' : 'No new reading', W / 2, 224, 66, TEXT, '#1c1226', { weight: 800, most: 470 });
      put(mute ? since(n) || 'yet' : `for ${ago(n.late)}`, W / 2, 302, 56, TEXT, '#1c1226', { weight: 600, most: 470 });
      if (n.everHeard) { put(mute ? 'Pod sizes as' : 'Showing the', W / 2, 420, 58, TEXT, DIM, { weight: 650 }); put(mute ? 'last read' : 'last reading', W / 2, 486, 58, TEXT, DIM, { weight: 650 }); }
      return;
    }
    const word = state(n), size = fit(word, 56, 440, TEXT, 700), w = g.measureText(word).width, card = gpu(n), low = card ? 0 : 16;
    g.fillStyle = n.state === 'ready' ? (n.cordoned ? '#ffc44d' : '#7ff0b2') : '#ff6b57';
    g.beginPath(); g.arc(W / 2 - w / 2 - 14, 161, 15, 0, 7); g.fill();
    put(word, W / 2 + 16, 161 + size * 0.34, size, TEXT, n.state === 'ready' ? CREAM : '#ffb3a6', { weight: 700 });
    for (const [x, v, label] of [[W * 0.25, n.cpu, 'CPU'], [W * 0.75, n.mem, 'Memory']]) {
      put(percent(v), x, 302 + low, 118, NAME, CREAM, { most: 246 });
      put(label, x, 358 + low, 58, TEXT, 'rgba(255,240,214,.8)', { weight: 650 });
    }
    traffic(n, 432 + 2 * low, 56);
    if (card) put(card, W / 2, 504, 58, TEXT, n.gpus.some((g) => g.taken) ? '#8ff7d2' : DIM, { weight: 750 });
  }

  return {
    /** A texture with a machine's words; painted again only when they changed. */
    of(n, small = false) {
      const id = `${small ? 'far' : 'near'} ${n.name}`;
      return keep(id, n.state ? [n.short, n.state, state(n), percent(n.cpu), percent(n.mem), speed(n.rx), speed(n.tx), gpu(n)].join('|') : n.lines.join('|'), c, () => paint(n, small)).tex;
    },
    /** A pod's name, to lie on its wax: { tex, ratio } of its width to its height. */
    name(text, cool) {
      return keep(`${cool ? 'cool' : 'warm'} ${text}`, '', d, () => {
        const f = d.getContext('2d'), font = `800 44px ${TEXT}`;
        f.font = font;
        d.width = Math.ceil(f.measureText(text).width) + 8; d.height = 56;
        f.font = font; f.textAlign = 'center'; f.fillStyle = cool ? CREAM : '#1c0714';
        f.fillText(text, d.width / 2, 43);
      });
    },
    /** Paint everything again, once the fonts are there. */
    stale() { for (const m of made.values()) m.key = null; },
  };
}
