// The kick plate: the board at the foot of a cabinet, painted by whoever ordered it, while they wait.
// Strokes are { c: 0..4, p: [x, y, ...] } in thousandths of the board, as the server keeps them.
import { POTS, strokes } from './draw/cabinet.js';
import { lettering } from './draw/lettering.js';
import { html, put, raw } from './dom.js';

const NAMES = ['red', 'blue', 'green', 'orange', 'black'],
  W = 100,
  H = 21,
  MOST = 3800; // numbers in all; the server takes 4000
const tin = (fill) =>
  raw(
    `<svg viewBox="-20 -34 40 40" aria-hidden="true"><path d="M-15 -26V-2a15 5 0 0 0 30 0V-26Z" fill="#8FA3AD"/>` +
      `<path d="M-15 -20V-7a15 5 0 0 0 30 0V-20a15 5 0 0 1 -30 0Z" fill="${fill}"/><ellipse cy="-26" rx="15" ry="5" fill="#EDF1EE"/><ellipse
      cy="-25.5" rx="11.5" ry="3.4" fill="${fill}"/></svg>`,
  );

/** Set up in `el`. save(strokes) is called a moment after each stroke. */
export function kickplate(el, { plate, name, save }) {
  const art = structuredClone(plate ?? []);
  let pot = 0,
    live = null,
    soon = 0;
  put(
    el,
    html`<h2>Paint your kick plate</h2><p>It goes on the foot of the cabinet.</p>
    <svg class="plate-board" viewBox="0 0 ${W} ${H}" role="img" aria-label="The board. Draw on it with a finger or a mouse.">
      <rect width="${W}" height="${H}" fill="#F1D3A0"/><path d="M0 5q25 -3 50 0t50 0M0 11q25 3 50 0t50 0M0 17q25 -2 50 0t50 0" stroke="#DDB678"
      stroke-width=".5" fill="none"/>
      <path d="M2 2h.01M98 2h.01M2 19h.01M98 19h.01" stroke="#8E5B2C" stroke-width="1.8" stroke-linecap="round"/><g class="own"></g>
      <g class="strokes" fill="none" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"></g></svg>
    <div class="pots" role="radiogroup" aria-label="Paint">${POTS.map((c, i) => html`<button type="button" role="radio"
    aria-checked="${i === 0}" aria-label="${NAMES[i]}">${tin(c)}</button>`)}
      <button type="button" class="link wipe">Wipe it</button></div>`,
  );
  const board = el.querySelector('.plate-board'),
    layer = board.querySelector('.strokes'),
    pots = [...el.querySelectorAll('[role=radio]')];
  // With nothing painted, the maker's name goes on, so that's what an empty board shows.
  const draw = () => {
    layer.innerHTML = strokes(art, W, H);
    el.querySelector('.wipe').hidden = !art.length;
    board.querySelector('.own').innerHTML = art.length
      ? ''
      : `<g transform="translate(50 10.5)" opacity=".34">${lettering(name, 70, 13, { fill: '#26203A', hand: 'bounce' })}</g>`;
  };
  const keep = () => {
    clearTimeout(soon);
    soon = setTimeout(() => save(art), 500);
  };
  const size = () => art.reduce((n, s) => n + s.p.length, 0);
  const at = (e) => {
    const r = board.getBoundingClientRect(),
      clamp = (v) => Math.round(Math.min(1000, Math.max(0, v * 1000)));
    return [clamp((e.clientX - r.left) / r.width), clamp((e.clientY - r.top) / r.height)];
  };
  board.addEventListener('pointerdown', (e) => {
    if (live || size() > MOST || art.length >= 190) return;
    e.preventDefault();
    board.setPointerCapture(e.pointerId);
    live = { c: pot, p: at(e) };
    art.push(live);
    draw();
  });
  board.addEventListener('pointermove', (e) => {
    if (!live) return;
    const [x, y] = at(e),
      [a, b] = live.p.slice(-2);
    if (Math.hypot(x - a, ((y - b) * H) / W) < 9 || size() > MOST) return; // near enough to the last point
    live.p.push(x, y);
    layer.lastChild.outerHTML = strokes([live], W, H);
  });
  const lift = () => {
    if (live) {
      live = null;
      keep();
    }
  };
  board.addEventListener('pointerup', lift);
  board.addEventListener('pointercancel', lift);
  pots.forEach((b, i) => {
    b.onclick = () => {
      pot = i;
      pots.forEach((x, j) => x.setAttribute('aria-checked', i === j));
    };
  });
  el.querySelector('.wipe').onclick = () => {
    art.length = 0;
    draw();
    keep();
  };
  draw();
}
