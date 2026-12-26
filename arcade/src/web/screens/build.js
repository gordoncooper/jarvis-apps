// #/build/<id> : one build from its place in line to the reveal, on one screen. Everything shown is
// something the server said; when it says nothing, the screen says that, and shows only the time.
import { api } from '../api.js';
import { bench } from '../bench.js';
import { byImportance, paintable, readCode } from '../draw/cast.js';
import { dice, PLY, tidy } from '../draw/colour.js';
import { icon } from '../draw/icons.js';
import { specOfJob } from '../draw/mount.js';
import { figure, has } from '../draw/sprites.js';
import { big, html, listen, make, put, raw, say } from '../dom.js';
import { backdrops, near } from '/sprites.js';
import { kickplate } from '../kickplate.js';
import { failed, ready, stopped } from '../reveal.js';
import { ruler } from '../ruler.js';
import { thud } from '../sound.js';
import { hear, isQuiet, live, look, mine, now, on, state } from '../state.js';
import { clock, lastProblem, plural, usual, wrong } from '../words.js';

const FACE = raw(
  `<svg viewBox="-50 -50 100 100" aria-hidden="true"><circle r="48" fill="var(--ink)"/><circle r="41" fill="var(--paper)"/>${[...Array(12)]
    .map((_, i) => `<path d="M0 -37V-31" transform="rotate(${i * 30})" stroke="var(--ink)" stroke-width="3"/>`)
    .join('')}<path class="hand-m" d="M0 4V-20" stroke="var(--ink)" stroke-width="6" stroke-linecap="round"/>` +
    '<path class="hand-s" d="M0 8V-30" stroke="var(--red)" stroke-width="3" stroke-linecap="round"/><circle r="4" fill="var(--red)"/></svg>',
);
const TIN = raw(
  '<svg viewBox="-20 -34 40 40" aria-hidden="true"><path d="M-15 -26V-2a15 5 0 0 0 30 0V-26Z" fill="#8FA3AD"/><path class="dip" d="M-15 -20V-7a15' +
    ' 5 0 0 0 30 0V-20a15 5 0 0 1 -30 0Z"/>' +
    '<ellipse cy="-26" rx="15" ry="5" fill="#EDF1EE"/><ellipse class="dip" cy="-25.5" rx="11.5" ry="3.4"/></svg>',
);
const HORN = raw(
  '<svg viewBox="0 0 60 60" aria-hidden="true"><path d="M6 23h11l18-13v40L17 37H6Z" fill="#C2331F"/><path d="M6 23h6v14H6Z" fill="#8E2113"/><path' +
    ' d="M43 21q7 9 0 18M50 14q12 16 0 32" fill="none" stroke="#C2331F" stroke-width="4.5" stroke-linecap="round"/></svg>',
);

/** A plywood cut-out nobody has painted yet. */
const WOOD = [PLY.face, '#D9A96A'];
const BARE = { ink: PLY.edge };
'sky deep ground hero foe gold good paper'.split(' ').forEach((k, i) => (BARE[k] = WOOD[i % 2]));

/** The lines of code in what the model wrote: no fences, no chat, and in a mend the old lines marked. */
function codeLines(text) {
  const at = text.lastIndexOf('```js'),
    body = at >= 0 ? text.slice(at + 5).replace(/^\n/, '') : text;
  let side = '';
  const out = [];
  for (const l of body.split('\n')) {
    if (/^```/.test(l)) continue;
    if (/^<{5,}/.test(l)) {
      side = 'old';
      continue;
    }
    if (/^={5,}\s*$/.test(l)) {
      side = 'new';
      continue;
    }
    if (/^>{5,}/.test(l)) {
      side = '';
      continue;
    }
    if (/^[<>=`]{1,6}$/.test(l)) continue;
    out.push([side, l]);
  }
  return out;
}

