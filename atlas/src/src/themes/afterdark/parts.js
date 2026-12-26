// themes/afterdark/parts.js: the pieces that differ from Default's, data in and HTML out. What each gets:
// themes/contract.js.
import { esc } from '../../core/util.js';
import { layers as groups } from '../shared.js';

const pressed = (on) => `aria-pressed="${!!on}"`;
const NEXT = '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="m6 3 5 5-5 5"/></svg>';

/* ---------- lamp boards ---------- */
/* Digits, five lamps by seven: each row is a number whose bits are the lamps that are lit. */
const GLYPH = { 0: [14, 17, 19, 21, 25, 17, 14], 1: [4, 12, 4, 4, 4, 4, 14], 2: [14, 17, 1, 2, 4, 8, 31], 3: [31, 2, 4, 2, 1, 17, 14], 4: [2, 6, 10, 18, 31, 2, 2], 5: [31, 16, 30, 1, 1, 17, 14], 6: [6, 8, 16, 30, 17, 17, 14], 7: [31, 1, 2, 4, 8, 8, 8], 8: [14, 17, 17, 14, 17, 17, 14], 9: [14, 17, 17, 15, 1, 2, 12], '/': [0, 1, 2, 4, 8, 16, 0], '%': [24, 25, 2, 4, 8, 19, 3], '.': [0, 0, 0, 0, 0, 3, 3], '-': [0, 0, 0, 31, 0, 0, 0] };
const board = (w, h, d, c = '') => `<svg class="dots${c}" viewBox="0 0 ${w} ${h}" style="--w:${w}" aria-hidden="true">${d.length < 2500 ? `<path class="g" d="${d}"/>` : ''}<path d="${d}"/></svg>`;
/** A number in lamps; text the board has no glyph for, as text. */
const digits = (s) => {
  let x = 1, d = '';
  for (const ch of String(s)) {
    const g = GLYPH[ch]; if (!g) return `<b class="led">${esc(s)}</b>`;
    const w = ch === '.' ? 2 : 5;
    g.forEach((r, j) => { for (let i = 0; i < w; i++) if (r >> (w - 1 - i) & 1) d += `M${x + i + .5} ${j + 1.5}h.01`; });
    x += w + 1;
  }
  return board(x, 9, d);
};
/** A cluster of lamps for each pod, from the bottom up. The ones that are not ready are red. */
const pods = (ready, all) => {
  const W = 36, H = 30, n = Math.min(all, 270), cell = [6, 5, 4, 3, 2].find((q) => Math.floor(W / q) * Math.floor(H / q) >= n) ?? 2, k = cell > 4 ? 3 : cell > 2 ? 2 : 1, per = Math.floor(W / cell), ok = Math.round(ready / Math.max(1, all) * n);
  let on = '', off = '';
  for (let p = 0; p < n; p++) {
    const cx = W - per * cell + p % per * cell + cell - k, cy = H - Math.floor(p / per) * cell;
    for (let i = 0; i < k * k; i++) { const m = `M${cx + i % k + .5} ${cy - Math.floor(i / k) - .5}h.01`; if (p < ok) on += m; else off += m; }
  }
  return `<span class="pods" aria-hidden="true">${board(W, H, on)}${off ? board(W, H, off, ' bad') : ''}<small>${ready} of ${all} pods</small></span>`;
};
/** A row of lamps as long as x, in the world's own color. */
const lamps = (x, color) => `<span class="lamps"><i style="width:${Math.max(x > 0 ? 2.1 : 0, x * 100).toFixed(1)}%;background-color:${color}"></i></span>`;

