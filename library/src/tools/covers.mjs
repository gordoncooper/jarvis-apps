/**
 * Finds the start of the dice in ../src/cover.js, the number there before each app's name: the one that makes the covers of apps that
 * stand near each other least alike, on the shelf this repository had when the Library began and on the sample's two.
 *   node library/src/tools/covers.mjs
 */
import { dice } from '../src/cover.js';

const GROUNDS = 10, CUTS = 8, TRIES = 200_000;
// Apps with an icon of their own show no cut.
const ICONS = new Set(['assistant', 'field-notes', 'library', 'tutor']);
const SHELVES = [
  [1.5, ['atlas', 'gpu-demo', 'goggles', 'hello-web', 'hermes', 'lan-demo', 'library', 'llama-cpp', 'localai', 'model-check', 'notes', 'switchboard']],
  [1, ['assistant', 'chess', 'field-notes', 'library', 'llm', 'postbox', 'recipe-box', 'weather']],
  [1, ['darkroom', 'tutor', 'voice-booth', 'karaoke', 'painter', 'picture-frame', 'sketch', 'stargazer']],
];

/** How alike the covers of a shelf are: two for each pair with one ground or one cut, and three times that within two places. */
function alike(names, looks) {
  let sum = 0;
  names.forEach((a, i) => names.slice(i + 1).forEach((b, gap) => {
    const same = (looks[a].ground === looks[b].ground) + (looks[a].cut === looks[b].cut && !ICONS.has(a) && !ICONS.has(b));
    sum += same * 2 * (gap < 2 ? 3 : 1);
  }));
  return sum;
}

let best = { sum: Infinity };
for (let start = 0; start < TRIES; start += 1) {
  const looks = Object.fromEntries(SHELVES.flatMap(([, names]) => names).map((name) => {
    const roll = dice(`${start} ${name}`);
    return [name, { ground: Math.floor(roll() * GROUNDS), cut: Math.floor(roll() * CUTS) }];
  }));
  const sum = SHELVES.reduce((all, [weight, names]) => all + weight * alike(names, looks), 0);
  if (sum < best.sum) best = { sum, start };
}
console.log(best.start);
