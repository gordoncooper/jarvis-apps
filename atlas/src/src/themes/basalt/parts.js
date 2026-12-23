// themes/basalt/parts.js: the pieces that differ from Default's, data in and HTML out. What each gets:
// themes/contract.js.
import { esc } from '../../core/util.js';
import { grouped } from '../shared.js';
export { layers } from '../shared.js';

/* The numbers at the right: a figure, and under it what it counts. They stand in a column, and in a line above the
   inspector when that is open. */
export const status = (x) => `<b>${x.n}</b><span>${esc(x.t)}</span><small>${esc(x.more)}</small>`;
export const kpis = (b) => b.items.map((k) => `<button type="button" class="${k.s}" data-kpi="${k.go}" title="${esc(k.title)}"><b>${esc(k.v)}<small>${esc(k.u)}</small></b><span>${esc(k.t)}${k.w ? ` <i>${esc(k.w)}</i>` : ''}</span></button>`).join('');

const NAMED = { view: 'Show' };      // a section that comes without a heading
export function section(s, html) {
  if (s.key === 'about' || s.key === 'replay') return html(s.blocks);
  return grouped(NAMED[s.key] ? [{ type: 'heading', t: NAMED[s.key] }, ...s.blocks] : s.blocks).map((g) => `<section class="sec ${s.key}">${html(g)}</section>`).join('');
}
/* A machine is a row: its name, what it does, its address, its reading. The rule under it fills up with its load. */
export const devices = (b) => `<div class="tbl">${b.items.map((d) => `<button type="button" class="dev ${d.s}" data-go="${esc(d.id)}" aria-current="${d.on}" title="${esc(d.title)}" style="--x:${(d.x * 100).toFixed(1)}%;--c:${d.color}"><b>${esc(d.t)}</b>${d.tags.length ? `<span class="role">${d.tags.map((g) => `<span class="${g.k}${g.busy ? ' busy' : ''}" title="${esc(g.title)}">${esc(g.t)}</span>`).join(' ')}</span>` : ''}<span class="ip"><span>${esc(d.title)}</span></span><em>${esc(d.v)}</em></button>`).join('')}</div>`;
export const uses = (b) => (b.items.length ? `<div class="tbl">${b.items.map((x) => `<button type="button" class="use ${x.sev ?? ''}" data-go="${esc(x.id)}" title="${esc(x.title)}" style="--x:${(x.x * 100).toFixed(1)}%;--c:${x.color}"><b>${esc(x.t)}</b><em>${esc(x.v)}</em></button>`).join('')}</div>` : b.empty ? `<p class="note">${esc(b.empty)}</p>` : '');
export const lenses = (b) => `<nav class="lenses" aria-label="Lenses">${b.items.map((l) => `<button type="button" data-lens="${l.id}" aria-current="${l.on}" title="${esc(l.d)}"><i>${l.n}</i><span>${esc(l.t)}</span>${l.badge ? `<em class="${l.badge.s}">${l.badge.n}</em>` : ''}</button>`).join('')}</nav>`;
const toggle = (x) => `<label class="sw" title="${esc(x.t)}"><span>${esc(x.sub)}</span><input type="checkbox" id="${x.id}"${x.on ? ' checked' : ''}><i></i></label>`;
export { toggle as switch };
export const switches = (b) => b.items.map(toggle).join('');
