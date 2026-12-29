/** What /cluster (core's cluster-read) says about the apps this env runs. The same snapshot always reads the same. */

const GPU_DRIVER = 'gpu.nvidia.com';
const MINUTE = 60_000;
// Features whose named ports an env can provide to a need, as `provide <need> <feature>:<port>`, and the Service behind each.
const FEATURE_PORTS = [{ from: 'cluster-read', port: 'http', protocol: 'TCP', service: 'platform-cluster-read/cluster-read' }];
const RISKY = { privileged: 'privileged', root: 'root', 'host-network': 'hostNetwork', 'host-path': 'hostPath' };
// What core always keeps out of `internet`; the rest of that policy's exceptions are the cluster's ranges and the env's lan_cidrs.
const NOT_INTERNET = new Set(['10.0.0.0/8', '172.16.0.0/12', '192.168.0.0/16', '100.64.0.0/10', '169.254.0.0/16']);

const UNITS = { '': 1, m: 1e-3, k: 1e3, M: 1e6, G: 1e9, T: 1e12, Ki: 2 ** 10, Mi: 2 ** 20, Gi: 2 ** 30, Ti: 2 ** 40 };

/** A Kubernetes quantity as a number of bytes or cores; 0 when it isn't one. */
export function quantity(value) {
  const [, number, unit] = /^([0-9.]+)([A-Za-z]*)$/.exec(String(value ?? '').trim()) ?? [];
  return number && unit in UNITS ? Number(number) * UNITS[unit] : 0;
}

const list = (value) => (Array.isArray(value) ? value : []);
const nameOf = (object) => object.metadata?.name ?? '';
const spaceOf = (object) => object.metadata?.namespace ?? '';
const condition = (object, type) => list(object.status?.conditions).find((each) => each.type === type);

