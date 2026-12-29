// One cause, one line: what fails together because of one thing is named once, by the relations the objects record.
import test from 'node:test';
import assert from 'node:assert/strict';
import { analyze } from '../src/data/analyze.js';
import { incidents } from '../src/data/incidents.js';
import { WHOLE } from './whole.mjs';
import { createNet, START_LAYERS } from '../src/world/net.js';

const AT = '2026-01-10T12:00:00Z', ago = (min) => new Date(Date.parse(AT) - min * 6e4).toISOString();
const read = (items, at = AT) => analyze(items, { at });
const says = (items, at) => incidents(read(items, at)).map((x) => [x.sev, x.title, x.why]);
const svc = (ns, name) => ({ kind: 'Service', metadata: { name, namespace: ns }, spec: { selector: { app: name }, ports: [{ port: 443 }] } });
const hook = (name, ns, to, failurePolicy = 'Fail') => ({ kind: 'ValidatingWebhookConfiguration', metadata: { name }, webhooks: [{ name, failurePolicy, clientConfig: { service: { namespace: ns, name: to } } }] });
const pod = (ns, name) => ({ kind: 'Pod', metadata: { name, namespace: ns, labels: { app: 'other' } }, spec: { nodeName: 'n', containers: [{ image: 'x' }] }, status: { phase: 'Running', conditions: [{ type: 'Ready', status: 'True' }] } });

test('a namespace with Services and no pods is one problem, with the webhooks that call it', () => {
  const items = [...WHOLE, svc('guard', 'a'), svc('guard', 'b'), hook('h1', 'guard', 'a'), hook('h2', 'guard', 'a'), hook('h3', 'guard', 'a', 'Ignore')];
  assert.deepEqual(says(items), [['bad', 'guard has no pods', '2 Services there select none. The API server refuses what 2 webhooks cover']]);
  assert.deepEqual(incidents(read(items))[0].impact.map((x) => x.t).sort(), ['Service a', 'Service b', 'Validating webhook h1', 'Validating webhook h2', 'Validating webhook h3']);
});

test('one Service without pods, or missing, called by several, is one problem', () => {
  assert.deepEqual(says([...WHOLE, svc('guard', 'a'), pod('guard', 'p'), hook('h1', 'guard', 'a'), hook('h2', 'guard', 'a')]), [['bad', 'Service a selects no pods', 'The API server refuses what 2 webhooks cover']]);
  assert.deepEqual(says([...WHOLE, hook('h1', 'guard', 'a'), hook('h2', 'guard', 'a', 'Ignore')]), [['bad', 'Service a is missing', 'The API server refuses what 1 webhook covers']]);
});

const fx = (kind, name, spec = {}, ready = 'True', message = '', status = {}) => ({ apiVersion: `${kind === 'HelmRelease' ? 'helm' : /Repository/.test(kind) ? 'source' : 'kustomize'}.toolkit.fluxcd.io/v1`, kind, metadata: { name, namespace: 'flux' }, spec, status: { conditions: [{ type: 'Ready', status: ready, message }], ...status } });
const from = (name) => ({ sourceRef: { kind: 'GitRepository', name } });

test('Flux: what waits on a failing object is counted under it; two causes are two problems', () => {
  assert.deepEqual(says([fx('GitRepository', 'src', {}, 'False', 'no access'), fx('Kustomization', 'a', from('src'), 'False', 'no artifact'), fx('Kustomization', 'b', { ...from('ok'), dependsOn: [{ name: 'a' }] }, 'False', 'dependency not ready'),
    fx('HelmRelease', 'c', { chartRef: { kind: 'OCIRepository', name: 'fine' } }, 'False', 'install failed')]),
  [['bad', 'Flux GitRepository src is not Ready', 'No access. 2 more wait on it'], ['bad', 'Flux HelmRelease c is not Ready', 'Install failed']]);
  assert.equal(says([fx('Kustomization', 'a', { dependsOn: [{ name: 'b' }] }, 'False', 'x'), fx('Kustomization', 'b', { dependsOn: [{ name: 'a' }] }, 'False', 'y')]).length, 1, 'a circle ends');
});

const at = (url, name, message = 'timed out', kept = true, more = {}) => fx(url.startsWith('oci') ? 'OCIRepository' : 'GitRepository', name, { url }, 'False', message, kept ? { artifact: { revision: 'v1@sha1:1' }, ...more } : more);
const APPS = 'https://git.example/team/apps', CORE = 'https://git.example/team/core.git';

