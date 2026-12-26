import assert from 'node:assert/strict';
import { test } from 'node:test';
import { quantity, readCluster, repository } from '../src/cluster.js';
import { READY, app, card, claim, cluster, policy } from './made.mjs';

const one = (...more) => readCluster(cluster(...more)).apps[0];

test('an app is its folder, its tag, its env\'s file and its addresses, and a copy keeps its own name', () => {
  const env = readCluster(cluster(
    app('chess', { spec: { network: { web: [{ service: 'w', port: 80 }, { name: 'admin', service: 'w', port: 81 }] }, volumes: [] } }), app('chess-kids', { folder: 'chess', version: 'v0.3.0' }),
    { kind: 'GitRepository', metadata: { namespace: 'flux-system', name: 'flux-system' }, spec: { url: 'ssh://git@github.com/someone/cluster', ref: { name: 'refs/heads/main' } } }));
  assert.deepEqual(env.apps.map(({ name, folder, copy, version }) => [name, folder, copy, version]), [['chess', 'chess', false, 'v1.0.0'], ['chess-kids', 'chess', true, 'v0.3.0']]);
  assert.deepEqual(env.apps[0].webs, [{ host: 'chess.apps.home.lan', name: '' }, { host: 'chess-admin.apps.home.lan', name: 'admin' }]);
  assert.deepEqual([env.env, env.domain, env.repository, env.file], ['home', 'apps.home.lan', 'https://github.com/someone/apps',
    { path: 'envs/home/values/apps.yaml', branch: 'main', repository: { host: 'github.com', path: 'someone/cluster', url: 'https://github.com/someone/cluster' } }]);
});

test('a repository\'s address is read in each form Git takes', () => {
  for (const address of ['https://github.com/a/b', 'https://github.com/a/b.git/', 'ssh://git@github.com/a/b', 'git@github.com:a/b.git', 'ssh://git@github.com:22/a/b']) assert.equal(repository(address)?.url, 'https://github.com/a/b', address);
  assert.equal(repository('https://git.home.lan/x/y/z').path, 'x/y/z');
  assert.equal(repository(''), null);
});

test('what the env gives an app is read from what core wrote for it', () => {
  const db = app('db', { spec: { network: { ports: [{ name: 'sql', service: 'pg', port: 5432, protocol: 'TCP' }] }, volumes: [] } });
  const shop = app('shop', { set: { app_grant_root: 'true', app_grant_host_path: 'true', app_grant_gpu: 'true', app_gpu_node: 'node2' }, more: [
    policy('env-internet'), policy('env-need-store', {}, 'app-db/pg:5432/TCP'), policy('env-need-cluster', {}, 'platform-cluster-read/cluster-read:8080/TCP'),
    policy('env-need-printer', { egress: [{ to: [{ ipBlock: { cidr: '192.168.1.9/32' } }], ports: [{ port: 631, protocol: 'TCP' }] }] }),
    { kind: 'Service', metadata: { name: 'lan-shop' }, spec: { type: 'LoadBalancer', ports: [{ port: 8443, protocol: 'TCP' }] } }] });
  const env = readCluster(cluster(db, shop, { kind: 'Service', metadata: { namespace: 'platform-gateway', name: 'traefik' }, spec: { type: 'LoadBalancer', ports: [{ port: 443 }] } }));
  const { granted } = env.apps[1];
  assert.deepEqual([granted.internet, granted.lan, granted.gpu, granted.gpuNode, granted.risky], [true, false, true, 'node2', ['root', 'host-path']]);
  assert.deepEqual(granted.needs.map(({ need, from }) => [need, from]), [['store', 'db:sql'], ['cluster', 'cluster-read:http'], ['printer', '192.168.1.9/32 631/TCP']]);
  assert.deepEqual(granted.ports, [{ name: 'shop', number: 8443, protocol: 'TCP' }]);
  assert.deepEqual(env.apps[0].usedBy, ['shop']);
  assert.deepEqual([...env.held], [['8443/TCP', 'shop'], ['443/TCP', '']]);
});

