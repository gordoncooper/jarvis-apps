// themes/graphite/parts.js: the pieces that differ from Default's, data in and HTML out. What each gets:
// themes/contract.js.
import { esc } from '../../core/util.js';
import { grouped } from '../shared.js';
export { elevations, layers } from '../shared.js';

export const status = (x) => (x.n === '' ? `<i></i><span>${esc(x.t)}</span>${esc(x.more)}` : `<b>${x.n}</b><span>${esc(x.t)}</span><small>${esc(x.more)}</small>`);
export const kpis = (b) => b.items.map((k) => `<button type="button" class="${k.s}" data-kpi="${k.go}" title="${esc(k.title)}"><span>${esc(k.t)}</span><b>${esc(k.v)}<small>${esc(k.u)}${k.w ? ` <i>${esc(k.w)}</i>` : ''}</small></b></button>`).join('');

const NAMED = { view: 'Show' };      // a section that comes without a heading
const PLACED = new Set(['where', 'about', 'replay']);
export function section(s, html) {
  if (PLACED.has(s.key)) return html(s.blocks);
  if (s.key === 'machines') return html(s.blocks.filter((b) => b.type === 'devices'));      // the table has its own heads
  return grouped(NAMED[s.key] ? [{ type: 'heading', t: NAMED[s.key] }, ...s.blocks] : s.blocks).map((g) => `<section class="sec ${s.key}">${html(g)}</section>`).join('');
}
/* The table's rows: a machine, what it does, its address, and its reading with a bar as long as its load. */
export const devices = (b) => b.items.map((d) => `<button type="button" class="dev" data-go="${esc(d.id)}" aria-current="${d.on}" title="${esc(d.title)}" style="--x:${d.x.toFixed(3)};--c:${d.color}"><b><i class="${d.s}"></i>${esc(d.t)}</b><span class="role">${d.tags.map((g) => `<span class="${g.k}${g.busy ? ' busy' : ''}" title="${esc(g.title)}">${esc(g.t)}</span>`).join(' ')}</span><span class="ip">${esc(d.title)}</span><em>${esc(d.v)}</em></button>`).join('');
export const uses = (b) => (b.items.length ? `<div class="uses">${b.items.map((x) => `<button type="button" class="use ${x.sev ?? ''}" data-go="${esc(x.id)}" title="${esc(x.title)}" style="--x:${(x.x * 100).toFixed(1)}%;--c:${x.color}"><b>${esc(x.t)}</b><em>${esc(x.v)}</em></button>`).join('')}</div>` : b.empty ? `<p class="note">${esc(b.empty)}</p>` : '');
export const lenses = (b) => `<nav class="lenses" aria-label="Lenses">${b.items.map((l) => `<button type="button" data-lens="${l.id}" aria-current="${l.on}" title="${esc(l.d)}"><span>${esc(l.t)}</span>${l.badge ? `<em class="${l.badge.s}">${l.badge.n}</em>` : ''}<i>${l.n}</i></button>`).join('')}</nav>`;
const toggle = (x) => `<label class="sw"><span><b>${esc(x.t)}</b><small>${esc(x.sub)}</small></span><input type="checkbox" id="${x.id}"${x.on ? ' checked' : ''}><i></i></label>`;
export { toggle as switch };
export const switches = (b) => b.items.map(toggle).join('');
