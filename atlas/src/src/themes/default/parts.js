// themes/default/parts.js: the interface's pieces, data in and HTML out. What each gets: themes/contract.js.
import { esc, wb } from '../../core/util.js';
import { paths } from '../shared.js';

const pressed = (on) => `aria-pressed="${!!on}"`;
const pct = (x) => (x * 100).toFixed(1) + '%';
const kbd = (k) => `<span class="kbd">${esc(k)}</span>`;
const kv = (rows) => (rows?.length ? `<dl class="kv">${rows.map(([k, v]) => `<dt>${wb(k)}</dt><dd>${esc(v)}</dd>`).join('')}</dl>` : '');
const command = (c) => `<div class="cmd"><code>${esc(c)}</code><button class="btn sm" type="button" data-act="copy">Copy</button></div>`;
const hits = (xs, n) => (xs.length > n ? ` and ${xs.length - n} more` : '');

/* ---------------- the frame's lists ---------------- */
export const themes = (b) => `<small>Theme</small>${b.items.map((x) => `<button type="button" data-settheme="${esc(x.id)}" ${pressed(x.on)}>${esc(x.t)}</button>`).join('')}`;
export const elevations = (b) => b.items.map((x) => `<button type="button" data-alt="${x.i}" aria-current="${x.on}" title="${esc(x.title)}"${x.off ? ' disabled' : ''}>${esc(x.t)}</button>`).join('');
export const crumbs = (b) => b.items.map((c) => `<li>${c.cur ? `<span class="cur" title="${esc(c.title)}">${esc(c.t)}${c.k ? `<small>${esc(c.k)}</small>` : ''}</span>`
  : `<button type="button" data-crumb="${c.i}" title="${esc(c.title)}">${esc(c.t)}</button>`}</li>`).join('');
export const kpis = (b) => b.items.map((k) => `<button type="button" class="kpi ${k.s}" data-kpi="${k.go}" title="${esc(k.title)}"><small>${esc(k.t)}</small><b class="num">${esc(k.v)}<em>${esc(k.u)}${k.w ? ' ' + esc(k.w) : ''}</em></b></button>`).join('');
export const results = (b) => b.items.map((c) => `<li role="option" data-result="${c.i}" aria-selected="${c.on}">${c.ent ? `<b class="g">${esc(c.t)}</b>` : esc(c.t)}<span>${esc(c.k)}</span></li>`).join('') || '<li>No matches</li>';
export const found = (b) => b.items.map((d) => `<button type="button" data-go="${esc(d.id)}"${d.own ? ' class="j"' : ''}><i></i>${esc(d.t)}</button>`).join('');
export const help = (h) => `<p class="made">${esc(h.intro)}</p>
  <div class="alts3">${h.elevations.map((a) => `<div><b>${esc(a.t)}</b><p>${esc(a.d)}</p></div>`).join('')}</div>
  <h3>Keys</h3><dl class="keys">${h.keys.map(([k, t]) => `<dt>${Array.isArray(k) ? k.map((x) => (x === '–' ? x : kbd(x))).join(' ').replace(' – ', '–') : esc(k)}</dt><dd>${esc(t)}</dd>`).join('')}</dl>
  <h3>Network lenses</h3><dl class="keys">${h.lenses.map((l) => `<dt>${kbd(l.n)}</dt><dd><b style="color:var(--text)">${esc(l.t)}</b>: ${esc(l.d)}</dd>`).join('')}</dl>
  <h3>Paths</h3>${legend({ items: h.paths })}
  <h3>What the shapes mean</h3><div class="key">${h.shapes}</div>`;

export const status = (x) => `<i></i><b>${x.n !== '' ? x.n + ' ' : ''}${esc(x.t)}</b><span>${esc(x.more)}</span>`;

