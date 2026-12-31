// standalone.js: the page (index.html). Its address says what to show:
//   ?source=<url>   a cluster's feed, as cluster-read serves it; `sample` is the built-in cluster
//   ?pr=<n>         a fixed render scale (tests)
//   ?debug          window.__atlas for the console and tests
//   #floor-cpu      the elevation and its mode or lens, kept in step as you move
import { createShell } from './shell/shell.js';
import { sampleSource, httpSource } from './data/source.js';

const q = new URLSearchParams(location.search), root = document.getElementById('atlas');
const from = q.get('source') || root.dataset.defaultSource || 'sample';

/** What someone chose, kept in this browser, or for this visit where it keeps nothing. */
const visit = new Map(), at = (k) => 'jarvis.atlas.' + k;
const prefs = {
  get(k) { try { return localStorage.getItem(at(k)); } catch { return visit.get(k) ?? null; } },
  set(k, v) { try { localStorage.setItem(at(k), v); } catch { visit.set(k, v); } },
};

createShell(root, { source: from === 'sample' ? sampleSource() : httpSource(from), prefs, pixelRatio: +(q.get('pr') || 0), debug: q.has('debug') });
