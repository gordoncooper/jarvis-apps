import type { Api } from '../shared/state';

async function call<T>(path: string, body?: unknown): Promise<T> {
  const res = await fetch(`/api/${path}`, body === undefined ? {} : { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
  const v = await res.json().catch(() => null);
  if (!res.ok) throw new Error(v?.error ?? `Bench answered with error ${res.status}.`);
  return v as T;
}
const pair = (a: number, b: number) => `a=${a}&b=${b}`;

export const server: Api = {
  state: () => call('state'),
  compare: (a, b) => call(`compare?${pair(a, b)}`),
  lines: (a, b) => call(`lines?${pair(a, b)}`),
  detail: (a, b, hash) => call(`detail?${pair(a, b)}&hash=${encodeURIComponent(hash)}`),
  start: (w) => call('start', w),
  stop: () => call('stop', {}),
  resume: () => call('resume', {}),
  blind: (a, b) => call(`blind?${pair(a, b)}`),
  pick: (a, b, hash, pick) => call('pick', { a, b, hash, pick }),
  addOwn: (t) => call('own', t),
  dropOwn: (id) => call('own/drop', { id }),
};
