// themes/faceplate/parts.js: the pieces that differ from Default's, data in and HTML out. What each gets:
// themes/contract.js.
import { esc, wb } from '../../core/util.js';
import { grouped, paths } from '../shared.js';
export { contents, offline } from '../default/parts.js';

const pressed = (on) => `aria-pressed="${!!on}"`;
const lamp = (s) => (s ? `<span class="lamp ${s}"></span>` : '');
/** A level in a dark window, in the world's own color. */
const meter = (x, color) => `<span class="meter"><i style="width:${(x * 100).toFixed(1)}%;background:${color}"></i></span>`;
/** The color of a path or a layer, on the dark it is seen against in the world. */
const chip = (c) => `<i class="chip"><i style="background:${c}"></i></i>`;
const more2 = (xs, n) => (xs.length > n ? ` and ${xs.length - n} more` : '');
const facts = (rows) => (rows?.length ? `<dl class="facts">${rows.map(([k, v]) => `<div><dt>${wb(k)}</dt><dd>${esc(v)}</dd></div>`).join('')}</dl>` : '');
const command = (c) => `<div class="cmd"><code>${esc(c)}</code><button class="key" type="button" data-act="copy">Copy</button></div>`;

/* ---------------- the frame's lists ---------------- */
export const themes = (b) => b.items.map((x) => `<button type="button" data-settheme="${esc(x.id)}" ${pressed(x.on)}>${esc(x.t)}</button>`).join('');

/* Drawn as they stand: Network above the Floor, the Floor above the Hardware. */
const LEVEL = [
  '<rect x="3" y="5" width="18" height="6" rx="1.2"/><rect x="3" y="13" width="18" height="6" rx="1.2"/><path d="M6 8h.01M9 8h.01M6 16h.01M9 16h.01M14 8h4M14 16h4"/>',
  '<path d="M12 5 2.5 12 12 19l9.5-7z"/><path d="M12 12h.01M8 12h.01M16 12h.01M12 9h.01M12 15h.01"/>',
  '<circle cx="12" cy="5.5" r="2.2"/><circle cx="5" cy="17.5" r="2.2"/><circle cx="19" cy="17.5" r="2.2"/><path d="M11 7.5 6 15.6M13 7.5l5 8.1M7.2 17.5h9.6"/>',
];
export const elevations = (b) => [...b.items].reverse().map((x) => `<button type="button" data-alt="${x.i}" aria-current="${x.on}" title="${esc(x.title)}"${x.off ? ' disabled' : ''}><svg viewBox="0 0 24 24" aria-hidden="true">${LEVEL[x.i]}</svg>${esc(x.t)}</button>`).join('');
export const status = (x) => `<span class="lamp"></span><b>${x.n !== '' ? x.n + ' ' : ''}${esc(x.t)}</b><small>${esc(x.more)}</small>`;
export const kpis = (b) => b.items.map((k) => `<button type="button" class="${k.s}" data-kpi="${k.go}" title="${esc(k.title)}"><span>${esc(k.t)}</span><b>${esc(k.v)}</b><small>${esc(k.u)}${k.w ? ' ' + esc(k.w) : ''}</small></button>`).join('');

/* ---------------- the controls ---------------- */
/** Under the screen as they come; in the dock, one group to a heading. */
export function section(s, html) {
  if (s.key === 'lenses' || s.key === 'metric') return html(s.blocks);
  return groups(s.blocks, html);
}
const groups = (blocks, html) => grouped(blocks).map((g) => `<section class="group">${html(g)}</section>`).join('');
export const heading = (b) => `<h3>${esc(b.t)}${b.sub ? ` <span>${esc(b.sub)}</span>` : ''}</h3>`;
/* A metric is a soft key, numbered like the key that picks it. */
export const choice = (b) => (b.pick === 'mode'
  ? `<div class="soft" role="group" aria-label="${esc(b.label)}">${b.items.map((x, i) => `<button type="button" data-mode="${esc(x.v)}" ${pressed(x.on)} title="${esc(x.title)}"><kbd>${i + 1}</kbd><span>${esc(x.t)}</span></button>`).join('')}</div>`
  : `<div class="pick${b.items.length > 4 ? ' three' : ''}" role="group" aria-label="${esc(b.label)}">${b.items.map((x) => `<button type="button" data-${b.pick}="${esc(x.v)}" ${pressed(x.on)}${x.title ? ` title="${esc(x.title)}"` : ''}>${esc(x.t)}</button>`).join('')}</div>`);
