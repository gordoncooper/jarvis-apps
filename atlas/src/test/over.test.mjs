// What is over is no problem: an event is something that happened, and a restart count only ever grows.
import test from 'node:test';
import assert from 'node:assert/strict';
import { analyze } from '../src/data/analyze.js';
import { incidents } from '../src/data/incidents.js';
import { WHOLE } from './whole.mjs';
import { createNet, START_LAYERS } from '../src/world/net.js';

const AT = '2026-01-10T12:00:00Z', ago = (min) => new Date(Date.parse(AT) - min * 6e4).toISOString().replace('.000', '');
const read = (items) => analyze([{ kind: 'Node', metadata: { name: 'n', uid: 'u-node' }, status: { conditions: [{ type: 'Ready', status: 'True', lastTransitionTime: ago(5000) }] } }, ...items], { at: AT });
const says = (items) => incidents(read(items)).map((x) => [x.sev, x.title, x.why]);
const NAME = 'web-7c9f6d4b8c-aaaaa';
const pod = ({ name = NAME, uid = 'u1', ready = 'True', since = 40, phase = 'Running', restarts = 0, ended, started, app = 'web' } = {}) => ({
  kind: 'Pod', metadata: { name, namespace: 'shop', uid, labels: { app }, ownerReferences: [{ kind: 'ReplicaSet', name: 'web-7c9f6d4b8c' }] }, spec: { nodeName: 'n', containers: [{ image: 'x' }] },
  status: { phase, conditions: [{ type: 'Ready', status: ready, lastTransitionTime: ago(since) }], containerStatuses: [{ restartCount: restarts, state: started == null ? {} : { running: { startedAt: ago(started) } }, lastState: ended == null ? {} : { terminated: { finishedAt: ago(ended) } } }] },
});
const event = (min, more = {}, obj = {}) => ({ kind: 'Event', type: 'Warning', reason: 'Unhealthy', message: 'Readiness probe failed: refused', count: 1, metadata: { name: 'e', namespace: 'shop' }, lastTimestamp: ago(min), involvedObject: { kind: 'Pod', namespace: 'shop', name: NAME, uid: 'u1', ...obj }, ...more });

test('a probe missed while a pod was starting is over once the pod is Ready', () => {
  assert.deepEqual(says([pod({ since: 10 }), event(10.03)]), []);
  assert.deepEqual(says([pod({ since: 10 }), event(10)]), [], 'in the same second too');
});

test('a warning since then counts, under its own name, while it is recent', () => {
  assert.deepEqual(says([pod({ since: 300 }), event(4, { count: 3 })]), [['warn', 'web: Unhealthy', 'Readiness probe failed: refused (×3), 4 min ago']]);
  assert.deepEqual(says([pod({ since: 300 }), event(31)]), [], 'what still fails is tried again before that');
});

test('a pod that is not Ready keeps its warnings, however old: they may say why', () => {
  const xs = says([pod({ ready: 'False', since: 90 }), event(50)]);
  assert.deepEqual(xs, [['bad', 'web is down', 'Readiness probe failed: refused, 50 min ago']]);
});

test('a warning about something that is gone is over', () => {
  assert.deepEqual(says([pod(), event(1, {}, { name: 'web-6846568fd7-bbbbb', uid: 'u0' })]), [], 'the pod it replaced');
  assert.deepEqual(says([pod({ since: 300 }), event(1, {}, { uid: 'u0' })]), [], 'an earlier pod of the same name');
  assert.deepEqual(says([pod(), event(1, { reason: 'PolicyViolation', related: { kind: 'Pod', namespace: 'shop', name: 'blocked' } }, { kind: 'Policy', name: 'p', namespace: undefined, uid: 'x' })]), [], 'a pod a policy kept out');
  assert.deepEqual(says([pod({ ready: 'False', phase: 'Succeeded', since: 2 }), event(1)]), [], 'a pod that finished');
});

test('a warning about a kind nobody read cannot be looked up: it counts while it is recent', () => {
  const rs = { kind: 'ReplicaSet', name: 'web-1', uid: 'r' }, no = { reason: 'FailedCreate', message: 'pods "web-1-" is forbidden: exceeded quota' };
  assert.deepEqual(says([pod(), event(12, no, rs)]), [['warn', 'FailedCreate on ReplicaSet shop/web-1', 'Pods "web-1-" is forbidden: exceeded quota, 12 min ago']]);
  assert.deepEqual(says([pod(), event(45, no, rs)]), []);
});

