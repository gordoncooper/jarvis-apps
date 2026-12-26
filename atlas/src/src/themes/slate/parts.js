// themes/slate/parts.js: the pieces that differ from Default's, data in and HTML out. What each gets:
// themes/contract.js.
import { esc } from '../../core/util.js';
import { grouped } from '../shared.js';
export { elevations, layers } from '../shared.js';

const icon = (d) => `<svg viewBox="0 0 24 24" aria-hidden="true">${d}</svg>`;
const SIGN = icon('<path d="M12 4.5 3.5 19h17zM12 10.5v4M12 16.8v.1"/>'), CHECK = icon('<path d="m5.5 12.5 4 4 9-9"/>'), GO = icon('<path d="m9.5 6 6 6-6 6"/>');
export const status = (x) => `${x.n === '' && !x.old ? CHECK : SIGN}<span>${esc(`${x.n} ${x.t}`.trim())}</span><small>${esc(x.more)}</small>${GO}`;
export const kpis = (b) => b.items.map((k) => `<button type="button" class="${k.s}" data-kpi="${k.go}" title="${esc(k.title)}"><span>${esc(k.t)}</span><b>${esc(k.v)}</b><small>${esc(k.u)}${k.w ? ` <i>${esc(k.w)}</i>` : ''}</small></button>`).join('');

const PLACED = new Set(['where', 'about', 'replay']);
export const section = (s, html) => (PLACED.has(s.key) ? html(s.blocks) : grouped(s.blocks).map((g) => `<section class="sec ${s.key}">${html(g)}</section>`).join(''));
export const devices = (b) => b.items.map((d) => `<button type="button" class="dev" data-go="${esc(d.id)}" aria-current="${d.on}" title="${esc(d.title)}" style="--x:${d.x.toFixed(3)};--c:${d.color}"><i class="${d.s}"></i><span class="who"><b>${esc(d.t)}</b>${d.tags.map((g) => ` <span class="${g.k}${g.busy ? ' busy' : ''}" title="${esc(g.title)}">${esc(g.t)}</span>`).join('')}</span><em>${esc(d.v)}</em><small>${esc(d.title)}</small></button>`).join('');
export const uses = (b) => (b.items.length ? `<div class="uses">${b.items.map((x) => `<button type="button" class="use ${x.sev ?? ''}" data-go="${esc(x.id)}" title="${esc(x.title)}" style="--x:${x.x.toFixed(3)};--c:${x.color}"><b>${esc(x.t)}</b><em>${esc(x.v)}</em></button>`).join('')}</div>` : b.empty ? `<p class="note">${esc(b.empty)}</p>` : '');
export const lenses = (b) => `<nav class="lenses" aria-label="Lenses">${b.items.map((l) => `<button type="button" data-lens="${l.id}" aria-current="${l.on}" title="${esc(l.d)}"><span>${esc(l.t)}</span>${l.badge ? `<em class="${l.badge.s}">${l.badge.n}</em>` : ''}<i>${l.n}</i></button>`).join('')}</nav>`;
const toggle = (x) => `<label class="sw"><span><b>${esc(x.t)}</b><small>${esc(x.sub)}</small></span><input type="checkbox" id="${x.id}"${x.on ? ' checked' : ''}><i></i></label>`;
export { toggle as switch };
export const switches = (b) => b.items.map(toggle).join('');
