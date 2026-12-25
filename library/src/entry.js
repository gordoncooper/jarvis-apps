/** What an app asks for, in words, and the lines of values/apps.yaml that give it (jarvis's core/feature/app-hosting/CONTRACT.md). */

import { dump, load } from './vendor/js-yaml.mjs';
import { quantity } from './cluster.js';

// A namespace's cap when neither the entry nor the app's file sets one.
const DEFAULT_SIZE = { cpu: '500m', memory: '512Mi' };
// Numbers core refuses a lan-port grant (network.py's RESERVED_PORTS).
const RESERVED = new Set(['53/TCP', '53/UDP', '80/TCP', '443/TCP', '22/TCP', '6443/TCP', '10250/TCP', '2379/TCP', '2380/TCP', '8472/UDP']);

const RISKS = {
  privileged: ['privileged', 'Take full control of its machine', 'It can do anything the machine can, to every app on it. Give this only to something you trust like the machine itself.'],
  root: ['root', 'Run as root in its container', 'The strongest user there. A flaw in the app gets further from it.'],
  'host-network': ['hostNetwork', 'Use its machine\'s own network', 'No limit on what it may reach holds then: every app on that machine, your network and the internet, whatever you answer here.'],
  'host-path': ['hostPath', 'Read and write its machine\'s own files', 'Outside its own space, on the machine\'s disk.'],
};

// A part of an example its reader fills in, such as <owner>.
export const GAP = /<[^<>\n]+>/;

const list = (value) => (Array.isArray(value) ? value : []);

/** The app file's asks, with every default filled in. */
export function asksOf(spec) {
  const network = spec?.network ?? {};
  const size = { ...DEFAULT_SIZE, ...Object.fromEntries(Object.entries(spec?.resources ?? {}).map(([key, value]) => [key, String(value)])) };
  return {
    webs: list(network.web).map((entry) => entry.name ?? ''),
    ports: list(network.ports),
    needs: list(network.needs).map(String),
    internet: network.egress?.internet === true,
    lan: network.egress?.lan === true,
    gpu: spec && 'gpu' in spec ? spec.gpu?.memory ?? 'any' : '',
    risky: Object.keys(RISKS).filter((grant) => spec?.risky?.[RISKS[grant][0]] === true),
    volumes: list(spec?.volumes),
    size,
    big: Object.keys(DEFAULT_SIZE).some((key) => quantity(size[key]) > quantity(DEFAULT_SIZE[key])),
    chart: Boolean(spec?.chart),
  };
}

const gigabytes = (bytes) => `${Math.round(bytes / 1e9)} GB`;
/** A card's memory as it's sold: its driver reports 8188Mi of an 8 GB card. */
export const cardSize = (card) => `${Math.round(card.bytes / 2 ** 30)} GB`;
const floorOf = (gpu) => (gpu === 'any' ? 0 : quantity(gpu));

/** Each ask as {id, does, means, risk}: what the app may do once allowed, and what that means. */
export function inWords(asks) {
  const rows = [];
  const add = (id, does, means, risk = false) => rows.push({ id, does, means, risk });
  for (const grant of asks.risky) add(grant, RISKS[grant][1], RISKS[grant][2], true);
  if (asks.lan) add('lan', 'Reach everything on your network', 'Every device in the ranges your cluster lists: printers, storage, the router.', true);
  if (asks.internet) add('internet', 'Reach the internet', 'Any address and port out there. Never your network, nor the rest of the cluster.');
  for (const need of asks.needs) add(`need ${need}`, `Use a “${need}”`, 'From the one app or device you choose, and nothing else there.');
  if (asks.gpu) add('gpu', 'Use a graphics card', `${asks.gpu === 'any' ? 'Any size.' : `At least ${gigabytes(floorOf(asks.gpu))}.`} While it runs, no other app can have that card.`);
  for (const port of asks.ports) add(`port ${port.name}`, `Serve other apps its “${port.name}”`, 'Only the apps you name, and your network only at a number you give it.');
  for (const volume of asks.volumes) add(`volume ${volume.name}`, `Keep files in “${volume.name}”`, volume.backup ? 'Backed up with the cluster\'s own backups.' : 'Not backed up: it can be made or downloaded again.');
  if (asks.big) add('size', `Take up to ${cores(asks.size.cpu)} and ${asks.size.memory.replace(/([KMG]i)$/, ' $1B')} of memory`, 'All its parts together.');
  return rows;
}

