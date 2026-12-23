// themes/shared.js: what more than one theme needs to build its pieces.
import { esc } from '../core/util.js';

/** Blocks in groups, each starting at a heading. */
export function grouped(blocks) {
  const out = [];
  for (const b of blocks) { if (b.type === 'heading' || !out.length) out.push([]); out.at(-1).push(b); }
  return out;
}
export const paths = (n) => (n ? `${n} path${n === 1 ? '' : 's'}` : 'None here');

/* A group of layers folds; its count turns the whole group on or off. */
export const layers = (b) => b.groups.map((g, i) => `<div class="layg"><details data-keep="${esc(g.t)}"${i ? '' : ' open'}><summary>${esc(g.t)}</summary>${g.items.map((x) => `<label class="lay" style="--c:${x.c}" title="${esc(x.sub)}"><input type="checkbox" id="${x.id}"${x.on ? ' checked' : ''}><i></i><span>${esc(x.t)}</span><em>${x.n || 'None'}</em></label>`).join('')}</details><button type="button" data-group="${g.ks.join(',')}" aria-pressed="${!!g.on}" title="Turn every layer in ${esc(g.t.toLowerCase())} ${g.on ? 'off' : 'on'}">${g.items.filter((x) => x.on).length} of ${g.items.length} on</button></div>`).join('');

/* The elevations stand as they do in the world, Network on top. */
const PIC = [
  '<rect x="4" y="4.5" width="16" height="6" rx="1.8"/><rect x="4" y="13.5" width="16" height="6" rx="1.8"/><path d="M7.5 7.5h.1M7.5 16.5h.1"/>',
  '<rect x="4" y="4" width="6.4" height="6.4" rx="1.4"/><rect x="13.6" y="4" width="6.4" height="6.4" rx="1.4"/><rect x="4" y="13.6" width="6.4" height="6.4" rx="1.4"/><rect x="13.6" y="13.6" width="6.4" height="6.4" rx="1.4"/>',
  '<circle cx="5.5" cy="12" r="2.2"/><circle cx="17.5" cy="6" r="2.2"/><circle cx="17.5" cy="18" r="2.2"/><path d="m7.6 11 7.8-4M7.6 13l7.8 4"/>',
];
export const elevations = (b) => [...b.items].reverse().map((x) => `<button type="button" data-alt="${x.i}" aria-current="${x.on}" title="${esc(x.title)}"${x.off ? ' disabled' : ''}><svg viewBox="0 0 24 24" aria-hidden="true">${PIC[x.i]}</svg><span>${esc(x.t)}</span></button>`).join('');
