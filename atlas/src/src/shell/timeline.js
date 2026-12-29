// shell/timeline.js: the last fifteen minutes of every machine as one heat strip, and a playhead.
//
// One row per device, one column per second, now at the right: what was not read yet stays empty at the left, so a
// place on the strip is always the same time ago. Colored by the metric the world shows (CPU, temperature,
// network, power). Drag across it and the whole world replays that moment: LEDs, heat pads, bars,
// labels and the inspector all read the telemetry at the playhead (store.at). Double-click, or Live,
// returns to now. The theme's frame holds its markup (themes/contract.js, TIMELINE).
import { rampRGB, esc, clamp } from '../core/util.js';
import { HISTORY } from '../data/sim.js';

const fmt = (s) => { s = Math.max(0, Math.round(s)); return `−${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };

/** look: how a theme draws the rows: { line: a row's thickness (by default, and at most, its share), cells: draw a row as cells
    this far apart, each the mean of its seconds, lamps: draw a cell as this many by this many
    round lamps, where there is room to tell them apart, names: the names' largest size }, in pixels. --rows on el is
    how many rows there are, for a frame that gives each a height of its own.
    rows() → [{ id, key, name }]; value(m, i, mode) → 0..1 for device metrics m at history index i, null without a reading. */
export function createTimeline(el, store, { rows, value, describe, mode, onSelect, colors, look = {} }) {
  const at = (k) => el.querySelector(`[data-tl=${k}]`);
  const cvw = at('cvw'), cv = cvw.querySelector('canvas'), head = at('head'), hov = at('hov'), names = at('names'), note = at('note');
  const off = document.createElement('canvas');
  const n = HISTORY;
  let R = [], read = 0, dirty = true;

  const hist = () => { const m = store.metrics; if (!m) return 0; const d = Object.values(m.dev)[0]; return d ? d.h.net.length : 0; };
  /** A device's reading in a column: its history ends now, however long it is. */
  const val = (d, col, md, text) => value(d, col - n + d.h.net.length, md, text);
  function draw() {
    const m = store.metrics;
    R = rows(); el.style.setProperty('--rows', R.length);
    const md = mode();
    at('metric').textContent = m ? describe(md) : '';
    names.innerHTML = R.map((r) => `<button type="button" data-id="${esc(r.id)}" aria-current="${store.sel === r.id}" title="${esc(r.name)}">${esc(r.name)}</button>`).join('');
    const W = cvw.clientWidth, H = cvw.clientHeight, pr = Math.min(devicePixelRatio || 1, 2);
    if (!W || !H) return;
    cv.width = Math.round(W * pr); cv.height = Math.round(H * pr);
    const g = cv.getContext('2d');
    g.fillStyle = colors.track; g.fillRect(0, 0, cv.width, cv.height);
    read = hist();
    if (!m || !read || !R.length) { head.hidden = true; return; }
    const cols = look.cells ? Math.max(1, Math.min(n, Math.round(W / look.cells))) : n;
    off.width = cols; off.height = R.length;
    const ox = off.getContext('2d'), img = ox.createImageData(cols, R.length);
    /** The mean of a cell's readings, or null without any. */
    const cell = (d, c) => {
      let t = 0, k = 0;
      for (let i = Math.floor(c * n / cols); i < Math.floor((c + 1) * n / cols); i++) { const x = val(d, i, md); if (x != null) { t += x; k++; } }
      return k ? t / k : null;
    };
    R.forEach((r, j) => {
      const d = m.dev[r.key];
      for (let i = 0; i < cols; i++) {
        const o = (j * cols + i) * 4, x = !d ? null : look.cells ? cell(d, i) : val(d, i, md);
        if (x == null) { img.data.set([...colors.none, 255], o); continue; }
        const [a, b, c] = rampRGB(x), k = 0.35 + 0.65 * clamp(x * 1.6, 0, 1);       // quiet seconds stay dark
        img.data[o] = a * k; img.data[o + 1] = b * k; img.data[o + 2] = c * k; img.data[o + 3] = 255;
      }
    });
    ox.putImageData(img, 0, 0);
    g.imageSmoothingEnabled = false;
    const rh = cv.height / R.length, gap = Math.max(1, Math.round(pr * 1.5)), line = Math.min(Math.round((look.line ?? 0) * pr), Math.max(1, Math.round(rh) - gap));
    names.style.visibility = H / R.length >= 8 ? '' : 'hidden';
    names.style.fontSize = Math.min(look.names ?? 10.5, H / R.length) + 'px';
    R.forEach((r, j) => {
      const y = Math.round(line ? (j + 0.5) * rh - line / 2 : j * rh), h = line || Math.max(1, Math.round(rh) - gap);
      if (!look.cells) { g.drawImage(off, 0, j, cols, 1, 0, y, cv.width, h); return; }
      for (let c = 0; c < cols; c++) { const x0 = Math.round(c * cv.width / cols), x1 = Math.round((c + 1) * cv.width / cols); g.drawImage(off, c, j, 1, 1, x0, y, x1 - x0 - gap, h); }
    });
    // cut the cells into lamps: keep what is under the dots
    const k = look.lamps, cw = cv.width / cols, dot = k ? Math.min(cw, rh) / (k + 1) : 0;
    if (dot >= 2.4 * pr) {
      g.beginPath();
      for (let j = 0; j < R.length; j++) for (let c = 0; c < cols; c++) for (let i = 0; i < k * k; i++) {
        const x = (c + 0.5) * cw + (i % k - (k - 1) / 2) * dot, y = (j + 0.5) * rh + (Math.floor(i / k) - (k - 1) / 2) * dot;
        g.moveTo(x + dot * 0.42, y); g.arc(x, y, dot * 0.42, 0, 7);
      }
      g.globalCompositeOperation = 'destination-in'; g.fill(); g.globalCompositeOperation = 'source-over';
    }
    placeHead();
    dirty = false;
  }
  function placeHead() {
    const m = store.metrics; head.hidden = !m || !read;
    if (head.hidden) { note.textContent = m ? 'Nothing to replay yet' : 'No telemetry for this cluster'; return; }
    const live = store.playT == null, i = live ? n - 1 : clamp(n - 1 - (m.t - store.playT), 0, n - 1);
    head.style.left = (i / (n - 1)) * cvw.clientWidth + 'px';
    head.classList.toggle('now', live);
    head.dataset.t = live ? '' : fmt(m.t - store.playT);
    at('live').setAttribute('aria-pressed', String(live));
    at('fwd').disabled = live;
    note.textContent = live ? 'Drag across to replay' : `Replaying ${fmt(m.t - store.playT)}`;
  }
  const colAt = (e) => { const r = cvw.getBoundingClientRect(); return clamp(Math.round(((e.clientX - r.left) / r.width) * (n - 1)), 0, n - 1); };
  const rowAt = (e) => { const r = cvw.getBoundingClientRect(); return clamp(Math.floor(((e.clientY - r.top) / r.height) * R.length), 0, R.length - 1); };
  const seek = (e) => { const m = store.metrics; if (!m || !read) return; const i = colAt(e); store.setPlay(i >= n - 1 ? null : m.t - (n - 1 - i)); };
  let drag = false;
  cvw.addEventListener('pointerdown', (e) => { drag = true; cvw.setPointerCapture(e.pointerId); seek(e); });
  cvw.addEventListener('pointermove', (e) => {
    if (drag) seek(e);
    const m = store.metrics; if (!m || !read || !R.length) return;
    const i = colAt(e), r = R[rowAt(e)], d = m.dev[r.key], x = d ? val(d, i, mode(), true) : null;
    hov.hidden = false; hov.style.left = (i / (n - 1)) * cvw.clientWidth + 'px';
    hov.textContent = `${fmt(n - 1 - i)} · ${r.name}${x != null ? ' · ' + x : ''}`;
  });
  cvw.addEventListener('pointerup', () => { drag = false; });
  cvw.addEventListener('pointerleave', () => { hov.hidden = true; });
  cvw.addEventListener('dblclick', () => store.setPlay(null));
  el.addEventListener('click', (e) => {
    const b = e.target.closest('[data-tl]');
    if (b?.dataset.tl === 'live') store.setPlay(null);
    if (b?.dataset.tl === 'back') step(-15);
    if (b?.dataset.tl === 'fwd') step(15);
    const nm = e.target.closest('[data-id]'); if (nm) onSelect(nm.dataset.id);
  });
  function step(s) { const m = store.metrics; if (!m) return; store.setPlay((store.playT ?? m.t) + s); }
  const ro = new ResizeObserver(() => { dirty = true; draw(); });
  ro.observe(cvw);
  const offs = [store.on('playhead', placeHead), store.on('select', () => names.querySelectorAll('[data-id]').forEach((b) => b.setAttribute('aria-current', String(b.dataset.id === store.sel))))];
  return { draw, step, destroy() { ro.disconnect(); offs.forEach((f) => f()); }, get dirty() { return dirty; } };
}
