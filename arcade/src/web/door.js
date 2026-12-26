// The door frame: scores are pencilled on it, like children's heights. The higher the score, the higher the mark.
import { html, put } from './dom.js';
import { number } from './words.js';

/** Where each mark goes, from 0 to `room`: by its score, but never on top of another. */
function heights(rows, room, gap) {
  const hi = rows[0].score,
    lo = Math.min(rows.at(-1).score, hi * 0.3),
    y = rows.map((r) => (hi === lo ? 0 : ((hi - r.score) / (hi - lo)) * room));
  for (let i = 1; i < y.length; i++) y[i] = Math.max(y[i], y[i - 1] + gap);
  let end = room;
  for (let i = y.length - 1; i >= 0; i--) {
    y[i] = Math.min(y[i], end);
    end = y[i] - gap;
  }
  return y;
}
/** When there are more marks than room: the top ones, mine, and whoever is just above me. */
function few(rows, most) {
  if (rows.length <= most) return rows;
  const me = rows.findIndex((r) => r.me);
  if (me < most) return rows.slice(0, most);
  return [...rows.slice(0, Math.max(1, most - 2)), ...rows.slice(me - 1, me + 1)].slice(-most);
}

/** Draw `rows` ({ name, score, me }, highest first) on the frame `el`. Returns a function that draws others. */
export function jamb(el, signal) {
  let rows = [],
    drawn = '';
  const draw = () => {
    const room = el.querySelector('.marks'),
      unit = parseFloat(getComputedStyle(el).getPropertyValue('--gap')) * parseFloat(getComputedStyle(document.documentElement).fontSize),
      H = room.clientHeight;
    if (!H) return;
    const key = JSON.stringify([rows, H, unit]);
    if (key === drawn) return;
    drawn = key;
    if (!rows.length) return put(room, html`<li class="none">No marks yet.<br />The first is yours.</li>`);
    const list = few(rows, Math.max(3, Math.floor(H / unit) + 1)),
      y = heights(list, H, unit),
      me = list.findIndex((r) => r.me),
      above = me - 1;
    put(
      room,
      html`${list.map(
        (r, i) =>
          html`<li class="${r.me ? 'me' : ''}${i === above && me > 0 ? ' next' : ''}" style="top:${y[i].toFixed(0)}px">
            <span>${r.name || 'you'}</span> <b>${number(r.score)}</b>
          </li>`,
      )}
      ${me > 0 && html`<li class="to-go" aria-hidden="true" style="top:${y[above].toFixed(0)}px;height:${(y[me] - y[above]).toFixed(0)}px"></li>`}`,
    );
  };
  put(el, html`<ol class="marks" aria-label="Scores"></ol>`);
  const eyes = new ResizeObserver(draw);
  eyes.observe(el);
  signal.addEventListener('abort', () => eyes.disconnect());
  return (next) => {
    rows = next;
    draw();
  };
}

/** This go among everyone's best. My own better score, if I have one, stays on the frame under my name. A tie goes to whoever was first. */
export function withMe(board, score, name) {
  const others = board.filter((s) => !(s.name === name && s.score <= score)).map((s) => ({ name: s.name, score: s.score }));
  return [...others, { name, score, me: true }].sort((a, b) => b.score - a.score || Number(!!a.me) - Number(!!b.me));
}
export function chase(rows, name) {
  const at = rows.findIndex((r) => r.me),
    me = rows[at],
    next =
      rows
        .slice(0, at)
        .reverse()
        .find((r) => r.name !== name) ?? null,
    own = rows.slice(0, at).find((r) => r.name === name);
  if (next && (!own || next.score <= own.score)) return `${number(next.score - me.score + 1)} more and you pass ${next.name}.`;
  if (own) return `${number(own.score - me.score + 1)} more and you beat your own best.`;
  if (!next && rows.length > 1) return `The highest mark on the frame. Next is ${rows[at + 1].name}, with ${number(rows[at + 1].score)}.`;
  return 'The first mark on the frame.';
}