const cores = (cpu) => {
  const count = quantity(cpu);
  return count === 1 ? '1 processor core' : `${Math.round(count * 100) / 100} processor cores`;
};

/** What stays shut because the app never asks, as a sentence. */
export function staysShut(asks) {
  // host-network voids every NetworkPolicy, and privileged is the machine itself (jarvis's core/feature/app-hosting/GRANTS.md).
  if (asks.risky.some((grant) => ['host-network', 'privileged'].includes(grant))) return 'Nothing is shut to it: from its machine it can reach the internet, your network and your other apps.';
  const shut = [!asks.internet && 'the internet', !asks.lan && 'your network', !asks.needs.length && 'any other app', !asks.risky.length && 'the machine it runs on'].filter(Boolean);
  return shut.length ? `It can't reach ${shut.length > 1 ? `${shut.slice(0, -1).join(', ')} or ${shut.at(-1)}` : shut[0]}.` : '';
}

/** What an app's own README says of its entry: who can provide a need, a number for a LAN port, and the chart settings it shows. */
export function example(readme, name) {
  const text = String(readme ?? '');
  const all = (pattern) => [...text.matchAll(pattern)].map(([, key, value]) => [key, value]).reverse();
  return {
    providers: Object.fromEntries(all(/\bprovide ([a-z0-9-]+) ([a-z0-9-]+:[a-z0-9-]+)/g)),
    numbers: Object.fromEntries(all(/\blan-port ([a-z0-9-]+) (\d+)/g).map(([port, number]) => [port, Number(number)])),
    values: shown(text, name),
  };
}

/** The `values` of the app's entry in a README's YAML block, or null. */
function shown(text, name) {
  for (const [, indent, body] of text.matchAll(/^([ \t]*)```ya?ml[ \t]*\n([\s\S]*?)^[ \t]*```/gm)) {
    try {
      const found = load(body.split('\n').map((line) => (line.startsWith(indent) ? line.slice(indent.length) : line)).join('\n'));
      const values = found?.apps?.[name]?.values;
      if (values && typeof values === 'object') return values;
    } catch { /* not an entry */ }
  }
  return null;
}

/**
 * Who could fill a need, surest first, as {from: '<app>:<port>', why}; the need itself is only a word its maker picked, so
 * what this env and the makers' own examples already say comes before a likeness in names. `suggest` is true for those worth filling in.
 */
export function candidates(need, app, env, shelf) {
  const taken = new Map();
  for (const other of env.apps) for (const given of other.granted.needs) if (given.need === need && !given.lan.length) taken.set(given.from, other.name);
  const told = new Set([app, ...shelf.filter((each) => each.name !== app.name)].map((each) => example(each.readme, each.name).providers[need]).filter(Boolean));
  return env.providers.map(({ from, folder, port, protocol, feature }) => {
    const name = `${from}:${port}`;
    const state = env.apps.find((each) => each.name === from)?.health.state ?? '';
    const [rank, why] = taken.has(name) ? [0, `${taken.get(name)} already uses it for this`]
      : told.has(`${folder}:${port}`) ? [1, 'suggested by the app\'s maker']
        : [folder, port].includes(need) ? [2, 'goes by the same name']
          : [3, protocol === 'UDP' ? 'offers it over UDP' : ''];
    return { from: name, why, rank, suggest: rank < 3, state, feature: Boolean(feature) };
  }).sort((a, b) => a.rank - b.rank || a.from.localeCompare(b.from));
}

