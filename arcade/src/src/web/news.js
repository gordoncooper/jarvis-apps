// What the page says outside its rooms: the browser's tab, and the dark line at the foot of every room.
import { say } from './dom.js';

let room = 'Arcade',
  news = '';
const write = () => {
  document.title = news || room;
};
/** What the tab says: the room you're in. */
export const title = (words) => {
  room = words ? `${words} · Arcade` : 'Arcade';
  write();
};
/** And what it says instead while there's something you haven't seen. */
export const headline = (words) => {
  news = words;
  write();
};

const line = document.getElementById('notice');
let timer = 0;
export const hush = () => {
  clearTimeout(timer);
  line.classList.remove('up');
};
/** The dark line says this, `after` a while, and until hush(), or only for a while (`stay`). In ms. */
export function notice(words, { after = 0, stay = 0 } = {}) {
  clearTimeout(timer);
  timer = setTimeout(() => {
    say(line, words);
    line.classList.add('up');
    if (stay) timer = setTimeout(hush, stay);
  }, after);
}
