// What runs and what it keeps: Deployments and their kin, claims and volumes, from the fields the objects hold.
import test from 'node:test';
import assert from 'node:assert/strict';
import { analyze } from '../src/data/analyze.js';
import { incidents, workloadOf } from '../src/data/incidents.js';
import { offline } from '../src/data/offline.js';
import { createNet, START_LAYERS } from '../src/world/net.js';
import { layout } from '../src/world/layout.js';
import { clip } from '../src/core/util.js';
import { WHOLE } from './whole.mjs';

const T = (min) => new Date(Date.UTC(2027, 0, 1, 12) - min * 6e4).toISOString(), at = T(0);
const node = (name, ready = 'True') => ({ kind: 'Node', metadata: { name, labels: { 'kubernetes.io/hostname': name } }, status: { addresses: [{ type: 'InternalIP', address: '192.0.2.' + name.slice(-1) }], conditions: [{ type: 'Ready', status: ready, lastHeartbeatTime: at }] } });
const ns = (name, labels) => ({ kind: 'Namespace', metadata: { name, labels } });
const work = (kind, name, spec = {}, status = {}, o = {}) => ({ kind, metadata: { namespace: 'a', name, ...o }, spec: { template: { metadata: { labels: { app: name } } }, ...spec }, status });
const pod = (name, owner, o = {}) => ({ kind: 'Pod', metadata: { namespace: 'a', name, labels: { app: o.app || 'web', ...o.labels }, creationTimestamp: o.born, ownerReferences: owner && [{ kind: owner[0], name: owner[1] }] },
  spec: { nodeName: 'node' in o ? o.node : 'n1', containers: [{ image: 'x' }], volumes: (o.claims || []).map((c) => ({ name: c, persistentVolumeClaim: { claimName: c } })) },
  status: { phase: o.phase || 'Running', conditions: [{ type: 'Ready', status: o.ready === false || o.phase ? 'False' : 'True' }, ...(o.unfit ? [{ type: 'PodScheduled', status: 'False', reason: 'Unschedulable' }] : [])] } });
const claim = (name, o = {}) => ({ kind: 'PersistentVolumeClaim', metadata: { namespace: 'a', name }, spec: { storageClassName: 'disk', accessModes: ['ReadWriteOnce'], volumeName: o.pv ?? 'pv-' + name, resources: { requests: { storage: '1Gi' } } }, status: { phase: o.phase || 'Bound', ...(o.phase ? {} : { capacity: { storage: '2Gi' } }) } });
const on = (...names) => ({ required: { nodeSelectorTerms: [{ matchExpressions: [{ key: 'kubernetes.io/hostname', operator: 'In', values: names }] }] } });
const volume = (name, nodeAffinity, o = {}) => ({ kind: 'PersistentVolume', metadata: { name }, spec: { capacity: { storage: '2Gi' }, storageClassName: 'disk', nodeAffinity, claimRef: o.claim, ...(o.src || { local: { path: '/x' } }) }, status: { phase: o.phase || 'Bound' } });
const svc = (name, app = name) => ({ kind: 'Service', metadata: { namespace: 'a', name }, spec: { selector: { app }, ports: [{ port: 80 }] } });
const read = (...items) => analyze([...WHOLE, node('n1'), node('n2'), ns('a'), ...items], { at });
const says = (A) => incidents(A).map((x) => x.title);

