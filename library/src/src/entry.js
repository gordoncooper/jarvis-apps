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
const GAP = /<[^<>\n]+>/;

const list = (value) => (Array.isArray(value) ? value : []);
/** Whether a size has room for another. */
export const holds = (size, other) => Object.keys(DEFAULT_SIZE).every((key) => quantity(size[key]) >= quantity(other[key]));
const isBig = (size) => !holds(DEFAULT_SIZE, size);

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
    big: isBig(size),
    chart: Boolean(spec?.chart),
  };
}

const gigabytes = (bytes) => `${Math.round(bytes / 1e9)} GB`;
/** A card's memory as it's sold: its driver reports 8188Mi of an 8 GB card. */
export const cardSize = (card) => `${Math.round(card.bytes / 2 ** 30)} GB`;
const floorOf = (gpu) => (gpu === 'any' ? 0 : quantity(gpu));

/** Each ask as {id, does, means, risk}: what the app may do once allowed, and what that means. extras: the needs it works without. */
export function inWords(asks, extras = []) {
  const rows = [];
  const add = (id, does, means, risk = false) => rows.push({ id, does, means, risk });
  for (const grant of asks.risky) add(grant, RISKS[grant][1], RISKS[grant][2], true);
  if (asks.lan) add('lan', 'Reach everything on your network', 'Every device in the ranges your cluster lists: printers, storage, the router.', true);
  if (asks.internet) add('internet', 'Reach the internet', 'Any address and port out there. Never your network, nor the rest of the cluster.');
  for (const need of asks.needs) add(`need ${need}`, `Use another app or device for “${need}”`, `The one you choose, and nothing else there.${extras.includes(need) ? ' It works without one, too.' : ''}`);
  if (asks.gpu) add('gpu', 'Use a graphics card', `${asks.gpu === 'any' ? 'Any size.' : `At least ${gigabytes(floorOf(asks.gpu))}.`} While it runs, no other app can have that card.`);
  for (const port of asks.ports) add(`port ${port.name}`, `Serve other apps its “${port.name}”`, 'Only the apps you name, and your network only at a number you give it.');
  for (const volume of asks.volumes) add(`volume ${volume.name}`, `Keep files in “${volume.name}”`, volume.backup ? 'Backed up with the cluster\'s own backups.' : 'Not backed up: it can be made or downloaded again.');
  if (asks.big) add('size', `Reserve ${inSize(asks.size)}`, 'For all its parts together. While the processor has time to spare, it may use more of that.');
  return rows;
}

const cores = (cpu) => {
  const count = quantity(cpu);
  return count === 1 ? '1 processor core' : `${Math.round(count * 100) / 100} processor cores`;
};
export const inSize = ({ cpu, memory }) => `${cores(cpu)} and ${memory.replace(/([KMG]i)$/, ' $1B')} of memory`;

/** What stays shut because the app never asks, as a sentence. */
export function staysShut(asks) {
  // host-network voids every NetworkPolicy, and privileged is the machine itself (jarvis's core/feature/app-hosting/GRANTS.md).
  if (asks.risky.some((grant) => ['host-network', 'privileged'].includes(grant))) return 'Nothing is shut to it: from its machine it can reach the internet, your network and your other apps.';
  const shut = [!asks.internet && 'the internet', !asks.lan && 'your network', !asks.needs.length && 'any other app', !asks.risky.length && 'the machine it runs on'].filter(Boolean);
  return shut.length ? `It can't reach ${shut.length > 1 ? `${shut.slice(0, -1).join(', ')} or ${shut.at(-1)}` : shut[0]}.` : '';
}

const SOURCE = '[a-z0-9-]+:[a-z0-9-]+';
// `provide model llm:api`, and in an example perhaps a second way behind it: `# or queue:chat`.
const PROVIDE = new RegExp(`\\bprovide ([a-z0-9-]+) (${SOURCE})(?:[ \\t]+# or (${SOURCE}))?`, 'g');
const appOf = (source) => source.split(':')[0];
const isCopy = (name, folder) => name === folder || (name.startsWith(`${folder}-`) && /^[a-z0-9-]+$/.test(name));

const readmes = new WeakMap();

/** What an app's README says of its entry: {needs: [[need, source]] in its order, numbers: {port: number}, examples}. */
function told(app) {
  if (!readmes.has(app)) {
    const text = String(app.readme ?? '');
    readmes.set(app, {
      needs: [...text.matchAll(PROVIDE)].flatMap(([, need, ...from]) => from.filter(Boolean).map((source) => [need, source])),
      numbers: Object.fromEntries([...text.matchAll(/\blan-port ([a-z0-9-]+) (\d+)/g)].map(([, port, number]) => [port, Number(number)]).reverse()),
      examples: examplesIn(text, app.name),
    });
  }
  return readmes.get(app);
}

