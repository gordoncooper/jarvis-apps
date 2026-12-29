import assert from 'node:assert/strict';
import { test } from 'node:test';
import { load } from '../src/vendor/js-yaml.mjs';
import { readCluster } from '../src/cluster.js';
import { asksOf, candidates, cardSize, choose, deviceSource, entryText, fit, inWords, missingProvider, move, nameProblem, numberProblem, starts, staysShut, steps } from '../src/entry.js';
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

const serves = (name, ...ports) => app(name, { spec: { network: { ports }, volumes: [] } });

test('a need is filled from what the app\'s own README, then this env, then the other READMEs, then the names say', () => {
  const chat = made('chat', { network: { needs: ['model'] } });
  const env = (...more) => readCluster(cluster(serves('llm', port('api', 8080)), serves('llm-big', port('api', 8080)), serves('box', port('model', 80)), serves('db', port('sql', 5432)), ...more));
  const first = (each, where, shelf = [each]) => candidates('model', each, where, shelf).filter((one) => one.likely).map((one) => one.from);
  assert.deepEqual(first(chat, env()), ['box:model']);
  assert.deepEqual(first({ ...chat, readme: 'Grant `provide model llm:api`.' }, env()), ['llm:api', 'box:model']);
  assert.deepEqual(first(chat, env(), [chat, made('tutor', {}, 'provide model llm:api')]), ['llm:api', 'box:model']);
  const used = env(app('tutor', { more: [policy('env-need-model', {}, 'app-llm-big/api:8080/TCP')] }));
  assert.deepEqual(first(chat, used), ['llm-big:api', 'box:model']);
  assert.deepEqual(entry(chat, used), { chat: { version: 'v1.0.0', grants: ['provide model llm-big:api'] } });
  assert.deepEqual(first({ ...chat, readme: 'provide model llm:api' }, used), ['llm:api', 'llm-big:api', 'box:model']);
  assert.deepEqual(first(made('llm', {}, 'provide model llm:api'), env()), ['box:model']);
});

// A model, and a queue in front of it with a way in for people and one for jobs, as Switchboard stands in front of llama-cpp.
const QUEUE = [serves('llm', port('api', 8080)), app('queue', { spec: { network: { needs: ['model'], ports: [port('chat', 1), port('jobs', 2)] }, volumes: [] }, more: [policy('env-need-model', {}, 'app-llm/api:8080/TCP')] })];
const queue = made('queue', { network: { needs: ['model'] } }, 'Takes `provide model llm:api`. An app gets `provide model queue:chat` or `provide model queue:jobs`.');

test('an app goes through what stands in front of the model, by the way its README names, and by none where it names none', () => {
  const env = readCluster(cluster(...QUEUE));
  const grants = (readme, where = env, needs = ['model']) => { const each = made('app', { network: { needs } }, readme); return entry(each, where, [each, queue]).app.grants; };
  assert.deepEqual(grants('provide model llm:api\n\nBehind a queue, `provide model queue:jobs`.'), ['provide model queue:jobs']);
  assert.deepEqual(grants('      - provide model llm:api     # or queue:chat, so nobody waits'), ['provide model queue:chat']);
  assert.deepEqual(grants('provide model llm:api, provide talk llm:api. With a queue: provide model queue:jobs, provide talk queue:chat', env, ['model', 'talk']), ['provide model queue:jobs', 'provide talk queue:chat']);
  // Nobody says which way in: the one that goes round it isn't filled in either, whoever else uses what.
  const user = (from) => readCluster(cluster(...QUEUE, app('user', { more: [policy('env-need-model', {}, from)] })));
  for (const where of [env, user('app-llm/api:8080/TCP'), user('app-queue/chat:1/TCP')]) for (const readme of ['provide model llm:api', '']) assert.equal(grants(readme, where), undefined);
  const each = made('app', { network: { needs: ['model'] } }, 'provide model llm:api');
  const open = candidates('model', each, env, [each, queue]);
  assert.deepEqual(open.map(({ from, likely, passes }) => [from, likely, passes]), [['llm:api', true, []], ['queue:chat', true, ['llm:api']], ['queue:jobs', true, ['llm:api']]]);
  assert.equal(fit(each, env, [each, queue]).ready, true);
  // A queue that has no model itself stands in front of nothing, and one that only happens to use the model isn't a queue.
  const idle = [serves('llm', port('api', 8080)), app('queue', { spec: { network: { needs: ['model'], ports: [port('chat', 1)] }, volumes: [] } })];
  assert.deepEqual(grants('provide model llm:api, provide model queue:chat', readCluster(cluster(...idle))), ['provide model llm:api']);
  const notes = app('notes', { spec: { network: { needs: ['model'], ports: [port('search', 1)] }, volumes: [] }, more: [policy('env-need-model', {}, 'app-llm/api:8080/TCP')] });
  assert.deepEqual(grants('provide model llm:api', readCluster(cluster(serves('llm', port('api', 8080)), notes))), ['provide model llm:api']);
  assert.deepEqual(entry(queue, readCluster(cluster(serves('llm', port('api', 8080)))), [queue]).queue.grants, ['provide model llm:api']);
});