test('a pod is its Deployment, StatefulSet, DaemonSet or CronJob, by who owns it', () => {
  const rs = { labels: { 'pod-template-hash': '5c8744c4b9' } };
  const A = read(work('Deployment', 'web'), work('Deployment', 'web-5c8744c4b9'), work('StatefulSet', 'db'), work('DaemonSet', 'agent'), work('CronJob', 'nightly'), work('CronJob', 'nightly-long'),
    pod('web-5c8744c4b9-zgqls', ['ReplicaSet', 'web-5c8744c4b9'], rs), pod('db-0', ['StatefulSet', 'db']), pod('agent-x', ['DaemonSet', 'agent']), pod('nightly-29966790-x', ['Job', 'nightly-29966790'], { phase: 'Succeeded' }), pod('nightly-long-29966790-x', ['Job', 'nightly-long-29966790'], { phase: 'Succeeded' }), pod('by-hand', ['Job', 'by-hand'], { phase: 'Succeeded' }));
  const of = (n) => { const p = A.R['pod:a/' + n]; return [p.wk?.id, workloadOf(p)]; };
  assert.deepEqual(of('web-5c8744c4b9-zgqls'), ['wk:a/Deployment/web', 'web']);
  assert.deepEqual(of('db-0'), ['wk:a/StatefulSet/db', 'db']);
  assert.deepEqual(of('agent-x'), ['wk:a/DaemonSet/agent', 'agent']);
  assert.deepEqual(of('nightly-29966790-x'), ['wk:a/CronJob/nightly', 'nightly']);
  assert.deepEqual(of('nightly-long-29966790-x'), ['wk:a/CronJob/nightly-long', 'nightly-long']);
  assert.deepEqual(of('by-hand'), [undefined, 'by-hand']);
  assert.equal(read(work('Deployment', 'web'), pod('web-old-x', ['ReplicaSet', 'web-old'])).R['pod:a/web-old-x'].wk, null);      // a ReplicaSet made by hand: no hash, so not the Deployment's
});

test('scaled to 0 is a choice: its Service is no problem, and says why it has no endpoints', () => {
  const A = read(work('Deployment', 'web', { replicas: 0 }), svc('web'));
  assert.deepEqual(says(A), []);
  assert.equal(A.R['svc:a/web'].idle, A.R['wk:a/Deployment/web']);
  assert.deepEqual(says(read(svc('web'))), ['a has no pods']);      // no workload read: as before
  assert.deepEqual(says(read(work('Deployment', 'other', { replicas: 0 }), svc('web'))), ['a has no pods']);      // another one's choice
  const two = read(work('Deployment', 'web', { replicas: 0 }), work('Deployment', 'web-b', { replicas: 1, template: { metadata: { labels: { app: 'web' } } } }), svc('web'));      // one of two asks for a pod and has none
  assert.equal(two.R['svc:a/web'].idle, null);
  assert.deepEqual(says(two), ['Deployment web-b has none of its 1 pod']);
});

test('fewer pods than it asks for, and why, as its own status says', () => {
  const refused = { replicas: 0, conditions: [{ type: 'ReplicaFailure', status: 'True', reason: 'FailedCreate', message: 'admission webhook denied the request' }] };
  const none = incidents(read(work('Deployment', 'web', { replicas: 2 }, refused), svc('web')));
  assert.deepEqual(none.map((x) => [x.sev, x.title, x.why]), [['bad', 'Deployment web has none of its 2 pods', 'Admission webhook denied the request']]);
  const some = read(work('StatefulSet', 'db', { replicas: 3 }, { replicas: 1, readyReplicas: 1 }), pod('db-0', ['StatefulSet', 'db'], { app: 'db' }));
  assert.deepEqual(incidents(some).map((x) => [x.sev, x.title]), [['warn', 'StatefulSet db has 1 of its 3 pods']]);
  const full = read(work('Deployment', 'web', {}, { replicas: 1 }), pod('web-1', ['ReplicaSet', 'web-abcdefghij'], { labels: { 'pod-template-hash': 'abcdefghij' } }));
  assert.deepEqual(says(full), []);      // replicas left out is 1
  assert.deepEqual(says(read(work('Deployment', 'web', { replicas: 2 }, { replicas: 2 }))), []);      // the pods were listed a moment before it made them
});

test('a failed run of a CronJob is over once a later one succeeded, though its pod is gone', () => {
  const run = pod('nightly-29966790-x', ['Job', 'nightly-29966790'], { phase: 'Failed', born: T(300) });
  assert.deepEqual(says(read(work('CronJob', 'nightly', {}, { lastSuccessfulTime: T(100) }), run)), []);
  assert.deepEqual(says(read(work('CronJob', 'nightly', {}, { lastSuccessfulTime: T(900) }), run)), ['nightly failed']);
  assert.deepEqual(says(read(work('CronJob', 'nightly'), run)), ['nightly failed']);
});

