// What the server, the page and the tests all speak.

export const KINDS = ['tools', 'facts', 'rules', 'long', 'sums', 'json', 'image', 'own'] as const;
export type Kind = (typeof KINDS)[number];

/** Each kind of job, as the page names it. */
export const KIND_NAMES: Record<Kind, { name: string; about: string }> = {
  tools: { name: 'Using tools', about: 'timers, calendars and messages, with the right details' },
  facts: { name: 'Pulling out facts', about: 'the one detail that matters, from everyday text' },
  rules: { name: 'Following instructions', about: 'doing it exactly the way you asked' },
  long: { name: 'Finding things', about: 'one line in a very long document' },
  sums: { name: 'Sums and logic', about: 'money, time, sharing out and working out' },
  json: { name: 'Tidy data', about: 'JSON that another program can read' },
  image: { name: 'Reading pictures', about: 'labels, screens, notices and charts' },
  own: { name: 'Your own', about: 'the tasks you added' },
};

/** The lengths a question is timed at, and whether it opens a chat or follows on in one. */
export const SIZES = ['short', 'middling', 'long'] as const;
export type Size = (typeof SIZES)[number];
export type Turn = 'new' | 'then';

export interface ToolCall { name: string; args: unknown; raw: string }

/** What a model said, thinking apart. */
export interface Answer { text: string; calls: ToolCall[] }

export interface Mark { ok: boolean; why: string }
export type Check = (a: Answer) => Mark;

export interface Msg {
  role: 'system' | 'user' | 'assistant' | 'tool';
  content: string;
  tool_calls?: { id: string; type: 'function'; function: { name: string; arguments: string } }[];
  tool_call_id?: string;
}

export interface Tool {
  type: 'function';
  function: { name: string; description: string; parameters: Record<string, unknown> };
}

export interface Task {
  /** '<kind>.<slug>', never reused. */
  id: string;
  kind: Kind;
  /** Three to six words, for the list. */
  title: string;
  messages: Msg[];
  tools?: Tool[];
  /** A file in images/, shown to the model with the last user message. */
  image?: string;
  /** In plain words, what a right answer holds. */
  want: string;
  check: Check;
}

/** What a server says about a model. Missing facts are ones it didn't give. */
export interface ModelFacts {
  id: string;
  params?: number;
  bytes?: number;
  quant?: string;
  /** Tokens one chat can hold. */
  context?: number;
  slots?: number;
  path?: string;
  build?: string;
  /** Whether it can be shown a picture. Left out when the server doesn't say, and then it isn't. */
  vision?: boolean;
  /** How it samples when nobody says otherwise, by the server's own names for it. */
  sampling?: Record<string, number | string>;
  /** A short mark of its chat template. */
  template?: string;
  /** One of several on a server that loads models as they're asked for. */
  router?: boolean;
}