/** The entries for an app in a README's YAML, whatever each calls its copy: {name, values, size, gpu}. */
function examplesIn(text, folder) {
  const found = new Map();
  for (const [, indent, body] of text.matchAll(/^([ \t]*)```ya?ml[ \t]*\n([\s\S]*?)^[ \t]*```/gm)) {
    let apps = null;
    try {
      apps = load(body.split('\n').map((line) => (line.startsWith(indent) ? line.slice(indent.length) : line)).join('\n'))?.apps;
    } catch { /* not an entry */ }
    for (const [name, entry] of Object.entries(apps && typeof apps === 'object' ? apps : {})) {
      if (!entry || (entry.app ?? name) !== folder || !isCopy(name, folder) || found.get(name)?.values) continue;
      found.set(name, {
        name,
        values: entry.values && typeof entry.values === 'object' ? entry.values : null,
        size: entry.resources ?? {},
        gpu: list(entry.grants).map((grant) => /^gpu (\d+G)\b/.exec(grant)?.[1]).find(Boolean) ?? '',
      });
    }
  }
  return [...found.values()];
}

/** The asks, raised to what an example takes. */
function raised(asks, example) {
  if (!example) return asks;
  const size = Object.fromEntries(Object.entries(asks.size).map(([key, least]) => [key, quantity(example.size[key]) > quantity(least) ? String(example.size[key]) : least]));
  return { ...asks, size, big: isBig(size), gpu: asks.gpu && quantity(example.gpu) > floorOf(asks.gpu) ? example.gpu : asks.gpu };
}

/** The maker's examples that say more than the app's bare entry does: a name, a size, a bigger card or, for a chart, settings. */
export function starts(app) {
  const asks = asksOf(app.spec);
  return told(app).examples.map((each) => ({ ...each, values: asks.chart ? each.values : null }))
    .filter((each) => each.name !== app.name || each.values || JSON.stringify(raised(asks, each)) !== JSON.stringify(asks));
}

const startOf = (app, name) => starts(app).find((each) => each.name === name);

/** What the app asks for when its entry starts from this example, or from none. */
export const asksFrom = (app, start) => raised(asksOf(app.spec), startOf(app, start));

/** Whether an example leaves a part for its reader to fill in. */
export const hasGap = (app, start) => GAP.test(JSON.stringify(startOf(app, start)?.values ?? ''));

/** The example an entry starts from unless told otherwise: the first that isn't here yet, if it's whole. */
function firstStart(app, env) {
  const all = starts(app);
  const first = all.find((each) => !env.apps.some((other) => other.name === each.name)) ?? all[0];
  return first && !hasGap(app, first.name) ? first.name : '';
}

/** Who a README names for a need, in its order: its example's, then any it puts beside that. Never a copy of the app itself. */
const named = (app, need) => [...new Set(told(app).needs.filter(([each, source]) => each === need && !isCopy(appOf(source), app.name)).map(([, source]) => source))];

/**
 * Who could fill a need, likeliest first, as {from: '<app>:<port>', why, state, likely, suggest, passes}. The need is only a word its
 * maker picked: the app's own README comes first, then what this env's apps use, what the other READMEs say, and a likeness in names.
 *
 * One app can stand in front of another and pass things on, as a queue does (passes: the likely ones it takes from). Going round it
 * undoes what it's there for, so it comes first where the README names a way into it. Where the README doesn't, that's for a person
 * to say: both are likely, and neither is suggested, which only one that may be filled in unasked is.
 */