test('a claim: who mounts it, its volume, and the machines that volume is tied to', () => {
  const A = read(pod('web-1', null, { claims: ['data', 'share'] }), claim('data'), volume('pv-data', on('n2')), claim('share'), volume('pv-share', undefined, { src: { nfs: { server: '192.0.2.99', path: '/x' } } }), claim('spare', { pv: '', phase: 'Pending' }), claim('both'), volume('pv-both', on('n1', 'n2')));
  const v = (n) => { const r = A.R['vol:a/' + n]; return [r.pods.map((p) => p.name), r.size, r.src, r.tied?.map((n) => n.name), r.only?.name]; };
  assert.deepEqual(v('data'), [['web-1'], '2Gi', 'local', ['n2'], 'n2']);
  assert.deepEqual(v('share'), [['web-1'], '2Gi', 'nfs', undefined, undefined]);
  assert.deepEqual(v('spare'), [[], '1Gi', '', undefined, undefined]);
  assert.deepEqual(v('both'), [[], '2Gi', 'local', ['n1', 'n2'], undefined]);
  assert.deepEqual(says(A), []);
});

test('every way a volume names its machines', () => {
  const tied = (terms) => read(claim('d'), volume('pv-d', { required: { nodeSelectorTerms: terms } })).R['vol:a/d'].tied.map((n) => n.name);
  const e = (key, operator, values) => ({ matchExpressions: [{ key, operator, values }] }), h = 'kubernetes.io/hostname';
  assert.deepEqual(tied([e(h, 'NotIn', ['n1'])]), ['n2']);
  assert.deepEqual(tied([e(h, 'Exists')]), ['n1', 'n2']);
  assert.deepEqual(tied([e('zone', 'Exists')]), []);
  assert.deepEqual(tied([e(h, 'In', ['n1']), e(h, 'In', ['n2'])]), ['n1', 'n2']);      // any one term will do
  assert.deepEqual(tied([{ matchFields: [{ key: 'metadata.name', operator: 'In', values: ['n2'] }] }]), ['n2']);
  assert.deepEqual(tied([{}]), []);      // an empty term matches nothing
});

test('a volume tied to a machine that is gone holds its pod back: one problem', () => {
  const A = read(work('StatefulSet', 'db', { replicas: 1 }, { replicas: 1 }), pod('db-0', ['StatefulSet', 'db'], { app: 'db', claims: ['data'], node: '', phase: 'Pending', unfit: 1 }), claim('data'), volume('pv-data', on('n9')));
  assert.deepEqual(incidents(A).map((x) => [x.sev, x.title, x.why]), [['bad', 'Volume data is tied to a machine that is not here', 'It holds back db-0']]);
  assert.deepEqual(says(read(claim('data'), volume('pv-data', on('n9')))), []);      // nothing waits for it
  assert.deepEqual(says(read(pod('db-0', null, { claims: ['data'] }), claim('data'), volume('pv-data', on('n9')))), []);      // its pod runs, whatever the labels say now
  const part = analyze([pod('db-0', null, { claims: ['data'], node: '', phase: 'Pending', unfit: 1 }), claim('data'), volume('pv-data', on('n9'))], { at });      // no Nodes read: not known to be gone
  assert.equal(part.R['vol:a/data'].tied, undefined); assert.ok(!says(part).some((t) => /Volume/.test(t)));
  assert.deepEqual(says(read(pod('db-0', null, { claims: ['data'], ready: false }), claim('data', { phase: 'Lost' }))), ['db-0 is down', 'Volume data is lost']);
});

test('a volume on a machine that is not Ready: the machine is the problem, not the pod that waits for it', () => {
  const A = analyze([...WHOLE, node('n1'), node('n2', 'False'), ns('a'), pod('db-0', null, { claims: ['data'], node: '', phase: 'Pending', unfit: 1 }), claim('data'), volume('pv-data', on('n2'))], { at });
  assert.deepEqual(incidents(A).map((x) => [x.title, x.why, x.impact.map((i) => i.t)]), [['n2 is not Ready', '1 waits for a volume tied to it', ['db-0']]]);
});