/* ---------------- the right panel ---------------- */
export function card(c, html) {
  return `<div class="card-k"><span>${c.back ? '<button type="button" class="cb" data-act="back" title="Back (Alt+←)">‹ Back</button>' : ''}${esc(c.kind || '')}</span><button class="x" type="button" data-act="deselect" aria-label="Clear selection">×</button></div>
  <div class="ih"><h2>${wb(c.title)}</h2>${c.status ? `<span class="st ${c.status.s}">${esc(c.status.t)}</span>` : ''}</div>
  ${c.says ? `<p class="says">${esc(c.says)}</p>` : ''}
  ${c.incident ? html([{ type: 'incident', ...c.incident }]) : c.made ? `<p class="made">${esc(c.made)}</p>` : ''}
  ${c.offline ? html([{ type: 'offline', ...c.offline }]) : ''}
  ${c.actions?.length ? `<div class="acts">${c.actions.map((a) => `<button class="btn sm" type="button" data-act="${esc(a.act)}"${a.pressed != null ? ' ' + pressed(a.pressed) : ''}>${esc(a.t)}</button>`).join('')}</div>` : ''}
  ${c.tiles?.length ? `<div class="tiles">${c.tiles.map((t, i) => `<div class="tile"><small>${esc(t.k)}</small><b class="num">${esc(t.v)}<em>${esc(t.u)}</em></b>${t.spark ? `<canvas data-spark="${i}"></canvas>` : ''}</div>`).join('')}</div>` : ''}
  ${kv(c.rows)}
  ${(c.sections || []).map((s) => `<h3 class="sh">${esc(s.h)}${s.sub ? ` <span>${esc(s.sub)}</span>` : ''}</h3>${s.live ? `<div data-hold>${html(s.blocks)}</div>` : html(s.blocks)}`).join('')}
  ${c.more?.length ? `<details class="raw"><summary>Everything else that was read</summary>${kv(c.more)}</details>` : ''}
  ${c.cmd ? command(c.cmd) : ''}`;
}
/** What is wrong with the selection, what that takes down, and the command to run first. */
export const incident = (x) => `<div class="inc-card ${x.sev}"><b>${esc(x.title)}</b>${x.why ? `<p>${esc(x.why)}</p>` : ''}
  ${x.impact.length ? `<small>Takes down</small><div class="hits">${x.impact.slice(0, 6).map((q) => `<button type="button" data-go="${esc(q.id)}">${esc(q.t)}</button>`).join('')}${x.impact.length > 6 ? `<span>${hits(x.impact, 6).trim()}</span>` : ''}</div>` : ''}
  ${x.cmd ? `<small>Look here first</small>${command(x.cmd)}` : ''}</div>`;
/** What would stop without it: one line, and what it counts when opened. */
export const offline = (x) => { const head = `<span>${esc(x.t)}</span><b>${esc(x.line)}</b>`;
  return `<div class="outage">${x.groups.length ? `<button type="button" class="outage-h" data-act="offline" aria-expanded="${!!x.open}">${head}</button>` : `<p class="outage-h">${head}</p>`}
  ${x.open ? `${x.groups.map((g) => `<small>${esc(g.t)}</small><ul>${g.items.map((i) => `<li>${i.id ? `<button type="button" data-go="${esc(i.id)}">${esc(i.t)}</button>` : `<b>${esc(i.t)}</b>`}${i.sub ? ` <span>${esc(i.sub)}</span>` : ''}</li>`).join('')}</ul>`).join('')}<p class="outage-n">${esc(x.note)}</p>` : ''}</div>`; };
