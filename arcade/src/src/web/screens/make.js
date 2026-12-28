// #/make and #/change/<id> : the order desk. A work order, tags to pinch ideas from, three toy blocks to roll.
import { palettes } from '/sprites.js';
import { api, me } from '../api.js';
import { biscuit } from '../draw/biscuit.js';
import { icon } from '../draw/icons.js';
import { specOf, stand } from '../draw/mount.js';
import { figure, has } from '../draw/sprites.js';
import { calm, html, listen, put, raw, say } from '../dom.js';
import { askName, hearNew, nameIn } from '../names.js';
import { jotted } from '../kept.js';
import { onward } from '../nav.js';
import { allLive, hear, on, state } from '../state.js';
import { usual } from '../words.js';

const IDEAS = [
  'a frog who is late for school',
  'a bus full of sleepy bats',
  'popcorn that must not pop',
  'a snail in a very big hurry',
  'a chef who catches falling cakes',
  'two moons and one bouncy goat',
  'a ghost who is scared of people',
  'a penguin selling ice creams in the desert',
  'a dragon who only wants a cup of tea',
  'a cat that knocks things off shelves',
  'a whale who swallows letters',
  'a knight with a broom instead of a sword',
];
const CHANGES = [
  'make it twice as fast',
  'swap the hero for a frog',
  'play it upside down',
  'two at once',
  'make it night, with one torch',
  'everything bounces',
];

// [sprite, words, palette]. A block shows only what there is a drawing for.
const BLOCKS = [
  {
    ask: 'Who',
    faces: [
      ['otter', 'an otter', 'beach'],
      ['goat', 'a goat', 'dusk'],
      ['frog', 'a frog', 'meadow'],
      ['hedgehog', 'a hedgehog', 'night'],
      ['person', 'a grandpa', 'forest'],
      ['cat', 'a cat', 'candy'],
      ['penguin', 'a penguin', 'ice'],
      ['dragon', 'a dragon', 'lava'],
      ['wizard', 'a wizard', 'spooky'],
      ['snail', 'a snail', 'forest'],
      ['ghost', 'a ghost', 'night'],
      ['chef', 'a chef', 'kitchen'],
    ],
  },
  {
    ask: 'Doing what',
    faces: [
      ['pizza', 'delivering pizza', 'kitchen'],
      ['letter', 'posting letters', 'dusk'],
      ['note', 'singing', 'toybox'],
      ['crate', 'stacking crates', 'beach'],
      ['star', 'collecting stars', 'night'],
      ['bus', 'driving a bus', 'city'],
      ['cake', 'juggling cakes', 'candy'],
      ['broom', 'sweeping up', 'autumn'],
      ['balloon', 'popping balloons', 'toybox'],
      ['key', 'looking for a key', 'spooky'],
    ],
  },
  {
    ask: 'Where',
    faces: [
      ['umbrella', 'in the rain', 'city'],
      ['wave', 'at high tide', 'ocean'],
      ['moon', 'on the moon', 'space'],
      ['lava', 'over lava', 'lava'],
      ['house', 'on the rooftops', 'autumn'],
      ['pan', 'in a frying pan', 'kitchen'],
      ['castle', 'in a castle', 'spooky'],
      ['cloud', 'in the clouds', 'meadow'],
      ['mountain', 'up a mountain', 'ice'],
      ['cactus', 'in the desert', 'desert'],
    ],
  },
].map((b) => ({ ...b, faces: b.faces.filter(([s]) => has(s)) }));
const PAINT = [
  ['#1F6F73', '#2C8A8C'],
  ['#C2331F', '#DB5140'],
  ['#3D4C9A', '#5667BD'],
];

const cube = (i, n) => {
  const [sprite, , pal] = BLOCKS[i].faces[n],
    [dark, light] = PAINT[i];
  return raw(
    `<svg viewBox="-54 -76 142 134" aria-hidden="true"><path d="M-50 54L50 54L86 38V-62L50 -46Z" fill="#26203A" opacity=".2"
    transform="translate(8 2)"/>` +
      `<path d="M-50 -46L-14 -62H86L50 -46Z" fill="#F1D3A0"/><path d="M50 -46L86 -62V38L50 54Z" fill="#B97F45"/><rect x="-50" y="-46" width="100"
      height="100" fill="#E6BC7E"/>` +
      `<rect x="-42" y="-38" width="84" height="84" fill="${dark}"/><circle cy="4" r="36" fill="${light}"/><g transform="translate(0 4)
      scale(.74)">${figure(sprite, palettes[pal])}</g></svg>`,
  );
};
const some = (list, n) => {
  const l = [...list];
  return [...Array(n)].map(() => l.splice(Math.floor(Math.random() * l.length), 1)[0]);
};

/** Words for the desk to start with: "Change the words" on a build that failed. */
let handed = '';
export const hand = (words) => {
  handed = words;
};
const draft = { get: (k) => jotted.get(`draft.${k}`, ''), set: (k, v) => jotted.set(`draft.${k}`, v) };

function when() {
  const ahead = allLive().length,
    u = usual(state.took);
  if (!state.model.here) return 'Biscuit is out just now. Your order waits for him.';
  if (ahead) return ahead === 1 ? 'One game is being built already. Yours comes next.' : `${ahead} games come before yours.`;
  return u ? `The last few took ${u}. You can watch, or go and play.` : 'It takes a few minutes. You can watch, or go and play.';
}

