import assert from 'node:assert/strict';
import { test } from 'node:test';
import { load } from '../src/vendor/js-yaml.mjs';
import { readCluster } from '../src/cluster.js';
import { asksOf, candidates, cardSize, choose, entryText, fit, inWords, missingProvider, nameProblem, newAsks, numberProblem, staysShut, steps } from '../src/entry.js';
import { app, card, claim, cluster, policy } from './made.mjs';

const made = (name, spec = {}, readme = '', version = 'v1.0.0') => ({ name, version, readme, spec: { volumes: [], ...spec } });
const port = (name, number, protocol = 'TCP') => ({ name, service: name, port: number, protocol });
const entry = (each, env, shelf = [each]) => load(`apps:\n${entryText(each, choose(each, env, shelf))}`).apps;
const NONE = readCluster(cluster());

test('an app that asks for nothing gets its version and nothing else', () => {
  assert.equal(entryText(made('chess'), choose(made('chess'), NONE, [])), '  chess:\n    version: v1.0.0\n');
});

test('everything an app asks for is granted, and a size above core\'s default is written as the strings core takes', () => {
  const all = made('all', { network: { web: [{ service: 'w', port: 80 }], egress: { internet: true } }, risky: { root: true, hostPath: true, hostNetwork: true, privileged: true }, gpu: { memory: '8G' }, resources: { cpu: 3 } });
  assert.deepEqual(entry(all, NONE), { all: { version: 'v1.0.0', resources: { cpu: '3', memory: '512Mi' }, grants: ['privileged', 'root', 'host-network', 'host-path', 'gpu', 'internet'] } });
  assert.deepEqual(entry(made('small', { resources: { cpu: '200m', memory: '128Mi' } }), NONE), { small: { version: 'v1.0.0' } });
});

test('an app that is already here becomes a copy, with a name nobody has', () => {
  const page = { network: { web: [{ service: 'w', port: 80 }] }, volumes: [] };
  const env = readCluster(cluster(app('chess', { spec: page }), app('chess-2', { folder: 'chess', spec: page }), app('x', { spec: { ...page, network: { web: [{ name: 'y', service: 'w', port: 80 }] } } })));
  assert.deepEqual(entry(made('chess', page), env), { 'chess-3': { app: 'chess', version: 'v1.0.0' } });
  const problems = ['chess-2', 'chess-3', 'other', 'chess-B', `chess-${'a'.repeat(60)}`].map((key) => Boolean(nameProblem(key, made('chess', page), env)));
  assert.deepEqual(problems, [true, false, true, true, true]);
  // x's page named y answers at x-y, so no app or copy x-y can.
  assert.match(nameProblem('x-y', made('x', page), env), /x-y is taken/);
});

test('a need is filled from what this env, then the makers\' examples, then the names say', () => {
  const serves = (name, ...ports) => app(name, { spec: { network: { ports }, volumes: [] } });
  const chat = made('chat', { network: { needs: ['model'] } });
  const env = (...more) => readCluster(cluster(serves('llm', port('api', 8080)), serves('llm-big', port('api', 8080)), serves('box', port('model', 80)), serves('db', port('sql', 5432)), ...more));
  const first = (each, where, shelf = [each]) => candidates('model', each, where, shelf).filter((one) => one.suggest).map((one) => one.from);
  assert.deepEqual(first(chat, env()), ['box:model']);
  assert.deepEqual(first({ ...chat, readme: 'Grant `provide model llm:api`.' }, env()), ['llm:api', 'box:model']);
  assert.deepEqual(first(chat, env(), [chat, made('tutor', {}, 'provide model llm:api')]), ['llm:api', 'box:model']);
  const used = env(app('tutor', { more: [policy('env-need-model', {}, 'app-llm-big/api:8080/TCP')] }));
  assert.deepEqual(first(chat, used), ['llm-big:api', 'box:model']);
  assert.deepEqual(entry(chat, used), { chat: { version: 'v1.0.0', grants: ['provide model llm-big:api'] } });
});