test('Flux: sources of one address that fail together are one problem, and no name or message is lost', () => {
  const items = [...['a', 'b', 'c'].map((n) => at(APPS, n)), at(CORE, 'core'), at(APPS, 'd', 'no such tag')], A = read(items), xs = incidents(A);
  assert.deepEqual(xs.map((x) => [x.sev, x.title, x.why, x.n]), [
    ['warn', '4 Flux sources of apps are not Ready', 'Each still has the copy it last fetched. 1 gives another message. The other 3: timed out', 4],
    ['warn', 'Flux GitRepository core is not Ready', 'It still has the copy it last fetched. Timed out', 1]]);
  const net = createNet(A, { state: { lens: 'health', layers: { ...START_LAYERS }, colorBy: 'kind', dnsEdges: true, physCount: 0 }, has: () => true, edges: () => [], pinInfo: () => null });
  assert.equal(net.lensPanel('health').sections.find((s) => s.id === 'found').blocks[0].items.length, 5, 'Health still lists each one');
  assert.deepEqual(Object.fromEntries(net.describe0('flux:flux').rows)['Not Ready'].split('\n'), [
    '3 GitRepositories of apps: a, b, c. Each has its last copy. Timed out', '1 GitRepository of core: core. It has its last copy. Timed out', '1 GitRepository of apps: d. It has its last copy. No such tag']);
});

test('Flux: when no two say the same, it says so', () => {
  assert.equal(says([at(APPS, 'a', 'x'), at(APPS, 'b', 'y')])[0][2], 'Each still has the copy it last fetched. Their messages differ. One: x');
});

test('Flux: two addresses are two problems, even on one host with one message', () => {
  assert.deepEqual(says([at(APPS, 'a'), at(APPS, 'b'), at(CORE, 'c'), at(CORE, 'd')]).map((x) => x[1]), ['2 Flux sources of apps are not Ready', '2 Flux sources of core are not Ready']);
  assert.equal(says([at('https://git.example', 'a'), at('https://git.example', 'b')])[0][1], '2 Flux sources of one address are not Ready', 'an address without a path has no name');
});

test('Flux: a source is broken without a copy, or once it has given up; with one it is at risk', () => {
  assert.deepEqual(says([at(APPS, 'a', 'timed out', false)]), [['bad', 'Flux GitRepository a is not Ready', 'Timed out']]);
  assert.deepEqual(says([at(APPS, 'a'), at(APPS, 'b', 'timed out', false)]), [['bad', '2 Flux sources of apps are not Ready', '1 of 2 still has the copy it last fetched. Timed out']]);
  const gone = at(APPS, 'a', 'bad address'); gone.status.conditions.push({ type: 'Stalled', status: 'True' });
  assert.deepEqual(says([gone]).map((x) => x[0]), ['bad']);
  const state = (items) => read(items).st['flux:flux']; assert.deepEqual([state([at(APPS, 'a')]), state([at(APPS, 'a', 'x', false)])], ['warn', 'bad']);
});

test('Flux: what fails while its source still has a copy failed on its own; without one it waits', () => {
  const k = fx('Kustomization', 'k', from('a'), 'False', 'health check failed');
  assert.deepEqual(says([at(APPS, 'a'), k]), [['bad', 'Flux Kustomization k is not Ready', 'Health check failed'], ['warn', 'Flux GitRepository a is not Ready', 'It still has the copy it last fetched. Timed out']]);
  assert.deepEqual(says([at(APPS, 'a', 'timed out', false), at(APPS, 'b', 'timed out', false), k]), [['bad', '2 Flux sources of apps are not Ready', 'Timed out. 1 more waits on them']]);
});

test('Flux: a paused object is no problem, and is listed as paused in Health', () => {
  const A = read([fx('Kustomization', 'a', { suspend: true }, 'False', 'old failure'), fx('Kustomization', 'b')]);
  assert.deepEqual(A.issues, []);
  const state = { lens: 'health', layers: { ...START_LAYERS }, colorBy: 'kind', dnsEdges: true, physCount: 0 }, net = createNet(A, { state, has: () => true, edges: () => [], pinInfo: () => null });
  const sec = net.lensPanel('health').sections.find((s) => s.id === 'paused');
  assert.deepEqual([sec.t, sec.n, sec.blocks[0].items.map((x) => x.t)], ['Paused', 1, ['Kustomization a']]);
});

test('Flux: silence is a problem. A check counts as missed after three of its own intervals', () => {
  const k = (name, min, more = {}) => fx('Kustomization', name, { interval: '10m', ...more }, 'True', '', { history: [{ lastReconciled: ago(min + 500) }, { lastReconciled: ago(min) }] });
  assert.deepEqual(says([k('a', 25), k('b', 9)]), []);
  assert.deepEqual(says([k('a', 95), k('b', 100), k('c', 9)]), [['warn', '2 of 3 Kustomizations are not being checked', 'Due every 10m, and none since 2026-01-10 10:25 UTC']]);
  assert.deepEqual(says([k('a', 95, { suspend: true })]), [], 'paused is not silent');
  const busy = k('a', 95); busy.status.conditions[0].status = 'Unknown'; assert.deepEqual(says([busy]), [], 'nor is one being applied');
  assert.deepEqual(says([k('a', 95, { interval: '1h' })]), [], 'its own interval counts');
  assert.deepEqual(says([fx('Kustomization', 'a', { interval: '10m' })]), [], 'no record of a check: no verdict');
});

