// What Atlas was not given is not "none", and a field left out is not a word on the page: take things away from the sample
// cluster, one kind, one namespace, one field at a time. Nothing breaks, and nothing new is wrong.
import test from 'node:test';
import assert from 'node:assert/strict';
import { analyze } from '../src/data/analyze.js';
import { incidents } from '../src/data/incidents.js';
import { offline } from '../src/data/offline.js';
import { sampleCluster } from '../src/data/sample-cluster.js';
import { createNet, LENS, START_LAYERS } from '../src/world/net.js';

const all = sampleCluster().items, kinds = [...new Set(all.map((o) => o.kind))];
const problems = (items) => analyze(items).issues.map((i) => i.t);
/** Every line Atlas has to say: [where, text] */
function lines(items) {
  const A = analyze(items), out = [], state = { lens: '', layers: Object.fromEntries(Object.keys(START_LAYERS).map((k) => [k, 1])), colorBy: 'kind', dnsEdges: true, physCount: 0 };
  let E = [];
  const net = createNet(A, { state, has: (id) => !!A.R[id] || /^(ext|out|flux|svclb):/.test(id), edges: () => E, pinInfo: () => null });
  const add = (w, x, d = 0) => { if (typeof x === 'string') out.push([w, x]); else if (Number.isNaN(x)) out.push([w, 'NaN']); else if (x && typeof x === 'object' && d < 7) for (const v of Object.values(x)) add(w, v, d + 1); };
  for (const l of LENS) { state.lens = l.id; E = net.lensEdges(l.id); add(`lens ${l.id}`, net.lensPanel(l.id)); for (const e of E) add(`line ${e.k}`, e.meta.t); }
  for (const id of Object.keys(A.R)) { add(id, net.describe(id)); add(`${id} offline`, offline(A, id)); add(`${id} trace`, net.tracePath(id)); }
  add('needs attention', incidents(A));
  return out;
}

test('a kind Atlas was not given adds no problem', () => {
  const was = new Set(problems(all));
  for (const k of kinds) assert.deepEqual(problems(all.filter((o) => o.kind !== k)).filter((t) => !was.has(t)), [], `without ${k}`);
});

test('one kind on its own, or one namespace on its own, adds no problem', () => {
  const was = new Set(problems(all));
  for (const k of kinds) assert.deepEqual(problems(all.filter((o) => o.kind === k)).filter((t) => !was.has(t)), [], `only ${k}`);
  for (const ns of new Set(all.map((o) => o.metadata.namespace).filter(Boolean))) assert.deepEqual(problems(all.filter((o) => o.metadata.namespace === ns)).filter((t) => !was.has(t)), [], `only ${ns}`);
});

// A real API server refuses an object without these, or fills them in: nothing to test there.
const REQUIRED = /\.(taints\.key|containerPort|ipBlock\.cidr|(listeners|parentRefs|backendRefs|clientConfig\.service)\.(name|port|protocol|namespace)|Service\.spec\.ports\.port|network\.(web|ports)\.(name|service|port))$/;
const OPTIONAL = /backendRefs\.port$/;
const at = (o, p) => p.reduce((x, k) => x?.[k], o);
function fields(o, p = [], out = []) {
  if (o && typeof o === 'object' && p.length < 9) for (const k of Object.keys(o)) { const q = [...p, k]; if (!/^(kind|apiVersion|metadata|metadata\.(name|namespace))$/.test(q.join('.')) && k !== 'managedFields') { out.push(q); fields(o[k], q, out); } }
  return out;
}
test('any one field left out, wherever it stands: every card, lens and answer still reads', () => {
  const seen = new Map();
  for (const o of all) for (const p of fields(o)) { const name = `${o.kind}.${p.filter((x) => !/^\d+$/.test(x)).join('.')}`; if (!seen.has(name)) seen.set(name, []); if (!/^\d+$/.test(p.at(-1))) seen.get(name).push([o, p]); }
  const bad = [];
  for (const [name, places] of seen) {
    if (!places.length || (REQUIRED.test(`.${name}`) && !OPTIONAL.test(name))) continue;
    const cut = new Map(places.map(([o]) => [o, structuredClone(o)]));
    for (const [o, p] of places) { const par = at(cut.get(o), p.slice(0, -1)); if (par) delete par[p.at(-1)]; }
    try { for (const [w, t] of lines(all.map((o) => cut.get(o) || o))) if (/\bundefined\b|\bNaN\b|\[object |(^|[\s/:,(])null($|[\s/:,)])/.test(t)) { bad.push(`${name}: ${w}: ${t.slice(0, 120)}`); break; } }
    catch (e) { bad.push(`${name}: ${e.message} ${(e.stack.split('\n')[1] || '').replace(/.*\/src\//, '')}`); }
  }
  assert.deepEqual(bad, []);
});