export const lenses = (b) => `<div class="soft" role="group" aria-label="Lenses">${b.items.map((l) => `<button type="button" data-lens="${l.id}" aria-current="${l.on}" title="${esc(l.d)}"><kbd>${l.n}</kbd><span>${esc(l.t)}</span>${l.badge ? `<em class="${l.badge.s}">${l.badge.n}</em>` : ''}</button>`).join('')}</div>`;
export const ramp = (b) => `<div class="scale"><span>${esc(b.from)}</span><i style="background:${b.css}"></i><span>${esc(b.to)}</span></div>`;
const tag = (g) => `<abbr class="${g.k}${g.busy ? ' busy' : ''}" title="${esc(g.title)}">${esc(g.t)}</abbr>`;
export const devices = (b) => `<div class="list">${b.items.map((d) => `<button type="button" data-go="${esc(d.id)}" aria-current="${d.on}" title="${esc(d.title)}">${lamp(d.s)}<span class="t">${esc(d.t)}${d.tags.map(tag).join('')}</span><span class="v">${esc(d.v)}</span>${meter(d.x, d.color)}</button>`).join('')}</div>`;
export const uses = (b) => (b.items.length ? `<div class="list">${b.items.map((x) => `<button type="button" data-go="${esc(x.id)}" title="${esc(x.title)}">${lamp(x.sev)}<span class="t">${esc(x.t)}</span><span class="v">${esc(x.v)}</span>${meter(x.x, x.color)}</button>`).join('')}</div>` : b.empty ? `<p class="note">${esc(b.empty)}</p>` : '');
export const legend = (b) => `<div class="legend">${b.items.map(([c, t]) => `<span>${chip(c)}${esc(t)}</span>`).join('')}</div>`;
export const risk = (b) => `<div class="risk" role="img" aria-label="${esc(b.t)}"><i></i>${b.steps.map((t) => `<span>${esc(t)}</span>`).join('')}</div>`;
const toggle = (x) => `<label class="sw"${x.c ? ` style="--c:${x.c}"` : ''}><input type="checkbox" id="${x.id}"${x.on ? ' checked' : ''}><i></i><span>${esc(x.t)}<small>${esc(x.sub)}${x.n != null ? `. ${paths(x.n)}` : ''}</small></span></label>`;
export { toggle as switch };
export const switches = (b) => b.items.map(toggle).join('');
export const layers = (b) => b.groups.map((g) => `<div class="layerg"><button type="button" data-group="${g.ks.join(',')}" ${pressed(g.on)} title="Turn every layer in ${esc(g.t.toLowerCase())} ${g.on ? 'off' : 'on'}">${esc(g.t)}<span>${g.on ? 'All off' : 'All on'}</span></button>${g.items.map(toggle).join('')}</div>`).join('');
const row = (x) => `<button type="button" data-go="${esc(x.id)}">${lamp(x.sev)}<span class="t">${esc(x.t)}</span>${x.m ? `<span class="v">${esc(x.m)}</span>` : ''}${x.sub ? `<small>${esc(x.sub)}</small>` : ''}</button>`;
export const rows = (b) => `<div class="list rows">${b.items.map(row).join('')}</div>`;
export const more = (b) => `<details class="more"><summary>${esc(b.t)}</summary>${rows(b)}</details>`;