test('the time of an event, wherever its writer puts it', () => {
  const late = { lastTimestamp: null, reason: 'FailedMount' }, one = (more) => says([pod({ since: 300 }), event(0, { ...late, ...more })]).map((x) => x[2]);
  assert.deepEqual(one({ count: undefined, eventTime: ago(600), series: { count: 9, lastObservedTime: ago(3) } }), ['Readiness probe failed: refused (×9), 3 min ago']);
  assert.deepEqual(one({ eventTime: ago(400) }), []);
  assert.deepEqual(one({}), ['Readiness probe failed: refused'], 'none at all: the API server drops old events, so it is taken as current');
});

test('a node signs its events with its name, not its uid', () => {
  assert.deepEqual(says([event(1, { reason: 'ContainerGCFailed', message: 'no space' }, { kind: 'Node', name: 'n', uid: 'n', namespace: undefined })]), [['warn', 'ContainerGCFailed on Node n', 'No space, 1 min ago']]);
});

test('a warning about a Jarvis app that asks for nothing it lacks', () => {
  const app = { apiVersion: 'hosting.jarvis.io/v1', kind: 'App', metadata: { name: 'a', namespace: 'shop', uid: 'a' }, spec: {} };
  assert.deepEqual(says([app, event(3, { reason: 'Slow', message: 'late' }, { kind: 'App', name: 'a', uid: 'a' })]).map((x) => x[1]), ['Slow on App a']);
});

test('a Service whose endpoints lag behind its Ready pod is its own finding, not a pod that restarts', () => {
  const svc = { kind: 'Service', metadata: { name: 'web', namespace: 'shop' }, spec: { selector: { app: 'web' }, ports: [{ port: 80 }] } };
  const slice = { kind: 'EndpointSlice', metadata: { name: 'web-1', namespace: 'shop', labels: { 'kubernetes.io/service-name': 'web' } }, endpoints: [{ addresses: ['10.0.0.9'], conditions: { ready: false }, targetRef: { kind: 'Pod', namespace: 'shop', name: NAME } }] };
  assert.deepEqual(says([pod(), svc, slice]).map((x) => x[1]), ['Service web has no ready endpoints']);
});

test('a warning about a Flux object belongs to it, and is over when it is Ready again', () => {
  const k = (status, since) => ({ apiVersion: 'kustomize.toolkit.fluxcd.io/v1', kind: 'Kustomization', metadata: { name: 'a', namespace: 'flux', uid: 'k' }, spec: {}, status: { conditions: [{ type: 'Ready', status, message: 'build failed', lastTransitionTime: ago(since) }] } });
  const e = event(20, { reason: 'BuildFailed', message: 'build failed' }, { kind: 'Kustomization', namespace: 'flux', name: 'a', uid: 'k' });
  assert.deepEqual(says([k('True', 10), e]), []);
  assert.deepEqual(says([k('False', 20), e]).map((x) => x[1]), ['Flux Kustomization a is not Ready'], 'one problem, not two');
  const off = k('False', 20); off.spec.suspend = true; assert.deepEqual(says([off, e]), [], 'nor is what someone paused');
  assert.deepEqual(says([k('True', 90), e]).map((x) => x[1]), ['BuildFailed on Kustomization a'], 'Ready before it: it says what happened, not that it is not Ready');
});

test('restarts count while they go on, and say when the last one was', () => {
  assert.deepEqual(says([pod({ restarts: 3, ended: 2100, since: 2099 })]), [], 'a reboot two days ago');
  assert.deepEqual(says([pod({ restarts: 5, ended: 12, since: 11 })]), [['warn', 'web keeps restarting', '5 restarts, the last 12 min ago']]);
  assert.deepEqual(says([pod({ restarts: 5, started: 12, since: 11 })]).length, 1, 'no record of the end: when it started again');
  assert.deepEqual(says([pod({ restarts: 5, since: 11 })]), [], 'no record at all: no verdict');
  assert.deepEqual(says([pod({ restarts: 1, ended: 5, since: 4 })]), [], 'once is not a habit');
  const two = [pod({ name: 'web-7c9f6d4b8c-bbbbb', uid: 'u2' }), pod({ restarts: 5, ended: 12, since: 11 })];
  assert.equal(incidents(read(two))[0].id, `pod:shop/${NAME}`, 'it points at the one that restarts');
});

