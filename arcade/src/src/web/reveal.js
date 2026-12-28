// How a build ends: the sheet comes off, or it wouldn't stand up, or somebody stopped it.
import { biscuit, shaving } from './draw/biscuit.js';
import { builder } from './draw/builder.js';
import { dice, tidy } from './draw/colour.js';
import { icon } from './draw/icons.js';
import { specOf, specOfJob, stand } from './draw/mount.js';
import { codeOf } from './draw/cast.js';
import { html, listen, put, raw } from './dom.js';
import { onward } from './nav.js';
import { hand } from './screens/make.js';
import { api, me } from './api.js';
import { hear, mine, on, refresh, state } from './state.js';
import { chime } from './sound.js';
import { clock, jobTitle, lastProblem, plural, wrong } from './words.js';

const BACK = html`<a class="btn ply back" href="#/">${icon.back}Arcade</a>`;
const rays = raw(
  `<svg class="rays" viewBox="-500 -500 1000 1000" preserveAspectRatio="xMidYMid slice" aria-hidden="true"><path fill="#F8CA5E" d="${[
    ...Array(16),
  ]
    .map((_, i) => {
      const at = (t) => `${(Math.cos(t) * 1400).toFixed(0)} ${(Math.sin(t) * 1400).toFixed(0)}`,
        a = (i / 8) * Math.PI;
      return `M0 0L${at(a)}L${at(a + Math.PI / 16)}Z`;
    })
    .join('')}"/></svg>`,
);
const HEAP = raw(
  '<svg class="heap" viewBox="0 0 300 90" aria-hidden="true"><path d="M8 88C0 60 30 56 48 40C70 18 104 34 126 20C160 0 190 34 214 36C250 40 262 62' +
    ' 292 70C300 76 296 88 290 88Z" fill="#F3E6C8"/>' +
    '<path d="M50 84C60 60 80 52 96 38M130 84C126 60 140 40 138 24M200 86C200 66 216 54 214 40M250 86C244 74 250 66 256 60" stroke="#CDBB94"' +
    ' stroke-width="4" fill="none" stroke-linecap="round"/></svg>',
);

/** Shavings instead of confetti, in the game's own colours, and never over the words. */
const curls = (seed, pal) => {
  const r = dice(`${seed} curls`),
    cs = [pal.hero, pal.foe, pal.gold, pal.good, '#FFF6E3', '#8E5B2C'];
  return raw(
    `<div class="curls" aria-hidden="true">${[...Array(28)]
      .map((_, i) => {
        let x = r() * 96;
        const y = 26 + r() * 70;
        if (x < 42 && y < 80) x += 46;
        return `<svg viewBox="-6 -24 34 34"
          style="left:${x.toFixed(1)}%;top:${y.toFixed(1)}%;--d:${(r() * 1.1).toFixed(2)}s;--turn:${Math.floor(r() * 360)}deg;--k:${(0.6 +
            r() * 0.8).toFixed(2)}">${shaving(0, 0, 1, cs[i % 6])}</svg>`;
      })
      .join('')}</div>`,
  );
};

export async function ready(el, job, { slow, signal }) {
  const lay = async () => {
    const g = state.byId.get(job.game);
    if (!g) return false;
    const [spec, lines] = await Promise.all([
      specOf(g, state.byId),
      codeOf(g.run ?? g.id)
        .then((c) => c.trim().split('\n').length)
        .catch(() => 0),
    ]);
    if (signal.aborted) return true;
    const about = [
      `Built for ${job.maker}`,
      g.secs && `in ${clock(g.secs)}`,
      lines > 1 && `with ${plural(lines, 'line')}`,
      job.mends > 0 && `and ${plural(job.mends, 'patch', 'patches')}`,
    ]
      .filter(Boolean)
      .join(' ');
    put(
      el,
      html`${BACK}${rays}<header class="said"><h1>It works!</h1><p class="lead">${g.how}</p><p class="facts">${about}.</p></header>
      <div class="reveal"><div class="mount"></div></div><svg class="proud" viewBox="-130 -232 260 240"
      aria-hidden="true">${raw(biscuit('proud'))}</svg>
      ${HEAP}${slow && raw('<div class="whisk" aria-hidden="true"></div>')}${curls(spec.seed, tidy(g.colors))}
      <div class="next"><a class="btn big" href="#/play/${g.id}" ${raw('data-first')}>${icon.play}Play it${g.plays ? '' : ' first'}</a><a
      class="btn ply" href="#/game/${g.id}">Look at it</a></div>`,
    );
    el.classList.toggle('slow', slow);
    stand(el.querySelector('.mount'), spec, { patches: job.mends });
    if (slow) chime();
    return true;
  };
  if (await lay()) return;
  put(el, html`${BACK}<div class="empty"><h1>It works!</h1><p>Wheeling it out.</p></div>`);
  let laid = false;
  on(
    'shelf',
    async () => {
      if (!laid && el.dataset.end === 'ready') laid = await lay();
    },
    signal,
  );
  await refresh().catch(() => {});
  if (!laid && !signal.aborted && !state.byId.has(job.game))
    put(el.querySelector('.empty') ?? el, html`<h1>That game isn't here any more</h1>`);
}