/** An app that isn't here but would fill the need, from the makers' own examples: its folder on the shelf, or ''. */
export function missingProvider(need, app, env, shelf) {
  for (const each of [app, ...shelf.filter((other) => other.name !== app.name)]) {
    const folder = example(each.readme, each.name).providers[need]?.split(':')[0];
    if (folder && folder !== app.name && shelf.some((other) => other.name === folder) && !env.apps.some((other) => other.folder === folder)) return folder;
  }
  return '';
}

/** The cards big enough for the ask, free ones first. */
export function cardsFor(asks, env) {
  const fit = env.cards.filter((card) => card.bytes >= floorOf(asks.gpu));
  return { fit, free: fit.filter((card) => !card.heldBy && !card.keptFor) };
}

const labels = (key, asks) => asks.webs.map((web) => (web ? `${key}-${web}` : key));

/** Why key can't name this copy, or ''. */
export function nameProblem(key, app, env) {
  if (env.apps.some((each) => each.name === key)) return `${key} is already here.`;
  if (key !== app.name && !(key.startsWith(`${app.name}-`) && /^[a-z0-9]([a-z0-9-]{0,57}[a-z0-9])?$/.test(key))) return `${app.name}-, then small letters, digits and dashes, up to 59 in all.`;
  const taken = labels(key, asksOf(app.spec)).find((label) => label.length > 63 || env.hosts.has(`${label}.${env.domain}`));
  return taken ? `The web name ${taken} is taken or too long.` : '';
}

function freeNumber(wanted, protocol, held) {
  const taken = (number) => RESERVED.has(`${number}/${protocol}`) || held.has(`${number}/${protocol}`);
  if (!taken(wanted)) return wanted;
  for (let number = wanted < 10000 ? wanted + 10000 : wanted + 1; number < 65536; number += 1) if (!taken(number)) return number;
  return wanted;
}

/** Why a LAN number can't be this port's, or ''. */
export function numberProblem(app, choices, name, env) {
  const { ports } = asksOf(app.spec);
  const { protocol } = ports.find((port) => port.name === name);
  const { number } = choices.ports[name];
  if (!Number.isInteger(number) || number < 1 || number > 65535) return 'It takes a number from 1 to 65535.';
  if (RESERVED.has(`${number}/${protocol}`)) return `The cluster itself uses ${number}.`;
  const holder = env.held.get(`${number}/${protocol}`);
  if (holder !== undefined) return holder ? `${holder} already has ${number}.` : `${number} is taken.`;
  const twin = ports.find((port) => port.name !== name && port.protocol === protocol && choices.ports[port.name].on && choices.ports[port.name].number === number);
  return twin ? `“${twin.name}” already has ${number}.` : '';
}

/** A device on the network as a need's source, `<address>/32 <port>/<protocol>`, or '' until all of it is there. */
export function deviceSource({ address = '', port = '', protocol = 'TCP' } = {}) {
  const good = /^(\d{1,3}\.){3}\d{1,3}$/.test(address) && address.split('.').every((part) => Number(part) < 256) && /^\d+$/.test(port) && Number(port) > 0 && Number(port) < 65536;
  return good ? `${address.split('.').map(Number).join('.')}/32 ${Number(port)}/${protocol}` : '';
}

/**
 * What goes in the entry: everything the app asks for that this env can give, but for what a person already answered, as
 * {key, internet, lan, gpu, values, needs: {need: source}, devices: {need: device}, ports: {name: {on, number}}}. An answer
 * that names something gone, a card or an app, becomes nothing rather than something they didn't pick.
 */