test('a pod keeps its restart count on its card and its color only while it matters', () => {
  const A = read([pod({ restarts: 3, ended: 2100, since: 2099 })]), id = `pod:shop/${NAME}`;
  assert.equal(A.st[id], 'ok');
  const net = createNet(A, { state: { lens: 'combined', layers: { ...START_LAYERS }, colorBy: 'kind', dnsEdges: true, physCount: 0 }, has: () => true, edges: () => [], pinInfo: () => null });
  assert.equal(Object.fromEntries(net.describe(id).rows).Ready, 'yes, 3 restarts, the last 2026-01-09 01:00 UTC');
});

test('a finished pod talks to nobody: paths count the pods that run', () => {
  const in_ = (ns, name, app, phase) => { const p = pod({ name, uid: name, app, phase, ready: phase === 'Running' ? 'True' : 'False' }); p.metadata.namespace = ns; return p; };
  const allow = { apiVersion: 'networking.k8s.io/v1', kind: 'NetworkPolicy', metadata: { name: 'in', namespace: 'shop' }, spec: { podSelector: {}, policyTypes: ['Ingress'], ingress: [{ from: [{ namespaceSelector: {} }] }] } };
  const paths = (...pods) => read([in_('shop', 'w', 'web', 'Running'), allow, ...pods]).reach.map((r) => [r.from.name, `${r.pods.src} of ${r.pods.srcT}`]);
  assert.deepEqual(paths(in_('jobs', 'a', 'x', 'Running'), in_('jobs', 'b', 'y', 'Succeeded')), [['jobs', '1 of 1']]);
  assert.deepEqual(paths(in_('jobs', 'b', 'y', 'Succeeded')), [['jobs', '1 of 1']], 'nothing runs between a CronJob\'s runs: the last one stands for the next');
});

test('what a pod pulls: its init containers\' images too, each once', () => {
  const p = pod(); p.spec.containers = [{ image: 'ghcr.io/a/b:1' }]; p.spec.initContainers = [{ image: 'quay.io/c/d:1' }, { image: 'ghcr.io/a/b:1' }];
  const A = read([p]); assert.deepEqual(A.pods[0].images, ['ghcr.io/a/b:1', 'quay.io/c/d:1']);
  assert.deepEqual(A.registries.map((r) => [r.name, r.images.size]), [['ghcr.io', 1], ['quay.io', 1]]);
});

test('a webhook configuration with many webhooks names each Service once', () => {
  const to = (name) => ({ name: name + Math.random(), clientConfig: { service: { namespace: 'shop', name } } });
  const A = read([...WHOLE, { kind: 'ValidatingWebhookConfiguration', metadata: { name: 'h' }, webhooks: [to('a'), to('a'), to('b'), to('a')] }]);
  assert.deepEqual(A.hooks[0].targets.map((t) => t.svc), ['a', 'b']);
  assert.equal(A.issues.length, 2);
});

const dated = (p, min, more = {}) => { p.metadata.creationTimestamp = ago(min); Object.assign(p.metadata, more); return p; };
const job = (name) => ({ ownerReferences: [{ kind: 'Job', name }] });

test('a pod that failed is over once a later one of the same workload runs or finished', () => {
  const evicted = () => { const p = dated(pod({ ready: 'False', phase: 'Failed', since: 900 }), 9000); p.status.reason = 'Evicted'; return p; };
  const next = (ready) => dated(pod({ name: 'web-7c9f6d4b8c-bbbbb', uid: 'u2', ready }), 900);
  const A = read([evicted(), next('True'), event(20, { reason: 'Evicted' })]);
  assert.deepEqual([A.issues, A.pods[0].done, A.st[`pod:shop/${NAME}`]], [[], true, 'ok']);
  assert.deepEqual(says([evicted(), next('False')]).map((x) => x.slice(0, 2)), [['bad', 'web is down']]);
  assert.deepEqual(says([evicted()]), [['bad', 'web failed', 'Evicted']]);
});

test('the runs of a CronJob are one workload: a failed run is over when a later one finished', () => {
  const run = (n, phase, min) => dated(pod({ name: `backup-${n}-xxxxx`, uid: n, ready: 'False', phase }), min, job(`backup-${n}`));
  assert.deepEqual(says([run('29967270', 'Failed', 3000), run('29968710', 'Succeeded', 1500)]), []);
  assert.deepEqual(says([run('29967270', 'Succeeded', 3000), run('29968710', 'Failed', 1500), run('29968711', 'Failed', 1400)]).map((x) => x[1]), ['backup failed']);
});
