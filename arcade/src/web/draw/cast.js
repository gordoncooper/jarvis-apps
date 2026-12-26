// Who is in a game. The server keeps the code, and the code names its sprites; a small note of them is
// kept here so that a shelf of sixty doesn't fetch sixty files each time.
import { has } from './sprites.js';

const LIVING = new Set(
  (
    'bat moth otter frog goat hedgehog person cat dog bird chick duck owl fish sheep cow pig horse rabbit mouse fox bear monkey ' +
    'penguin panda elephant lion snail bee butterfly beetle spider dragon dinosaur octopus crab shark whale turtle snake unicorn knight wizard' +
    ' pirate ' +
    'robot ninja astronaut chef ghost alien monster slime mermaid candle kernel comet rocket car bus truck ship ufo boat plane'
  ).split(' '),
);

/** Everything a game's text gives away, whole or half written: names in the order they turn up. */
export function readCode(code) {
  const seen = (re) => [...new Set([...code.matchAll(re)].map((m) => m[2]))],
    own = seen(/\bshape\(\s*(['"`])([^'"`\n]{1,24})\1/g);
  const drawn = seen(/\bsprite\(\s*(['"`])([^'"`\n]{1,24})\1/g);
  // Names also hide in lists: pick(['cat', 'dog']), kind: 'umbrella'. Sounds and notes have words of their own.
  const loose = [...code.replace(/\b(?:sfx|note|stat|say|pop)\([^)\n]*\)/g, '').matchAll(/(['"`])([a-z]{3,12})\1/g)].map((m) => m[2]);
  const quoted = [...new Set(loose)].filter((w) => has(w) && !['star', 'drum', 'bell'].includes(w));
  const one = (key) => code.match(new RegExp(`\\b${key}:\\s*(['"\`])([^\\n]{1,60}?)\\1`))?.[2];
  return {
    cast: [...new Set([...drawn, ...quoted.filter((w) => /\bsprite\(\s*[^'"`\s]/.test(code) || drawn.includes(w))])],
    own,
    sounds: seen(/\bsfx\(\s*(['"`])([^'"`\n]{1,16})\1/g),
    title: one('title'),
    view: one('view'),
    controls: one('controls'),
    colors: one('colors'),
    backdrop: one('backdrop'),
    music: one('music'),
  };
}

/** Who can be painted on a cabinet: those there is a drawing for. What a game drew itself gets a lettered block, and only where nobody else can stand. */
export function paintable(cast) {
  const known = cast.filter(has);
  return known.length ? known : cast.slice(0, 1);
}

/** The hero first: whoever the title names, then anything alive, then what is drawn last (so, on top). */
export function byImportance(cast, title = '') {
  const words = title.toLowerCase(),
    worth = (n, i) => (words.includes(n) ? 100 : 0) + (LIVING.has(n) ? 50 : 0) + (has(n) ? 20 : 0) + i;
  return cast
    .map((n, i) => [n, worth(n, i)])
    .sort((a, b) => b[1] - a[1])
    .map(([n]) => n);
}

const KEY = 'arcade.cast',
  keep = () => {
    try {
      return JSON.parse(localStorage.getItem(KEY)) ?? {};
    } catch {
      return {};
    }
  };
let notes = keep();
const asking = new Map();
export async function codeOf(id) {
  const r = await fetch(`/api/games/${encodeURIComponent(id)}/code`);
  if (!r.ok) throw new Error('no code');
  return (await r.json()).code;
}
/** { cast, backdrop } for a game on the shelf. Never fails: a game nobody can read about has an empty cast. */
export function castOf(game) {
  if (game.cast) return Promise.resolve({ cast: game.cast, backdrop: game.backdrop });
  const key = `${game.id}.${game.made}`,
    note = !game.house && notes[key];
  if (note) return Promise.resolve(note); // the house games change with the arcade
  if (!asking.has(key))
    asking.set(
      key,
      codeOf(game.id)
        .then((code) => {
          const told = readCode(code),
            found = { cast: byImportance(paintable(told.cast), game.title).slice(0, 6), backdrop: told.backdrop };
          if (!game.house) {
            const all = Object.entries({ ...notes, [key]: found }).slice(-240);
            notes = Object.fromEntries(all);
            try {
              localStorage.setItem(KEY, JSON.stringify(notes));
            } catch {}
          }
          return found;
        })
        .catch(() => {
          asking.delete(key);
          return { cast: [], backdrop: null };
        }),
    );
  return asking.get(key);
}