test('a need nothing provides leaves no line, and names the app that would', () => {
  const chat = made('chat', { network: { needs: ['model'] } }, 'provide model llm:api');
  const lone = made('lone', { network: { needs: ['tea'] } });
  const shelf = [chat, lone, made('llm', { network: { ports: [port('api', 8080)] } })];
  assert.deepEqual(entry(chat, NONE, shelf), { chat: { version: 'v1.0.0' } });
  assert.deepEqual([missingProvider('model', chat, NONE, shelf), missingProvider('tea', lone, NONE, shelf)], ['llm', '']);
  assert.deepEqual([fit(chat, NONE, shelf).says, fit(lone, NONE, shelf).says], ['Needs llm first', 'Needs a “tea”; none here']);
});

test('a LAN number is the maker\'s, or the next one free, never core\'s or another port\'s', () => {
  const both = made('both', { network: { ports: [port('a', 443), port('b', 443), port('dns', 53, 'UDP')] } });
  assert.deepEqual(entry(both, NONE), { both: { version: 'v1.0.0', grants: ['lan-port a 10443', 'lan-port b 10444', 'lan-port dns 10053'] } });
  const env = readCluster(cluster(app('x', { more: [{ kind: 'Service', metadata: { name: 'lan-g' }, spec: { type: 'LoadBalancer', ports: [{ port: 8080, protocol: 'TCP' }] } }] })));
  const game = made('game', { network: { web: [{ service: 'w', port: 80 }], ports: [port('play', 7777)] } }, 'Try `lan-port play 8080`.');
  assert.deepEqual(entry(game, env), { game: { version: 'v1.0.0', grants: ['lan-port play 18080'] } });
  const choices = choose(both, env, []);
  const says = (number) => { choices.ports.a.number = number; return numberProblem(both, choices, 'a', env); };
  assert.deepEqual([9000, 443, 8080, 10444, 0, NaN].map(says), ['', 'The cluster itself uses 443.', 'x already has 8080.', '“b” already has 10444.', 'It takes a number from 1 to 65535.', 'It takes a number from 1 to 65535.']);
});

test('a port stays off the network when the app has a page, or when other apps are what it\'s for', () => {
  const ports = { ports: [port('api', 8080)] };
  assert.deepEqual(entry(made('paged', { network: { ...ports, web: [{ service: 'w', port: 80 }] } }), NONE), { paged: { version: 'v1.0.0' } });
  assert.deepEqual(entry(made('llm', { network: ports }), NONE, [made('llm', { network: ports }), made('chat', {}, 'provide model llm:api')]), { llm: { version: 'v1.0.0' } });
});

test('a card goes to the smallest that is free and big enough, and the shelf says when there is none', () => {
  const asks = (memory) => made('paint', { gpu: memory ? { memory } : {} });
  const env = readCluster(cluster(app('llm'), card('node1', '8188Mi'), card('node2', '16311Mi'), card('node3', '16311Mi'), claim('app-llm', 'node2')));
  assert.deepEqual(['8G', '16G', '24G', ''].map((memory) => entry(asks(memory), env).paint.grants), [['gpu node1'], ['gpu node3'], ['gpu'], ['gpu node1']]);
  const full = readCluster(cluster(card('node2', '16311Mi'), claim('default', 'node2')));
  assert.deepEqual([fit(asks('16G'), env, []), fit(asks('24G'), env, []).says, fit(asks('16G'), full, []).says, fit(asks(''), NONE, []).says],
    [{ ready: true, says: 'Ready to add' }, 'Needs a 24 GB card; none here', 'Needs a 16 GB card; it\'s taken', 'Needs a graphics card; none here']);
  const kept = readCluster(cluster(app('llm', { set: { app_grant_gpu: 'true', app_gpu_node: 'node1' } }), card('node1', '8188Mi'), card('node2', '16311Mi')));
  assert.deepEqual(entry(asks('8G'), kept).paint.grants, ['gpu node2']);
  assert.deepEqual(env.cards.map(cardSize), ['8 GB', '16 GB', '16 GB']);
});