test('a claim not bound yet is said where a pod waits for it, and nowhere else', () => {
  assert.deepEqual(says(read(claim('data', { pv: '', phase: 'Pending' }))), []);
  const [x] = incidents(read(pod('web-1', null, { claims: ['data'], node: '', phase: 'Pending', unfit: 1 }), claim('data', { pv: '', phase: 'Pending' })));
  assert.deepEqual([x.title, x.why], ['web-1 fits on no machine', 'Volume data not bound yet · Not scheduled yet']);
});

test('an event about a workload or its ReplicaSet is told with it, and is over once it has its pods', () => {
  const ev = (kind, name) => ({ kind: 'Event', type: 'Warning', reason: 'FailedCreate', message: 'exceeded quota', lastTimestamp: T(3), metadata: { namespace: 'a', name: 'e' }, involvedObject: { kind, namespace: 'a', name } });
  const short = work('Deployment', 'web', { replicas: 2 }, { replicas: 0, readyReplicas: 0 });
  assert.equal(incidents(read(short, ev('ReplicaSet', 'web-5c8744c4b9'))).length, 1);
  assert.deepEqual(says(read(work('Deployment', 'web', { replicas: 2 }, { replicas: 2, readyReplicas: 2 }), ev('ReplicaSet', 'web-5c8744c4b9'))), []);
  assert.deepEqual(says(read(work('CronJob', 'nightly', {}, { lastSuccessfulTime: T(1) }), ev('Job', 'nightly-29966790'))), []);
  assert.equal(says(read(ev('Deployment', 'web'))).length, 1);      // workloads not read: its event still counts
});

test('a long reason is cut at a word in the list', () => {
  assert.equal(clip('Exceeded quota'), 'Exceeded quota'); assert.equal(clip(''), '');
  assert.equal(clip('one two three', 9), 'one two …'); assert.equal(clip('word '.repeat(60)).length, 141);
});

test('scaled to 0 behind a webhook the API server insists on is a problem', () => {
  const hook = { kind: 'ValidatingWebhookConfiguration', metadata: { name: 'check' }, webhooks: [{ clientConfig: { service: { namespace: 'a', name: 'web' } } }] };
  assert.deepEqual(incidents(read(work('Deployment', 'web', { replicas: 0 }), svc('web'), hook)).map((x) => [x.sev, x.title, x.why]), [['bad', 'Deployment web is scaled to 0', 'The API server refuses what 1 webhook covers']]);
});

test('offline: what a machine takes down with its data on it starts nowhere else', () => {
  const A = read(pod('web-1', null, { claims: ['data'] }), pod('api-1', null, { app: 'api', claims: ['share'] }), pod('far-1', null, { app: 'far', node: 'n2', claims: ['far'] }), claim('data'), volume('pv-data', on('n1')), claim('share'), volume('pv-share'), claim('far'), volume('pv-far', on('n2')), claim('idle'), volume('pv-idle', on('n1')));
  assert.deepEqual(offline(A, 'node:n1').stops.at(-1), { id: 'vol:a/data', t: 'Volume a/data', sub: 'tied to this machine: web-1 can start nowhere else' });
  assert.ok(offline(A, 'node:n1').ids.has('vol:a/data'));
  assert.equal(offline(A, 'node:n2').stops.at(-1).id, 'vol:a/far');
});

test('a feed without these kinds says nothing about them', () => {
  const A = read(pod('web-1', ['ReplicaSet', 'web-5c8744c4b9'], { claims: ['data'], labels: { 'pod-template-hash': '5c8744c4b9' } }), svc('web'));
  assert.deepEqual([A.vols, A.wks, A.loose, A.keeps, says(A)], [[], [], [], false, []]);
  assert.equal(workloadOf(A.R['pod:a/web-1']), 'web');
});