const markup = (job, own) =>
  html`<a class="btn ply back" href="#/">${icon.back}Arcade</a>
    <div class="top">
      <header class="status">
        <h1 aria-live="polite"></h1>
        <p></p>
      </header>
      <div class="clock" role="timer" aria-label="Time so far">${FACE}<b></b><span></span></div>
      ${
        own &&
        html`<button
          type="button"
          class="link
    stop"
        >
          Stop it
        </button>`
      }
    </div>
    <div class="floor"></div>
    <ol class="paints" aria-hidden="true">
      ${[...Array(9)].map(() => html`<li>${TIN}</li>`)}
    </ol>
    <blockquote class="ticket">
      <p>${job.request}</p>
      <footer>for ${job.maker}</footer>
    </blockquote>
    <div class="invite">
      <p>It carries on without you, and a sign tells you when it's done.</p>
      <a class="btn ply" href="#/">Go and play</a>
    </div>
    <div class="wall">
      <section class="people">
        <h2>Who's in it</h2>
        <ul></ul>
      </section>
      <section class="noises">
        <h2>Noises</h2>
        <ul></ul>
      </section>
      <section class="scenery">
        <h2>Backdrop</h2>
        <div class="roll"></div>
      </section>
    </div>
    <div class="plank">
      <pre aria-hidden="true"></pre>
      <div class="tape">
        <div class="blade" aria-hidden="true">${[...Array(41)].map((_, i) => html`<i>${i * 10 || ''}</i>`)}</div>
        <b></b>
      </div>
    </div>
    ${own && html`<section class="kickplate" aria-label="Paint the kick plate"></section>`}
    <figure class="ruler"></figure>`;

/* ---------- what to say ---------- */
function words(job, { quiet, lines, falling }) {
  const p = lastProblem(job);
  const reading = job.reading !== null && job.reading !== undefined && `Reading the house rules first: ${Math.round(job.reading * 100)}%.`;
  if (falling) return ['It fell over', wrong(p)];
  if (job.note === 'away')
    return [
      'Biscuit is out',
      'The computer that writes the games is not answering. Your place is kept, and he starts by himself when it is back.',
    ];
  if (job.note === 'dropped')
    return ['He was cut off', 'The computer that writes the games hung up on him. Your place is kept, and he tries again in a moment.'];
  const hush = quiet && 'Biscuit has gone quiet. He does that when he thinks hard.';
  switch (job.state) {
    case 'queued':
      return job.place > 1
        ? [`Number ${job.place} in line`, job.place === 2 ? 'Biscuit is busy with the one in front.' : `${job.place - 1} games go first.`]
        : ['Your turn', 'Clearing the bench.'];
    case 'thinking':
      return ['Drawing it up', reading || hush || 'Choosing a name, some paint and the controls.'];
    case 'writing':
      return ['Writing the game', reading || hush || (lines ? `${plural(lines, 'line')} so far.` : 'Sharpening his pencil.')];
    case 'trying':
      return [
        'Biscuit is trying it',
        !job.tried
          ? 'Looking for a screen to try it on.'
          : job.mends
            ? `Go number ${job.mends + 1}. No peeking.`
            : 'No peeking until it works.',
      ];
    case 'mending':
      return ['Mending it', reading || hush || `${wrong(p)} Patch ${job.mends} of 3.`];
    default:
      return ['', ''];
  }
}

