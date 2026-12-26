// ui/tags.js: /tags, a code for each machine, one to a page, at the size the camera needs.
import { sampleStats } from '../data/sample.js';
import { ANGLE, codeOf, codeText, REACH, squareFor } from './codes.js';
import { h } from './dom.js';
import { why } from './say.js';
import { trust } from './trust.js';

const WIDE = 188;                         // mm: what Letter and A4 both leave between 11 mm margins
const REACHES = [REACH, 1.5, 1];          // metres to choose from: a small box has no room for the code that reads from 2
const squares = (reach) => Math.ceil(squareFor(reach) * 10) / 10;

export async function printPage(root, { sample }) {
  let names = null;
  document.documentElement.classList.add('paper');
  document.title = 'Goggles: the codes';
  const say = h('p', { role: 'status' }, 'Reading the machines’ names…'), sheets = h('main'), host = sample ? 'sample.goggles' : location.host;
  const show = () => sheets.replaceChildren(...(names || []).map((n) => sheet(n, host, Number(far.value))));
  const far = h('select', { id: 'far', onchange: show }, REACHES.map((v) => h('option', { value: v }, `${v} m`)));
  root.append(h('header.ask', null, h('h1', null, 'The codes'), say, h('div.acts', null, !sample && h('button.go', { onclick: () => print() }, 'Print'), h('a.plain', { href: sample ? '/?source=sample' : '/' }, 'Back to Goggles')),
    h('p.far', null, h('label', { for: 'far' }, 'Read them from up to '), far, ' away. Nearer makes them smaller, for a small box.'),
    h('details', null, h('summary', null, 'When a phone warns about this page'), trust())), sheets);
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
  show();
}

function sheet(name, host, want) {
  const text = codeText(name, host), { n, dark } = codeOf(text), mm = Math.min(squares(want), Math.floor((WIDE / (n + 8)) * 10) / 10), reach = Math.floor(((REACH * mm) / squareFor()) * 10) / 10, big = mm / squares(REACH);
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
    h('div.cut', null, svg, h('p.who', { style: `font-size:${((name.length > 24 ? 7 : 11) * big).toFixed(1)}mm;max-width:${(n * mm).toFixed(1)}mm` }, name)),
    h('div.about', null,
      h('p', null, `Cut along the dashes, ${Math.round((n + 8) * mm)} mm wide, and tape it flat on ${name}, this way up: on the front, a side or the top. Hang it once: with two of them, a neighbour’s lamp can land on the wrong machine.`),
      h('p', null, `The code is ${Math.round(n * mm)} mm wide, ${mm.toFixed(1)} mm a square. A phone reads it from an arm’s length to ${reach}\u00a0m, up to ${ANGLE}° from the side, in a lit room.`),
      h('p.rule', null, h('span'), 'This line is 100 mm. If yours isn’t, print again at 100%.')));
}
