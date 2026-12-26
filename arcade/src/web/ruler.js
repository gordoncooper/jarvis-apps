// The ruler: how long the last games really took, and where a clockwork mouse, which only knows the
// time, has got to. It never heads for a finish, because nobody knows where that is.
import { plainSpec, toy } from './draw/mount.js';
import { state } from './state.js';
import { clock } from './words.js';
import { html, put, raw, say } from './dom.js';

const MOUSE = raw(
  '<svg class="mouse" viewBox="-34 -44 74 48" aria-hidden="true"><path d="M-22 -8C-34 -10 -36 -26 -26 -30" fill="none" stroke="#26203A"' +
    ' stroke-width="3" stroke-linecap="round"/>' +
    '<g class="key-turn" style="transform-origin:-4px -34px"><path d="M-4 -28V-34M-4 -34c-12 -10 -12 4 0 0c12 -10 12 4 0 0Z" fill="none"' +
    ' stroke="#26203A" stroke-width="3.5"/></g>' +
    '<path d="M-24 -4C-26 -26 4 -34 34 -8Q36 -4 32 -4Z" fill="#C2331F"/><circle cx="8" cy="-24" r="8" fill="#8E2113"/><circle cx="8" cy="-24"' +
    ' r="4.5" fill="#F0A08A"/>' +
    '<circle cx="21" cy="-15" r="2.6" fill="#26203A"/><circle cx="34" cy="-7" r="3" fill="#26203A"/><circle cx="-12" cy="-3" r="5"' +
    ' fill="#26203A"/><circle cx="16" cy="-3" r="5" fill="#26203A"/></svg>',
);

/** Returns move(seconds so far). */
export function ruler(el) {
  const past = state.games
    .filter((g) => g.secs)
    .sort((a, b) => b.made - a.made)
    .slice(0, 5)
    .sort((a, b) => a.secs - b.secs);
  let end = 0;
  const lay = (secs) => {
    end = Math.max(5, Math.ceil(Math.max(secs * 1.2, ...past.map((g) => g.secs * 1.15)) / 60));
    const step = Math.ceil(end / 10);
    let last = -Infinity;
    const x = (s) => (s / end / 60) * 100;
    put(
      el,
      html`<figcaption>${past.length ? `How long the last ${past.length === 1 ? 'one' : past.length} took` : 'No game has been finished here yet,' +
        ' so nobody knows how long it takes'}</figcaption>
      <div class="stick">${[...Array(Math.floor(end / step) + 1)].map((_, i) => html`<i
      style="left:${x(i * step * 60)}%"><span>${i * step}</span></i>`)}<em>minutes</em></div>
      <ol>${past.map((g) => {
        const crowd = x(g.secs) - last < 7;
        if (!crowd) last = x(g.secs);
        return html`<li style="left:${x(g.secs)}%"${crowd && raw(' class="crowd"')}>${raw(toy(plainSpec(g,
          state.byId)))}<span>${clock(g.secs)}</span><b class="sr">${g.title}</b></li>`;
      })}</ol>
      <div class="you">${MOUSE}<span></span></div>`,
    );
  };
  return (secs) => {
    if (secs > end * 60 * 0.97 || !end) lay(secs);
    const you = el.querySelector('.you');
    you.style.left = `${(secs / end / 60) * 100}%`;
    say(you.lastElementChild, `you, ${clock(secs)}`);
    you.classList.toggle('early', secs / end / 60 < 0.25);
    el.querySelectorAll('li').forEach((li) =>
      li.classList.toggle('hush', Math.abs(parseFloat(li.style.left) - (secs / end / 60) * 100) < 7),
    ); // two times never print over each other
  };
}
