// The arcade's server, or with ?source=sample a stand-in made in this page (sample.js).
import { sample } from './sample.js';

const store = {
  get(k) {
    try {
      return localStorage.getItem(`arcade.${k}`);
    } catch {
      return null;
    }
  },
  set(k, v) {
    try {
      localStorage.setItem(`arcade.${k}`, v);
    } catch {}
  },
};
export const isSample = new URLSearchParams(location.search).get('source') === 'sample';
const fresh = () => [...crypto.getRandomValues(new Uint8Array(24))].map((b) => 'abcdefghjkmnpqrstuvwxyz23456789'[b % 31]).join('');
/** This device: its id (others see only `shown`, so nobody else can stop its builds), the name its player picked, and whether it's muted. */
export const me = {
  device:
    store.get('device') ??
    (() => {
      const d = fresh();
      store.set('device', d);
      return d;
    })(),
  get shown() {
    return this.device.slice(0, 8);
  },
  get name() {
    return store.get('name') ?? '';
  },
  set name(v) {
    store.set('name', v);
  },
  get muted() {
    return store.get('muted') === '1';
  },
  set muted(v) {
    store.set('muted', v ? '1' : '0');
  },
};

const call = async (path, body) => {
  const r = await fetch(
    path,
    body === undefined
      ? {}
      : { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ device: me.device, ...body }) },
  );
  const data = await r.json().catch(() => ({}));
  if (!r.ok) throw Object.assign(new Error(data.error || 'The arcade did not answer.'), { status: r.status });
  return data;
};
const real = {
  shelf: () => call('/api/shelf'),
  game: (id) => call(`/api/games/${encodeURIComponent(id)}`),
  played: (id) => call(`/api/games/${encodeURIComponent(id)}/played`, {}),
  score: (id, name, score) => call(`/api/games/${encodeURIComponent(id)}/scores`, { name, score }),
  build: (id) => call(`/api/jobs/${encodeURIComponent(id)}`),
  make: ({ request, maker, parent, broke }) => call('/api/jobs', { request, maker, parent, broke }),
  stop: (id) => call(`/api/jobs/${id}/stop`, {}),
  plate: (id, plate) => call(`/api/jobs/${id}/plate`, { plate }),
  claim: (id) => call(`/api/jobs/${id}/claim`, {}),
  alive: (id, lease) => call(`/api/jobs/${id}/alive`, { lease }),
  report: (id, body) => call(`/api/jobs/${id}/report`, body),
  /** on(event, data): hello {jobs}, job {…}, text {id, add}, shelf {game}, and lost / back when the line drops. */
  listen(on) {
    let es,
      down = false;
    const start = () => {
      es = new EventSource('/api/events');
      for (const t of ['hello', 'job', 'text', 'shelf'])
        es.addEventListener(t, (e) => {
          if (t === 'hello' && down) {
            down = false;
            on('back', {});
          }
          on(t, JSON.parse(e.data));
        });
      es.onerror = () => {
        if (!down) {
          down = true;
          on('lost', {});
        }
        if (es.readyState === 2) {
          es.close();
          setTimeout(start, 3000);
        }
      };
    };
    start();
    return () => es.close();
  },
};
export const api = isSample ? sample : real;
