// The page: asks how things stand, and shows what follows from it.
import type { Comparison } from '../shared/compare';
import type { Api, Line, State } from '../shared/state';
import { h, put } from './dom';
import { letterFor, materials } from './level';
import { lines, own, runs } from './more';
import { alone, kinds, speed, values, verdict } from './results';
import { running, start } from './run';
import { server } from './api';
import { taste } from './taste';

const query = new URLSearchParams(location.search), sampled = query.get('source') === 'sample';
const main = document.getElementById('main')!, live = document.getElementById('live')!, pairButton = document.getElementById('pair')!;
document.body.prepend(materials());

let api: Api = server;
let state: State | null = null, pair: [number, number] | null = null, chosen: [number, number] | null = null;
let result: { key: string; c: Comparison; all: Line[] } | null = null;

/** Sections in the order they're read. One is drawn again only when what it shows has changed, so nothing you type is lost. */
const ORDER = ['oops', 'sample', 'top', 'verdict', 'kinds', 'speed', 'taste', 'every', 'values', 'again', 'own', 'runs'] as const;
type Name = (typeof ORDER)[number];
const places = new Map(ORDER.map((n) => [n, { el: h('div'), key: '' }]));
main.replaceChildren(...ORDER.map((n) => places.get(n)!.el));
function section(name: Name, key: unknown, draw: () => HTMLElement | null) {
  const p = places.get(name)!, k = JSON.stringify(key);
  if (p.key === k) return;
  p.key = k;
  put(p.el, draw());
}
const nothing = (...names: Name[]) => names.forEach((n) => section(n, null, () => null));

async function refresh(given?: State) {
  try {
    state = given ?? await api.state();
    nothing('oops');
    await show(state);
  } catch (e) {
    section('oops', String(e), () => h('div.wrap', h('p.oops', { role: 'alert' }, `This may be out of date. ${e instanceof TypeError ? 'Bench isn’t answering just now; this page keeps trying.' : (e as Error).message}`)));
  }
  follow();
}

const act = { stop: async () => refresh(await api.stop()), resume: async () => refresh(await api.resume()) };
let doing: ReturnType<typeof running> | null = null, mine: ReturnType<typeof own> | null = null;

async function show(s: State) {
  const job = s.job, going = job?.state === 'going', working = (id: number) => going && job.runs.some((r) => r.id === id);
  const go = async (w: Parameters<Api['start']>[0]) => { chosen = null; await refresh(await api.start(w)); scrollTo({ top: 0 }); };
  const exists = (id: number | null): id is number => s.runs.some((r) => r.id === id);
  pair = chosen && exists(chosen[0]) && exists(chosen[1]) ? chosen : exists(s.pair[0]) && exists(s.pair[1]) ? [s.pair[0], s.pair[1]] : null;
  const answered = (id: number) => s.runs.find((r) => r.id === id)!.answered;
  // Nobody looks under the cover while it runs, but an older pair can still be opened.
  const ready = pair && pair.every((id) => answered(id) > 0 && !working(id));
  const single = s.runs.length === 1 && s.runs[0]!.answered > 0 && !going ? s.runs[0]! : null;
  const measured = s.runs.some((r) => r.answered > 0), unmet = Object.values(s.seats).some((x) => !x.twin && x.models.length === 1 && !x.models[0]!.measured);
  const idle = { seats: s.seats, runs: s.runs.map((r) => [r.id, r.answered]), tasks: s.tasks, note: job?.note };

  section('sample', s.sample, () => (s.sample ? h('div.wrap', h('p.samplenote', 'A sample, with made-up models.')) : null));
  if (job && job.state !== 'done') {
    section('top', 'running', () => (doing = running(act)).el);
    doing!.update(job);
  } else if (!measured || unmet) section('top', ['start', idle], () => start(s, go));
  else nothing('top');
  if (measured && !going && !(unmet && job?.state !== 'stopped')) section('again', idle, () => start(s, go));
  else nothing('again');

  if (ready) {
    const key = JSON.stringify([pair, s.runs.map((r) => [r.id, r.answered, r.now]), s.own]);
    if (result?.key !== key) result = { key, c: await api.compare(...pair!), all: await api.lines(...pair!) };
    const { c, all } = result, judged = c.taste.left === 0;
    letterFor(c.a.name, c.b.name);
    section('verdict', [key, c.verdict], () => verdict(c, s.runs));
    if (c.verdict.call === 'early') nothing('kinds', 'speed', 'taste', 'values');
    else {
      section('kinds', key, () => kinds(c));
      section('speed', c.speed, () => speed(c));
      section('taste', [pair, judged, c.taste.of, c.a.name, c.b.name], () => taste(c, api, () => { result = null; void refresh(); }));
      section('values', [pair, c.verdict.run], () => values(c));
    }
    section('every', key, () => lines(c, all, api));
  } else if (single) {
    const c = await api.compare(single.id, single.id);
    letterFor(c.a.name, '');
    section('verdict', ['alone', single, s.own], () => alone(c));
    nothing('kinds', 'speed', 'taste', 'values', 'every');
  } else nothing('verdict', 'kinds', 'speed', 'taste', 'values', 'every');
  section('own', 'form', () => (mine = own(api, (next) => void refresh(next))).el);
  mine!.update(s);
  // While it runs the counts would change at every look, and take the pickers from under someone's hand.
  section('runs', s.runs.map((r) => [r.id, going || r.answered]), () => runs(s, pair, (a, b) => { chosen = [a, b]; void refresh().then(() => scrollTo({ top: 0 })); }));

  pairButton.hidden = !ready;
  if (ready) pairButton.textContent = `${result!.c.b.name} against ${result!.c.a.name}`;
  document.title = going ? `${job.done} of ${job.of} · Bench` : ready ? `${result!.c.verdict.headline} · Bench` : 'Bench';
  const word = going ? (job.waiting ? 'Waiting' : 'Asking questions') : job?.state === 'stopped' ? 'Stopped' : ready ? result!.c.verdict.headline : '';
  if (live.textContent !== word) live.textContent = word;
}
pairButton.addEventListener('click', () => document.getElementById('runs')?.scrollIntoView({ behavior: 'smooth' }));

/** Look again soon while something is happening, and now and then when nothing is. */
let timer = 0;
function follow() {
  clearTimeout(timer);
  const busy = state?.job?.state === 'going' || Object.values(state?.seats ?? {}).some((x) => x.state === 'loading' || x.state === 'silent');
  timer = window.setTimeout(() => (document.hidden ? follow() : void refresh()), busy ? 1500 : 15_000);
}
document.addEventListener('visibilitychange', () => { if (!document.hidden) void refresh(); });

if (sampled) api = (await import('./sample')).sample(query.get('show') ?? '');
await refresh();
document.documentElement.dataset.ready = 'yes';
