// What is wrong, said once: symptoms fold into their cause, and nothing is lost on the way.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { analyze } from '../src/data/analyze.js';
import { incidents, workloadOf } from '../src/data/incidents.js';
import { sampleCluster } from '../src/data/sample-cluster.js';
import { SAMPLE_LAB } from '../src/data/sample-lab.js';
import { createStore } from '../src/core/store.js';

const meta = (name, namespace, more = {}) => ({ name, namespace, ...more });
const node = (name, ip, ready = true) => ({ kind: 'Node', metadata: { name }, spec: {}, status: { addresses: [{ type: 'InternalIP', address: ip }], conditions: [{ type: 'Ready', status: ready ? 'True' : 'False' }] } });
const pod = (name, on, { ready = true, app = 'web', restarts = 0, waiting = '', owner = 'web-7c9f6d4b8c' } = {}) => ({
  kind: 'Pod', metadata: meta(name, 'shop', { labels: { app }, ownerReferences: owner ? [{ kind: 'ReplicaSet', name: owner }] : [] }), spec: { nodeName: on, containers: [{ image: 'x' }] },
  status: { phase: 'Running', podIP: '10.0.0.9', conditions: [{ type: 'Ready', status: ready ? 'True' : 'False' }], containerStatuses: [{ restartCount: restarts, state: waiting ? { waiting: { reason: waiting } } : {} }] },
});
const svc = { kind: 'Service', metadata: meta('web', 'shop'), spec: { type: 'ClusterIP', selector: { app: 'web' }, ports: [{ port: 80 }] } };

test('the sample: twelve findings are four problems, what is broken first, and every finding is accounted for', () => {
  const A = analyze(sampleCluster().items), xs = incidents(A);
  assert.equal(xs.reduce((n, x) => n + x.n, 0), A.issues.length);
  assert.deepEqual(xs.map((x) => x.sev), ['bad', 'bad', 'warn', 'warn']);
  assert.equal(A.issues.length, 12);
  const [photos] = xs;
  assert.deepEqual(A.nodes.filter((n) => n.gpus.length).map((n) => [n.short, n.gpus.length, n.gpus.filter((g) => g.claimedBy).length]), [['node-1', 1, 1], ['node-5', 2, 1], ['node-6', 1, 0]]);
  assert.deepEqual(A.japps.flatMap((a) => a.find.map((f) => [a.name, f.sev, f.t])), [['home-assistant', 'info', 'Needs broker, which nothing provides']]);
  assert.equal(photos.title, 'photos is down');
  assert.equal(photos.id, 'pod:app-photos/photos-0');
  assert.match(photos.why, /503/);
  assert.deepEqual(photos.impact.map((q) => q.t).slice(0, 2), ['photos.apps.lab.home.arpa', 'photos-share.apps.lab.home.arpa']);
  assert.match(photos.cmd, /^kubectl -n app-photos describe pod photos-0$/);
  assert.equal(xs[1].title, 'image-gen fits on no machine');
  assert.equal(xs[1].node, null);
  assert.equal(xs.find((x) => /unifi/.test(x.title)).title, 'unifi keeps restarting');
  assert.match(xs.find((x) => /unifi/.test(x.title)).cmd, /logs unifi-0 --previous/);
});

test('a healthy cluster has none', () => {
  assert.deepEqual(incidents(analyze(JSON.parse(fs.readFileSync(new URL('../tools/fixtures/k3s-default.json', import.meta.url))).items)), []);
  assert.deepEqual(incidents(null), []);
});

test('a node that is down is the cause of what stopped on it', () => {
  const A = analyze([node('a', '192.0.2.1', false), node('b', '192.0.2.2'), pod('web-7c9f6d4b8c-aaaaa', 'a', { ready: false }), svc]);
  const xs = incidents(A);
  assert.equal(xs.length, 1);
  assert.equal(xs[0].id, 'node:a');
  assert.ok(xs[0].impact.some((q) => q.t === 'Service web'));
});

test('one replica of three down is degraded, not down; a crash points to the last log', () => {
  const A = analyze([node('a', '192.0.2.1'), pod('web-7c9f6d4b8c-aaaaa', 'a', { ready: false, waiting: 'CrashLoopBackOff', restarts: 7 }), pod('web-7c9f6d4b8c-bbbbb', 'a'), pod('web-7c9f6d4b8c-ccccc', 'a'), svc]);
  const [x, ...rest] = incidents(A);
  assert.equal(rest.length, 0);
  assert.equal(x.title, 'web is degraded');
  assert.match(x.why, /2 of 3 pods ready · CrashLoopBackOff/);
  assert.match(x.cmd, /logs web-7c9f6d4b8c-aaaaa --previous/);
  assert.equal(workloadOf(A.pods[0]), 'web');
});

test('a warning about one of k3s\'s own svclb pods is a problem like any other', () => {
  const lb = (on) => ({ kind: 'Pod', metadata: meta(`svclb-web-1a2b3c4d-${on}`, 'kube-system', { labels: { 'svccontroller.k3s.cattle.io/svcname': 'web' }, ownerReferences: [{ kind: 'DaemonSet', name: 'svclb-web-1a2b3c4d' }] }),
    spec: { nodeName: on, containers: [{ image: 'x' }] }, status: { phase: 'Running', conditions: [{ type: 'Ready', status: 'True' }], containerStatuses: [{ restartCount: 0, state: {} }] } });
  const event = { kind: 'Event', type: 'Warning', reason: 'BackOff', message: 'Back-off restarting failed container', count: 4, metadata: meta('e1', 'kube-system'), involvedObject: { kind: 'Pod', namespace: 'kube-system', name: 'svclb-web-1a2b3c4d-a' } };
  const xs = incidents(analyze([node('a', '192.0.2.1'), node('b', '192.0.2.2'), lb('a'), lb('b'), event]));
  assert.equal(xs.length, 1);
  assert.equal(xs[0].id, 'pod:kube-system/svclb-web-1a2b3c4d-a');
  assert.match(xs[0].why, /Back-off restarting failed container \(×4\)/);
});

test('the store adds the machines\' alerts, keeps the list stable, and finds the incident an object is part of', () => {
  const s = createStore();
  s.setCluster(sampleCluster().items, { kind: 'sample', name: 'test' }); s.setLab(SAMPLE_LAB);
  const before = s.incidents;
  assert.equal(before, s.incidents, 'the same array until something changes');
  s.setMetrics({ t: 1, dev: {}, alerts: { 'node-2': [{ sev: 'warn', t: 'CPU saturated: 97% for 24s' }] } });
  const hot = s.incidents.find((x) => x.id === 'node:node-2');
  assert.equal(hot.title, 'node-2: CPU saturated');
  assert.equal(s.incidentOf('svc:app-photos/photos').title, 'photos is down');
  assert.equal(s.incidentOf('pod:app-chat/chat-0'), null);
});

test('a name keeps its letters where a sentence starts with it', () => {
  const why = (message) => incidents(analyze([{ apiVersion: 'kustomize.toolkit.fluxcd.io/v1', kind: 'Kustomization', metadata: { name: 'a', namespace: 'x' }, status: { conditions: [{ type: 'Ready', status: 'False', message }] } }]))[0].why;
  assert.equal(why('platform-x/gone not found'), 'platform-x/gone not found');
  assert.equal(why('build failed'), 'Build failed');
});