/* what is drawn and said of them */
const netOf = (A, lens = 'storage') => createNet(A, { state: { lens, layers: { ...START_LAYERS }, colorBy: 'kind', physCount: 0 }, has: () => true, edges: () => [], pinInfo: () => null });
const lists = (A, lens = 'storage') => Object.fromEntries(netOf(A, lens).lensPanel(lens).sections.map((x) => [x.t, x.blocks.flatMap((b) => b.items ?? []).map((r) => [r.t, r.sub])]));
const said = (A, id) => Object.fromEntries(netOf(A).describe(id).rows);
const kept = [pod('web-1', null, { claims: ['data', 'share'] }), claim('data'), volume('pv-data', on('n1')), claim('share'), volume('pv-share', undefined, { src: { nfs: { server: '192.0.2.99', path: '/x' } } }), claim('zoned'), volume('pv-zoned', on('n1', 'n2')),
  work('Deployment', 'asleep', { replicas: 0, template: { spec: { volumes: [{ name: 'd', persistentVolumeClaim: { claimName: 'zoned' } }] } } }), claim('new', { pv: '', phase: 'Pending' }), pod('new-1', null, { claims: ['new'] }),
  claim('spare'), volume('pv-spare', on('n2')), volume('pv-old', on('n2'), { phase: 'Released', claim: { namespace: 'a', name: 'gone' } })];

test('the Storage lens: each claim once, by where its volume can be used', () => {
  assert.deepEqual(lists(read(...kept)), {
    'Tied to one machine': [['a/data', 'n1, used by web-1']],
    'Tied to some machines': [['a/zoned', 'tied to n1, n2, used by Deployment asleep, scaled to 0']],
    'Not tied to a machine': [['a/share', 'nfs, used by web-1']],
    'Not bound yet': [['a/new', 'for new-1']],
    'Claims no pod uses': [['a/spare', 'tied to n2']],
    'Volumes no claim holds': [['a/gone', 'Released, tied to n2']] });
  assert.deepEqual(netOf(read(...kept)).lensEdges('storage').map((f) => f.ids.join(' > ')).sort(), ['pod:a/new-1 > vol:a/new', 'pod:a/web-1 > vol:a/data', 'pod:a/web-1 > vol:a/share', 'vol:a/data > node:n1', 'vol:a/spare > node:n2']);
});

test('the lens is there only when the feed has claims or volumes', () => {
  const has = (A) => netOf(A).lensesNow().some((l) => l.id === 'storage');
  assert.ok(has(read(claim('data')))); assert.ok(has(read(volume('pv', on('n1'), { phase: 'Available' }))));
  assert.ok(!has(read(pod('web-1', null, { claims: ['data'] }))));
});

test('a claim whose workload is asleep is not called unused: a StatefulSet by its own template, a CronJob between runs', () => {
  const A = read(work('StatefulSet', 'db', { replicas: 0, volumeClaimTemplates: [{ metadata: { name: 'data' } }] }), claim('data-db-0'), claim('data-db-x'), claim('data-db-0-old'),
    work('CronJob', 'nightly', { jobTemplate: { spec: { template: { spec: { volumes: [{ name: 'd', persistentVolumeClaim: { claimName: 'dump' } }] } } } } }), claim('dump'));
  assert.deepEqual(lists(A)['Claims no pod uses'].map((x) => x[0]), ['a/data-db-0-old', 'a/data-db-x']);
  assert.equal(said(A, 'vol:a/dump')['Used by'], 'CronJob nightly, with no pod now');
  assert.equal(said(A, 'vol:a/data-db-0')['Used by'], 'StatefulSet db, scaled to 0');
});