/** A Git address as people open it: {host, path, url}, or null. Takes https, ssh:// and git@host:path forms. */
export function repository(address) {
  const text = String(address ?? '').trim();
  const [, host, path] = /^(?:[a-z+]+:\/\/)?(?:[^@/]+@)?([^:/]+)(?::\d+(?=\/))?[:/]+(.+?)(?:\.git)?\/*$/i.exec(text) ?? [];
  return host && path ? { host: host.toLowerCase(), path, url: `https://${host.toLowerCase()}/${path}` } : null;
}

function inRange(address, cidr) {
  const bits = (text) => text.split('.').reduce((sum, part) => sum * 256 + Number(part), 0);
  const [base, length] = String(cidr).split('/');
  if (!/^\d+(\.\d+){3}$/.test(address) || !/^\d+(\.\d+){3}$/.test(base)) return false;
  const size = 2 ** (32 - Number(length));
  return Math.floor(bits(address) / size) === Math.floor(bits(base) / size);
}

export function readCluster(payload) {
  const items = list(payload?.items);
  const now = Date.parse(payload?.fetchedAt) || Date.now();
  const kinds = new Map();
  for (const item of items) kinds.set(item.kind, [...(kinds.get(item.kind) ?? []), item]);
  const all = (kind) => kinds.get(kind) ?? [];
  const within = (kind, namespace) => all(kind).filter((item) => spaceOf(item) === namespace);
  const flux = (kind, name) => within(kind, 'flux-system').find((item) => nameOf(item) === name);

  const wirings = within('Kustomization', 'flux-system').filter((item) => /^app-.+-wiring$/.test(nameOf(item)) && item.spec?.postBuild?.substitute?.app_name);
  const cards = readCards(all('ResourceSlice'), all('ResourceClaim'));
  const apps = wirings.map((wiring) => readApp(wiring, { all, within, flux, cards, now }));
  resolveNeeds(apps);
  // A grant that names a node keeps its card for that app, though the app doesn't hold it at the moment.
  for (const app of apps.filter((each) => each.granted.gpu && each.granted.gpuNode && !each.cards.length)) {
    const card = cards.find((each) => each.node === app.granted.gpuNode && !each.heldBy && !each.keptFor);
    if (card) card.keptFor = app.name;
  }

  const root = flux('GitRepository', 'flux-system');
  const env = wirings.map((item) => /(?:^|\/)envs\/([^/]+)\//.exec(item.spec.path ?? '')?.[1]).find(Boolean) ?? '';
  const loadBalancers = all('Service').filter((item) => item.spec?.type === 'LoadBalancer');
  return {
    at: now,
    // How often cluster-read reads the cluster itself: asking it sooner brings nothing new.
    every: (Number(payload?.ttlSeconds) || 300) * 1000,
    env,
    file: env && {
      path: `envs/${env}/values/apps.yaml`,
      repository: repository(root?.spec?.url),
      branch: /^refs\/heads\/(.+)$/.exec(root?.spec?.ref?.name ?? '')?.[1] ?? root?.spec?.ref?.branch ?? 'main',
    },
    repository: apps.find((app) => app.repository)?.repository ?? '',
    domain: all('Namespace').map((item) => item.metadata?.annotations?.['hosting.jarvis.io/apps-domain']).find(Boolean) ?? '',
    apps,
    cards,
    providers: [
      ...apps.flatMap((app) => list(app.spec?.network?.ports).map((port) => ({ from: app.name, folder: app.folder, port: port.name, protocol: port.protocol }))),
      ...FEATURE_PORTS.filter(({ service }) => all('Service').some((item) => `${spaceOf(item)}/${nameOf(item)}` === service))
        .map(({ from, port, protocol }) => ({ from, folder: from, port, protocol, feature: true })),
    ],
    hosts: new Set(all('HTTPRoute').flatMap((item) => list(item.spec?.hostnames))),
    // LAN numbers something already answers on, each with the app that holds it ('' for core's own).
    held: new Map(loadBalancers.flatMap((item) => list(item.spec.ports).map((port) =>
      [`${port.port}/${port.protocol ?? 'TCP'}`, /^app-(.+)$/.exec(spaceOf(item))?.[1] ?? '']))),
    lan: lanRanges(all('NetworkPolicy'), all('Node'), all('Service')),
  };
}

/** Each GPU NVIDIA's driver publishes, and the namespace whose claim holds it. */
function readCards(slices, claims) {
  const holders = new Map();
  for (const claim of claims) {
    for (const result of list(claim.status?.allocation?.devices?.results)) {
      if (result.driver === GPU_DRIVER) holders.set(`${result.pool}/${result.device}`, spaceOf(claim));
    }
  }
  return slices.filter((slice) => slice.spec?.driver === GPU_DRIVER).flatMap((slice) => list(slice.spec.devices)
    .filter((device) => device.attributes?.type?.string === 'gpu')
    .map((device) => {
      const holder = holders.get(`${slice.spec.pool?.name}/${device.name}`) ?? '';
      return {
        node: slice.spec.nodeName ?? slice.spec.pool?.name ?? '',
        name: device.attributes.productName?.string ?? 'Graphics card',
        bytes: quantity(device.capacity?.memory?.value),
        heldBy: /^app-(.+)$/.exec(holder)?.[1] ?? holder,
        keptFor: '',
      };
    }))
    .sort((a, b) => a.bytes - b.bytes || a.node.localeCompare(b.node));
}

function readApp(wiring, { all, within, flux, cards, now }) {
  const set = wiring.spec.postBuild.substitute;
  const name = set.app_name;
  const space = `app-${name}`;
  const folder = set.app_folder || name;
  const policies = within('NetworkPolicy', space);
  const opens = (policy) => policies.some((item) => nameOf(item) === policy);
  const spec = within('App', space)[0]?.spec ?? null;
  const applied = flux('Kustomization', `${space}-file`)?.status?.lastAppliedRevision ?? '';
  const [, appliedVersion, appliedCommit] = /(?:\/(v[^/@]+))?@sha1:([0-9a-f]+)$/.exec(applied) ?? [];
  const { 'requests.cpu': cpu, 'limits.memory': memory } = within('ResourceQuota', space).find((item) => nameOf(item) === 'env-quota')?.spec?.hard ?? {};
  const app = {
    name,
    folder,
    copy: name !== folder,
    version: /\/(v[^/]+)$/.exec(set.app_ref ?? '')?.[1] ?? '',
    // The version still applied while Flux moves to the one the env lists.
    was: appliedCommit && set.app_commit && appliedCommit !== set.app_commit ? appliedVersion || appliedCommit.slice(0, 7) : '',
    repository: set.apps_git_repo_url ?? '',
    spec,
    webs: within('HTTPRoute', space).flatMap((route) => list(route.spec?.hostnames).map((host) => {
      const label = host.split('.')[0];
      return { host, name: label === name ? '' : label.slice(name.length + 1) };
    })).sort((a, b) => a.name.localeCompare(b.name)),
    granted: {
      internet: opens('env-internet'),
      lan: opens('env-lan-all'),
      gpu: set.app_grant_gpu === 'true',
      gpuNode: set.app_gpu_node ?? '',
      risky: Object.keys(RISKY).filter((grant) => set[`app_grant_${grant.replace('-', '_')}`] === 'true'),
      ports: within('Service', space).filter((item) => item.spec?.type === 'LoadBalancer' && nameOf(item).startsWith('lan-')).map((item) => ({
        name: nameOf(item).slice(4), number: item.spec.ports?.[0]?.port, protocol: item.spec.ports?.[0]?.protocol ?? 'TCP',
      })),
      needs: policies.filter((item) => nameOf(item).startsWith('env-need-')).map((item) => ({
        need: nameOf(item).slice('env-need-'.length),
        origin: item.metadata.annotations?.['hosting.jarvis.io/copied-from'] ?? '',
        lan: list(item.spec?.egress).flatMap((rule) => list(rule.to).filter((peer) => peer.ipBlock)
          .map((peer) => `${peer.ipBlock.cidr} ${rule.ports?.[0]?.port}/${rule.ports?.[0]?.protocol ?? 'TCP'}`)),
      })),
    },
    cards: cards.filter((card) => card.heldBy === name),
    // What its env caps it at, or null: cluster-read hands that over since core v0.14.1.
    size: cpu && memory ? { cpu, memory } : null,
    backups: backupsOf(list(spec?.volumes), within('ReplicationSource', space)),
  };
  return { ...app, health: health(app, { wiring, all, within, flux, now }) };
}

/** When each volume was last backed up, by its oldest claim: a StatefulSet's are named <volume>-<set>-<number>. */
function backupsOf(volumes, sources) {
  const times = new Map();
  for (const source of sources) {
    const claim = source.spec?.sourcePVC ?? nameOf(source);
    const [volume] = volumes.map((each) => each.name).filter((name) => claim === name || (claim.startsWith(`${name}-`) && /-\d+$/.test(claim))).sort((a, b) => b.length - a.length);
    if (volume) times.set(volume, [...(times.get(volume) ?? []), source.status?.lastSyncTime ?? '']);
  }
  return Object.fromEntries([...times].map(([volume, each]) => [volume, each.sort()[0]]));
}

/** Names the app and named port behind each need the env provides, from the Service its policy was copied from. */
function resolveNeeds(apps) {
  const offers = new Map(FEATURE_PORTS.map((each) => [each.service, `${each.from}:${each.port}`]));
  for (const app of apps) {
    for (const port of list(app.spec?.network?.ports)) offers.set(`app-${app.name}/${port.service}:${port.port}/${port.protocol}`, `${app.name}:${port.name}`);
  }
  for (const app of apps) {
    for (const need of app.granted.needs) {
      const service = need.origin.split(':')[0];
      need.from = need.lan.length ? need.lan.join(', ') : offers.get(need.origin) ?? offers.get(service) ?? service.split('/').pop();
    }
  }
  for (const app of apps) {
    app.usedBy = apps.filter((other) => other !== app && other.granted.needs.some((need) => need.from?.split(':')[0] === app.name)).map((other) => other.name);
  }
}

/** The env's lan_cidrs as its policies show them, or null when no app's grants do. */
function lanRanges(policies, nodes, services) {
  const own = policies.filter((item) => spaceOf(item).startsWith('app-'));
  const all = own.find((item) => nameOf(item) === 'env-lan-all');
  if (all) return list(all.spec?.egress).flatMap((rule) => list(rule.to).map((peer) => peer.ipBlock?.cidr)).filter(Boolean);
  const internet = own.find((item) => nameOf(item) === 'env-internet');
  const inCluster = [...nodes.map((node) => node.spec?.podCIDR?.split('/')[0]), ...services.map((item) => item.spec?.clusterIP)].filter(Boolean);
  const ranges = list(internet?.spec?.egress).flatMap((rule) => list(rule.to).flatMap((peer) => list(peer.ipBlock?.except)))
    .filter((cidr) => !NOT_INTERNET.has(cidr) && !inCluster.some((address) => inRange(address, cidr)));
  return ranges.length ? ranges : null;
}

const RANK = ['running', 'idle', 'updating', 'starting', 'waiting', 'paused', 'trouble'];

/** The state that needs a person most, first. */
const worst = (states) => [...states].sort((a, b) => RANK.indexOf(b.state) - RANK.indexOf(a.state))[0];

const timeOf = (...times) => Math.max(...times.map((time) => Date.parse(time) || 0));
const eventTime = (event) => timeOf(event.lastTimestamp, event.series?.lastObservedTime, event.eventTime, event.metadata?.creationTimestamp);

/** How the app is, as {state, says, detail, look}: words for a person, the cluster's own, and where to look next. */
function health(app, { wiring, within, flux, now }) {
  const space = `app-${app.name}`;
  const events = within('Event', space).sort((a, b) => eventTime(b) - eventTime(a));
  const own = within('Pod', space).filter((pod) => pod.status?.phase !== 'Succeeded' && !list(pod.metadata.ownerReferences).some((owner) => owner.kind === 'Job'));
  // A pod on its way out, or one that was evicted and replaced, says nothing about the app while another stands.
  const standing = own.filter((pod) => !pod.metadata.deletionTimestamp && pod.status?.phase !== 'Failed');
  const pods = (standing.length ? standing : own).map((pod) => ({
    name: nameOf(pod), unwell: podHealth(pod, events.filter((event) => event.involvedObject?.name === nameOf(pod)), now),
  }));
  const unwell = pods.filter((pod) => pod.unwell);
  const serving = pods.length > unwell.length;
  const still = serving ? ' What ran before still runs.' : '';
  const found = [];
  const add = (state, says, detail = '', look = '') => found.push({ state, says, detail, look });

  for (const [object, what, look] of [
    [wiring, 'what the env gives it', `kustomization ${space}-wiring`],
    [flux('Kustomization', `${space}-file`), 'its app file', `kustomization ${space}-file`],
    [flux('Kustomization', space), 'its objects', `kustomization ${space}`],
    [flux('HelmRelease', space), 'its chart', `helmrelease ${space}`],
  ].filter(([each]) => each)) {
    const ready = condition(object, 'Ready');
    const where = `-n flux-system describe ${look}`;
    if (object.spec?.suspend) add('paused', `Someone paused ${what}: changes in Git don't reach it.`, '', where);
    else if (ready?.status === 'False' && ready.reason !== 'DependencyNotReady') add('trouble', `The cluster didn't take ${what}.${still}`, ready.message, where);
    // Flux goes over everything every few minutes, which is no news while the app runs.
    else if (ready?.status !== 'True' && (!serving || unwell.length)) add('starting', `The cluster is taking in ${what}.`, ready?.message, where);
  }
  if (app.was) add('updating', `Moving from ${app.was} to ${app.version}.`);

  for (const route of within('HTTPRoute', space)) {
    const bad = list(route.status?.parents).flatMap((parent) => list(parent.conditions)).find((each) => ['Accepted', 'ResolvedRefs'].includes(each.type) && each.status === 'False');
    if (bad) add('trouble', 'Its web address leads nowhere.', bad.message, `-n ${space} describe httproute ${nameOf(route)}`);
  }

  // Refused since its newest pod came: one refused before that has been let in since.
  const newest = Math.max(0, ...own.map((pod) => timeOf(pod.metadata.creationTimestamp)));
  const refused = events.find((event) => event.type === 'Warning' && event.reason === 'FailedCreate' && event.involvedObject?.kind !== 'Job');
  if (refused && (!pods.length || eventTime(refused) > newest)) add('trouble', pods.length ? `The cluster refuses its new pods.${still}` : 'The cluster refuses its pods.', refused.message, `-n ${space} get events`);
  else if (!pods.length && !found.length) add('idle', 'Nothing of it is running right now.', '', `-n ${space} get all`);

  for (const { name, unwell: { state, says, detail } } of unwell) {
    const alone = serving && unwell.every((pod) => pod.unwell.says === says);
    add(state, alone ? `${says} The rest of it runs.` : says, detail, `-n ${space} describe pod ${name}`);
  }
  return found.length ? worst(found) : { state: 'running', says: 'Running', detail: '', look: '' };
}

/** What's wrong with a pod, as {state, says, detail}, or null. events: its own, newest first. */
function podHealth(pod, events, now) {
  const status = pod.status ?? {};
  if (pod.metadata.deletionTimestamp) return { state: 'starting', says: 'It is stopping.' };
  const scheduled = condition(pod, 'PodScheduled');
  if (scheduled?.status === 'False') {
    const message = scheduled.message ?? '';
    if (/claim|gpu/i.test(message)) return { state: 'waiting', says: 'Waiting for a graphics card.', detail: message };
    if (/Insufficient|Too many pods/i.test(message)) return { state: 'waiting', says: 'Waiting for room: no machine has enough left.', detail: message };
    return { state: 'waiting', says: 'Waiting for a machine that can run it.', detail: message };
  }
  const ready = condition(pod, 'Ready');
  const containers = list(status.containerStatuses);
  for (const container of [...list(status.initContainerStatuses), ...containers]) {
    const waiting = container.state?.waiting;
    const ended = container.lastState?.terminated ?? container.state?.terminated;
    const times = container.restartCount ? ` It has restarted ${container.restartCount === 1 ? 'once' : `${container.restartCount} times`}.` : '';
    if (/ImagePull|InvalidImage/.test(waiting?.reason ?? '')) return { state: 'trouble', says: 'Its image can\'t be downloaded.', detail: waiting.message };
    if (/^CreateContainer/.test(waiting?.reason ?? '')) return { state: 'trouble', says: 'Something it needs to start is missing, such as a Secret.', detail: waiting.message };
    // Between two crashes it runs for a moment, so a recent one counts too. One that had run for long was stopped, as when its machine restarts.
    const [from, to] = [timeOf(ended?.startedAt), timeOf(ended?.finishedAt)];
    const again = container.restartCount > 2 && ready?.status !== 'True' && now - to < 10 * MINUTE && to - from < 10 * MINUTE;
    if (waiting?.reason === 'CrashLoopBackOff' || again) {
      return ended?.reason === 'OOMKilled'
        ? { state: 'trouble', says: `It runs out of memory and is stopped.${times}`, detail: waiting?.message }
        : { state: 'trouble', says: `It keeps stopping right after it starts.${times}`, detail: ended?.message || waiting?.message };
    }
  }
  if (status.phase === 'Failed') return { state: 'trouble', says: 'Its pod failed.', detail: status.message || status.reason };
  if (ready?.status === 'True') return null;

  // Not since the pod was made, which a machine's restart doesn't change, but since it was last well.
  const minutes = Math.round((now - (timeOf(ready?.lastTransitionTime) || timeOf(status.startTime, pod.metadata.creationTimestamp) || now)) / MINUTE);
  if (minutes < 5) return { state: 'starting', says: 'Starting.' };
  const [latest] = events;
  const warning = latest?.type === 'Warning' ? latest.message : '';
  // A first start may download a lot: in an init container, as its image, or before its startup probe is happy.
  if (list(status.initContainerStatuses).some((container) => container.state?.running)) return { state: 'starting', says: `Still getting ready, after ${ago(minutes)}.`, detail: warning };
  if (latest?.reason === 'Pulling') return { state: 'starting', says: `Downloading its image, for ${ago(minutes)} now.`, detail: latest.message };
  if (containers.some((container) => container.state?.running && container.started === false)) return { state: 'starting', says: `Still starting, after ${ago(minutes)}.`, detail: warning };
  if (containers.some((container) => container.state?.running)) return { state: 'trouble', says: 'It runs, but doesn\'t answer its own health check.', detail: warning || ready?.message };
  return warning ? { state: 'trouble', says: `Stuck before its start, for ${ago(minutes)}.`, detail: warning } : { state: 'starting', says: `Not started yet, after ${ago(minutes)}.` };
}

/** Minutes, as people say them. */
export function ago(minutes) {
  const [count, unit] = minutes < 90 ? [Math.max(1, minutes), 'minute'] : minutes < 36 * 60 ? [Math.round(minutes / 60), 'hour'] : [Math.round(minutes / 1440), 'day'];
  return `${count} ${unit}${count === 1 ? '' : 's'}`;
}
