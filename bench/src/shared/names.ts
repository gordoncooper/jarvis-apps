// What a model is called, and the values that run it.
import type { ModelFacts } from './types';

const QUANT = /[-_.](?:UD-|iMat-|i1-)?(?:I?Q\d+(?:_[A-Z0-9]+)*|BF16|F16|F32|MXFP4|NF4)$/i;
/** "unsloth/Kestrel-30B-A3B-Instruct-GGUF:UD-Q4_K_XL" is Kestrel 30B A3B. */
export function shortName(id: string): string {
  const base = id.split('/').at(-1)!.split(':')[0]!.replace(/\.gguf$/i, '').replace(/[-_.]gguf$/i, '').replace(QUANT, '')
    .replace(/[-_](?:instruct|it|chat|qat)\b/gi, '').replace(/[-_]+/g, ' ').trim();
  return base || id;
}
export const quantOf = (m: ModelFacts) => m.id.match(/:([\w-]+)$/)?.[1] ?? m.id.replace(/\.gguf$/i, '').match(QUANT)?.[0].slice(1) ?? m.quant;

/** A name for each that a reader can tell from the others': with its quant, its context or its turn where the plain name isn't enough. */
export function namesOf(all: { id: number; model: ModelFacts }[]): Map<number, string> {
  const ways = [(m: ModelFacts) => shortName(m.id), (m: ModelFacts) => `${shortName(m.id)} ${quantOf(m) ?? ''}`.trim(),
    (m: ModelFacts) => `${shortName(m.id)} ${quantOf(m) ?? ''} (${m.context ?? '?'})`.replace(/ +/g, ' ')];
  const out = new Map<number, string>();
  for (const r of all) {
    const alike = all.filter((o) => shortName(o.model.id) === shortName(r.model.id));
    const way = ways.find((w) => alike.every((o) => o.id === r.id || w(o.model) !== w(r.model)));
    const plain = ways.find((w) => alike.some((o) => w(o.model) !== w(r.model))) ?? ways[0]!;
    const turn = alike.filter((o) => plain(o.model) === plain(r.model)).map((o) => o.id).sort((p, q) => p - q).indexOf(r.id) + 1;
    out.set(r.id, way ? way(r.model) : `${plain(r.model)}, run ${turn}`);
  }
  return out;
}

/** owner/repository:quant, as llama-server's -hf takes it: from the model's id, or from where its cache put the file. */
export function repoOf(m: ModelFacts): string | null {
  // Other servers name models owner/name too, after repositories that llama.cpp can't read.
  if (/^[\w.-]+\/[\w.-]+(?::[\w.-]+)?$/.test(m.id) && !/^\.|\.gguf$/i.test(m.id) && (m.build || /gguf/i.test(m.id))) return m.id;
  const cached = m.path?.match(/models--([\w.-]+?)--([\w.-]+)\/snapshots\/[^/]+\/(?:.*\/)?([^/]+)\.gguf$/i);
  if (!cached) return null;
  const quant = cached[3]!.replace(/-\d{5}-of-\d{5}$/, '').match(QUANT)?.[0].slice(1);
  return `${cached[1]}/${cached[2]}${quant ? `:${quant}` : ''}`;
}

/** The entry's values that make `llama-cpp` run this model with the room for a chat it was measured with. That app gives one chat all of it. */
export function valuesFor(m: ModelFacts): string | null {
  const repo = repoOf(m);
  if (!repo) return null;
  const env = [`LLAMA_ARG_HF_REPO: ${repo}`, ...(m.context ? [`LLAMA_ARG_CTX_SIZE: "${m.context}"`] : [])];
  return ['values:', '  controllers:', '    llama-cpp:', '      containers:', '        llama:', '          env:', ...env.map((l) => `            ${l}`)].join('\n');
}
