// ui/say.js: numbers and states in words.
const short = (v) => (v >= 100 ? v.toFixed(0) : v >= 10 ? v.toFixed(v % 1 >= 0.05 && v < 20 ? 1 : 0) : v.toFixed(1)).replace(/\.0$/, '');

export const percent = (v) => (v == null ? '–' : v > 0 && v < 0.01 ? '<1%' : `${Math.round(v * 100)}%`);
export const bytes = (v) => { if (v == null) return 'not read'; const u = [[2 ** 40, 'TiB'], [2 ** 30, 'GiB'], [2 ** 20, 'MiB'], [2 ** 10, 'KiB']].find(([s]) => v >= s); return u ? `${short(v / u[0])} ${u[1]}` : `${Math.round(v)} B`; };
/** Bytes a second, said as a network's bits. */
export const speed = (v) => { if (v == null) return '–'; const b = v * 8, u = [[1e9, 'Gb/s'], [1e6, 'Mb/s'], [1e3, 'kb/s']].find(([s]) => b >= s); return u ? `${short(b / u[0])} ${u[1]}` : `${Math.round(b)} b/s`; };
export const cores = (v) => (v == null ? 'not read' : v < 0.001 ? 'under 0.001 cores' : v < 0.1 ? `${v.toFixed(3)} cores` : `${v.toFixed(2)} cores`);
export const ago = (s) => (s < 90 ? `${Math.round(s)} s` : s < 5400 ? `${Math.round(s / 60)} min` : s < 129600 ? `${Math.round(s / 3600)} h` : `${Math.round(s / 86400)} days`);

/** Since when a machine is silent: the page may have come after it, and then knows only that it was longer. */
export const since = (n) => (n.silentFor ? `for ${n.everHeard ? '' : 'over '}${ago(n.silentFor)}` : '');

/** A machine's state, as short as `kubectl get nodes` puts it. */
export function state(n) {
  if (n.state === 'silent') return `Not answering ${since(n)}`.trim();
  if (n.late) return `No reading for ${ago(n.late)}`;
  return (n.state === 'notready' ? `Not ready${then(n.told)}` : 'Ready') + (n.cordoned ? ', cordoned' : '');
}
/** How old bad news is, once it could have changed. */
export const then = (told) => (told > 45 ? `, ${ago(told)} ago` : '');
/** Do we hear from it? If not, its lamp is off and what there is to say about it is old. */
export const quiet = (n) => n.state === 'silent' || n.late > 0;
/** What to call a pod: its app, or where one app has several here, their own names without the part a controller made up. */
export const label = (n, p) => (n.pods.some((q) => q !== p && q.app === p.app) ? p.name.replace(/(-[bcdf-hj-np-tv-z2456789]{6,10})?-[bcdf-hj-np-tv-z2456789]{5}$/, '') : p.app);

/** Why there is nothing to show. A 503 is cluster-read's first minute; a gateway's own words mean nobody is there to ask. */
export const why = (error) => (error === '503' ? 'cluster-read is still taking its first look at the cluster.' : error === 'none' ? 'This phone can’t reach the cluster.' : error === 'slow' ? 'cluster-read takes too long to answer.' : `No answer from cluster-read (${error}). Check that it’s on, and that Goggles has the grant “provide cluster cluster-read:http”.`);
const owner = (n, g) => n.pods.find((p) => p.key === g.by)?.app || g.by?.split('/')[1];
export function gpu(n) {
  if (!n.gpus.length) return '';
  const taken = n.gpus.filter((g) => g.taken), all = n.gpus.length, free = all - taken.length;
  if (n.gpus.some((g) => g.taken == null)) return all > 1 ? `${all} GPUs` : 'GPU';
  if (all > 1) return !free ? `${all} GPUs in use` : free === all ? `${all} GPUs free` : `${free} of ${all} GPUs free`;
  return taken.length ? `GPU: ${owner(n, taken[0]) || 'taken'}` : 'GPU free';
}