test('a README that names a copy means that copy, not another of the same app', () => {
  const sing = made('sing', { network: { needs: ['voice'] } }, 'provide voice speech-booth:api');
  const speech = made('speech', { network: { ports: [port('api', 80)] } });
  const all = [sing, speech];
  const here = (...names) => readCluster(cluster(...names.map((name) => app(name, { folder: 'speech', spec: { network: { ports: [port('api', 80)] }, volumes: [] } }))));
  assert.deepEqual(entry(sing, here('speech', 'speech-booth'), all).sing.grants, ['provide voice speech-booth:api']);
  assert.equal(entry(sing, here('speech'), all).sing.grants, undefined);
  assert.deepEqual([NONE, here('speech')].map((env) => [missingProvider('voice', sing, env, all), fit(sing, env, all).says]), Array(2).fill([{ name: 'speech-booth', folder: 'speech' }, 'Needs speech-booth first']));
  // One that names the app means any copy, the one by its own name first.
  const any = { ...sing, readme: 'provide voice speech:api' };
  assert.deepEqual([here('speech-a', 'speech'), here('speech-b')].map((env) => entry(any, env, all).sing.grants), [['provide voice speech:api'], ['provide voice speech-b:api']]);
});

test('a need nothing provides leaves no line, and names the app that would', () => {
  const chat = made('chat', { network: { needs: ['model'] } }, 'provide model llm:api');
  const lone = made('lone', { network: { needs: ['tea'] } });
  const shelf = [chat, lone, queue, made('llm', { network: { ports: [port('api', 8080)] } })];
  assert.deepEqual(entry(chat, NONE, shelf), { chat: { version: 'v1.0.0' } });
  assert.deepEqual([missingProvider('model', chat, NONE, shelf), missingProvider('tea', lone, NONE, shelf)], [{ name: 'llm', folder: 'llm' }, null]);
  assert.deepEqual([fit(chat, NONE, shelf).says, fit(lone, NONE, shelf).says], ['Needs llm first', 'Needs an app for “tea”; none here']);
  // What only passes a model on can't come before one, even for an app that names nothing else.
  assert.equal(missingProvider('model', made('jobs', {}, 'provide model queue:jobs, or provide model llm:api'), NONE, shelf).name, 'llm');
  assert.equal(fit({ ...lone, extras: ['tea'] }, NONE, shelf).ready, true);
});

test('a port is on the network only where its maker\'s README puts it there', () => {
  const ports = { ports: [port('api', 8080)] };
  assert.deepEqual(entry(made('localai', { network: ports }, 'The API has no key.'), NONE), { localai: { version: 'v1.0.0' } });
  assert.deepEqual(entry(made('echo', { network: ports }, 'Try `lan-port api 9000`.'), NONE), { echo: { version: 'v1.0.0', grants: ['lan-port api 9000'] } });
  assert.deepEqual(entry(made('odd', { network: { ports: [port('constructor', 8080)] } }), NONE), { odd: { version: 'v1.0.0' } });
});

