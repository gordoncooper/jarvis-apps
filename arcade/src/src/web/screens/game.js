// #/game/<id> : one cabinet, its scores on the door frame beside it, where it came from and what came of it.
import { api } from '../api.js';
import { icon } from '../draw/icons.js';
import { plainSpec, specOf, stand, toy } from '../draw/mount.js';
import { html, put, raw, say } from '../dom.js';
import { jamb } from '../door.js';
import { fresh } from '../played.js';
import { on, state } from '../state.js';
import { standAt } from './shelf.js';
import { CONTROLS, maker } from '../words.js';

const kin = (g) => html`<li><a href="#/game/${g.id}">${raw(toy(plainSpec(g, state.byId)))}<span>${g.title}</span></a></li>`;

export const game = {
  title: 'A game',
  look: 'door',
  wall: '#7DB391',
  enter(el, { arg: id, signal }) {
    standAt(id);
    let marks = null,
      shown = '';
    const lay = (g) => {
      put(
        el,
        html`<a class="btn ply back" href="#/">${icon.back}Arcade</a>
        <div class="through"><span class="wall-name" aria-hidden="true">Arcade</span><a
        href="#/play/${g.id}" aria-label="Play ${g.title}" tabindex="-1"><div class="mount"></div></a></div><div class="jamb"></div>
        <header class="tally"><h1>${g.title}</h1><p class="how">${g.how}</p><p class="by">By ${maker(g)}. ${CONTROLS[g.controls] ?? ''}.</p></header>
        <nav class="family" aria-label="Family"></nav>
        <nav class="then" aria-label="What next"><a class="btn big" href="#/play/${g.id}" ${raw('data-first')}>${icon.play}Play</a><a class="btn
        ply" href="#/change/${g.id}">${icon.brush}Change it</a></nav>`,
      );
      marks = jamb(el.querySelector('.jamb'), signal);
      document.title = `${g.title} · Arcade`;
      shown = g.id;
      cabinet(g);
    };
    const cabinet = (g) => {
      const parent = g.parent && state.byId.get(g.parent);
      specOf(g, state.byId).then((spec) => {
        if (!signal.aborted) stand(el.querySelector('.mount'), spec, { wet: fresh(g), parent: parent && plainSpec(parent, state.byId) });
      });
    };
    const gone = (words) =>
      put(
        el,
        html`<a class="btn ply back" href="#/">${icon.back}Arcade</a><div class="empty"><h1>${words}</h1>${words !== 'One moment' && html`<a
          class="btn" href="#/room">See them all</a>`}</div>`,
      );
    const known = state.byId.get(id);
    if (known) {
      lay(known);
      marks(known.top ? [known.top] : []);
    } else gone('One moment');
    const load = () =>
      api
        .game(id)
        .then((g) => {
          if (signal.aborted) return;
          const top = g.board[0] ?? null,
            was = state.byId.get(id)?.top;
          if (shown !== id) lay({ ...g, top });
          else if (top && (was?.score !== top.score || was?.name !== top.name)) cabinet({ ...g, top });
          marks(g.board);
          const kids = g.made_from_it.slice(0, 6),
            family = el.querySelector('.family');
          put(
            family,
            html`${g.from && html`<section><h2>Made from</h2><ul>${kin(g.from)}</ul></section>`}${kids.length > 0 && html`<section><h2>Made from
              it</h2><ul>${kids.map(kin)}</ul></section>`}`,
          );
        })
        .catch((e) => {
          if (signal.aborted) return;
          if (e.status === 404) gone("That game isn't here any more");
          else if (!shown) {
            say(el.querySelector('h1'), "Can't reach the arcade");
            setTimeout(() => !signal.aborted && load(), 3000);
          }
        });
    load();
    on(
      'shelf',
      ({ changed }) => {
        if (!changed || changed.includes(id)) load();
      },
      signal,
    );
  },
};