/** The same order again, for whoever is asking now. */
const again = async (job, button) => {
  button.disabled = true;
  const broke = job.kind === 'mend' ? job.trouble[0]?.problems?.[0] : undefined;
  try {
    const j = await api.make({ request: job.request, maker: me.name || job.maker, parent: job.parent, broke });
    hear(j);
    onward(`#/build/${j.id}`);
  } catch (e) {
    button.disabled = false;
    button.textContent = e.status === 429 ? 'The line is full' : e.status === 404 ? 'It was taken down' : 'Try once more';
  }
};
const wire = (el, job, signal) => {
  const a = el.querySelector('.again'),
    w = el.querySelector('.words');
  if (a) listen(a, 'click', () => again(job, a), signal);
  if (w)
    listen(
      w,
      'click',
      () => {
        hand(job.request);
        location.hash = job.parent ? `#/change/${job.parent}` : '#/make';
      },
      signal,
    );
};
const choices = (job) => html`<div class="next"><button type="button" class="btn again" ${raw('data-first')}>${icon.again}Try again</button>
  ${job.kind !== 'mend' && html`<button type="button" class="btn ply words">${icon.brush}Change the words</button>`}</div>`;

const BROOM = raw(
  '<svg class="broom" viewBox="0 0 60 300" aria-hidden="true"><path d="M30 0V230" stroke="#B97F45" stroke-width="9" stroke-linecap="round"/><path' +
    ' d="M12 228H48L56 296H4Z" fill="#F3B93A"/><path d="M12 228H48V240H12Z" fill="#C2331F"/>' +
    '<path d="M18 250L14 296M30 250V296M42 250L46 296" stroke="#C98A12" stroke-width="3"/></svg>',
);
const BITS = raw(
  '<svg class="bits" viewBox="0 0 300 60" aria-hidden="true"><circle cx="40" cy="40" r="11" fill="#E76F51"/><circle cx="37" cy="37" r="3"' +
    ' fill="#fff" opacity=".7"/>' +
    '<path transform="translate(110 46) rotate(80)" d="M0 0l-7 -4l14 -4l-14 -4l14 -4l-14 -4l14 -4l-7 -4" fill="none" stroke="#26203A"' +
    ' stroke-width="3"/><path d="M180 48h26M180 44v8M236 40l22 10M234 45l5 -10" stroke="#6C808B" stroke-width="4" stroke-linecap="round"/></svg>',
);

// How it ended: the game kept breaking, or the model never got it written.
const ENDS = {
  model: [
    'It never got written',
    'The computer that writes the games let go of it.',
    'Try again in a while, or ask in other words: something in these may be what stops it.',
  ],
  room: [
    'No room for this one',
    'The model here is too small to hold what a game takes.',
    'A shorter order may fit. More room is set where the model runs: its context size.',
  ],
  game: [
    "This one won't stand up",
    'Biscuit mended it three times and it still falls over.',
    'A second go often works. So does asking for fewer things at once.',
  ],
};
export function failed(el, job, { signal, told }) {
  const p = lastProblem(job),
    [title, lead, next] = ENDS[p?.kind] ?? ENDS.game,
    spec = specOfJob(job, state.byId, told);
  put(
    el,
    html`${BACK}<header class="said"><h1>${title}</h1><p class="lead">${lead} Sorry, ${job.maker}.</p></header>
    <div class="scene"><div class="wreck"><div class="mount"></div>${BROOM}</div><svg class="sorry" viewBox="-120 -232 240 240"
    aria-hidden="true">${raw(biscuit('sorry'))}</svg>${BITS}</div>
    <section class="slip"><h2>What went wrong</h2><p>${wrong(p)}</p>${p && html`<p class="exact">${p.message}${p.line ? ` (line ${p.line})` :
    ''}</p>`}
      <h2>What you can do</h2><p>${next}</p>${choices(job)}</section>`,
  );
  if (spec) {
    const m = el.querySelector('.mount');
    stand(m, spec, { patches: 3, bench: true, picture: null });
    m.classList.add('still');
    builder(m).finish().patch(job.mends);
  }
  wire(el, job, signal);
}

export function stopped(el, job, { signal }) {
  put(
    el,
    html`${BACK}<header class="said"><h1>Stopped</h1><p class="lead">${jobTitle(job)} was put away before it was finished.</p></header>
    <div class="scene"><svg class="sorry" viewBox="-120 -232 240 240" aria-hidden="true">${raw(biscuit('stand'))}</svg></div>
    <section class="slip"><h2>The order was</h2><p>${job.request}</p>${mine(job) ? choices(job) : html`<div class="next"><a class="btn"
    href="#/">Back to the arcade</a></div>`}</section>`,
  );
  wire(el, job, signal);
}