const hide = (t) => `<button class="x" type="button" data-act="unpin" aria-label="Hide" title="${t}">×</button>`;
export const findings = (f) => `<div class="card-k"><span>Needs attention</span>${hide('Hide (W)')}</div>${f.replay ? replay({ t: f.replay }) : ''}${
  f.incidents.length ? `<div class="incs">${f.incidents.map((x) => `<button type="button" class="incr ${x.sev}" data-go="${esc(x.id)}" title="${esc(x.where)}"><i></i><span><b>${esc(x.title)}</b>${x.why ? `<small>${esc(x.why)}</small>` : ''}${x.impact.length ? `<small class="hit">Takes down ${esc(x.impact.slice(0, 2).map((q) => q.t).join(', '))}${hits(x.impact, 2)}</small>` : ''}</span></button>`).join('')}</div>` : `<p class="clear"><i></i>${esc(f.clear)}</p>`}`;
export const details = (d, html) => `<div class="card-k stick"><span>${esc(d.t)}</span>${hide('Hide (Esc)')}</div>${d.replay ? replay({ t: d.replay }) : ''}${
  d.sections.map((s) => `<section class="dsec" data-sec="${esc(s.id)}">${html([{ type: 'heading', t: s.t, sub: s.n ?? '' }, ...s.blocks])}</section>`).join('')}`;

/* ---------------- the left panel ---------------- */
export const section = (s, html) => (s.key === 'lens' ? `<div class="lensp">${html(s.blocks)}</div>` : html(s.blocks));

/* ---------------- blocks ---------------- */
export const heading = (b) => `<h3>${esc(b.t)}${b.sub ? ` <span>${esc(b.sub)}</span>` : ''}</h3>`;
export const lead = (b) => `<p class="ld">${esc(b.t)}</p>`;
export const note = (b) => `<p class="note">${esc(b.t)}</p>`;
export const replay = (b) => `<p class="replay-note">${esc(b.t)}</p>`;
export const choice = (b) => `<div class="seg${b.items.length > 5 ? ' three' : ''}" role="group" aria-label="${esc(b.label)}">${b.items.map((x) => `<button type="button" data-${b.pick}="${esc(x.v)}" ${pressed(x.on)}${x.title ? ` title="${esc(x.title)}"` : ''}>${esc(x.t)}</button>`).join('')}</div>`;
export const ramp = (b) => `<div class="ramp"><div class="g" style="background:${b.css}"></div><div class="ax"><span>${esc(b.from)}</span><span>${esc(b.to)}</span></div></div>`;
const tag = (g) => `<span class="${g.k === 'gpu' ? 'gpu-tag' : 'role-tag'}${g.k === 'edge' ? ' edge' : ''}${g.busy ? ' busy' : ''}" title="${esc(g.title)}">${esc(g.t)}</span>`;
export const devices = (b) => `<div class="devlist">${b.items.map((d) => `<button type="button" class="dev" data-go="${esc(d.id)}" aria-current="${d.on}" title="${esc(d.title)}"><span class="dot ${d.s}"></span><b>${esc(d.t)}${d.tags.map(tag).join('')}</b><em class="num">${esc(d.v)}</em><span class="mb"><i style="width:${pct(d.x)};background:${d.color}"></i></span></button>`).join('')}</div>`;
export const uses = (b) => `<div class="uses">${b.items.map((x) => `<button type="button" class="use" data-go="${esc(x.id)}" title="${esc(x.title)}"><b>${x.sev ? `<span class="sev ${x.sev}"></span>` : ''}${esc(x.t)}</b><em class="num">${esc(x.v)}</em><span class="mb"><i style="width:${pct(x.x)};background:${x.color}"></i></span></button>`).join('') || (b.empty ? note({ t: b.empty }) : '')}</div>`;
export const legend = (b) => `<div class="legend${b.of === 'layers' ? ' layers' : ''}">${b.items.map(([c, t]) => `<span><i style="background:${c}"></i>${esc(t)}</span>`).join('')}</div>`;
export const lenses = (b) => `<nav class="lenses" aria-label="Lenses">${b.items.map((l) => `${l.gap ? '<span class="sep" aria-hidden="true"></span>' : ''}<button type="button" class="lens" data-lens="${l.id}" aria-current="${l.on}" title="${esc(l.d)}"><span>${esc(l.t)}</span>${l.badge ? `<span class="badge${l.badge.s === 'bad' ? '' : ' ' + l.badge.s}">${l.badge.n}</span>` : ''}<kbd class="kbd">${l.n}</kbd></button>`).join('')}</nav>`;
/* What a lens lists. It opens in the right panel, at that section. */
export const contents = (b) => `<nav class="conts" aria-label="Details">${b.items.map((x) => (x.n === 0 ? `<span><b>${esc(x.t)}</b><em>0</em></span>`
  : `<button type="button" data-details="${esc(x.id)}" aria-expanded="${!!x.on}"><b>${esc(x.t)}</b>${x.n ? `<em>${x.n}</em>` : ''}<svg viewBox="0 0 16 16" aria-hidden="true"><path d="m6 3.5 4.5 4.5L6 12.5"/></svg></button>`)).join('')}</nav>`;
