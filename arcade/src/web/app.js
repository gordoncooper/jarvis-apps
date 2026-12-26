// The front door. The address says which room you're in (#/, #/room, #/make, #/build/<id>, #/game/<id>,
// #/play/<id>), so the back button and a shared link both work.
import { isSample } from './kept.js';
import * as nav from './nav.js';
import { begin, on } from './state.js';
import { flush } from './scores.js';
import { hangTag } from './tag.js';
import { calm, make, html, say } from './dom.js';
import { shelf } from './screens/shelf.js';
import { room } from './screens/room.js';
import { order } from './screens/make.js';
import { build } from './screens/build.js';
import { game } from './screens/game.js';
import { play } from './screens/play.js';

// In the order they stand along the building: the next room slides in from its own side.
const ROOMS = { make: order, change: order, build, '': shelf, room, game, play };
const names = Object.keys(ROOMS),
  building = document.getElementById('building'),
  theme = document.querySelector('meta[name=theme-color]');
let here = null;

function route() {
  const [, name = '', ...rest] = location.hash.split('/'),
    key = Object.hasOwn(ROOMS, name) ? name : '',
    screen = ROOMS[key];
  const arg = rest.join('/'), // ids are plain letters and dashes
    old = here,
    ended = new AbortController();
  const el = document.createElement('section');
  el.className = `room ${screen.look}`;
  el.dataset.room = key || 'shelf';
  here = { key, el, ended };
  document.title = screen.title ? `${screen.title} · Arcade` : 'Arcade';
  theme.content = screen.wall;
  document.body.dataset.room = key || 'shelf';
  building.append(el);
  screen.enter(el, { arg, signal: ended.signal, from: old?.key ?? null });
  if (!old) return;
  old.ended.abort();
  old.el.classList.add('leaving');
  old.el.inert = true;
  const slide = !calm.matches && key !== 'play' && old.key !== 'play' && old.key !== key;
  if (slide) {
    el.classList.add('entering');
    if (names.indexOf(key) < names.indexOf(old.key)) el.classList.add('from-left');
  }
  setTimeout(
    () => {
      old.el.remove();
      el.classList.remove('entering', 'from-left');
    },
    slide ? 430 : 0,
  );
  if (!el.contains(document.activeElement)) {
    const h = el.querySelector('h1');
    if (h) {
      h.tabIndex = -1;
      h.focus({ preventScroll: true });
    }
  }
}

addEventListener('hashchange', () => {
  nav.arrived();
  route();
});

/* ---------- when the arcade itself can't be reached ---------- */
let trouble = 0;
on('line', ({ lost }) => {
  const el = document.getElementById('notice');
  clearTimeout(trouble);
  if (!lost) {
    flush();
    return el.classList.remove('up');
  }
  trouble = setTimeout(() => {
    say(el, "Can't reach the arcade. Trying again.");
    el.classList.add('up');
  }, 2500); // a blip isn't news
});

if (isSample) document.body.append(make(html`<p class="sample">Sample</p>`));
await Promise.all(['Chicle', 'Shrikhand', 'Jost'].map((f) => document.fonts.load(`40px ${f}`))).catch(() => {}); // signs are measured before
// they're painted
begin().catch(() => {});
flush();
hangTag();
nav.start();
nav.begin();
route();