/* ---------- the stack at the left, and the views ---------- */
/** Broken / at risk, each in its own color; nothing of a kind leaves its digit unlit. */
export const status = (x) => {
  const said = `${x.n} ${x.t}`.trim(), n = `${x.bad}${x.risk}`.length, clear = !x.bad && !x.risk, num = (v, c) => `<b class="${v ? c : 'off'}" data-t="${v}"><i>${v}</i></b>`;
  return `<span class="wall pl"><span class="glass"></span><span class="tally" style="--fs:${Math.min(104, 132 / (n * .51 + .45)).toFixed(0)}px" aria-hidden="true">${num(x.bad, 'bad')}<b class="off"><i>/</i></b>${num(x.risk, 'risk')}</span><small aria-hidden="true">${clear ? esc(x.t) : '<i class="bad">broken</i> / <i class="risk">at risk</i>'}</small><span class="said">${esc(said)} ${esc(x.more)}</span></span><span class="lbox pl"><span class="box${clear ? ' rest' : ''}">Needs attention${NEXT}</span></span>`;
};
export const kpis = (b) => {
  const p = b.items.find((k) => k.t === 'Pods');
  return b.items.map((k) => {
    const lit = /^[/%]/.test(k.u);      // "/7" and "%" go on the board, "W" and "Gb/s" beside the name
    return `<button type="button" class="kpi pl ${k.s}" data-kpi="${k.go}" title="${esc(k.title)}" aria-label="${esc(`${k.t} ${k.v}${k.u} ${k.w}`.trim())}"><span class="glass">${digits(k.v + (lit ? k.u : ''))}</span><span class="cap">${esc(k.t)}<small>${esc(lit ? k.w : k.u)}</small></span></button>`;
  }).join('') + (p ? pods(+p.v, parseInt(p.u.slice(1), 10) || +p.v) : '');
};
export const elevations = (b) => b.items.map((x) => `<button type="button" class="vw pl" data-alt="${x.i}" aria-current="${x.on}" title="${esc(x.title)}"${x.off ? ' disabled' : ''}><i></i><span class="box">${esc(x.t)}</span></button>`).join('');

/* ---------- the controls: each section a module on the posts at the right ---------- */
const PLACED = new Set(['where', 'about', 'replay']);
export const section = (s, html) => (PLACED.has(s.key) ? html(s.blocks) : `<section class="mod ${s.key === 'machines' ? '' : 'pl '}${s.key}">${html(s.blocks)}</section>`);
/** "Logical shelf (inferred)": what is in parentheses goes beside the title. The sign draws its words twice, from data-t. */
export const heading = (b) => { const [, t, aside] = b.t.match(/^(.*?)(?: \(([a-z ]+)\))?$/); return `<h3 data-t="${esc(t)}">${esc(t)}${b.sub || aside ? ` <span>${esc(b.sub || aside)}</span>` : ''}</h3>`; };
export const choice = (b) => `<div class="opts${b.items.length > 4 ? ' three' : ''}" role="group" aria-label="${esc(b.label)}">${b.items.map((x) => `<button type="button" class="key" data-${b.pick}="${esc(x.v)}" ${pressed(x.on)}${x.title ? ` title="${esc(x.title)}"` : ''}>${esc(x.t)}</button>`).join('')}</div>`;
export const ramp = (b) => `<div class="strip"><i style="background-image:${b.css}"></i></div><div class="ends"><span>${esc(b.from)}</span><span>${esc(b.to)}</span></div>`;
export const risk = (b) => `<div class="strip" role="img" aria-label="${esc(b.t)}"><i class="risk"></i></div><div class="ends">${b.steps.map((t) => `<span>${esc(t)}</span>`).join('')}</div>`;
export const devices = (b) => `<div class="rack">${b.items.map((d) => `<button type="button" class="unit pl" data-go="${esc(d.id)}" aria-current="${d.on}" title="${esc(d.title)}"><span class="glass"><i class="lamp ${d.s}"></i><span class="who"><b>${esc(d.t)}</b>${d.tags.map((g) => `<span class="${g.k}${g.busy ? ' busy' : ''}" title="${esc(g.title)}">${esc(g.t)}</span>`).join('')}<small>${esc(d.title)}</small></span><em>${esc(d.v)}</em>${lamps(d.x, d.color)}</span></button>`).join('')}</div>`;
export const uses = (b) => (b.items.length ? `<div class="uses">${b.items.map((x) => `<button type="button" class="${x.sev ?? ''}" data-go="${esc(x.id)}" title="${esc(x.title)}"><b>${esc(x.t)}</b><em>${esc(x.v)}</em>${lamps(x.x, x.color)}</button>`).join('')}</div>` : b.empty ? `<p class="note">${esc(b.empty)}</p>` : '');
export const lenses = (b) => `<nav class="lenses" aria-label="Lenses">${b.items.map((l) => `<button type="button" class="key" data-lens="${l.id}" aria-current="${l.on}" title="${esc(l.d)}"><kbd>${l.n}</kbd><span>${esc(l.t)}</span>${l.badge ? `<em class="glass ${l.badge.s}" aria-label="${l.badge.n}">${digits(l.badge.n)}</em>` : ''}</button>`).join('')}</nav>`;
export const layers = (b) => `<div class="layerbox">${groups(b)}</div>`;
const toggle = (x) => `<label class="sw" title="${esc(x.sub)}"><input type="checkbox" id="${x.id}"${x.on ? ' checked' : ''}><i></i><span>${esc(x.t)}</span></label>`;
export { toggle as switch };
export const switches = (b) => `<div class="sws">${b.items.map(toggle).join('')}</div>`;
