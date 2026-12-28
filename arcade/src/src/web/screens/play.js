// #/play/<id> : the game, edge to edge. The page adds four things: leave, the score to beat, sound, pause.
// The kit inside draws the rest. When a go ends the board slides over; the frame stays, so Again is instant.
import { api, me } from '../api.js';
import { jamb } from '../door.js';
import { cabinet } from '../draw/cabinet.js';
import { icon } from '../draw/icons.js';
import { specOf, stand } from '../draw/mount.js';
import { reels } from '../draw/reels.js';
import { big, html, listen, make, put, raw, say } from '../dom.js';
import { open } from '../frame.js';
import { chase, withMe } from '../marks.js';
import { askName, hearName } from '../names.js';
import { back } from '../nav.js';
import { title } from '../news.js';
import { played } from '../played.js';
import { drop, flush, keep } from '../scores.js';
import { hear as hearJob, on, state } from '../state.js';
import { number } from '../words.js';

/** Someone here would rather not say who they are, so nobody asks again until the page is opened anew. */
let shy = false;
const SHAPE = { tall: 9 / 16, square: 1 }; // a wide game takes any room it's given

export const play = {
  title: 'Playing',
  look: 'play',
  wall: '#150F2E',
  enter(el, { arg: id, signal }) {
    let g = null,
      frame = null,
      board = [],
      over = false,
      score = 0,
      started = 0,
      spec = null,
      show = () => {}; // draws the board again, once there is one
    const $ = (q) => el.querySelector(q);
    const down = () => state.loaded && !state.byId.has(id); // its maker took it down meanwhile; the go goes on
    const leave = () => back(`#/game/${id}`),
      busy = (on_) => {
        state.playing = reels.held = on_;
        if (on_) document.body.dataset.playing = '1';
        else delete document.body.dataset.playing;
      };
    signal.addEventListener('abort', () => {
      frame?.close();
      busy(false);
    });

    put(
      el,
      html`<h1 class="sr">Playing</h1>
        <div class="inside">
          <svg class="flank" aria-hidden="true"></svg>
          <div class="slot"></div>
          <svg
            class="flank
        right"
            aria-hidden="true"
          ></svg>
        </div>
        <div class="chrome">
          <button type="button" class="knob leave" aria-label="Leave">${icon.back}</button>
          <p class="beat"></p>
          <button type="button" class="knob mute" aria-label="Sound" aria-pressed="${!me.muted}">
            ${me.muted ? icon.hush : icon.sound}
          </button>
          <button type="button" class="knob hold" aria-label="Pause">${icon.pause}</button>
        </div>`,
    );
    $('.leave').onclick = leave;
    $('.mute').onclick = () => {
      me.muted = !me.muted;
      frame?.mute(me.muted);
      $('.mute').setAttribute('aria-pressed', !me.muted);
      put($('.mute'), me.muted ? icon.hush : icon.sound);
      if (!over) frame?.focus();
    };
    let held = false;
    $('.hold').onclick = () => (held ? frame?.resume() : frame?.pause());
    const hold = (is) => {
      held = is;
      put($('.hold'), is ? icon.play : icon.pause);
      $('.hold').setAttribute('aria-label', is ? 'Carry on' : 'Pause');
    };

    /* ---------- the score to beat ---------- */
    const rivals = () => board.filter((s) => s.name !== me.name).sort((a, b) => a.score - b.score);
    const beat = () => {
      const next = rivals().find((r) => r.score >= score),
        own = board.find((s) => s.name === me.name)?.score ?? 0,
        el_ = $('.beat');
      el_.hidden = !board.length;
      if (next) put(el_, html`Beat <span>${next.name}</span> ${number(next.score)}`);
      else if (own >= score && own) put(el_, html`Your best <span>${number(own)}</span>`);
      else put(el_, html`<span>Top score!</span>`);
    };

    /* ---------- the frame ---------- */
    const fit = () => {
      // beside a tall or square game on a wide screen stand the cabinet's own painted sides
      const { innerWidth: w, innerHeight: h } = window,
        shape = SHAPE[g.view],
        wide = !!shape && w / h > shape * 1.25 && (w - h * shape) / 2 > 150;
      el.toggleAttribute('data-sides', wide);
      el.dataset.view = g.view;
      el.style.setProperty('--shape', shape ?? 'auto');
      return wide;
    };
    const hung = () => {
      const c = cabinet(spec),
        box = `-14 ${(-c.body.height * 0.93).toFixed(0)} ${c.body.depth + 28} ${(c.body.height * 0.86).toFixed(0)}`;
      for (const f of el.querySelectorAll('.flank')) {
        f.setAttribute('viewBox', box);
        f.setAttribute('preserveAspectRatio', 'xMidYMid slice');
        f.innerHTML = c.art;
      }
      el.style.setProperty('--dark', c.pal.ink);
    };
    const start = () => {
      const sides = fit(),
        css = getComputedStyle($('.chrome'));
      frame?.close();
      $('.slot').replaceChildren();
      frame = open($('.slot'), `/play/${g.run ?? g.id}`, {
        title: g.title,
        muted: me.muted,
        rivals: rivals(),
        // the score hangs under the knobs, or between them where there's room
        top: sides || innerWidth >= (big.matches ? 1300 : 640) ? 0 : Math.ceil($('.knob').getBoundingClientRect().bottom + 4),
        bottom: Math.ceil(parseFloat(css.getPropertyValue('padding-bottom')) || 0),
        hear,
      });
      busy(true);
      beat();
    };
    const hear = (type, m) => {
      if (type === 'ready') frame.focus();
      else if (type === 'start') {
        started = Date.now();
        score = 0;
        over = false;
        hold(false);
        beat();
        played(id);
        api.played(id).catch(() => {});
      } else if (type === 'score') {
        score = m.score;
        beat();
      } else if (type === 'paused' || type === 'resumed') hold(type === 'paused');
      else if (type === 'over') ended(m);
      else if (type === 'press' && over) again();
      else if (type === 'leave') leave();
      else if (type === 'broke') broke(m);
      else if (type === 'gone') gone();
    };
    const again = () => {
      // no reload: the frame is still there, under the board
      if (!over || Date.now() - over < 350) return;
      over = false;
      busy(true);
      score = 0;
      const was = started;
      $('.board')?.remove();
      $('.sign')?.remove();
      frame.again(rivals());
      beat();
      setTimeout(() => {
        if (!signal.aborted && started === was) start();
      }, 1500); // it broke so badly that it can't begin
    };

    /* ---------- after a go ---------- */
    async function ended({ score: got }) {
      over = Date.now();
      busy(false);
      const worth = got > 0 && !down();
      const door = make(
        html`<div class="board door" data-top role="dialog" aria-label="Your score">
          <div class="through" aria-hidden="true">
            <span class="wall-name">Arcade</span>
            <div class="mount"></div>
          </div>
          <div class="jamb"></div>
          <header class="tally">
            <p class="which">${g.title}</p>
            <h2 class="got" style="--n:${number(got).length}">${number(got)}</h2>
            <p class="chase" role="status"></p>
          </header>
          <form class="ask-name" hidden></form>
          <nav class="then" aria-label="What next">
            <button type="button" class="btn big again" ${raw('data-first')}>${icon.again}Again</button
            ><a class="btn ply" href="#/change/${id}">${icon.brush}Change it</a><button type="button" class="btn ply out">Leave</button>
          </nav>
        </div>`,
      );
      const marks = jamb(door.querySelector('.jamb'), signal),
        q = (s) => door.querySelector(s),
        form = q('form');
      let sign = '';
      show = () => {
        const rows = withMe(board, got, me.name),
          top = rows[0].score > 0 ? { name: rows[0].name || 'you', score: rows[0].score } : null;
        marks(rows);
        say(
          q('.chase'),
          down() ? "Its maker took this game down, so scores aren't kept." : worth ? chase(rows, me.name) : 'No points this time.',
        );
        if (!spec || JSON.stringify(top) === sign) return;
        sign = JSON.stringify(top);
        stand(q('.mount'), { ...spec, top }, { picture: 'still' }); // the cabinet's own sign says the same as the frame
      };
      el.append(door);
      q('.again').onclick = again;
      q('.out').onclick = leave;
      q('.again').focus({ preventScroll: true });
      door.inert = true;
      setTimeout(() => {
        door.inert = false;
        if (over) q('.again')?.focus({ preventScroll: true });
      }, 340); // a thumb still tapping must not choose
      show();
      const ask = (question, done, skip = () => {}) => {
        put(form, askName(question));
        form.hidden = false;
        door.classList.add('asking');
        const answered = (then) => (n) => {
          if (n) me.name = n;
          form.hidden = true;
          door.classList.remove('asking');
          q('.again').focus({ preventScroll: true });
          then(n);
        };
        hearName(form, answered(done), answered(skip));
      };
      const sign_ = () => {
        keep(id, got); // it waits for a name, here and after the page is closed
        ask(
          "Who's this?",
          async (n) => {
            await flush();
            board = (await api.game(id).catch(() => null))?.board ?? withMe(board, got, n);
            if (door.isConnected) {
              show();
              turns();
            }
          },
          () => {
            shy = true;
            drop();
            turns();
          },
        );
      };
      const turns = () => {
        // one device, many players
        const link = q('.turn') ?? make(html`<button type="button" class="link turn"></button>`);
        q('.tally').append(link);
        say(link, me.name ? "Someone else's turn" : 'Sign it');
        link.onclick = me.name ? () => ask('Whose turn is it?', (n) => say(link, `${n} is next`)) : sign_;
        link.hidden = !me.name && !worth;
      };
      if (me.name || shy || !worth) {
        turns();
        if (!me.name || !worth) return;
        const now = await keep(id, got);
        if (now) board = now;
        if (door.isConnected && over) show();
      } else sign_();
    }

    /* ---------- when a game goes wrong ---------- */
    const sign = (markup) => {
      $('.sign')?.remove();
      const s = make(html`<div class="sign" data-top role="alertdialog" aria-label="It stopped"><div>${markup}</div></div>`);
      el.append(s);
      s.querySelector('.btn').focus();
      return s;
    };
    function broke(m) {
      over = Date.now() - 400;
      busy(false);
      const s = sign(
        html`<h2>Oh no, it broke</h2>
          <p>That's the game's fault, not yours.</p>
          <p class="exact">${m.message}${m.line ? ` (line ${m.line})` : ''}</p>
          <button type="button" class="btn big again" ${raw('data-first')}>${icon.again}Again</button
          ><button type="button" class="btn ply mend">Ask for a repair</button><button type="button" class="link out">Leave</button>`,
      );
      s.querySelector('.again').onclick = again;
      s.querySelector('.out').onclick = leave;
      const mend = s.querySelector('.mend');
      mend.onclick = async () => {
        mend.disabled = true;
        try {
          const j = await api.make({
            request: '',
            maker: me.name || 'Someone',
            parent: id,
            broke: { message: m.message, line: m.line },
          });
          hearJob(j);
          location.hash = `#/build/${j.id}`;
        } catch (e) {
          mend.disabled = false;
          say(mend, e.status === 429 ? 'Too many in line' : e.status === 404 ? 'It was taken down' : 'Ask once more');
        }
      };
    }
    function gone() {
      busy(false);
      over = 0;
      const s = sign(
        html`<h2>Stopped</h2>
          <p>This game tried to leave its cabinet, so it was switched off. Nothing got out.</p>
          <button
            type="button"
            class="btn
          big out"
            ${raw('data-first')}
          >
            Leave
          </button>`,
      );
      s.querySelector('.out').onclick = leave;
    }

    /* ---------- begin ---------- */
    const load = () =>
      api
        .game(id)
        .then(async (found) => {
          if (signal.aborted) return;
          g = found;
          board = g.board;
          title(g.title);
          say($('h1'), g.title);
          fit();
          start();
          spec = await specOf({ ...g, top: board[0] ?? null }, state.byId);
          if (!signal.aborted) hung();
        })
        .catch((e) => {
          if (signal.aborted || g) return;
          const no = e.status === 404;
          const s = sign(
            html`<h2>${no ? "That game isn't here any more" : "Can't reach the arcade"}</h2>
              <button
                type="button"
                class="btn big
              out"
              >
                Leave
              </button>`,
          );
          s.querySelector('.out').onclick = leave;
          if (!no)
            setTimeout(() => {
              if (!signal.aborted) {
                s.remove();
                load();
              }
            }, 4000);
        });
    // Space and Enter start again wherever the focus is, but on another button or in a name.
    listen(
      window,
      'keydown',
      (e) => {
        if (over && (e.key === ' ' || e.key === 'Enter') && !e.repeat && !/^(BUTTON|A|INPUT)$/.test(document.activeElement?.tagName)) {
          e.preventDefault();
          again();
        }
      },
      signal,
    );
    // A press beside the game would take the keyboard away from it.
    listen(
      el,
      'mousedown',
      (e) => {
        if (over || !frame || e.target.closest('button, .sign')) return;
        e.preventDefault();
        frame.focus();
      },
      signal,
    );
    load();
    listen(
      window,
      'resize',
      () => {
        if (g) fit();
      },
      signal,
    );
    on(
      'shelf',
      ({ changed }) => {
        if (down()) {
          if (over) show();
        } else if (changed?.includes(id) && over)
          api
            .game(id)
            .then((f) => {
              board = f.board;
            })
            .catch(() => {});
      },
      signal,
    );
  },
};