export function choose(app, env, shelf, answers = {}) {
  const asks = asksOf(app.spec);
  const told = example(app.readme, app.name);
  let key = app.name;
  for (let copy = 2; nameProblem(key, app, env) && copy < 99; copy += 1) key = `${app.name}-${copy}`;
  const { fit: big, free } = cardsFor(asks, env);
  const held = new Set(env.held.keys());
  // A port is on the network only if its maker's README puts it there: many answer anyone who can reach them.
  const ports = Object.fromEntries(asks.ports.map((port) => {
    const number = freeNumber(told.numbers[port.name] ?? port.port, port.protocol, held);
    held.add(`${number}/${port.protocol}`);
    return [port.name, { on: Object.hasOwn(told.numbers, port.name), number, ...answers.ports?.[port.name] }];
  }));
  const source = (need) => {
    const all = candidates(need, app, env, shelf);
    const answer = answers.needs?.[need];
    if (answer === undefined) return all.find((each) => each.suggest)?.from ?? '';
    if (answer === 'device') return deviceSource(answers.devices?.[need]);
    return all.some((each) => each.from === answer) ? answer : '';
  };
  const card = asks.gpu && free.length && env.cards.length > 1 ? free[0].node : '';
  return {
    key: answers.key ?? key,
    internet: asks.internet && (answers.internet ?? true),
    // A grant of the whole LAN fails its env's check until lan_cidrs is set, which only another app's grants show from here.
    lan: asks.lan && (answers.lan ?? Boolean(env.lan)),
    gpu: answers.gpu === undefined ? card : big.some((each) => each.node === answers.gpu) ? answers.gpu : '',
    needs: Object.fromEntries(asks.needs.map((need) => [need, source(need)])),
    ports,
    values: answers.values ?? Boolean(asks.chart && told.values && !GAP.test(JSON.stringify(told.values))),
  };
}

/** The app's entry under `apps:`, as an object in the order core's guide writes it. */
export function entryOf(app, choices) {
  const asks = asksOf(app.spec);
  const grants = [
    ...asks.risky,
    ...(asks.gpu ? [`gpu${choices.gpu ? ` ${choices.gpu}` : ''}`] : []),
    ...(asks.internet && choices.internet ? ['internet'] : []),
    ...(asks.lan && choices.lan ? ['lan-all'] : []),
    ...asks.ports.filter((port) => choices.ports[port.name]?.on).map((port) => `lan-port ${port.name} ${choices.ports[port.name].number}`),
    ...asks.needs.filter((need) => choices.needs[need]).map((need) => `provide ${need} ${choices.needs[need]}`),
  ];
  const values = choices.values && asks.chart ? example(app.readme, app.name).values : null;
  return {
    ...(choices.key === app.name ? {} : { app: app.name }),
    version: app.version,
    ...(asks.big ? { resources: asks.size } : {}),
    ...(grants.length ? { grants } : {}),
    ...(values ? { values } : {}),
  };
}

/** The entry as it's pasted: indented to sit under `apps:`. */
export function entryText(app, choices) {
  return dump({ [choices.key]: entryOf(app, choices) }, { lineWidth: -1 }).trimEnd().split('\n').map((line) => `  ${line}`).join('\n') + '\n';
}

/** How ready the env is for the app: {ready, says}, worst news first. */
export function fit(app, env, shelf) {
  if (app.lost) return { ready: false, says: 'GitHub didn\'t send all of it' };
  if (!app.spec) return { ready: false, says: 'Its app file can\'t be read' };
  if (!app.version) return { ready: false, says: 'Not released yet' };
  const asks = asksOf(app.spec);
  if (asks.gpu) {
    const { fit: big, free } = cardsFor(asks, env);
    const size = asks.gpu === 'any' ? 'a graphics card' : `a ${gigabytes(floorOf(asks.gpu))} card`;
    if (!big.length) return { ready: false, says: `Needs ${size}; none here` };
    if (!free.length) return { ready: false, says: `Needs ${size}; ${big.length > 1 ? 'all taken' : 'it\'s taken'}` };
  }
  const unmet = asks.needs.filter((need) => !candidates(need, app, env, shelf).some((each) => each.suggest));
  if (unmet.length) {
    const first = missingProvider(unmet[0], app, env, shelf);
    return { ready: false, says: first ? `Needs ${first} first` : `Needs a “${unmet[0]}”; none here`, first };
  }
  return { ready: true, says: 'Ready to add' };
}

