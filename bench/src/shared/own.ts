// Tasks people add themselves: a prompt, and what a right answer holds.
import { clip, dates, has, numbers, plain, times } from './checks';
import type { Check, Task } from './types';

export interface OwnTask { id: number; prompt: string; holds: string[]; lacks: string[] }

const NUMBER = /^[£$€]?-?\d[\d,]*(?:\.\d+)?$/;
const PER_CENT = /^\d[\d,]*(?:\.\d+)?\s*(?:%|per ?cent)$/i;
const TIME = /^\d{1,2}(?::\d{2}\s*(?:[ap]\.?m\.?)?|(?:\.\d{2})?\s*[ap]\.?m\.?)$/i;
/**
 * Whether the answer holds one thing. A time, a date, a number or a percentage is found however it's written; anything,
 * those too, as the same whole words.
 */
export function found(answer: string, thing: string): boolean {
  return thing.split('|').map((w) => w.trim()).filter(Boolean).some((w) => {
    if (!NUMBER.test(w) && has(answer, w)) return true;
    if (TIME.test(w)) { const want = times(w)[0] ?? []; return times(answer).some((t) => t.some((m) => want.includes(m))); }
    // numbers() leaves out the ones in dates, but a year may be just what was asked for. The 5 in 3.5 never is.
    if (NUMBER.test(w)) {
      const alone = /^\d+$/.test(w) && new RegExp(`(?<![\\p{L}\\p{N}.,-])${w}(?![\\p{L}\\p{N}]|[.,]\\d)`, 'u').test(plain(answer));
      const said = w.includes('-') ? answer.replace(/\b(?:minus|negative) /gi, '-') : answer;
      return alone || numbers(said).some((n) => same(n, numbers(w)[0]!));
    }
    // The last number before each "%" or "per cent".
    if (PER_CENT.test(w)) return plain(answer).split(/\s*(?:%|\bper ?cent\b)/i).slice(0, -1).some((before) => same(numbers(before).at(-1)!, numbers(w)[0]!));
    const day = dates(w)[0];
    return !!day && !/[^\p{L}\p{N}\s,./-]/u.test(w) && w.split(/\s+/).length <= 5 &&
      dates(answer).some((d) => d[1] === day[1] && d[2] === day[2] && (!d[0] || !day[0] || d[0] === day[0]));
  });
}

const same = (x: number, y: number) => Math.abs(x - y) < 1e-9;

export const ownCheck = (t: Pick<OwnTask, 'holds' | 'lacks'>): Check => (a) => {
  if (!plain(a.text)) return { ok: false, why: 'It gave no answer.' };
  const missing = t.holds.find((h) => !found(a.text, h));
  if (missing) return { ok: false, why: `It left out “${clip(missing)}”.` };
  const said = t.lacks.find((h) => found(a.text, h));
  return said ? { ok: false, why: `It said “${clip(said)}”.` } : { ok: true, why: 'Right.' };
};

export const asTask = (t: OwnTask): Task => ({
  id: `own.${t.id}`, kind: 'own', title: clip(t.prompt.replace(/\s+/g, ' ').trim(), 48), messages: [{ role: 'user', content: t.prompt }],
  want: [t.holds.length ? `Holds ${t.holds.join(', ')}` : '', t.lacks.length ? `doesn’t say ${t.lacks.join(', ')}` : ''].filter(Boolean).join('; '),
  check: ownCheck(t),
});

/** How many tasks of one's own there may be. Each is asked three times of each model. */
export const MOST_OWN = 40;
/** A prompt someone pasted, made safe to keep: trimmed, and a sane size. Text says what's wrong. */
export function readOwn(v: any): Omit<OwnTask, 'id'> | string {
  const list = (x: unknown) => (Array.isArray(x) ? x : []).filter((s): s is string => typeof s === 'string').map((s) => s.trim()).filter(Boolean);
  const prompt = typeof v?.prompt === 'string' ? v.prompt.trim() : '', holds = list(v?.holds), lacks = list(v?.lacks);
  if (!prompt) return 'Paste a prompt first.';
  if (prompt.length > 60_000) return 'That prompt is over 60,000 characters. Try a shorter one.';
  if (!holds.length && !lacks.length) return 'Say at least one thing a right answer holds.';
  if (holds.length + lacks.length > 20 || [...holds, ...lacks].some((s) => s.length > 200)) return 'Up to 20 things, 200 characters each.';
  return { prompt, holds, lacks };
}
