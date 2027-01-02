// What a model is called, and the values that run it.
import type { ModelFacts } from './types';

const QUANT = /[-_.](?:UD-|iMat-|i1-)?(?:I?Q\d+(?:_[A-Z0-9]+)*|BF16|F16|F32|MXFP4|NF4)$/i;
/** "someone/Kestrel-30B-A3B-Instruct-GGUF:UD-Q4_K_XL" is Kestrel 30B A3B. */
export function shortName(id: string): string {
  const base = id.split('/').at(-1)!.split(':')[0]!.replace(/\.gguf$/i, '').replace(/[-_.]gguf$/i, '').replace(QUANT, '')
    .replace(/[-_](?:instruct|it|chat|qat)\b/gi, '').replace(/[-_]+/g, ' ').trim();
  return base || id;
}
export const quantOf = (m: ModelFacts) => m.id.match(/:([\w-]+)$/)?.[1] ?? m.id.replace(/\.gguf$/i, '').match(QUANT)?.[0].slice(1) ?? m.quant;

/** The server's name for a setting, as words. */
const spoken = (k: string) => k.replaceAll('_', ' ');
/** 32768 as 32 768. In some countries a comma there means a fraction, in others a point, and the server writes some of these without knowing where. */
export const grouped = (n: number) => String(n).replace(/\B(?=(?:\d{3})+$)/g, '\u202f');
export const list = (x: string[]) => (x.length < 2 ? x.join('') : `${x.slice(0, -1).join(', ')} and ${x.at(-1)}`);

const WAYS = [(m: ModelFacts) => shortName(m.id), (m: ModelFacts) => `${shortName(m.id)} ${quantOf(m) ?? ''}`.trim(),
  (m: ModelFacts) => `${shortName(m.id)} ${quantOf(m) ?? ''} (${m.context ?? '?'})`.replace(/ +/g, ' ')];
/** A name for each that a reader can tell from the others': with its quant, its context, its sampling or its turn where the plain name isn't enough. */
export function namesOf(all: { id: number; model: ModelFacts }[]): Map<number, string> {
  const out = new Map<number, string>();
  for (const r of all) {
    const alike = all.filter((o) => shortName(o.model.id) === shortName(r.model.id));
    const differ = Object.keys(r.model.sampling ?? {}).filter((k) => alike.some((o) => o.model.sampling && o.model.sampling[k] !== r.model.sampling![k]));
    const ways = [...WAYS, ...(differ.length === 1 ? [(m: ModelFacts) => `${shortName(m.id)} (${spoken(differ[0]!)} ${m.sampling?.[differ[0]!] ?? '?'})`] : [])];
    const way = ways.find((w) => alike.every((o) => o.id === r.id || w(o.model) !== w(r.model)));
    const plain = ways.find((w) => alike.some((o) => w(o.model) !== w(r.model))) ?? WAYS[0]!;
    const turn = alike.filter((o) => plain(o.model) === plain(r.model)).map((o) => o.id).sort((p, q) => p - q).indexOf(r.id) + 1;
    out.set(r.id, way ? way(r.model) : `${plain(r.model)}, run ${turn}`);
  }
  return out;
}

/** A context fitted to free memory comes out a little different each time, which makes it no other model. */
const near = (a: number, b: number) => Math.abs(a - b) <= 0.1 * Math.max(a, b);
/** What is different about `to`, told from `from`. A fact that one look couldn't read says nothing. */
export function changes(from: ModelFacts, to: ModelFacts): string[] {
  const other = (k: 'quant' | 'params' | 'bytes' | 'template') => !!from[k] && !!to[k] && from[k] !== to[k], { sampling: x = {} } = from, { sampling: y = {} } = to;
  return [
    ...(other('quant') ? [`${to.quant} instead of ${from.quant}`] : other('params') || other('bytes') ? ['another file'] : []),
    ...(from.context && to.context && !near(from.context, to.context) ? [`room for ${grouped(to.context)} tokens instead of ${grouped(from.context)}`] : []),
    ...Object.keys(x).filter((k) => k in y && x[k] !== y[k]).map((k) => `${spoken(k)} ${y[k]} instead of ${x[k]}`),
    ...(other('template') ? ['another chat template'] : []),
  ];
}
/** Whether two looks saw the same model, run the same way. */
export const sameModel = (a: ModelFacts, b: ModelFacts) => a.id === b.id && !changes(a, b).length;

/** Whether a server gave nothing but the name, which stays when another model is put behind it. A router says more once it has loaded one. */
export const onlyNamed = (m: ModelFacts) => !m.router && !(m.bytes || m.params || m.quant || m.context || m.path || m.build || m.sampling || m.template);

/** What llama-server's cache calls a file it fetched: owner, repository, file. */
const CACHED = /models--([\w.-]+?)--([\w.-]+)\/snapshots\/[^/]+\/(?:.*\/)?([^/]+)\.gguf$/i;
/**
 * owner/repository:quant, as llama-server's -hf takes it. Where its cache put the file comes first: an alias can look like
 * a repository and be over another one's file.
 */
export function repoOf(m: ModelFacts): string | null {
  const [, owner, name, file] = m.path?.match(CACHED) ?? [];
  if (owner) {
    // Without a quant the server would fetch its usual one, which may not be the file that was measured.
    const repo = `${owner}/${name}`, quant = file!.replace(/-\d{5}-of-\d{5}$/, '').match(QUANT)?.[0].slice(1);
    return quant ? `${repo}:${quant}` : m.id.startsWith(`${repo}:`) ? m.id : repo;
  }
  if (!/^[\w.-]+\/[\w.-]+(?::[\w.-]+)?$/.test(m.id) || /^\.|\.gguf$/i.test(m.id)) return null;
  // Older servers keep it as owner_repository_file.gguf. Any other file is one the id says nothing about.
  if (m.path && !m.path.includes(m.id.split(':')[0]!.replace('/', '_'))) return null;
  // Other servers name models owner/name too, after repositories that llama.cpp can't read.
  return m.build || /gguf/i.test(m.id) ? m.id : null;
}

/** The sampling that llama-server takes from its environment. */
const FROM_ENV = ['temperature', 'top_k', 'top_p', 'min_p', 'repeat_penalty', 'presence_penalty', 'frequency_penalty'];
/**
 * The entry's values that make `llama-cpp` run this model with the room for a chat it was measured with, which that app
 * gives to one chat. Against the same model set up differently, they hold what made the difference too.
 */
export function valuesFor(m: ModelFacts, other?: ModelFacts): string | null {
  const repo = repoOf(m);
  if (!repo) return null;
  const twin = other?.id === m.id ? FROM_ENV.filter((k) => m.sampling && k in m.sampling && other.sampling?.[k] !== m.sampling[k]) : [];
  const env = [`LLAMA_ARG_HF_REPO: ${repo}`, ...(m.context ? [`LLAMA_ARG_CTX_SIZE: "${m.context}"`] : []), ...twin.map((k) => `LLAMA_ARG_${k.toUpperCase()}: "${m.sampling![k]}"`)];
  return ['values:', '  controllers:', '    llama-cpp:', '      containers:', '        llama:', '          env:', ...env.map((l) => `            ${l}`)].join('\n');
}