test('a LAN number is the maker\'s, or the next one free, never core\'s or another port\'s', () => {
  const both = made('both', { network: { ports: [port('a', 443), port('b', 443), port('dns', 53, 'UDP')] } }, 'lan-port a 443, lan-port b 443, lan-port dns 53');
  assert.deepEqual(entry(both, NONE), { both: { version: 'v1.0.0', grants: ['lan-port a 10443', 'lan-port b 10444', 'lan-port dns 10053'] } });
  const env = readCluster(cluster(app('x', { more: [{ kind: 'Service', metadata: { name: 'lan-g' }, spec: { type: 'LoadBalancer', ports: [{ port: 8080, protocol: 'TCP' }] } }] })));
  const game = made('game', { network: { web: [{ service: 'w', port: 80 }], ports: [port('play', 7777)] } }, 'Try `lan-port play 8080`.');
  assert.deepEqual(entry(game, env), { game: { version: 'v1.0.0', grants: ['lan-port play 18080'] } });
  const says = (number) => numberProblem(both, choose(both, env, [], { ports: { a: { on: true, number } } }), 'a', env);
  assert.deepEqual([9000, 443, 8080, 10444, 0, NaN].map(says), ['', 'The cluster itself uses 443.', 'x already has 8080.', '“b” already has 10444.', 'It takes a number from 1 to 65535.', 'It takes a number from 1 to 65535.']);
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

test('an app starts from its maker\'s examples, found by the app they run: each has a name, a size, a card and settings', () => {
  const chart = { chart: { url: 'oci://x/y', version: '1' }, gpu: {}, resources: { cpu: '1', memory: '2Gi' }, network: { egress: { internet: true } } };
  const block = (text) => `\n\`\`\`yaml\n${text}\`\`\`\n`;
  const booth = made('booth', chart, `# booth${block('apps:\n  booth-speech:\n    app: booth\n    resources: {cpu: "4", memory: 1Gi}\n    grants: [gpu 8G <node>, internet]\n    values: {models: [speak]}\n')}${
    block('apps:\n  other: {version: v1.0.0}\n  booth-<yours>: {app: booth}\n  booth: {values: {models: [<model>]}}\n')}${block('      backends:\n        whisper: {cpu: x}\n')}${block('booth-lone:\n  app: booth\n')}`);
  assert.deepEqual(starts(booth).map(({ name }) => name), ['booth-speech', 'booth']);
  const env = readCluster(cluster(card('node1', '6Gi'), card('node2', '8188Mi')));
  const speech = { app: 'booth', version: 'v1.0.0', resources: { cpu: '4', memory: '2Gi' }, grants: ['gpu 8G node2', 'internet'], values: { models: ['speak'] } };
  assert.deepEqual(entry(booth, env), { 'booth-speech': speech });
  assert.deepEqual(load(entryText(booth, choose(booth, env, [], { start: '' }))), { booth: { version: 'v1.0.0', resources: { cpu: '1', memory: '2Gi' }, grants: ['gpu node1', 'internet'] } });
  assert.deepEqual(load(entryText(booth, choose(booth, env, [], { start: 'booth' }))).booth.values, { models: ['<model>'] });
  // With that copy here, the next example is up, but not one with a part to fill in.
  assert.equal(choose(booth, readCluster(cluster(app('booth-speech', { folder: 'booth' }))), []).key, 'booth');
  assert.equal(fit(booth, readCluster(cluster(card('node1', '6Gi'))), []).says, 'Needs an 8 GB card; none here');
  assert.deepEqual(starts(made('plain', {}, block('apps:\n  plain:\n    version: v1.0.0\n    grants: [internet]\n    values: {a: 1}\n'))), []);
});

test('a maker\'s settings go in only for a chart, and wait for a person where they have a gap to fill', () => {
  const shown = (value) => `\`\`\`yaml\napps:\n  llm:\n    version: v1.0.0\n    values:\n      model: ${value}\n\`\`\``;
  const chart = { chart: { url: 'oci://x/y', version: '1' } };
  assert.deepEqual(entry(made('llm', chart, shown('small')), NONE).llm.values, { model: 'small' });
  assert.equal(entry(made('llm', chart, shown('<owner>/<model>')), NONE).llm.values, undefined);
  assert.equal(entry(made('llm', {}, shown('small')), NONE).llm.values, undefined);
});

test('what someone answered stays, whatever the cluster says next', () => {
  const each = made('each', { network: { needs: ['db', 'model'], egress: { internet: true, lan: true }, ports: [port('api', 80)] }, gpu: {} });
  const serves = (name) => app(name, { spec: { network: { ports: [port('model', 80)] }, volumes: [] } });
  const before = readCluster(cluster(serves('llm'), serves('llm-big'), card('node1', '8Gi'), card('node2', '16Gi')));
  const answers = { internet: false, gpu: 'node2', needs: { db: 'device', model: 'llm-big:model' }, devices: { db: { address: '192.168.1.20', port: '5432', protocol: 'TCP' } }, ports: { api: { on: true, number: 9000 } } };
  const lines = (env) => load(entryText(each, choose(each, env, [], answers))).each.grants;
  assert.deepEqual(lines(before), ['gpu node2', 'lan-port api 9000', 'provide db 192.168.1.20/32 5432/TCP', 'provide model llm-big:model']);
  // The card and the app they picked are gone: nothing they didn't pick takes their place.
  assert.deepEqual(lines(readCluster(cluster(serves('llm'), card('node1', '8Gi')))), ['gpu', 'lan-port api 9000', 'provide db 192.168.1.20/32 5432/TCP']);
  assert.deepEqual(choose(each, before, [], { needs: { db: '', model: '' } }).needs, { db: '', model: '' });
});

test('a device on the network counts once its address and port are whole', () => {
  assert.deepEqual([{}, { address: '192.168.1.20' }, { address: '192.168.1.300', port: '80' }, { address: '192.168.1.20', port: '0' }, { address: '192.168.1.20', port: '53', protocol: 'UDP' }].map(deviceSource), ['', '', '', '', '192.168.1.20/32 53/UDP']);
});

test('asks are put in words, the dangerous ones marked, and what stays shut is said', () => {
  const asks = asksOf({ network: { needs: ['model'], egress: { lan: true } }, risky: { root: true }, volumes: [{ name: 'data', backup: true }] });
  assert.deepEqual(inWords(asks).map(({ id, risk }) => [id, risk]), [['root', true], ['lan', true], ['need model', false], ['volume data', false]]);
  assert.equal(staysShut(asks), 'It can\'t reach the internet.');
  assert.deepEqual([[], ['model']].map((extras) => /works without one/.test(inWords(asks, extras).find(({ id }) => id === 'need model').means)), [false, true]);
  for (const risk of ['hostNetwork', 'privileged']) assert.match(staysShut(asksOf({ volumes: [], risky: { [risk]: true } })), /^Nothing is shut to it/);
  assert.equal(staysShut(asksOf({ volumes: [] })), 'It can\'t reach the internet, your network, any other app or the machine it runs on.');
});

const nothing = { add: [], drop: [], others: [], size: null, floor: '', secrets: false, plain: false, clash: '', may: [] };
const moved = (before, after, { set = {}, more = [], others = [], shelf = [] } = {}) => {
  const env = readCluster(cluster(app('a', { spec: { volumes: [], ...before }, set, more }), ...others));
  const release = made('a', after);
  const found = move(env.apps[0], release, env, [release, ...shelf]);
  return { ...found, may: found.may.map(({ id, grants }) => [id, ...grants]) };
};

test('moving to a release that asks for the same takes the version alone', () => {
  const same = { network: { needs: ['m'], egress: { internet: true } }, resources: { cpu: '2' }, volumes: [{ name: 'd', backup: true }] };
  assert.deepEqual(moved(same, same), nothing);
});

test('moving to a release that asks for more says what core refuses it without', () => {
  const after = { risky: { root: true }, gpu: { memory: '8G' }, resources: { memory: '2Gi' }, volumes: [{ name: 'd', backup: true }], network: { needs: ['m'], egress: { internet: true, lan: true } } };
  const llm = app('llm', { spec: { network: { ports: [port('m', 80)] }, volumes: [] } });
  assert.deepEqual(moved({}, after, { others: [llm] }), { ...nothing, add: ['root', 'gpu'], size: { cpu: '500m', memory: '2Gi' }, secrets: true, may: [['lan', 'lan-all'], ['internet', 'internet'], ['need m', 'provide m llm:m']] });
  assert.deepEqual(moved({}, after, { set: { app_grant_root: 'true', app_grant_gpu: 'true' } }).add, []);
  assert.deepEqual(moved({ gpu: { memory: '8G' } }, { gpu: { memory: '16G' } }, { set: { app_grant_gpu: 'true' } }), { ...nothing, floor: '16G' });
  assert.deepEqual(moved({ resources: { cpu: '2' } }, { resources: { cpu: '1' } }), nothing);
  assert.deepEqual(moved({ resources: { cpu: '2' } }, { resources: { cpu: '3' } }).size, { cpu: '3', memory: '512Mi' });
  // What to give a new need is a person's to say while a queue stands in front of the model.
  assert.deepEqual(moved({}, { network: { needs: ['model'] } }, { others: QUEUE, shelf: [queue] }).may, [['need model', 'provide model llm:api', 'provide model queue:chat', 'provide model queue:jobs']]);
});

test('a release that stops being a chart says the entry\'s values have to go, which core refuses it with', () => {
  const chart = { chart: { url: 'oci://x/y', version: '1' } };
  assert.deepEqual([[chart, {}], [chart, chart], [{}, chart], [{}, {}]].map(([before, after]) => moved(before, after).plain), [true, false, false, false]);
});

test('a release whose new page has another app\'s name can\'t be moved to', () => {
  const page = (name) => ({ network: { web: [{ service: 'w', port: 80 }, ...(name ? [{ name, service: 'w', port: 81 }] : [])] } });
  const other = app('a-b', { spec: { volumes: [], ...page() } });
  assert.deepEqual(['b', 'c', ''].map((name) => moved(page(), page(name), { others: [other] }).clash), ['a-b.apps.home.lan', '', '']);
});

test('moving to a release that asks for less says which grants core would refuse, other apps\' too', () => {
  const before = { risky: { hostPath: true }, gpu: {}, network: { needs: ['m'], ports: [port('api', 80)], egress: { internet: true, lan: true } } };
  const more = [policy('env-internet'), policy('env-lan-all'), policy('env-need-m', {}, 'app-llm/m:80/TCP'), { kind: 'Service', metadata: { name: 'lan-api' }, spec: { type: 'LoadBalancer', ports: [{ port: 80 }] } }];
  const user = app('user', { more: [policy('env-need-x', {}, 'app-a/api:80/TCP')] });
  assert.deepEqual(moved(before, {}, { more, set: { app_grant_host_path: 'true', app_grant_gpu: 'true' }, others: [user] }),
    { ...nothing, drop: ['host-path', 'gpu', 'internet', 'lan-all', 'lan-port api', 'provide m'], others: [{ app: 'user', grant: 'provide x a:api' }] });
});

test('an app with no release or a broken file isn\'t offered', () => {
  assert.deepEqual([made('a', {}, '', ''), { ...made('a'), spec: null }, { name: 'a', lost: true }].map((each) => fit(each, NONE, []).says), ['Not released yet', 'Its app file can\'t be read', 'GitHub didn\'t send all of it']);
});

test('the steps mint a backup credential only for an app that keeps backed-up files, and send people to a README that speaks of a Secret', () => {
  const runs = (volumes, readme) => steps(made('a', { volumes }, readme), { env: 'home' }).map((step) => step.run ?? step.says.split(' ')[0]);
  assert.deepEqual(runs([{ name: 'd', backup: false }]), ['Paste', 'jarvis render --env home\njarvis validate --env home', 'Commit', 'jarvis up --env home']);
  assert.deepEqual(runs([{ name: 'd', backup: true }]), ['Paste', 'jarvis secrets mint --env home', 'jarvis render --env home\njarvis validate --env home', 'Commit', 'jarvis up --env home']);
  assert.deepEqual(['Seal a Secret named `x` for its login.', 'Everyone in it has a secret. It sees all but your Secrets.'].map((readme) => runs([], readme)[0]), ['Read', 'Paste']);
});