/* ---------------- the sheet beside the screen ---------------- */
const head = (what, act, label, back) => `<div class="sheeth">${back ? '<button type="button" class="link" data-act="back" title="Back (Alt+←)">‹ Back</button>' : ''}${what}<button type="button" class="ic" data-act="${act}" aria-label="${label}" title="${label}"><svg viewBox="0 0 16 16" aria-hidden="true"><path d="m4 4 8 8M12 4l-8 8"/></svg></button></div>`;
export function card(c, html) {
  return `${head(`<span>${esc(c.kind || '')}</span>`, 'deselect', 'Clear selection (Esc)', c.back)}
  <h2>${wb(c.title)}</h2>
  ${c.says ? `<p class="says">${esc(c.says)}</p>` : ''}
  ${c.status ? `<p class="state ${c.status.s}">${lamp(c.status.s)}${esc(c.status.t)}</p>` : ''}
  ${c.incident ? html([{ type: 'incident', ...c.incident }]) : c.made ? `<p class="note">${esc(c.made)}</p>` : ''}
  ${c.offline ? html([{ type: 'offline', ...c.offline }]) : ''}
  ${c.actions?.length ? `<div class="acts">${c.actions.map((a) => `<button type="button" class="key" data-act="${esc(a.act)}"${a.pressed != null ? ' ' + pressed(a.pressed) : ''}>${esc(a.t)}</button>`).join('')}</div>` : ''}
  ${c.tiles?.length ? `<div class="gauges">${c.tiles.map((t, i) => `<div><span>${esc(t.k)}</span><b>${esc(t.v)}<small>${esc(t.u)}</small></b>${t.spark ? `<canvas data-spark="${i}"></canvas>` : ''}</div>`).join('')}</div>` : ''}
  ${facts(c.rows)}
  ${(c.sections || []).map((s) => `<section class="group"><h3>${esc(s.h)}${s.sub ? ` <span>${esc(s.sub)}</span>` : ''}</h3>${s.live ? `<div data-hold>${html(s.blocks)}</div>` : html(s.blocks)}</section>`).join('')}
  ${c.more?.length ? `<details class="more"><summary>Everything else that was read</summary>${facts(c.more)}</details>` : ''}
  ${c.cmd ? command(c.cmd) : ''}`;
}
export const incident = (x) => `<div class="fault ${x.sev}"><b>${esc(x.title)}</b>${x.why ? `<p>${esc(x.why)}</p>` : ''}
  ${x.impact.length ? `<p>Takes down${x.impact.length > 6 ? ` ${x.impact.length} things, among them` : ''}:</p><ul class="hits">${x.impact.slice(0, 6).map((q) => `<li><button type="button" class="link" data-go="${esc(q.id)}">${esc(q.t)}</button></li>`).join('')}</ul>` : ''}
  ${x.cmd ? `<p>Look here first:</p>${command(x.cmd)}` : ''}</div>`;
export const findings = (f, html) => `${head('<h2>Needs attention</h2>', 'unpin', 'Hide (W)')}${f.replay ? html([{ type: 'replay', t: f.replay }]) : ''}${
  f.incidents.length ? `<div class="faults">${f.incidents.map((x) => `<button type="button" class="${x.sev}" data-go="${esc(x.id)}" title="${esc(x.where)}">${lamp(x.sev)}<span><b>${esc(x.title)}</b>${x.why ? `<small>${esc(x.why)}</small>` : ''}${x.impact.length ? `<small>Takes down ${esc(x.impact.slice(0, 2).map((q) => q.t).join(', '))}${more2(x.impact, 2)}</small>` : ''}</span></button>`).join('')}</div>` : `<p class="state ok">${lamp('ok')}${esc(f.clear)}</p>`}`;
export const details = (d, html) => `${head(`<h2>${esc(d.t)}</h2>`, 'unpin', 'Hide (Esc)')}${d.replay ? html([{ type: 'replay', t: d.replay }]) : ''}${
  d.sections.map((s) => `<section class="group" data-sec="${esc(s.id)}">${html([{ type: 'heading', t: s.t, sub: s.n ?? '' }, ...s.blocks])}</section>`).join('')}`;
export const alerts = (b) => b.items.map((x) => `<p class="state ${x.sev}">${lamp(x.sev)}${esc(x.t)}</p>`).join('');
/* A switch's ports, as sockets in the order they sit on the box. */
export const ports = (b) => `<ol class="ports">${b.items.map((p) => `<li><svg viewBox="0 0 20 18" aria-hidden="true"><path d="M2 2h16v10h-3v3H5v-3H2z"/></svg><b>${esc(p.port)}</b><span>${esc(p.to) || 'Nothing plugged in'}<small>${esc(p.link)}</small></span><em>${esc(p.load)}</em>${meter(p.x, p.color)}</li>`).join('')}</ol>`;
export const gpus = (b) => `<div class="list rows">${b.items.map((g) => (g.by
  ? row({ id: g.by.id, t: g.t, sub: `${g.sub}. In use by ${g.by.t}`, m: 'In use', sev: 'ok' })
  : `<p class="free"><span class="lamp"></span><span class="t">${esc(g.t)}</span><span class="v">Free</span>${g.sub ? `<small>${esc(g.sub)}</small>` : ''}</p>`)).join('')}</div>`;
export const trace = (b) => `<ol class="chain">${b.items.map((h) => `<li class="${esc(h.kind)}${h.with ? ' with' : ''}"><button type="button" data-go="${esc(h.id)}" aria-current="${h.on}">${esc(h.t)}<small>${esc(h.sub)}</small></button></li>`).join('')}</ol>`;