export function candidates(need, app, env, shelf) {
  const own = named(app, need);
  const others = shelf.flatMap((each) => (each.name === app.name ? [] : told(each).needs.filter(([other]) => other === need).map(([, source]) => source)));
  /** How soon a README's sources name this one, -1 for never. By its own name before its folder's: a copy is set up for something. */
  const place = (sources, { from, folder, port }) => {
    const [itself, kin] = [from, folder].map((name) => sources.indexOf(`${name}:${port}`));
    return itself < 0 && kin >= 0 ? sources.length + kin : itself;
  };
  const users = new Map(env.apps.flatMap((each) => each.granted.needs.filter((given) => given.need === need && !given.lan.length).map((given) => [given.from, each.name])));
  const all = env.providers.map((each) => {
    const from = `${each.from}:${each.port}`;
    const [rank, why] = each.folder === app.name ? [4, '']
      : place(own, each) >= 0 ? [0, 'suggested by the app\'s maker']
        : users.has(from) ? [1, `${users.get(from)} already uses it for this`]
          : place(others, each) >= 0 ? [2, 'what another app\'s maker names for this']
            : [each.folder, each.port].includes(need) ? [3, 'goes by the same name']
              : own.some((source) => isCopy(appOf(source), each.folder)) ? [4, 'another copy of what the app\'s maker names']
                : [4, each.protocol === 'UDP' ? 'offers it over UDP' : ''];
    const giver = env.apps.find((other) => other.name === each.from);
    return { from, why, rank, likely: rank < 4, place: place(own, each), state: giver?.health.state ?? '', takes: giver?.granted.needs.map((given) => given.from) ?? [] };
  });
  const likely = all.filter((each) => each.likely);
  for (const each of all) each.passes = each.likely ? each.takes.filter((source) => likely.some((other) => other.from === source)) : [];
  all.sort((a, b) => a.rank - b.rank || (a.rank === 0 ? Boolean(b.passes.length) - Boolean(a.passes.length) || a.place - b.place : 0) || a.from.localeCompare(b.from));
  const [first] = all;
  const wayIn = first?.rank === 0 && first.passes.length > 0;
  const open = !wayIn && likely.some((each) => each.passes.length && (each === first || each.passes.includes(first.from)));
  return all.map((each) => ({ from: each.from, why: each.why, state: each.state, likely: each.likely, suggest: each === first && each.likely && !open, passes: each.passes }));
}

/** The sources worth naming for a need: the one to use, or each likely one where that's for a person to say. */
export function offers(need, app, env, shelf) {
  const likely = candidates(need, app, env, shelf).filter((each) => each.likely);
  return (likely.some((each) => each.suggest) ? likely.filter((each) => each.suggest) : likely).map((each) => each.from);
}

