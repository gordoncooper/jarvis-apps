// ui/tags.js: /tags, a code for each machine, one to a page, at the size the camera needs.
import { sampleStats } from '../data/sample.js';
import { ANGLE, codeOf, codeText, REACH, squareFor } from './codes.js';
import { h } from './dom.js';
import { why } from './say.js';

const WIDE = 188;                         // mm: what Letter and A4 both leave between 11 mm margins

export async function printPage(root, { sample }) {
  document.documentElement.classList.add('paper');
  document.title = 'Goggles: the codes';
  const say = h('p', { role: 'status' }, 'Reading the machines’ names…'), sheets = h('main');
  root.append(h('header.ask', null, h('h1', null, 'The codes'), say, h('div.acts', null, !sample && h('button.go', { onclick: () => print() }, 'Print'), h('a.plain', { href: sample ? '/?source=sample' : '/' }, 'Back to Goggles'))), sheets);
  let names = null;
  while (!names) {
    let error = 'none';
    try {
      const r = sample ? null : await fetch('/api/stats');
      if (r && !r.ok) error = String(r.status);
      else names = Object.keys((r ? await r.json() : sampleStats(0, 0)).nodes || {}).sort((a, b) => a.localeCompare(b, 'en', { numeric: true }));
    } catch { /* nobody answered, or not with what was asked for */ }
    if (names) break;
    say.textContent = why(error);
    await new Promise((ok) => setTimeout(ok, 5000));
  }
  say.textContent = `${names.length} ${names.length === 1 ? 'machine, one page' : 'machines, a page each'}, on Letter or A4. ${sample ? 'These machines are made up, so there is nothing to print.' : 'Print at 100%, not “fit to page”.'}`;
  sheets.append(...names.map((n) => sheet(n, sample ? 'sample.goggles' : location.host)));
}

function sheet(name, host) {
  const text = codeText(name, host), { n, dark } = codeOf(text), full = Math.ceil(squareFor() * 10) / 10, mm = Math.min(full, Math.floor((WIDE / (n + 8)) * 10) / 10), reach = Math.floor(((REACH * mm) / squareFor()) * 10) / 10;
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg'), path = document.createElementNS(svg.namespaceURI, 'path');
  let d = '';
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (dark[y * n + x]) { let w = 1; while (x + w < n && dark[y * n + x + w]) w++; d += `M${x + 4} ${y + 4}h${w}v1h-${w}z`; x += w; }
  svg.setAttribute('viewBox', `0 0 ${n + 8} ${n + 8}`);
  svg.style.width = svg.style.height = `${((n + 8) * mm).toFixed(1)}mm`;
  svg.setAttribute('shape-rendering', 'crispEdges');
  svg.setAttribute('role', 'img');
  svg.setAttribute('aria-label', `Code for ${name}: ${text}`);
  path.setAttribute('d', d);
  svg.append(path);
  return h('section.tag', null,
    h('div.cut', null, svg, h('p.who', { style: name.length > 24 ? 'font-size: 7mm' : null }, name)),
    h('div.about', null,
      h('p', null, `Cut along the dashes and tape it flat on ${name}, this way up: on the front, a side or the top.`),
      h('p', null, `The code is ${Math.round(n * mm)} mm wide, ${mm.toFixed(1)} mm a square. A phone reads it from an arm’s length to ${reach} m, up to ${ANGLE}° from the side, in a lit room.`),
      h('p.rule', null, h('span'), 'This line is 100 mm. If yours isn’t, print again at 100%.')));
}