test('a feature\'s port is on offer only where the feature runs', () => {
  const service = { kind: 'Service', metadata: { namespace: 'platform-cluster-read', name: 'cluster-read' }, spec: {} };
  assert.deepEqual(readCluster(cluster(app('a'), service)).providers.map(({ from, port }) => `${from}:${port}`), ['cluster-read:http']);
  assert.deepEqual(readCluster(cluster(app('a'))).providers, []);
});

test('a card is free until a claim holds it, and only NVIDIA\'s driver counts', () => {
  const { cards } = readCluster(cluster(app('llm'), card('node1', '16311Mi'), card('node2', '8188Mi'), card('node3', '24564Mi'), card('node4', '8Gi', 'gpu.example.com'),
    claim('app-llm', 'node1'), claim('default', 'node3'), claim('app-other', 'node2', 'gpu.example.com')));
  assert.deepEqual(cards.map(({ node, bytes, heldBy }) => [node, bytes, heldBy]), [['node2', 8188 * 2 ** 20, ''], ['node1', 16311 * 2 ** 20, 'llm'], ['node3', 24564 * 2 ** 20, 'default']]);
});

test('a card a grant names stays that app\'s while it holds none', () => {
  const kept = { set: { app_grant_gpu: 'true', app_gpu_node: 'node1' } };
  const { cards } = readCluster(cluster(app('a', kept), app('b', kept), app('c', kept), card('node1', '8Gi'), card('node1', '16Gi'), claim('app-c', 'node2')));
  assert.deepEqual(cards.map(({ keptFor }) => keptFor), ['a', 'b']);
  assert.deepEqual(readCluster(cluster(app('a', kept), card('node1', '8Gi'), claim('app-a', 'node1'))).cards.map(({ heldBy, keptFor }) => [heldBy, keptFor]), [['a', '']]);
});

test('the env\'s LAN ranges show only in what core wrote from them', () => {
  const internet = (...except) => app('a', { more: [policy('env-internet', { egress: [{ to: [{ ipBlock: { cidr: '0.0.0.0/0', except: ['10.0.0.0/8', '172.16.0.0/12', '192.168.0.0/16', '100.64.0.0/10', '169.254.0.0/16', '10.42.0.0/16', '10.43.0.0/16', ...except] } }] }] })] });
  const ranges = [{ kind: 'Node', metadata: { name: 'n' }, spec: { podCIDR: '10.42.3.0/24' } }, { kind: 'Service', metadata: { namespace: 'default', name: 'kubernetes' }, spec: { clusterIP: '10.43.0.1' } }];
  assert.deepEqual(readCluster(cluster(internet('192.168.1.0/24'), ranges)).lan, ['192.168.1.0/24']);
  assert.equal(readCluster(cluster(internet(), ranges)).lan, null);
  assert.deepEqual(readCluster(cluster(app('a', { more: [policy('env-lan-all', { egress: [{ to: [{ ipBlock: { cidr: '10.1.0.0/16' } }] }] })] }))).lan, ['10.1.0.0/16']);
});

const event = (reason, message, at, { type = 'Warning', kind = 'Pod', name = 'a-0' } = {}) => ({ kind: 'Event', type, reason, message, lastTimestamp: `2026-01-01T${at}:00Z`, involvedObject: { kind, name }, metadata: { name: reason } });
const failing = (status) => ({ status: { phase: 'Running', startTime: '2026-01-01T09:00:00Z', conditions: [{ type: 'Ready', status: 'False' }], ...status } });
const container = (state, more = {}) => ({ containerStatuses: [{ state, ...more }] });
const unscheduled = (message) => ({ status: { phase: 'Pending', conditions: [{ type: 'PodScheduled', status: 'False', message }] } });
const job = { metadata: { ownerReferences: [{ kind: 'Job' }] }, status: { phase: 'Failed' } };
const good = { metadata: { creationTimestamp: '2026-01-01T09:00:00Z' }, status: { phase: 'Running', conditions: READY } };
const refusal = (at) => event('FailedCreate', 'exceeded quota', at, { kind: 'ReplicaSet', name: 'a' });
const waiting = (reason) => container({ waiting: { reason } });
const wired = (...conditions) => ({ status: { conditions: conditions.map((each) => ({ type: 'Ready', ...each })) } });

