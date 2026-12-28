// Timing an answer the way the person waiting for it would.
import { words } from '../shared/checks';
import type { Msg, Size } from '../shared/types';
import { followUp, newChat } from '../tasks/speed';
import { NoAnswer, type Said } from './models';
import type { TimingRow } from './store';

/** The most tokens any answer may take, thinking included: some three minutes of someone's patience on a home card. */
export const MOST = 8192;
const TRIES = 3;
/** Faster than any card writes: words that came in one burst, which says nothing about its pace. */
const BURST = 2000;

/** How much of the prompt the server remembered. Null when it doesn't say. */
export const remembered = (s: Said) => (s.prompt ? s.prompt.remembered / Math.max(1, s.prompt.read + s.prompt.remembered) : null);
/**
 * Whether the server met this chat for the first time. `same` is how many tokens every chat with this model opens with,
 * from its template: a few for most, five hundred for some, and always read already.
 */
const isNew = (s: Said, same: number) => !s.prompt || s.prompt.remembered <= same + 8 || remembered(s)! < 0.1;

/** Milliseconds this answer waited behind something else: what we felt, less what the server says reading took. */
export const queued = (s: Said) => {
  if (!s.server || s.held) return 0;
  return s.at.sign - s.server.promptMs - s.server.answerMs / Math.max(1, s.server.tokens);
};
const heldUp = (s: Said) => s.crowded || queued(s) > Math.max(300, 0.25 * (s.server?.promptMs ?? 0));

/**
 * Seconds to the first word and words a second after it. Words, not tokens: models cut words up differently. When
 * something between us and the server held the answer back until it was whole, its arrival says nothing, and the
 * server's own clock is used instead; without one, the pace stays unknown (0).
 */
export function pace(s: Said): Pick<TimingRow, 'first' | 'thinking' | 'pace' | 'words' | 'clock'> {
  const n = words(s.text).length, rate = (Math.max(1, n - 1) * 1000) / Math.max(1, s.at.last - s.at.word);
  // Faster than any card, and than the server says it wrote: they came all at once, however short the answer.
  if (s.held || (s.server && rate > BURST && rate > (3000 * n) / Math.max(1, s.server.answerMs))) {
    const { promptMs, answerMs } = s.server!, thought = s.thinking.length / Math.max(1, s.thinking.length + s.text.length);
    const saying = answerMs * (1 - thought);
    return { first: (promptMs + answerMs * thought) / 1000, thinking: (answerMs * thought) / 1000, pace: n / Math.max(0.001, saying / 1000), words: n, clock: 'server' };
  }
  return { first: s.at.word / 1000, thinking: (s.at.word - s.at.sign) / 1000, pace: !s.server && rate > BURST ? 0 : rate, words: n, clock: 'felt' };
}

/**
 * One new chat and its follow-up. An answer that queued behind someone else, or shared the card with them, is asked
 * again; if it always does, that's how this server is, and the quickest is kept. A "new" chat the server already knew is
 * never kept as new.
 */
export async function time(size: Size, run: number, round: number, same: number, askIt: (messages: Msg[]) => Promise<Said>, now = Date.now): Promise<TimingRow[]> {
  let best: { rows: TimingRow[]; delay: number } | null = null;
  const said = async (chat: Msg[]) => {
    const s = await askIt(chat);
    if (!s.text.trim()) throw new NoAnswer('no use', 'It never got to an answer.');
    return s;
  };
  for (let go = 0; go < TRIES; go++) {
    const at = now(), chat = newChat(size, crypto.randomUUID());
    let first: Said, then: Said;
    try {
      first = await said(chat);
      if (!isNew(first, same)) continue;
      then = await said(followUp(size, chat, first.text));
    } catch (e) {
      if (best && e instanceof NoAnswer) break;
      throw e;
    }
    const row = (turn: 'new' | 'then', s: Said): TimingRow => ({
      run, size, round, turn, ...pace(s), read: s.prompt?.read ?? null, remembered: s.prompt?.remembered ?? null, ms: s.at.done, at,
    });
    const delay = Math.max(queued(first), queued(then)) + (first.crowded || then.crowded ? 1e6 : 0);
    if (!best || delay < best.delay) best = { rows: [row('new', first), row('then', then)], delay };
    // Forgetting the chat between two of its messages is someone else's doing the first time, and the server's nature the
    // third. A short one tells nothing: it is mostly the answer, and a template may drop the thinking from it.
    const forgot = size !== 'short' && remembered(then) !== null && remembered(then)! < 0.5;
    if (!heldUp(first) && !heldUp(then) && !forgot) break;
  }
  if (!best) throw new NoAnswer('no use', 'The server says it had already read a chat it can’t have seen.');
  return best.rows;
}