test('the whole LAN is granted only where the env is known to list its ranges, since core refuses it elsewhere', () => {
  const wide = made('wide', { network: { egress: { lan: true } } });
  const env = readCluster(cluster(app('x', { more: [policy('env-lan-all', { egress: [{ to: [{ ipBlock: { cidr: '192.168.1.0/24' } }] }] })] })));
  assert.deepEqual([entry(wide, NONE), entry(wide, env)], [{ wide: { version: 'v1.0.0' } }, { wide: { version: 'v1.0.0', grants: ['lan-all'] } }]);
});

test('a maker\'s settings go in only for a chart, and wait for a person where they have a gap to fill', () => {
  const shown = (value) => `\`\`\`yaml\napps:\n  llm:\n    version: v1.0.0\n    values:\n      model: ${value}\n\`\`\``;
  const chart = { chart: { url: 'oci://x/y', version: '1' } };
  assert.deepEqual(entry(made('llm', chart, shown('small')), NONE).llm.values, { model: 'small' });
  assert.equal(entry(made('llm', chart, shown('<owner>/<model>')), NONE).llm.values, undefined);
  assert.equal(entry(made('llm', {}, shown('small')), NONE).llm.values, undefined);
});

test('answers change the entry: refusals, a device on the network, another card', () => {
  const each = made('each', { network: { needs: ['db'], egress: { internet: true } }, gpu: {} });
  const choices = { ...choose(each, NONE, []), internet: false, gpu: 'node9', needs: { db: '192.168.1.20/32 5432/TCP' } };
  assert.deepEqual(load(entryText(each, choices)), { each: { version: 'v1.0.0', grants: ['gpu node9', 'provide db 192.168.1.20/32 5432/TCP'] } });
});

test('asks are put in words, the dangerous ones marked, and what stays shut is said', () => {
  const asks = asksOf({ network: { needs: ['model'], egress: { lan: true } }, risky: { root: true }, volumes: [{ name: 'data', backup: true }] });
  assert.deepEqual(inWords(asks).map(({ id, risk }) => [id, risk]), [['root', true], ['lan', true], ['need model', false], ['volume data', false]]);
  assert.equal(staysShut(asks), 'It can\'t reach the internet.');
  assert.equal(staysShut(asksOf({ volumes: [] })), 'It can\'t reach the internet, your network, any other app or the machine it runs on.');
});

test('a new release tells what it asks for that the running one didn\'t', () => {
  const before = { network: { needs: ['model'] }, gpu: { memory: '8G' }, volumes: [] };
  const after = { network: { needs: ['model'], egress: { internet: true } }, gpu: { memory: '16G' }, volumes: [] };
  assert.deepEqual([newAsks(before, after).map(({ id }) => id), newAsks(after, after)], [['internet', 'gpu'], []]);
});

test('an app with no release or a broken file isn\'t offered', () => {
  assert.deepEqual([fit(made('a', {}, '', ''), NONE, []).says, fit({ ...made('a'), spec: null }, NONE, []).says], ['Not released yet', 'Its app file can\'t be read']);
});

test('the steps mint a backup credential only for an app that keeps backed-up files, and send people to a README that speaks of a Secret', () => {
  const runs = (volumes, readme) => steps(made('a', { volumes }, readme), { env: 'home' }).map((step) => step.run ?? step.says.split(' ')[0]);
  assert.deepEqual(runs([{ name: 'd', backup: false }]), ['Paste', 'jarvis render --env home\njarvis validate', 'Commit', 'jarvis up --env home']);
  assert.deepEqual(runs([{ name: 'd', backup: true }]), ['Paste', 'jarvis secrets --env home', 'jarvis render --env home\njarvis validate', 'Commit', 'jarvis up --env home']);
  assert.equal(runs([], 'Seal a Secret named `x` for its login.')[0], 'Read');
});
