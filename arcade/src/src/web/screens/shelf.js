// #/ : the showroom. A row of cabinets to stroll along, the workshop door at its near end.
import { WINDOW } from '../bench.js';
import { biscuit } from '../draw/biscuit.js';
import { builder } from '../draw/builder.js';
import { icon } from '../draw/icons.js';
import { plainSpec, spanOf, specOf, specOfJob, stand, toy } from '../draw/mount.js';
import { big, html, listen, low, put, raw } from '../dom.js';
import { near } from '../near.js';
import { fresh } from '../played.js';
import { api } from '../api.js';
import { allLive, isQuiet, mine, now, on, state } from '../state.js';
import { clock, CONTROLS, doing, jobTitle, maker, number } from '../words.js';

let last = null; // where you were standing, for when you come back

const by = (g) => {
  const from = g.parent && state.byId.get(g.parent);
  return html`${fresh(g) && html`<b>New.</b> `}By ${maker(g)}${from ? `, from ${from.title}` : `. ${CONTROLS[g.controls] ?? ''}`}`;
};
const bay = (g) =>
  html`<li class="bay" data-id="${g.id}" data-view="${g.view}" style="--span:${spanOf(g, state.byId) + (fresh(g) ? 22 : 0)}">
    <a
      class="stand"
      href="#/game/${g.id}"
      ${raw('data-first')}
      aria-label="${g.title}. ${
        g.top
          ? `Top score ${number(g.top.score)}, by
  ${g.top.name}`
          : 'No scores yet'
      }"
    ></a>
    <div class="notes">
      <h2>${g.title}</h2>
      <p class="how">${g.how}</p>
      <p class="by">${by(g)}</p>
      <div class="acts">
        <a class="btn" href="#/play/${g.id}">${icon.play}Play</a><a class="btn ply" href="#/change/${g.id}">${icon.brush}Change it</a>
        ${g.house ? "" : `<button class="btn ply" data-take="${g.id}" title="Take this game down"><span class="ico">${icon.back}</span>Take</button>`}
      </div>
    </div>
  </li>`;

/** What the workshop is busy with, seen through its open door. */
function works(el) {
  const all = allLive(),
    job = all.find(mine) ?? all[0],
    notes = el.querySelector('.notes'),
    door = el.querySelector('.opening');
  const quiet = job && isQuiet(job),
    key = job ? [job.id, job.state, !!job.plan, job.note, quiet, all.length].join() : `free ${state.model.here}`;
  const time = () => job && clock((now() - (job.began ?? job.made)) / 1000);
  if (el.dataset.key === key) {
    const t = notes.querySelector('time');
    if (t) t.textContent = time();
    return;
  }
  el.dataset.key = key;
  const spec = job && specOfJob(job, state.byId),
    away = job?.note === 'away' || (!job && !state.model.here);
  const pose = !job
    ? away
      ? 'sip'
      : 'wave'
    : ({ queued: 'hammer', thinking: 'draw', writing: 'paint', trying: 'play', mending: 'mend' }[job.state] ?? 'stand');
  put(
    door,
    html`<div class="pane">${raw(WINDOW)}</div>
      <div class="mount"></div>
      <svg class="helper" viewBox="-110 -226 230 232" aria-hidden="true">${raw(biscuit(quiet ? 'sip' : pose))}</svg>`,
  );
  if (spec && job.state !== 'queued') {
    const m = door.querySelector('.mount');
    stand(m, spec, { bench: true, picture: null });
    const b = builder(m);
    if (job.state === 'thinking') b.assemble(['board']).letter();
    else if (job.state === 'writing') b.assemble().paint(['kick', 'belly', 'side']).figure(1);
    else b.finish();
  }
  const more = all.length > 1 ? ` ${all.length - 1} more in line.` : '';
  put(
    notes,
    job
      ? html`<h2>${jobTitle(job)}</h2>
          <p class="how">${doing(job, quiet)}${job.note === 'away' ? '. This one is' : ''} for ${job.maker}.${more}</p>
          <p class="by"><time>${time()}</time> so far</p>
          <div class="acts"><a class="btn ply" href="#/build/${job.id}">Watch</a></div>`
      : html`<h2>The bench is free</h2>
          <p class="how">
            ${
              away
                ? 'Biscuit is out just now. Order anyway, and he starts when he is back.'
                : 'Say what you want to play, and Biscuit builds it.'
            }
          </p>
          <div class="acts"><a class="btn" href="#/make">Make a game</a></div>`,
  );
}

