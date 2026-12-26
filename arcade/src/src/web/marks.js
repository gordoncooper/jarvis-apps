// The marks on the door frame, before anyone draws them: this go among everyone's best, and what's left to beat.
import { number } from './words.js';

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