/** An app that isn't here but would fill the need, by the makers' own lines, as {folder, name: what they call it}, or null. */
export function missingProvider(need, app, env, shelf) {
  const all = [app, ...shelf.filter((each) => each.name !== app.name)].flatMap((each) => named(each, need)).map(appOf)
    .map((name) => ({ name, folder: shelf.map((each) => each.name).filter((folder) => folder !== app.name && isCopy(name, folder)).sort((a, b) => b.length - a.length)[0] }))
    .filter(({ name, folder }) => folder && !env.apps.some((each) => each.name === name));
  // One that passes on what another serves is no use before that one is here.
  return all.find(({ folder }) => !shelf.find((each) => each.name === folder).spec?.network?.needs?.length) ?? all[0] ?? null;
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
 * {start: the example it starts from, key, internet, lan, gpu, needs: {need: source}, devices: {need: device}, ports: {name: {on,
 * number}}}. An answer that names something gone, a card or an app, becomes nothing rather than something they didn't pick.
 */
export function choose(app, env, shelf, answers = {}) {
  const start = [answers.start, firstStart(app, env)].find((each) => each === '' || startOf(app, each));
  const asks = asksFrom(app, start);
  const { numbers } = told(app);
  const name = startOf(app, start)?.name ?? app.name;
  let key = name;
  for (let copy = 2; nameProblem(key, app, env) && copy < 99; copy += 1) key = `${name}-${copy}`;
  const { fit: big, free } = cardsFor(asks, env);
  const held = new Set(env.held.keys());
  // A port is on the network only if its maker's README puts it there: many answer anyone who can reach them.
  const ports = Object.fromEntries(asks.ports.map((port) => {
    const number = freeNumber(numbers[port.name] ?? port.port, port.protocol, held);
    held.add(`${number}/${port.protocol}`);
    return [port.name, { on: Object.hasOwn(numbers, port.name), number, ...answers.ports?.[port.name] }];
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
    start,
    key: answers.key ?? key,
    internet: asks.internet && (answers.internet ?? true),
    // A grant of the whole LAN fails its env's check until lan_cidrs is set, which only another app's grants show from here.
    lan: asks.lan && (answers.lan ?? Boolean(env.lan)),
    gpu: answers.gpu === undefined ? card : big.some((each) => each.node === answers.gpu) ? answers.gpu : '',
    needs: Object.fromEntries(asks.needs.map((need) => [need, source(need)])),
    ports,
  };
}

/** The app's entry under `apps:`, as an object in the order core's guide writes it. */
export function entryOf(app, choices) {
  const asks = asksFrom(app, choices.start);
  const values = startOf(app, choices.start)?.values;
  // Core holds the app to its own floor by itself: only an example's higher one has to be said.
  const floor = asks.gpu === asksOf(app.spec).gpu ? '' : asks.gpu;
  const grants = [
    ...asks.risky,
    ...(asks.gpu ? [['gpu', floor, choices.gpu].filter(Boolean).join(' ')] : []),
    ...(asks.internet && choices.internet ? ['internet'] : []),
    ...(asks.lan && choices.lan ? ['lan-all'] : []),
    ...asks.ports.filter((port) => choices.ports[port.name]?.on).map((port) => `lan-port ${port.name} ${choices.ports[port.name].number}`),
    ...asks.needs.filter((need) => choices.needs[need]).map((need) => `provide ${need} ${choices.needs[need]}`),
  ];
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
  const asks = asksFrom(app, firstStart(app, env));
  if (asks.gpu) {
    const { fit: big, free } = cardsFor(asks, env);
    const least = gigabytes(floorOf(asks.gpu));
    const size = asks.gpu === 'any' ? 'a graphics card' : `${/^(8|11|18|8\d) /.test(least) ? 'an' : 'a'} ${least} card`;
    if (!big.length) return { ready: false, says: `Needs ${size}; none here` };
    if (!free.length) return { ready: false, says: `Needs ${size}; ${big.length > 1 ? 'all taken' : 'it\'s taken'}` };
  }
  const unmet = asks.needs.filter((need) => !app.extras?.includes(need) && !candidates(need, app, env, shelf).some((each) => each.likely));
  if (unmet.length) {
    const first = missingProvider(unmet[0], app, env, shelf);
    return { ready: false, says: first ? `Needs ${first.name} first` : `Needs an app for “${unmet[0]}”; none here`, first };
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
 *   plain   whether it stopped being a chart, which leaves an entry's values with nothing to take them
 *   clash   an address of its new pages that another app has, which nothing in the entry mends
 * may: what it asks for besides, as inWords' rows with the grants that would allow each, one of them where there are more.
 */
export function move(copy, app, env, shelf) {
  const [before, after] = [asksOf(copy.spec), asksOf(app.spec)];
  const { granted } = copy;
  const gpu = entryOf(app, choose(app, env, shelf, { start: '' })).grants?.find((grant) => grant.startsWith('gpu'));
  const grew = Object.keys(DEFAULT_SIZE).some((key) => quantity(after.size[key]) > quantity(before.size[key]));
  const backedUp = (asks) => asks.volumes.some((volume) => volume.backup);
  const gone = granted.ports.map((port) => port.name).filter((name) => !after.ports.some((port) => port.name === name));
  const lost = before.ports.map((port) => `${copy.name}:${port.name}`).filter((from) => !after.ports.some((port) => `${copy.name}:${port.name}` === from));
  const had = new Set(inWords(before).map((row) => row.id));
  const wanted = { internet: 'internet', lan: 'lan-all' };
  return {
    add: [...after.risky.filter((grant) => !granted.risky.includes(grant)), ...(after.gpu && !granted.gpu ? [gpu] : [])],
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
    plain: before.chart && !after.chart,
    clash: labels(copy.name, after).map((label) => `${label}.${env.domain}`).find((host) => env.hosts.has(host) && !copy.webs.some((web) => web.host === host)) ?? '',
    may: inWords(after, app.extras).filter(({ id }) => !had.has(id) && /^(internet|lan$|need )/.test(id))
      .map((row) => ({ ...row, grants: wanted[row.id] ? [wanted[row.id]] : offers(row.id.slice(5), app, env, shelf).map((from) => `provide ${row.id.slice(5)} ${from}`) })),
  };
}

/** From an edited values/apps.yaml to a changed cluster, in the order core's guide has it (docs/add-a-hosted-app.md). */
export function arrive({ env }, secrets) {
  const flag = `--env ${env || '<env>'}`;
  return [
    ...(secrets ? [{ says: 'Give its backups a password of their own', run: `jarvis secrets mint ${flag}` }] : []),
    { says: 'Write what the cluster reads from it, and check it', run: `jarvis render ${flag}\njarvis validate ${flag}` },
    { says: 'Commit and push' },
    { says: 'Wait for it to arrive', run: `jarvis up ${flag}` },
  ];
}

/** What to do with a new entry. */
export function steps(app, env) {
  return [
    // An app file has no word for a Secret the app needs, so its README is all there is to go by. One that keeps "secrets" tells a story.
    ...(/\bSecret\b/.test(app.readme) ? [{ says: 'Read its maker\'s notes, below: they speak of a password or token, which you may have to give it' }] : []),
    { says: 'Paste it as the last lines under', file: true },
    ...arrive(env, asksOf(app.spec).volumes.some((volume) => volume.backup)),
  ];
}
