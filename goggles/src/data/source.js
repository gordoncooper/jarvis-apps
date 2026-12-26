// data/source.js: keeps the machines up to date. onChange(machines, error) runs after each answer.
//
// The two answers are fetched and boiled down in a worker: a cluster's /cluster can be tens of megabytes of JSON, and
// parsing it on the page's own thread would stop the picture.

export function openSource(sample, onChange) {
  const w = new Worker(new URL('./data.worker.js', import.meta.url), { type: 'module' });
  w.onmessage = ({ data }) => onChange(data.machines, data.error);
  w.onerror = (e) => onChange(null, e.message || 'its reader did not start');
  w.postMessage({ sample });
  const wake = () => w.postMessage({ hidden: document.hidden });
  document.addEventListener('visibilitychange', wake);
}