export const order = {
  title: 'Make a game',
  look: 'make',
  wall: '#F0A08A',
  enter(el, { arg: id, signal }) {
    const from = () => state.byId.get(id),
      key = id || 'new';
    const lay = () => {
      const g = from();
      if (id && !g) {
        put(
          el,
          html`<a class="btn ply back" href="#/">${icon.back}Arcade</a>
            <div class="empty"><h1>${state.loaded ? "That game isn't here any more" : 'One moment'}</h1></div>`,
        );
        return;
      }
      put(
        el,
        html`<a class="btn ply back" href="#/${g ? `game/${id}` : ''}">${icon.back}${g ? 'Back' : 'Arcade'}</a>
          <form class="desk${g ? ' changing' : ''}" autocomplete="off">
            <div class="work-order">
              <h1>${g ? 'What should change?' : 'What shall we build?'}</h1>
              <label class="ask"
                ><span class="sr">${g ? 'Describe the change' : 'Describe your game in a sentence'}</span
                ><textarea
                  name="idea"
                  rows="3"
                  maxlength="600"
                  enterkeyhint="enter"
                  ${raw('data-first')}
                  placeholder="${g ? 'the moons are cheese, and mice are eating them' : 'a goat that jumps between moons'}"
                ></textarea>
              </label>
              <ul class="tags">
                ${some(g ? CHANGES : IDEAS, 3).map(
                  (t) =>
                    html`<li>
                      <button type="button" data-idea="${t}"><span>${t}</span></button>
                    </li>`,
                )}
              </ul>
              ${askName('Whose game is it?', { now: false })}
              <div class="send">
                <button class="btn big" type="submit" name="go">Build it</button>
                <p class="when" role="status"></p>
              </div>
            </div>
            ${
              g
                ? html`<div class="parent">
                    <div class="mount"></div>
                    <p>${g.title} stays as it is. This makes a new one beside it.</p>
                  </div>`
                : html`<div class="blocks" role="group" aria-label="Roll an idea">
                    ${BLOCKS.map(
                      (b, i) =>
                        html`<button type="button" class="block" data-i="${i}">
                          <span class="cube"></span><span class="word"></span>
                        </button>`,
                    )}
                    <button type="button" class="btn ply surprise">${icon.dice}Surprise me</button>
                  </div>`
            }
            <svg class="clerk" viewBox="-110 -226 230 232" aria-hidden="true">${raw(biscuit('draw', { flip: true }))}</svg>
          </form>`,
      );
      wire(g);
    };

    const wire = (g) => {
      const form = el.querySelector('form'),
        words = form.idea,
        when_ = el.querySelector('.when');
      words.value = handed || draft.get(key);
      handed = '';
      say(when_, when());
      listen(words, 'input', () => draft.set(key, words.value), signal);
      const write = (t) => {
        words.value = t;
        draft.set(key, t);
        words.classList.remove('written');
        void words.offsetWidth;
        words.classList.add('written');
      };
      el.querySelectorAll('[data-idea]').forEach((b) => {
        b.onclick = () => write(b.dataset.idea);
      });

      /* ---------- the blocks ---------- */
      const cubes = [...el.querySelectorAll('.block')],
        up = BLOCKS.map((b) => Math.floor(Math.random() * b.faces.length));
      const show = (i) => {
        const [, w] = BLOCKS[i].faces[up[i]];
        put(cubes[i].firstElementChild, cube(i, up[i]));
        say(cubes[i].lastElementChild, w);
        cubes[i].setAttribute('aria-label', `${BLOCKS[i].ask}: ${w}. Roll again`);
      };
      const roll = (i) => {
        const n = BLOCKS[i].faces.length;
        up[i] = (up[i] + 1 + Math.floor(Math.random() * (n - 1))) % n;
        const c = cubes[i].firstElementChild;
        c.classList.remove('roll');
        void c.offsetWidth;
        c.classList.add('roll');
        setTimeout(() => show(i), calm.matches ? 0 : 170);
      };
      const sentence = () => write(up.map((n, i) => BLOCKS[i].faces[n][1]).join(' '));
      cubes.forEach((c, i) => {
        show(i);
        c.onclick = () => {
          roll(i);
          sentence();
        };
      });
      const all = el.querySelector('.surprise');
      if (all)
        all.onclick = () => {
          cubes.forEach((_, i) => setTimeout(() => roll(i), i * 110));
          setTimeout(sentence, 240);
        };
      if (g)
        specOf(g, state.byId).then((spec) => {
          if (!signal.aborted) stand(el.querySelector('.mount'), spec);
        });

      hearNew(form);
      form.onsubmit = async (e) => {
        e.preventDefault();
        const request = words.value.trim(),
          maker = nameIn(form);
        if (request.length < 3) {
          words.focus();
          return say(when_, 'Write a few words first.');
        }
        if (!maker) {
          const who = form.querySelector('.who'),
            name = who.querySelector('.plates input');
          if (!name || who.querySelector(':checked')) {
            form.newname.focus();
            return say(when_, 'Whose game is it?');
          }
          // the names of people who've been here: point at those
          who.classList.remove('asked');
          void who.offsetWidth;
          who.classList.add('asked');
          who.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
          name.focus({ preventScroll: true });
          return say(when_, 'Pick a name first.');
        }
        form.go.disabled = true;
        say(when_, 'Handing it over.');
        try {
          const job = await api.make({ request, maker, parent: id || null });
          me.name = maker;
          draft.set(key, '');
          hear(job);
          onward(`#/build/${job.id}`);
        } catch (err) {
          form.go.disabled = false;
          say(when_, err.status ? err.message : "Can't reach the arcade. Your words are safe here; try again in a moment.");
        }
      };
    };
    lay();
    on(
      'shelf',
      () => {
        if (!el.querySelector('form')) return lay();
        say(el.querySelector('.when'), id && !from() ? "That game isn't here any more." : when());
        if (!el.querySelector('.plates') && state.names.length) {
          const w = el.querySelector('textarea').value;
          draft.set(key, w);
          lay();
        }
      },
      signal,
    );
  },
};
