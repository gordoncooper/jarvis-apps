// Answers that tried to fool the checks. Text, or tool calls as [name, args].
import type { Answer } from '../src/shared/types';

export type Try = string | { text?: string; calls: [string, unknown][] };
/** By task id. `right` holds the plain answer first, then ones that look odd; `wrong`, ones that look right. */
export type Tried = Record<string, { right: [Try, Try, ...Try[]]; wrong: [Try, Try, Try, ...Try[]] }>;

export const asAnswer = (t: Try): Answer =>
  typeof t === 'string'
    ? { text: t, calls: [] }
    : { text: t.text ?? '', calls: t.calls.map(([name, args]) => ({ name, args, raw: JSON.stringify(args) })) };