export const build = {
  title: 'In the workshop',
  look: 'build',
  wall: '#9CCFCB',
  enter(el, { arg: id, signal }) {
    let job = state.jobs.get(id) ?? null,
      text = '',
      told = {},
      lines = 0,
      own = false,
      wrote = false,
      waiting = false,
      floor = null,
      move = null,
      falling = 0,
      staged = false,
      shownStage = '';
    const $ = (q) => el.querySelector(q),
      $$ = (q) => [...el.querySelectorAll(q)],
      timers = new Set(),
      found = new Set();
    const later = (ms, fn) => {
      const t = setTimeout(() => {
        timers.delete(t);
        if (!signal.aborted) fn();
      }, ms);
      timers.add(t);
    };
    signal.addEventListener('abort', () => timers.forEach(clearTimeout));

    /* ---------- the scene ---------- */
    function open() {
      own = mine(job);
      wrote = false;
      delete el.dataset.end;
      put(el, markup(job, own));
      floor = bench($('.floor'));
      move = ruler($('.ruler'));
      staged = false;
      found.clear();
      if (own) {
        kickplate($('.kickplate'), {
          plate: job.plate,
          name: job.maker,
          save: (p) => {
            job.plate = p;
            api.plate(id, p).catch(() => {});
            if (floor.known) dress();
          },
        });
        const stop = $('.stop');
        stop.onclick = () => {
          // twice, since it can't be undone
          if (!stop.dataset.sure) {
            stop.dataset.sure = '1';
            say(stop, 'Really stop?');
            later(4000, () => {
              delete stop.dataset.sure;
              say(stop, 'Stop it');
            });
            return;
          }
          api
            .stop(id)
            .then((j) => {
              if (j?.id) hear(j);
            })
            .catch(() => {});
        };
      }
    }
    const dress = () => {
      const s = specOfJob(job, state.byId, told);
      if (s) {
        s.cast = castNow(s);
        floor.show(s);
        Object.values(tidy(s.colors)).forEach((c, i) => $$('.paints li')[i].style.setProperty('--c', c));
        for (const n of found) {
          const i = s.cast.indexOf(n);
          if (i >= 0) floor.act('figure', i);
        }
      }
    };
    /** Once the whole file is there, the cast stands in the order the finished cabinet will have. */
    const castNow = (s) =>
      ['trying', 'mending'].includes(job.state) && told.cast?.length ? byImportance(paintable(told.cast), s.title).slice(0, 6) : s.cast;

    /** Someone on the peg wall. Those only planned are bare plywood; they're painted once the code has them. */
    function peg(n, painted) {
      const pal = painted ? tidy(specOfJob(job, state.byId, told)?.colors) : BARE,
        label = job.plan?.cast?.find((c) => c.sprite === n)?.what || n,
        old = $$('.people li').find((li) => li.dataset.who === n);
      const li = make(
        html`<li data-who="${n}" ${painted ? '' : raw(' class="bare"')}>
          <svg viewBox="-62 -62 124 124" aria-hidden="true">${raw(figure(n, pal, { cutout: has(n) }))}</svg><span>${label}</span>
        </li>`,
      );
      if (old) old.replaceWith(li);
      else $('.people ul').append(li);
    }

    /** The plan has come: sign, paint and controls land on the drawing one by one, or all at once for a latecomer. */
    function plan(slowly) {
      if (staged) return;
      staged = true;
      dress();
      if (!floor.known) {
        staged = false;
        return;
      }
      el.dataset.known = '1';
      for (const c of job.plan?.cast ?? []) if (has(c.sprite)) peg(c.sprite, false);
      const steps = [
        [0, () => floor.act('assemble', ['board'])],
        [
          250,
          () =>
            $$('.paints li').forEach((li, i) => {
              li.style.setProperty('--i', i);
              li.classList.add('full');
            }),
        ],
        [
          1000,
          () => {
            floor.act('letter');
            if (job.plan) {
              el.dataset.named = '1';
              status();
            }
          },
        ],
        [2200, () => floor.act('assemble', ['lip', 'panel']).act('paint', ['lip', 'panel']).act('controls')],
        [
          4200,
          () => {
            floor.act('assemble');
            el.dataset.timber = '1';
            delete el.dataset.named;
            status();
          },
        ],
      ];
      for (const [ms, fn] of steps)
        if (slowly) later(ms, fn);
        else fn();
      if (slowly) floor.pose('draw');
    }

    /** Paint goes on as the lines come in. Nobody knows how many there will be, so no part means "nearly done". */
    const COATS = [
      [12, ['kick', 'ledge']],
      [32, ['belly']],
      [55, ['side']],
      [85, ['head', 'dome']],
      [110, ['top']],
      [135, ['screen']],
    ];
    let coats = 0;
    function read() {
      if (/\bgame\(\s*\{/.test(text)) {
        // a mend often holds only the changed lines, which say nothing about the rest
        const was = JSON.stringify([told.title, told.view, told.controls, told.colors]);
        told = readCode(text);
        if (!staged && told.title) plan(true);
        if (staged && JSON.stringify([told.title, told.view, told.controls, told.colors]) !== was) dress();
      }
      const all = codeLines(text);
      lines = all.length;
      code(all);
      if (job.state !== 'writing' && job.state !== 'trying') return;
      while (staged && coats < COATS.length && lines >= COATS[coats][0]) floor.act('paint', COATS[coats++][1]);
      for (const n of [...(told.cast ?? []), ...(told.own ?? [])])
        if (!found.has(n)) {
          found.add(n);
          peg(n, true);
          if (staged) dress();
          floor.pose(poseNow());
        }
      for (const n of told.sounds ?? [])
        if (!found.has(`~${n}`)) {
          found.add(`~${n}`);
          $('.noises ul').append(make(html`<li>${HORN}<span>${n}</span></li>`));
        }
      if (told.backdrop && !found.has('#')) {
        found.add('#');
        roll(told.backdrop);
      }
      if (staged && told.backdrop) floor.glass(told.cast ?? [], told.backdrop);
    }
    function roll(name) {
      const key = near(name, Object.keys(backdrops));
      if (!key) return;
      const box = $('.roll'),
        cv = document.createElement('canvas'),
        spec = specOfJob(job, state.byId, told);
      put(box, html`<span>${name}</span>`);
      box.prepend(cv);
      box.classList.add('down');
      cv.width = 520;
      cv.height = 190;
      const g = cv.getContext('2d');
      g.scale(0.75, 0.75);
      backdrops[key](dice(spec?.seed ?? id), tidy(spec?.colors))(g, 520 / 0.75, 190 / 0.75, 2, 0, 0);
    }
    const spans = [];
    function code(all) {
      const pre = $('.plank pre'),
        rows = big.matches ? 9 : 5,
        now_ = all.slice(-rows);
      while (spans.length < rows) {
        const s = document.createElement('span');
        spans.push(s);
      }
      if (!spans[0].isConnected || spans[0].parentNode !== pre) pre.replaceChildren(...spans);
      spans.forEach((s, i) => {
        const [side, l] = now_[i - rows + now_.length] ?? ['', ''];
        s.textContent = l || ' ';
        s.className = `${side}${i === rows - 1 ? ' now' : ''}`;
      });
      say($('.tape b'), plural(all.length, 'line'));
      $('.blade').style.setProperty('--lines', Math.min(400, all.length));
    }

    /* ---------- one stage at a time ---------- */
    const poseNow = () => {
      if (job.note) return 'away';
      if (falling) return 'oops';
      if (isQuiet(job)) return 'sip';
      return (
        { queued: 'hammer', thinking: 'draw', writing: el.dataset.timber ? 'paint' : 'draw', trying: 'play', mending: 'mend' }[job.state] ??
        'stand'
      );
    };
    function status() {
      const quiet = isQuiet(job);
      let [h, p] = words(job, { quiet, lines: text ? lines : 0, falling });
      if (el.dataset.named && job.plan && !falling) [h, p] = [job.plan.title, job.plan.how];
      say($('.status h1'), h);
      say($('.status p'), p);
      const phase = falling ? 'crashed' : job.state === 'queued' ? 'waiting' : job.state;
      el.dataset.phase = phase;
      floor.pose(poseNow());
      if (text && job.state !== 'queued') wrote = true; // once out, the plank and the pegs stay out
      el.toggleAttribute('data-rest', !!job.note || (quiet && !wrote));
      el.toggleAttribute('data-text', wrote);
    }
    function tick() {
      if (!job || el.dataset.end || !$('.clock')) return;
      const from = job.began ?? job.made,
        s = Math.max(0, (now() - from) / 1000);
      say($('.clock b'), clock(s));
      $('.hand-s').style.transform = `rotate(${Math.floor(s) * 6}deg)`;
      $('.hand-m').style.transform = `rotate(${s / 10}deg)`;
      const u = usual(state.took);
      say($('.clock span'), job.began ? (u ? `The last few took ${u}` : 'so far') : 'waiting');
      status();
      if (el.hasAttribute('data-rest')) move(s);
    }
    function update(was) {
      if (!live(job)) return end(was);
      if (!floor || el.dataset.end) open();
      const stage = `${job.state} ${job.stage}`,
        fresh = stage !== shownStage;
      if (fresh && was?.state === 'trying' && job.state === 'mending') {
        falling = 1;
        thud();
        later(2600, () => {
          falling = 0;
          update(job);
        });
      }
      if ((fresh || job.heard === null) && ['writing', 'mending'].includes(job.state)) text = ''; // the model has started on a clean sheet
      shownStage = stage;
      if (job.state === 'queued') floor.queue(job.place || 1, job.line || 1);
      if (!staged && (job.plan || job.kind === 'mend' || job.state === 'mending')) plan(!!was && !!job.plan);
      if (['trying', 'mending'].includes(job.state)) {
        floor.act('assemble').act('finish');
        el.dataset.timber = '1';
        if (staged) dress();
        if (falling || job.state === 'mending') floor.dark();
      }
      if (job.state === 'mending' && !falling) floor.act('patch', job.mends);
      tick();
    }
    function end(was) {
      timers.forEach(clearTimeout);
      timers.clear();
      waiting = false;
      el.dataset.end = job.state;
      delete el.dataset.phase;
      look(job.id);
      floor = null;
      const slow = !!was && live(was);
      ({ ready, failed, stopped })[job.state](el, job, { slow, signal, told });
    }

    /* ---------- listening ---------- */
    on(
      'job',
      ({ job: j }) => {
        if (j?.id !== id) return;
        const was = job;
        job = j;
        update(was);
      },
      signal,
    );
    on(
      'text',
      ({ id: from, add }) => {
        if (from !== id || !job || !floor) return;
        text += add;
        due();
      },
      signal,
    );
    on(
      'peek',
      ({ id: from, pic }) => {
        if (from === id && floor && !el.dataset.end) floor.peek(pic);
        else pic.close();
      },
      signal,
    );
    on(
      'shelf',
      () => {
        if (job && floor && staged && !el.dataset.end) dress();
        if (floor) move = ruler($('.ruler'));
      },
      signal,
    );
    listen(
      big,
      'change',
      () => {
        spans.length = 0;
        if (text && floor) code(codeLines(text));
      },
      signal,
    );
    const due = () => {
      if (waiting) return;
      waiting = true;
      later(200, () => {
        waiting = false;
        if (floor && !el.dataset.end) {
          read();
          status();
        }
      });
    };
    const beat = setInterval(tick, 1000);
    signal.addEventListener('abort', () => clearInterval(beat));

    /** Someone may open this half way, so ask for all that was written so far. */
    const fetchAll = () =>
      api
        .build(id)
        .then((j) => {
          if (signal.aborted) return;
          const { text: whole, ...rest } = j;
          hear(rest);
          if (whole.length > text.length) text = whole; // hear() brings it back here as a job
          if (live(job) && text && floor) {
            read();
            status();
          }
        })
        .catch((e) => {
          if (signal.aborted || job) return;
          if (e.status !== 404) return later(3000, fetchAll);
          put(
            el,
            html`<a class="btn ply back" href="#/">${icon.back}Arcade</a>
              <div class="empty">
                <h1>That build isn't here any more</h1>
                <a class="btn" href="#/make">Make a game</a>
              </div>`,
          );
        });
    if (job) update(null);
    fetchAll();
    on('line', ({ lost }) => !lost && fetchAll(), signal); // what was written meanwhile
  },
};