test('cards say where a volume can be used, and only what was read', () => {
  const A = read(...kept);
  assert.equal(said(A, 'pod:a/web-1').Volumes, 'data, 2Gi, tied to n1\nshare, 2Gi, not tied to a machine');
  assert.equal(said(A, 'node:n1')['Volumes tied to it'], 'a/data, 2Gi');
  assert.equal(said(read(pod('web-1', null, { claims: ['data'] })), 'pod:a/web-1').Volumes, 'data');      // claims not read: the name the pod gives
  const only = netOf(read(claim('data'))).describe('vol:a/data');
  assert.match(only.made, /was not read/); assert.ok(!only.rows.some(([k]) => k === 'Tied to'));
  assert.match(netOf(read(work('Deployment', 'web'), pod('web-5c8744c4b9-x', ['ReplicaSet', 'web-5c8744c4b9'], { labels: { 'pod-template-hash': '5c8744c4b9' } }))).describe('pod:a/web-5c8744c4b9-x').made, /^Owned by ReplicaSet web-5c8744c4b9, of Deployment web\.$/);
});

test('scaled to 0 and suspended are listed under Health, not counted', () => {
  const A = read(work('Deployment', 'web', { replicas: 0 }), work('CronJob', 'nightly', { suspend: true }), svc('web'));
  assert.deepEqual(lists(A, 'health')['Asked to run nothing'], [['Deployment web', 'scaled to 0, in a'], ['CronJob nightly', 'suspended, in a']]);
  assert.deepEqual(says(A), []);
  assert.match(said(A, 'svc:a/web').Endpoints, /^none: Deployment web, scaled to 0/);
});

test('a path goes on to the volumes and their machine; from a volume, only to that one', () => {
  const path = (A, id) => netOf(A).tracePath(id)?.hops.map((h) => (h.with ? '+ ' : '') + h.label + (h.sub ? ` (${h.sub})` : ''));
  const A = read(...kept, svc('web'));
  assert.deepEqual(path(A, 'pod:a/web-1'), ['Service · web (:80)', 'web-1 (on n1)', 'Volume · data (2Gi · tied to n1)', '+ Volume · share (2Gi · not tied to a machine)']);
  assert.deepEqual(path(A, 'vol:a/share'), ['Service · web (:80)', 'web-1 (on n1)', 'Volume · share (2Gi · not tied to a machine)']);
  assert.equal(path(A, 'vol:a/spare'), undefined);
});

test('an ephemeral volume is the claim Kubernetes makes for the pod', () => {
  const p = pod('web-1', null); p.spec.volumes = [{ name: 'tmp', ephemeral: {} }];
  assert.deepEqual(read(p, claim('web-1-tmp')).R['vol:a/web-1-tmp'].pods.map((x) => x.name), ['web-1']);
});

test('a claim no pod uses says whose it is and since when, as it states', () => {
  const c = claim('cache'); c.metadata.ownerReferences = [{ kind: 'Mover', name: 'data' }]; c.status.conditions = [{ type: 'Unused', status: 'True', lastTransitionTime: T(60) }];
  const A = read(c, volume('pv-cache', on('n1')));
  assert.deepEqual(lists(A)['Claims no pod uses'], [['a/cache', 'tied to n1, owned by Mover data, none since 2027-01-01 11:00 UTC']]);
  assert.equal(said(A, 'vol:a/cache')['Used by'], 'no pod since 2027-01-01 11:00 UTC, and no workload read names it');
});

test('a volume stands on its namespace\'s deck, and its path stops at the volume: what its pods need is not on it', () => {
  const deny = { kind: 'NetworkPolicy', metadata: { namespace: 'a', name: 'env-need-db', annotations: { 'hosting.jarvis.io/copied-from': 'b/db:80/TCP' } }, spec: { podSelector: {}, policyTypes: ['Egress'], egress: [] } };
  const A = read(ns('b'), pod('web-1', null, { claims: ['data'] }), claim('data'), volume('pv-data', on('n1')), deny, { ...svc('db'), metadata: { namespace: 'b', name: 'db' } });
  assert.ok(layout(A).items.some((x) => x.id === 'vol:a/data' && x.t === 'vol' && x.ns === 'ns:a'));
  const hops = (id) => netOf(A).tracePath(id).hops.map((h) => h.label);
  assert.ok(hops('pod:a/web-1').includes('Need · db')); assert.ok(!hops('vol:a/data').includes('Need · db'));
});