for (const [what, options, state, says] of [
  ['well', {}, 'running', /^Running$/],
  ['out of memory', { pods: [failing(container({ waiting: { reason: 'CrashLoopBackOff' } }, { restartCount: 3, lastState: { terminated: { reason: 'OOMKilled' } } }))] }, 'trouble', /out of memory.*restarted 3 times/],
  ['crashing', { pods: [failing(container({ waiting: { reason: 'CrashLoopBackOff' } }, { restartCount: 1 }))] }, 'trouble', /keeps stopping.*restarted once/],
  ['without its image', { pods: [failing(container({ waiting: { reason: 'ImagePullBackOff' } }))] }, 'trouble', /image can't be downloaded/],
  ['without its Secret', { pods: [failing(container({ waiting: { reason: 'CreateContainerConfigError' } }))] }, 'trouble', /missing/],
  ['waiting for a card', { pods: [unscheduled('4 cannot allocate all claims')] }, 'waiting', /graphics card/],
  ['waiting for room', { pods: [unscheduled('3 Insufficient memory')] }, 'waiting', /room/],
  ['half well', { pods: [good, unscheduled('4 cannot allocate all claims')] }, 'waiting', /graphics card\. The rest of it runs/],
  ['just started', { pods: [failing({ startTime: '2026-01-01T11:58:00Z' })] }, 'starting', /^Starting/],
  ['downloading for hours', { pods: [failing(container({ running: {} }, { started: false }))] }, 'starting', /Still starting, after 3 hours/],
  ['not answering', { pods: [failing(container({ running: {} }, { started: true }))] }, 'trouble', /health check/],
  ['stuck', { pods: [failing(waiting('ContainerCreating'))], more: [event('FailedMount', 'no such volume', '11:50')] }, 'trouble', /Stuck before its start, for 3 hours/],
  ['pulling a big image', { pods: [failing(waiting('ContainerCreating'))], more: [event('FailedMount', 'not yet', '09:00'), event('Pulling', 'Pulling image', '09:01', { type: 'Normal' })] }, 'starting', /Downloading its image, for 3 hours now/],
  ['downloading before it starts', { pods: [failing({ initContainerStatuses: [{ state: { running: {} } }], ...waiting('PodInitializing') })] }, 'starting', /Still getting ready, after 3 hours/],
  ['back from its machine\'s restart', { pods: [failing({ startTime: '2025-12-20T12:00:00Z', conditions: [{ type: 'Ready', status: 'False', lastTransitionTime: '2026-01-01T11:58:00Z' }], ...container({ running: {} }, { started: false }) })] }, 'starting', /^Starting\.$/],
  ['between two crashes', { pods: [failing(container({ running: {} }, { started: true, restartCount: 9, lastState: { terminated: { startedAt: '2026-01-01T11:54:30Z', finishedAt: '2026-01-01T11:55:00Z' } } }))] }, 'trouble', /keeps stopping.*9 times/],
  ['back once more from its machine\'s restart', { pods: [failing({ conditions: [{ type: 'Ready', status: 'False', lastTransitionTime: '2026-01-01T11:58:00Z' }],
    ...container({ running: {} }, { started: true, restartCount: 9, lastState: { terminated: { reason: 'Unknown', exitCode: 255, startedAt: '2025-12-20T12:00:00Z', finishedAt: '2026-01-01T11:57:00Z' } } }) })] }, 'starting', /^Starting\.$/],
  ['beside a pod that was evicted', { pods: [good, { status: { phase: 'Failed', reason: 'Evicted' } }] }, 'running', /^Running$/],
  ['only an evicted pod', { pods: [{ status: { phase: 'Failed', reason: 'Evicted' } }] }, 'trouble', /Its pod failed/],
  ['refused its update', { pods: [good], more: [refusal('11:50')] }, 'trouble', /refuses its new pods\. What ran before still runs/],
  ['let in after a refusal', { pods: [good], more: [refusal('08:50')] }, 'running', /^Running$/],
  ['ill in two ways', { pods: [good, failing(waiting('CrashLoopBackOff')), unscheduled('3 Insufficient memory')] }, 'trouble', /right after it starts\.$/],
  ['running while Flux goes over it', { pods: [good], wiring: wired({ status: 'Unknown', reason: 'Progressing' }) }, 'running', /^Running$/],
  ['running while its wiring waits', { pods: [good], wiring: wired({ status: 'False', reason: 'DependencyNotReady' }) }, 'running', /^Running$/],
  ['on its way', { pods: [], wiring: wired({ status: 'False', reason: 'DependencyNotReady' }) }, 'starting', /taking in what the env gives it/],
  ['running what it had when a change is refused', { pods: [good], wiring: wired({ status: 'False', reason: 'BuildFailed' }) }, 'trouble', /didn't take what the env gives it\. What ran before still runs/],
  ['running beside a failed job', { pods: [good, job] }, 'running', /^Running$/],
  ['replaced by a new pod', { pods: [good, { ...failing({}), metadata: { deletionTimestamp: '2026-01-01T11:59:00Z' } }] }, 'running', /^Running$/],
  ['with no pod', { pods: [] }, 'idle', /Nothing of it is running/],
  ['refused its pods', { pods: [], more: [{ kind: 'Event', type: 'Warning', reason: 'FailedCreate', message: 'exceeded quota', involvedObject: { kind: 'ReplicaSet' }, metadata: { name: 'e' } }] }, 'trouble', /refuses its pods/],
  ['refused by the cluster', { wiring: { status: { conditions: [{ type: 'Ready', status: 'False', message: 'denied' }] } } }, 'trouble', /didn't take what the env gives it/],
  ['at an address that leads nowhere', { more: [{ kind: 'HTTPRoute', metadata: { name: 'app-web' }, spec: {}, status: { parents: [{ conditions: [{ type: 'Accepted', status: 'True' }, { type: 'ResolvedRefs', status: 'False' }] }] } }] }, 'trouble', /address leads nowhere/],
  ['paused', { wiring: { spec: { suspend: true, path: '', postBuild: { substitute: { app_name: 'a' } } }, status: { conditions: READY } } }, 'paused', /paused/],
  ['moving to a new release', { applied: 'cd'.repeat(20) }, 'updating', /Moving from v0\.9\.0 to v1\.0\.0/],
]) {
  test(`an app is ${what}`, () => {
    const { health } = one(app('a', options));
    assert.equal(health.state, state, health.says);
    assert.match(health.says, says);
  });
}

test('a volume was last backed up when its oldest claim was, whatever its StatefulSet calls them', () => {
  const source = (claim, lastSyncTime) => ({ kind: 'ReplicationSource', metadata: { name: claim }, spec: { sourcePVC: claim }, status: { lastSyncTime } });
  const volumes = ['data', 'data-big', 'plain', 'other'].map((name) => ({ name, backup: true }));
  assert.deepEqual(one(app('a', { spec: { volumes }, more: [source('data-web-0', '2026-01-01T06:00:00Z'), source('data-web-1', '2026-01-01T05:00:00Z'), source('data-big-web-0', '2026-01-01T04:00:00Z'), source('plain', '2026-01-01T03:00:00Z')] })).backups,
    { data: '2026-01-01T05:00:00Z', 'data-big': '2026-01-01T04:00:00Z', plain: '2026-01-01T03:00:00Z' });
});

test('the cluster\'s own words come with the trouble', () => {
  assert.equal(one(app('a', { pods: [], more: [{ kind: 'Event', type: 'Warning', reason: 'FailedCreate', message: 'exceeded quota', metadata: { name: 'e' } }] })).health.detail, 'exceeded quota');
});

test('quantities are read as Kubernetes writes them', () => {
  assert.deepEqual(['500m', '2', '1.5', '512Mi', '16G', '', 'x', undefined].map(quantity), [0.5, 2, 1.5, 512 * 2 ** 20, 16e9, 0, 0, 0]);
});
