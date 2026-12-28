// #/room : everything at once. Small cabinets in tiers, for when you know what you're after.
import { icon } from '../draw/icons.js';
import { spanOf, specOf, stand } from '../draw/mount.js';
import { big, html, listen, put, raw } from '../dom.js';
import { near } from '../near.js';
import { fresh } from '../played.js';
import { on, state } from '../state.js';

let height = 0,
  who = ''; // where you had scrolled to, and whose games you were looking at
const MANY = 12; // below this, everybody's games fit on a screen or two and nobody needs a filter

const cell = (g) => html`<li class="cell${fresh(g) ? ' new' : ''}" data-id="${g.id}" style="--span:${spanOf(g, state.byId)}">
  <a href="#/game/${g.id}" ${raw('data-first')}><span class="spot"><span></span></span><span class="name">${g.title}</span></a></li>`;

export const room = {
  title: 'All the games',
  look: 'whole',
  wall: '#F3B93A',
  enter(el, { signal, from }) {
    if (from === '' || from === null) height = 0;
    put(el, html`<a class="btn ply back" href="#/">${icon.back}Arcade</a><div class="tiers"></div>`);
    const tiers = el.querySelector('.tiers');
    const cabinets = near(tiers, {
      margin: '40% 0px',
      empty: (li) => {
        li.querySelector('.spot').replaceChildren(document.createElement('span'));
      },
      async fill(li) {
        const g = state.byId.get(li.dataset.id);
        if (!g) return;
        const spec = await specOf(g, state.byId);
        if (signal.aborted || !cabinets.has(li)) return;
        const d = document.createElement('div');
        li.querySelector('.spot').replaceChildren(d);
        stand(d, spec, { level: 'small', picture: 'still' });
      },
    });
    signal.addEventListener('abort', () => {
      cabinets.stop();
      height = tiers.scrollTop;
    });
    const lay = () => {
      const all = state.games,
        makers = [...new Set(all.filter((g) => !g.house).map((g) => g.maker))];
      if (!makers.includes(who)) who = '';
      const ours = all.filter((g) => !g.house && (!who || g.maker === who)),
        house = who ? [] : all.filter((g) => g.house);
      const plate = (name, word) =>
        html`<label><input type="radio" name="who" value="${name}"${name === who && raw(' checked')}><span>${word}</span></label>`;
      put(
        tiers,
        html`<h1>All ${all.length} games</h1>
        ${all.length > MANY && makers.length > 1 && html`<fieldset class="plates"><legend class="sr">Whose games</legend>${plate('',
          'Everyone')}${makers.map((m) => plate(m, m))}</fieldset>`}
        ${ours.length > 0 && html`${house.length > 0 && html`<h2>Made here</h2>`}<ol class="tier">${ours.map(cell)}</ol>`}
        ${house.length > 0 && html`<h2>From the house</h2><ol class="tier">${house.map(cell)}</ol>`}`,
      );
      fit();
      cabinets.watch(tiers.querySelectorAll('.cell'));
    };
    /** On a desk the cabinets are as big as the room allows, all to one scale. With too many for that they keep the size they have
     *  in the stylesheet, and the room scrolls. */
    const fit = () => {
      const set = (tall) => {
        el.toggleAttribute('data-roomy', !!tall);
        el.style.setProperty('--tall', tall ? `${tall}rem` : '');
      };
      set(0);
      if (!big.matches) return;
      const least = parseFloat(getComputedStyle(el).getPropertyValue('--tall'));
      let lo = least,
        hi = 44;
      for (let i = 0; i < 8; i++) {
        const tall = (lo + hi) / 2;
        set(tall);
        if (tiers.scrollHeight > tiers.clientHeight) hi = tall;
        else lo = tall;
      }
      set(lo > least && lo);
    };
    listen(window, 'resize', fit, signal);
    listen(
      tiers,
      'change',
      (e) => {
        who = e.target.value;
        lay();
        tiers.querySelector('input:checked')?.focus();
        tiers.scrollTop = 0;
      },
      signal,
    );
    if (state.loaded) {
      lay();
      tiers.scrollTop = height;
    }
    on(
      'shelf',
      ({ changed }) => {
        if (!changed) lay();
      },
      signal,
    );
  },
};
