// What is asked to time an answer: a new question at three lengths, then a follow-up in the same chat.
import type { Msg, Size } from '../shared/types';
import { HANDBOOK, MINUTES } from './documents';

/** The start of a document, cut at a paragraph after about `n` words. */
const opening = (doc: string, n: number) => {
  const paras = doc.split('\n\n');
  let words = 0, i = 0;
  while (i < paras.length && words < n) words += paras[i++]!.split(/\s+/).length;
  return paras.slice(0, i).join('\n\n');
};

const ASKED: Record<Size, { paste: string; first: string; then: string }> = {
  short: {
    paste: '',
    first: 'Can I freeze cooked rice, and how do I heat it up again safely? Answer in about 120 words.',
    then: 'And what about cooked pasta? About 120 words again.',
  },
  middling: {
    paste: opening(HANDBOOK, 700),
    first: 'I’ve just joined. Going by the part above, what should I know in my first month? Answer in about 120 words.',
    then: 'What would you tell someone who only wants half a plot? About 120 words again.',
  },
  long: {
    paste: MINUTES,
    first: 'I missed the whole year. What were the main things that happened? Answer in about 120 words.',
    then: 'What’s still to be sorted out next year? About 120 words again.',
  },
};

/**
 * A chat no server has seen: its first words are unlike any other's, so nothing after them can be remembered from an
 * earlier one. Without that, a second go at the same prompt would be timed as if it were new.
 */
export function newChat(size: Size, opener: string): Msg[] {
  const q = ASKED[size];
  return [
    { role: 'system', content: `Chat ${opener}. You are a helpful assistant in someone’s home. Answer in plain sentences, without a list.` },
    { role: 'user', content: q.paste ? `${q.paste}\n\n---\n\n${q.first}` : q.first },
  ];
}
export const followUp = (size: Size, chat: Msg[], answer: string): Msg[] => [
  ...chat, { role: 'assistant', content: answer }, { role: 'user', content: ASKED[size].then },
];