/**
 * What moving a running app to the release on the shelf takes in its entry, beside the version, by core's own checks
 * (jarvis/features/app_hosting/problems.py and values.py). Core refuses the entry until each of these is done:
 *   add     grants the new release can't do without
 *   drop    the starts of grants it no longer asks for
 *   others  grants of other apps to a port it no longer has, as {app, grant}
 *   size    its resources, at least
 *   floor   the least its gpu grant may name, if it names one
 *   secrets whether it's the first release to keep a backed-up volume
 *   clash   an address of its new pages that another app has, which nothing in the entry mends
 * may: what it asks for besides, as inWords' rows with the grant that would allow each.
 */
export function move(copy, app, env, shelf) {
  const [before, after] = [asksOf(copy.spec), asksOf(app.spec)];
  const { granted } = copy;
  const fresh = entryOf(app, choose(app, env, shelf)).grants ?? [];
  const grew = Object.keys(DEFAULT_SIZE).some((key) => quantity(after.size[key]) > quantity(before.size[key]));
  const backedUp = (asks) => asks.volumes.some((volume) => volume.backup);
  const gone = granted.ports.map((port) => port.name).filter((name) => !after.ports.some((port) => port.name === name));
  const lost = before.ports.map((port) => `${copy.name}:${port.name}`).filter((from) => !after.ports.some((port) => `${copy.name}:${port.name}` === from));
  const had = new Set(inWords(before).map((row) => row.id));
  const wanted = { internet: 'internet', lan: 'lan-all' };
  return {
    add: [...after.risky.filter((grant) => !granted.risky.includes(grant)), ...(after.gpu && !granted.gpu ? [fresh.find((grant) => grant.startsWith('gpu'))] : [])],
    drop: [
      ...granted.risky.filter((grant) => !after.risky.includes(grant)),
      ...(granted.gpu && !after.gpu ? ['gpu'] : []),
      ...(granted.internet && !after.internet ? ['internet'] : []),
      ...(granted.lan && !after.lan ? ['lan-all'] : []),
      ...gone.map((name) => `lan-port ${name}`),
      ...granted.needs.filter(({ need }) => !after.needs.includes(need)).map(({ need }) => `provide ${need}`),
    ],
    others: env.apps.flatMap((other) => other.granted.needs.filter((need) => lost.includes(need.from)).map((need) => ({ app: other.name, grant: `provide ${need.need} ${need.from}` }))),
    size: after.big && (grew || !before.big) ? after.size : null,
    floor: granted.gpu && after.gpu && floorOf(after.gpu) > floorOf(before.gpu || 'any') ? after.gpu : '',
    secrets: backedUp(after) && !backedUp(before),
    clash: labels(copy.name, after).map((label) => `${label}.${env.domain}`).find((host) => env.hosts.has(host) && !copy.webs.some((web) => web.host === host)) ?? '',
    may: inWords(after).filter(({ id }) => !had.has(id) && /^(internet|lan$|need )/.test(id))
      .map((row) => ({ ...row, grant: wanted[row.id] ?? fresh.find((grant) => grant.startsWith(`provide ${row.id.slice(5)} `)) ?? '' })),
  };
}

/** From an edited values/apps.yaml to a changed cluster, in the order core's guide has it (docs/add-a-hosted-app.md). */
export function arrive({ env }, secrets) {
  const flag = `--env ${env || '<env>'}`;
  return [
    ...(secrets ? [{ says: 'Give its backups a password of their own', run: `jarvis secrets ${flag}` }] : []),
    { says: 'Write what the cluster reads from it, and check it', run: `jarvis render ${flag}\njarvis validate ${flag}` },
    { says: 'Commit and push' },
    { says: 'Wait for it to arrive', run: `jarvis up ${flag}` },
  ];
}

/** What to do with a new entry. */
export function steps(app, env) {
  return [
    // An app file has no word for a Secret the app needs, so its README is all there is to go by.
    ...(/\bSecrets?\b|\bseal(ed)?\b/i.test(app.readme) ? [{ says: 'Read its maker\'s notes, below: they speak of a password or token, which you may have to give it' }] : []),
    { says: 'Paste it as the last lines under', file: true },
    ...arrive(env, asksOf(app.spec).volumes.some((volume) => volume.backup)),
  ];
}
