// What an app asks for against what the env granted: the same answers as Jarvis's own rules (asks and unopened in
// core's app hosting), read from the objects core makes for each grant.
import test from 'node:test';
import assert from 'node:assert/strict';
import { analyze } from '../src/data/analyze.js';
import { incidents } from '../src/data/incidents.js';
import { WHOLE } from './whole.mjs';

const FLAGS = { privileged: 'false', root: 'false', 'host-network': 'false', 'host-path': 'false', gpu: 'false', 'gpu-node': '' };
/** One app: its file's spec, the flags on its namespace, and the names of the objects its grants made. */
function app(spec, { flags = {}, policies = [], lan = [] } = {}, name = 'demo') {
  const ns = `app-${name}`, m = (n, more) => ({ name: n, namespace: ns, ...more });
  return [
    { apiVersion: 'v1', kind: 'Namespace', metadata: { name: ns, labels: { 'hosting.jarvis.io/app': name }, annotations: Object.fromEntries(Object.entries({ ...FLAGS, ...flags }).map(([k, v]) => [`hosting.jarvis.io/${k}`, v])) } },
    { apiVersion: 'hosting.jarvis.io/v1alpha1', kind: 'App', metadata: m(name), spec: { volumes: [], ...spec } },
    ...['default-deny', 'same-namespace', 'cluster-dns', 'env-backups', 'env-from-other-database', ...policies].map((n) => ({ apiVersion: 'networking.k8s.io/v1', kind: 'NetworkPolicy', metadata: m(n), spec: { podSelector: {}, policyTypes: ['Egress'] } })),
    ...lan.flatMap(([n, port]) => [{ apiVersion: 'networking.k8s.io/v1', kind: 'NetworkPolicy', metadata: m(`lan-${n}`), spec: { podSelector: {}, policyTypes: ['Ingress'] } },
      { apiVersion: 'v1', kind: 'Service', metadata: m(`lan-${n}`), spec: { type: 'LoadBalancer', selector: { a: 'b' }, ports: [{ name: n, port, protocol: 'TCP' }] }, status: { loadBalancer: { ingress: [{ ip: '192.0.2.1' }] } } }]),
  ];
}
const port = (name) => ({ name, service: 'demo', port: 1, protocol: 'TCP' });
const found = (...a) => analyze(app(...a)).japps[0].find.map((f) => `${f.sev}: ${f.t}`);

test('every grant asked for, every ask granted: nothing to say', () => {
  assert.deepEqual(found({ network: { ports: [port('mqtt'), port('mqtt-tls')], needs: ['database'], egress: { internet: true, lan: true } }, gpu: {}, risky: { root: true, hostNetwork: true } },
    { flags: { root: 'true', 'host-network': 'true', gpu: 'true', 'gpu-node': 'n1' }, policies: ['env-internet', 'env-lan-all', 'env-need-database'], lan: [['mqtt', 1883], ['mqtt-tls', 8883]] }), []);
});

test('a grant the file does not ask for, each kind', () => {
  assert.deepEqual(found({ network: { ports: [port('mqtt')], egress: { internet: false } }, risky: { root: false } },
    { flags: { root: 'true', 'host-path': 'true', gpu: 'true' }, policies: ['env-internet', 'env-lan-all', 'env-need-database'], lan: [['mqtt', 1883], ['mqtt-tls', 8883]] }).sort(),
  ['gpu', 'host-path', 'internet', 'lan-all', 'lan-port mqtt-tls 8883', 'provide database', 'root'].map((g) => `bad: Granted "${g}", which its file does not ask for`));
});

test('an ask with no grant: refused, or left closed', () => {
  assert.deepEqual(found({ network: { needs: ['database'], egress: { internet: true, lan: true } }, gpu: { memory: '8G' }, risky: { privileged: true } }), [
    'info: Needs database, which nothing provides', 'info: Asks for the internet, which is not granted', 'info: Asks for the LAN, which is not granted',
    'bad: Asks for risky.privileged, which is not granted', 'bad: Asks for a GPU, which is not granted']);
});

test('a named port and a web address need no grant', () => {
  assert.deepEqual(found({ network: { ports: [port('http')], web: [{ service: 'demo', port: 80 }] } }), []);
});

test('a mismatch needs attention; an ask left closed does not', () => {
  const inc = (...a) => incidents(analyze(app(...a))).map((x) => [x.sev, x.id, x.title, x.why]);
  assert.deepEqual(inc({}, { flags: { root: 'true' } }), [['bad', 'app:app-demo/demo', 'demo: grant mismatch', 'Granted "root", which its file does not ask for']]);
  assert.deepEqual(inc({}, { flags: { root: 'true', gpu: 'true' } }).map((x) => x[3]), ['Granted "root", which its file does not ask for · and 1 more']);
  // a need, like the internet, is the env's to leave closed: the app's own state says whether it runs without it
  assert.deepEqual(inc({ network: { needs: ['database', 'broker'], egress: { internet: true } } }), []);
  assert.equal(analyze(app({}, { flags: { root: 'true' } })).st['ns:app-demo'], 'bad', 'its namespace is colored for it');
});

test('what is colored is listed, and what is listed is colored', () => {
  const gw = (status) => ({ apiVersion: 'gateway.networking.k8s.io/v1', kind: 'Gateway', metadata: { name: 'g', namespace: 'x' }, spec: { listeners: [] }, status });
  const off = analyze([gw({ addresses: [{ value: '192.0.2.1' }], conditions: [{ type: 'Programmed', status: 'False' }] })]);
  assert.deepEqual([off.st['gw:x/g'], off.issues.map((i) => i.t)], ['warn', ['Gateway x/g is not Programmed']]);
  const ing = analyze([...WHOLE, { apiVersion: 'networking.k8s.io/v1', kind: 'Ingress', metadata: { name: 'i', namespace: 'x' }, spec: { rules: [{ host: 'a.example', http: { paths: [{ backend: { service: { name: 'gone', port: { number: 80 } } } }] } }] } }]);
  assert.deepEqual([ing.st['ing:x/i'], ing.st['ns:x'], ing.issues.map((i) => i.t)], ['bad', 'bad', ['Ingress x/i points at a missing Service gone']]);
  const cert = analyze([{ apiVersion: 'cert-manager.io/v1', kind: 'Certificate', metadata: { name: 'c', namespace: 'x' }, spec: {}, status: { conditions: [{ type: 'Ready', status: 'False' }] } }]);
  assert.equal(cert.st['ns:x'], 'bad');
});

test('what was not read is not judged: a dump without the namespace, or without its policies, names no missing grant', () => {
  const all = app({ network: { needs: ['database'], egress: { internet: true } }, gpu: {} }), kinds = (...no) => analyze(all.filter((o) => !no.includes(o.kind))).japps[0];
  assert.equal(kinds().find.length, 3);
  assert.deepEqual([kinds('Namespace').find, kinds('Namespace').read], [[], false]);
  assert.deepEqual([kinds('NetworkPolicy').find, kinds('NetworkPolicy').read], [[], false]);
  assert.equal(analyze(app({}, { flags: { root: 'true' } }).filter((o) => o.kind !== 'NetworkPolicy')).japps[0].find.length, 1, 'a grant that is there still counts');
});