export const shelf = {
  look: 'shelf',
  wall: '#F3B93A',
  enter(el, { signal }) {
    put(
      el,
      html`<div class="mural" aria-hidden="true"></div>
        <div class="stroll" tabindex="-1"><ol class="row"></ol></div>
        <header class="head">
          <h1 class="brand">Arcade</h1>
          <nav class="rail" aria-label="Go to a game"><ol></ol></nav>
          <a class="btn ply all" href="#/room"></a>
        </header>
        <div class="counter"><a class="btn order" href="#/make">${icon.hand}Make a game</a></div>`,
    );
    const $ = (q) => el.querySelector(q),
      stroll = $('.stroll'),
      row = $('.row'),
      rail = $('.rail ol'),
      mural = $('.mural');
    let bays = [],
      toys = [],
      at = -1;

    const cabinets = near(stroll, {
      margin: '0px 70%',
      empty: (b) => {
        if (b.dataset.id) b.querySelector('.stand').textContent = '';
      },
      async fill(b) {
        const g = state.byId.get(b.dataset.id);
        if (!g) return;
        const spec = await specOf(g, state.byId),
          parent = g.parent && state.byId.get(g.parent);
        if (signal.aborted || !cabinets.has(b)) return;
        stand(b.querySelector('.stand'), spec, { wet: fresh(g), parent: parent && plainSpec(parent, state.byId) });
      },
    });
    const models = near($('.rail'), {
      margin: '0px 100%',
      fill(li) {
        const g = state.byId.get(li.dataset.id);
        if (g) put(li.firstElementChild, raw(toy(plainSpec(g, state.byId))));
      },
      empty(li) {
        li.firstElementChild.textContent = '';
      },
    });
    signal.addEventListener('abort', () => {
      cabinets.stop();
      models.stop();
      last = bays[at]?.dataset.id ?? 'works';
    });

    /* ---------- where you're standing ---------- */
    const mark = (i) => {
      if (i === at || !bays[i]) return;
      at = i;
      bays.forEach((b, j) => b.classList.toggle('here', j === i));
      toys.forEach((t, j) => {
        if (j === i - 1) t.firstElementChild.setAttribute('aria-current', 'true');
        else t.firstElementChild.removeAttribute('aria-current');
      });
      const t = toys[i - 1];
      if (t) rail.scrollTo({ left: t.offsetLeft - rail.clientWidth / 2 + t.offsetWidth / 2, behavior: 'smooth' });
    };
    const go = (i, smooth) => {
      const b = bays[i];
      if (!b) return;
      stroll.scrollTo({ left: b.offsetLeft + b.offsetWidth / 2 - stroll.clientWidth / 2, behavior: smooth ? 'smooth' : 'instant' });
      mark(i);
    };
    const nearest = () => {
      const c = stroll.scrollLeft + stroll.clientWidth / 2;
      let k = 0,
        d = Infinity;
      bays.forEach((b, i) => {
        const q = Math.abs(b.offsetLeft + b.offsetWidth / 2 - c);
        if (q < d) {
          d = q;
          k = i;
        }
      });
      return k;
    };
    let frame = 0;
    listen(
      stroll,
      'scroll',
      () => {
        frame ||= requestAnimationFrame(() => {
          frame = 0;
          mural.style.transform = `translateX(${-(stroll.scrollLeft * 0.55) % mural.dataset.tile}px)`;
          if (!big.matches) mark(nearest());
        });
      },
      signal,
      { passive: true },
    );
    const sized = () => {
      mural.dataset.tile = parseFloat(getComputedStyle(mural).backgroundSize) || 600;
    };
    listen(window, 'resize', sized, signal);
    sized();
    // A parked pointer must not steal the place when the row slides under it.
    listen(
      row,
      'pointermove',
      (e) => {
        if (big.matches && (e.movementX || e.movementY)) mark(bays.indexOf(e.target.closest('.bay')));
      },
      signal,
    );
    listen(row, 'focusin', (e) => mark(bays.indexOf(e.target.closest('.bay'))), signal);
    listen(
      stroll,
      'wheel',
      (e) => {
        if (Math.abs(e.deltaY) > Math.abs(e.deltaX)) stroll.scrollLeft += e.deltaY;
      },
      signal,
      { passive: true },
    );

    /* ---------- the row itself ---------- */
    const lay = () => {
      const stay = bays[at]?.dataset.id ?? last,
        worksNow = bays[0];
      put(
        row,
        html`<li class="bay works">
            <div class="opening"></div>
            <div class="notes"></div>
          </li>
          ${state.games.map(bay)}`,
      );
      row.addEventListener('click', (e) => {
        const b = e.target.closest('[data-take]');
        if (!b) return;
        const id = b.dataset.take;
        if (!confirm('Take this game down? It will disappear from the shelf and all its scores go with it.')) return;
        api.take(id).then(() => {}).catch(() => {});
      });
      put(
        rail,
        html`${state.games.map(
          (g) => html`<li data-id="${g.id}"><button type="button" tabindex="-1" aria-label="Go to ${g.title}"></button></li>`,
        )}`,
      );
      if (worksNow) row.firstElementChild.dataset.key = '';
      bays = [...row.children];
      toys = [...rail.children];
      at = -1;
      works(bays[0]);
      toys.forEach((t, i) => {
        t.firstElementChild.onclick = () => go(i + 1, true);
      });
      cabinets.watch(bays.slice(1));
      models.watch(toys);
      $('.all').hidden = state.games.length < 5;
      put($('.all'), html`${icon.room}<span>All ${state.games.length}</span>`);
      const want = bays.findIndex((b) => b.dataset.id === stay);
      if (want > 0) go(want);
      else if (big.matches || low.matches) {
        stroll.scrollLeft = 0;
        mark(bays[1] ? 1 : 0);
      } else go(bays[1] ? 1 : 0);
    };
    if (state.loaded) lay();
    on(
      'shelf',
      ({ changed }) => {
        if (!changed || !bays.length) return lay();
        for (const b of bays) if (changed.includes(b.dataset.id)) cabinets.again(b);
        if (bays[0]) works(bays[0]);
      },
      signal,
    );
    on(
      'job',
      () => {
        if (bays[0]) works(bays[0]);
      },
      signal,
    );
    const tick = setInterval(() => {
      if (bays[0]) works(bays[0]);
    }, 1000);
    signal.addEventListener('abort', () => clearInterval(tick));
  },
};
/** Stand in front of this game next time. */
export const standAt = (id) => {
  last = id;
};