test('Flux: when what does the checking is down, that is the problem', () => {
  const k = fx('Kustomization', 'a', { interval: '10m' }, 'True', '', { history: [{ lastReconciled: ago(95) }] }); k.metadata.managedFields = [{ manager: 'gotk-kustomize-controller', operation: 'Update', subresource: 'status' }];
  const p = pod('flux', 'kustomize-controller-6b9f5d7c8-abcde'); p.metadata.ownerReferences = [{ kind: 'ReplicaSet', name: 'kustomize-controller-6b9f5d7c8' }]; p.status.conditions[0].status = 'False';
  const xs = says([k, p]); assert.deepEqual([xs.length, xs[0][0], xs[0][1]], [1, 'bad', 'kustomize-controller is down']);
  assert.equal(says([k, { ...p, metadata: { ...p.metadata, namespace: 'elsewhere' } }]).length, 2, 'only where its objects are');
});

test('silence is measured from when the cluster was read, and not at all when that is unknown', () => {
  const k = fx('Kustomization', 'a', { interval: '10m' }, 'True', '', { history: [{ lastReconciled: ago(95) }] }), node = (min) => ({ kind: 'Node', metadata: { name: 'n' }, status: { conditions: [{ type: 'Ready', status: 'True', lastHeartbeatTime: ago(min) }] } });
  assert.deepEqual(says([k], null), []);
  assert.equal(says([k, node(1)], null).length, 1, 'a dump: its newest node heartbeat');
  assert.equal(says([k, node(90)], null).length, 0);
});

test('admission policies are listed with what they do', () => {
  const A = read([{ apiVersion: 'admissionregistration.k8s.io/v1', kind: 'ValidatingAdmissionPolicy', metadata: { name: 'p' }, spec: { failurePolicy: 'Fail', matchConstraints: { resourceRules: [{ operations: ['CREATE', 'UPDATE'], apiGroups: ['apps'], resources: ['deployments'] }] } } },
    { apiVersion: 'admissionregistration.k8s.io/v1', kind: 'ValidatingAdmissionPolicyBinding', metadata: { name: 'b' }, spec: { policyName: 'p', validationActions: ['Deny'] } },
    { apiVersion: 'admissionregistration.k8s.io/v1', kind: 'ValidatingAdmissionPolicy', metadata: { name: 'q' }, spec: {} }]);
  const state = { lens: 'control', layers: { ...START_LAYERS }, colorBy: 'kind', dnsEdges: true, physCount: 0 }, net = createNet(A, { state, has: () => true, edges: () => [], pinInfo: () => null });
  assert.deepEqual(net.lensPanel('control').sections.find((s) => s.id === 'policies').blocks[0].items.map((x) => [x.id, x.t, x.sub ?? x.s]), [['vap:p', 'p', 'Deny'], ['vap:q', 'q', 'no binding, so not in use']]);
  const d = net.describe('vap:p'); assert.deepEqual([d.t, Object.fromEntries(d.rows).Covers], ['p', 'CREATE, UPDATE apps/deployments']);
});

test('a webhook, an APIService and a policy light up where they act', () => {
  const node = { kind: 'Node', metadata: { name: 'n' }, status: { addresses: [{ type: 'InternalIP', address: '192.0.2.1' }] } };
  const A = read([node, svc('default', 'kubernetes'), { kind: 'EndpointSlice', metadata: { name: 'kubernetes', namespace: 'default', labels: { 'kubernetes.io/service-name': 'kubernetes' } }, ports: [{ port: 6443 }], endpoints: [{ addresses: ['192.0.2.1'] }] },
    svc('guard', 'a'), svc('guard', 'b'), hook('h1', 'guard', 'a'), { kind: 'APIService', metadata: { name: 'v1.x' }, spec: { service: { namespace: 'guard', name: 'b' } } },
    { apiVersion: 'admissionregistration.k8s.io/v1', kind: 'ValidatingAdmissionPolicy', metadata: { name: 'p' }, spec: {} }]);
  const state = { lens: 'control', layers: { ...START_LAYERS }, colorBy: 'kind', dnsEdges: true, physCount: 0 }; let net; const drawn = [];
  net = createNet(A, { state, has: () => true, edges: () => drawn, pinInfo: () => null }); drawn.push(...net.lensEdges('control'));
  const near = (id) => [...net.neighbors(id)].filter((x) => x !== id).sort();
  assert.deepEqual(near('hook:ValidatingWebhookConfiguration/h1'), ['node:n', 'svc:guard/a']);
  assert.deepEqual(near('vap:p'), ['node:n']);
  assert.deepEqual(net.edgesFor('hook:ValidatingWebhookConfiguration/h1').map((f) => f.ids), [['node:n', 'svc:guard/a']]);
  assert.deepEqual(net.edgesFor('api:v1.x').map((f) => f.ids), [['node:n', 'svc:guard/b']]);
});
