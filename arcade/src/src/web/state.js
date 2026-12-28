// What the page knows: the shelf, the builds, and whether the arcade can be reached. Screens listen for
// what they show and are told only what changed. It also sees to it that a finished file gets tried.
import { api, me } from './api.js';
import { isSample, kept } from './kept.js';
import { tryOut } from './trial.js';

export const state = {
  games: [],
  byId: new Map(),
  jobs: new Map(),
  names: [],
  took: [],
  model: { here: true, name: '' },
  loaded: false,
  lost: false,
  playing: false,
  /** server clock minus this one, in ms */ ahead: 0,
};
const ears = new Map();
/** Types: shelf {changed: ids|null}, job {job, was}, text {id, add}, peek {id, pic}, line {lost}. */
export function on(type, fn, signal) {
  if (!ears.has(type)) ears.set(type, new Set());
  ears.get(type).add(fn);
  signal?.addEventListener('abort', () => ears.get(type).delete(fn));
}
const tell = (type, data) => {
  for (const fn of [...(ears.get(type) ?? [])])
    try {
      fn(data);
    } catch (e) {
      console.error(e);
    }
};

export const now = () => Date.now() + state.ahead;
export const live = (j) => !['ready', 'failed', 'stopped'].includes(j.state);
/** Ordered or made on this device: a build or a game. */
export const mine = (j) => j.device === me.shown;
/** Nothing heard for a while from a model that should be talking. */
const QUIET = 8000;
export const isQuiet = (j) => ['thinking', 'writing', 'mending'].includes(j.state) && now() - Math.max(j.heard ?? 0, j.stage) > QUIET;

/* ---------- the shelf ---------- */
let asking = null,
  stale = false;
/** Ask for the shelf again. Several askers share one answer. */
export function refresh() {
  if (asking) {
    stale = true;
    return asking;
  }
  asking = api
    .shelf()
    .then((s) => {
      const before = new Map(state.games.map((g) => [g.id, JSON.stringify([g.top, g.plate, g.title])])),
        first = !state.loaded;
      Object.assign(state, { games: s.games, names: s.names, took: s.took, model: s.model, loaded: true });
      state.byId = new Map(s.games.map((g) => [g.id, g]));
      for (const j of s.jobs) hear(j);
      // a game that was taken down leaves nothing to look at
      for (const j of state.jobs.values()) if (mine(j) && before.has(j.game) && !state.byId.has(j.game)) look(j.id);
      const same = !first && before.size === s.games.length && s.games.every((g) => before.has(g.id));
      const changed = s.games.filter((g) => before.get(g.id) !== JSON.stringify([g.top, g.plate, g.title])).map((g) => g.id);
      tell('shelf', { changed: same ? changed : null });
    })
    .finally(() => {
      asking = null;
      if (stale) {
        stale = false;
        refresh().catch(() => {});
      }
    });
  return asking;
}
let soon = 0;
const refreshSoon = () => {
  clearTimeout(soon);
  soon = setTimeout(() => refresh().catch(() => {}), 250);
};

/* ---------- builds ---------- */
/** What the server says of a build. News can overtake other news on the way, so older news is dropped. */
export function hear(job) {
  const was = state.jobs.get(job.id);
  if (was?.stamp > job.stamp) return;
  state.jobs.set(job.id, job);
  tell('job', { job, was });
  offer(job);
}
/** A build on the way, my own first, then the one nearest its end. Finished ones of mine count until looked at. */
const seen = new Set(kept.get('seen', []));
export const look = (id) => {
  if (!seen.has(id)) {
    seen.add(id);
    kept.set('seen', [...seen].slice(-60));
    tell('job', { job: state.jobs.get(id), was: null });
  }
};
export const mineNow = () =>
  [...state.jobs.values()]
    .filter((j) => mine(j) && (live(j) || (!seen.has(j.id) && j.state !== 'stopped')))
    .sort((a, b) => Number(live(a)) - Number(live(b)) || a.made - b.made);
export const allLive = () => [...state.jobs.values()].filter(live).sort((a, b) => (a.place || 0) - (b.place || 0) || a.made - b.made);

/* ---------- trying out: the maker's own device first, another only when that one is gone ---------- */
const OTHERS = 13_000,
  PATIENCE = 20_000; // a game in play is not disturbed for a while
async function offer(job) {
  if (isSample || job.state !== 'trying' || job.tried) return;
  const waited = now() - job.stage;
  if (!mine(job) && waited < OTHERS) return;
  if (state.playing && waited < PATIENCE) return;
  if (document.hidden && !mine(job)) return;
  await tryOut(job, {
    peek: (p) => {
      if (ears.get('peek')?.size) tell('peek', { id: job.id, ...p });
      else p.pic.close();
    },
  });
}

/* ---------- the line to the server ---------- */
async function setClock() {
  // a phone's clock can be minutes off, and every time here is the server's
  try {
    const t = Date.now(),
      r = await fetch('/healthz', { cache: 'no-store' }),
      d = Date.parse(r.headers.get('date'));
    if (d) state.ahead = d + 500 - (t + Date.now()) / 2;
  } catch {}
}
export function begin() {
  if (!isSample) setClock();
  setInterval(() => {
    for (const j of state.jobs.values()) offer(j);
  }, 3000);
  setInterval(() => {
    if (!document.hidden && !state.playing) refreshSoon();
  }, 60_000);
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) {
      refreshSoon();
      if (!isSample) setClock();
    }
  });
  api.listen((type, d) => {
    if (type === 'hello') {
      const here = new Set(d.jobs.map((j) => j.id));
      for (const id of state.jobs.keys()) if (!here.has(id)) state.jobs.delete(id);
      for (const j of d.jobs) {
        const was = state.jobs.get(j.id);
        if (was) was.stamp = 0; // a server that started again may count from an earlier time
        hear(j);
      }
    } else if (type === 'job') {
      const was = state.jobs.get(d.id);
      hear(d);
      if (was && (was.note === 'away') !== (d.note === 'away')) refreshSoon();
    } else if (type === 'text') {
      const j = state.jobs.get(d.id);
      if (j) j.heard = now();
      tell('text', d);
    } else if (type === 'shelf') refreshSoon();
    else if (type === 'lost') {
      state.lost = true;
      tell('line', { lost: true });
    } else if (type === 'back') {
      state.lost = false;
      tell('line', { lost: false });
      refreshSoon();
    }
  });
  return refresh();
}