export const risk = (b) => `<div class="riskbar" aria-label="${esc(b.t)}">${b.steps.map((t) => `<span>${esc(t)}</span>`).join('')}</div>`;
export const layers = (b) => b.groups.map((g) => `<button type="button" class="lgrp" data-group="${g.ks.join(',')}" ${pressed(g.on)} title="Turn every layer in ${esc(g.t.toLowerCase())} ${g.on ? 'off' : 'on'}">${esc(g.t)}<span>${g.on ? 'none' : 'all'}</span></button>${g.items.map(toggle).join('')}`).join('');
const toggle = (x) => `<label class="sw"${x.c ? ` style="--c:${x.c}"` : ''}><input type="checkbox" id="${x.id}"${x.on ? ' checked' : ''}><span class="knob"></span><span>${esc(x.t)}<small>${esc(x.sub)}${x.n != null ? `. ${paths(x.n)}` : ''}</small></span></label>`;
export { toggle as switch };
export const switches = (b) => `<div class="toggles">${b.items.map(toggle).join('')}</div>`;
const row = (x) => `<button class="row" type="button" data-go="${esc(x.id)}">${x.sev ? `<span class="sev ${x.sev}"></span>` : ''}<span class="t">${esc(x.t)}${x.sub ? `<small>${esc(x.sub)}</small>` : ''}</span>${x.m ? `<span class="m">${esc(x.m)}</span>` : ''}</button>`;
export const rows = (b) => b.items.map(row).join('');
export const more = (b) => `<details class="raw"><summary>${esc(b.t)}</summary>${rows(b)}</details>`;
export const alerts = (b) => b.items.map((x) => `<div class="li ${x.sev}">${esc(x.t)}</div>`).join('');
export const ports = (b) => `<table class="pt"><thead><tr><th>Port</th><th>To</th><th>Link</th><th class="r">Traffic</th></tr></thead><tbody>${b.items.map((p) => `<tr><td>${esc(p.port)}</td><td>${esc(p.to)}</td><td>${esc(p.link)}</td><td class="r"><span class="ub"><i style="width:${(p.x * 100).toFixed(0)}%;background:${p.color}"></i></span>${esc(p.load)}</td></tr>`).join('')}</tbody></table>`;
export const gpus = (b) => b.items.map((g) => (g.by
  ? row({ id: g.by.id, t: g.t, sub: `${g.sub} · claimed by ${g.by.t}`, m: 'IN USE', sev: 'ok' })
  : `<div class="li">${esc(g.t)}${g.sub ? ` <small>${esc(g.sub)}</small>` : ''} · <em>Free</em></div>`)).join('');
export const trace = (b) => `<ol class="trace-chain">${b.items.map((h) => `<li class="${h.with ? 'with' : ''}"><button type="button" class="hop ${esc(h.kind)}" data-go="${esc(h.id)}" aria-current="${h.on}"><b>${esc(h.t)}</b><small>${esc(h.sub)}</small></button></li>`).join('')}</ol>`;
