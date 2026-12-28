/** A made-up cluster and apps repository (?source=sample), in the shapes /cluster and GitHub have, read by the same code. */

const REPOSITORY = 'https://github.com/example/home-apps';
const DOMAIN = 'apps.home.lan';
const minutesAgo = (minutes) => new Date(Date.now() - minutes * 60000).toISOString();

const icon = (body) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64">${body}</svg>`;

/** The repository: each app's version (none: never released), its file's spec, its catalog card, icon and README. */
const SHELF = {
  assistant: {
    version: '0.3.1',
    card: { title: 'Assistant', tagline: 'Ask it anything, and it answers from a model that runs in your house.', category: 'Talk & think' },
    icon: icon('<path fill="#2246a6" d="M8 12h48v32H30L18 56V44H8z"/><circle cx="22" cy="28" r="4" fill="#fff"/><circle cx="32" cy="28" r="4" fill="#fff"/><circle cx="42" cy="28" r="4" fill="#fff"/>'),
    spec: { network: { web: [{ service: 'web', port: 80 }], needs: ['model'], egress: { internet: true } }, volumes: [{ name: 'chats', backup: true }] },
    readme: 'A place to talk with the model this cluster runs. Conversations stay on your own disk.\n\n## What it needs\n\n- **A model** from any app that speaks the usual chat API: `provide model llm:api`.\n- **The internet** only to look things up when you ask it to.\n',
  },
  chess: {
    version: '1.2.0',
    spec: { network: { web: [{ service: 'web', port: 80 }] }, volumes: [] },
    readme: 'Chess for two people on one screen, or two phones. Games are kept in the browser that started them.\n',
  },
  darkroom: {
    version: '0.2.0',
    card: { title: 'Darkroom', tagline: 'Finds every photo on this machine\'s disks and sorts them by day.', category: 'Pictures & sound' },
    spec: { network: { web: [{ service: 'web', port: 80 }], egress: { lan: true } }, risky: { hostPath: true, root: true }, resources: { cpu: '2', memory: '2Gi' }, volumes: [{ name: 'index', backup: true }] },
    readme: 'Looks through the disks of the machine it runs on and builds an album by day and place. It reads the machine\'s own folders, so it asks for a lot.\n',
  },
  'field-notes': {
    version: '0.5.0',
    card: { title: 'Field notes', tagline: 'Write things down on any screen in the house and find them again.', category: 'Every day' },
    icon: icon('<path fill="#e2452a" d="M14 6h36v52H14z"/><path stroke="#fff" stroke-width="4" d="M22 20h20M22 30h20M22 40h12"/>'),
    spec: { network: { web: [{ service: 'web', port: 80 }], ports: [{ name: 'files', service: 'web', port: 80, protocol: 'TCP' }], egress: { internet: true } }, volumes: [{ name: 'data', backup: true }] },
    readme: 'Plain notes in plain files, with search that finds half-remembered words.\n\nSince 0.5.0 it can fetch the title of a link you paste, which is what it asks the internet for.\n',
  },
  karaoke: {
    version: '0.1.0',
    card: { title: 'Karaoke', tagline: 'Sing along to your own records, with a score nobody has to believe.', category: 'Play' },
    spec: { network: { web: [{ service: 'web', port: 80 }], needs: ['voice'] }, volumes: [] },
    readme: 'Listens while you sing and marks what you hit. It hears through a `voice` need: `provide voice voice-booth-songs:api`.\n',
  },
  library: {
    version: '0.1.0',
    card: { title: 'Library', tagline: 'Find, open and add the apps on your cluster.', category: 'The cluster' },
    icon: icon('<path fill="#12594b" d="M8 10h12v44H8z"/><path fill="#f3b61b" d="M22 16h10v38H22z"/><path fill="#e2452a" d="M34 20.500l10-2.700 9.500 35.400-10 2.700z"/>'),
    spec: { network: { web: [{ service: 'library', port: 80 }], needs: ['cluster'] }, volumes: [] },
    readme: 'The shelf where you find, open and add the apps on your cluster.\n',
  },
  llm: {
    version: '2.1.0',
    card: { title: 'Model server', tagline: 'Runs a language model on your own graphics card, for your other apps.', category: 'Talk & think' },
    spec: { network: { ports: [{ name: 'api', service: 'llm', port: 8080, protocol: 'TCP' }], egress: { internet: true } }, gpu: { memory: '8G' }, resources: { cpu: '6', memory: '12Gi' }, volumes: [{ name: 'models', backup: false }], chart: { url: 'oci://registry.example/charts/llm', version: '1.0.0' } },
    readme: 'Serves one language model to the apps you name. It has no page of its own.\n\n## In your cluster\n\n```yaml\napps:\n  llm:\n    version: v2.1.0\n    grants:\n      - gpu\n      - internet\n    values:\n      model: <owner>/<model>\n      context: 32768\n```\n',
  },
  painter: {
    version: '0.4.0',
    card: { title: 'Painter', tagline: 'Describe a picture and it paints one, at poster size.', category: 'Pictures & sound' },
    spec: { network: { web: [{ service: 'web', port: 80 }], egress: { internet: true } }, gpu: { memory: '24G' }, resources: { cpu: '4', memory: '24Gi' }, volumes: [{ name: 'pictures', backup: true }] },
    readme: 'Turns a sentence into a large picture. It needs a big graphics card to itself.\n',
  },
  'picture-frame': {
    version: '0.1.4',
    card: { title: 'Picture frame', tagline: 'A slow slideshow for the old tablet in the hallway.', category: 'Pictures & sound' },
    spec: { network: { web: [{ service: 'web', port: 80 }], needs: ['photos'] }, volumes: [] },
    readme: 'Shows one photo at a time and changes it when nobody is looking.\n',
  },
  postbox: {
    version: '1.0.3',
    card: { title: 'Postbox', tagline: 'Passes messages between the gadgets on your network and your apps.', category: 'The cluster' },
    spec: { network: { ports: [{ name: 'mqtt', service: 'broker', port: 1883, protocol: 'TCP' }] }, volumes: [] },
    readme: 'An MQTT broker for the house: sensors post, apps listen. Put it on your network with `lan-port mqtt 1883`.\n',
  },
  'recipe-box': {
    version: '3.0.1',
    card: { title: 'Recipe box', tagline: 'Your recipes, scaled to who is eating tonight.', category: 'Every day' },
    spec: { network: { web: [{ service: 'web', port: 80 }, { name: 'cook', service: 'web', port: 81 }] }, volumes: [{ name: 'recipes', backup: true }] },
    readme: 'Keeps recipes and scales them. The second page, `cook`, stays awake on a tablet while your hands are in the dough.\n',
  },
  sketch: {
    version: '0.9.0',
    card: { title: 'Sketch', tagline: 'Small pictures from a few words, in a couple of seconds.', category: 'Pictures & sound' },
    spec: { network: { web: [{ service: 'web', port: 80 }] }, gpu: { memory: '16G' }, resources: { cpu: '2', memory: '8Gi' }, volumes: [] },
    readme: 'Quick drawings from a few words, on a graphics card with 16 GB or more.\n',
  },
  stargazer: {
    spec: { network: { web: [{ service: 'web', port: 80 }] }, volumes: [] },
    readme: 'What is above your roof tonight. Still being written.\n',
  },
  tutor: {
    version: '0.2.2',
    card: { title: 'Tutor', tagline: 'Homework help that asks questions back instead of giving the answer.', category: 'Talk & think' },
    icon: icon('<path fill="#56284f" d="M32 10 4 24l28 14 28-14z"/><path fill="#ef7d25" d="M14 32v12c8 8 28 8 36 0V32l-18 9z"/>'),
    spec: { network: { web: [{ service: 'web', port: 80 }], needs: ['model'] }, volumes: [{ name: 'progress', backup: true }] },
    readme: 'Works through a problem with a child, one question at a time. Everything it says comes from the model you give it: `provide model llm:api`, or `provide model turnstile:people` where that runs.\n',
  },
  turnstile: {
    version: '0.2.0',
    card: { title: 'Turnstile', tagline: 'Lets people reach the model first, and makes background jobs wait their turn.', category: 'Talk & think' },
    spec: { network: { ports: ['people', 'jobs'].map((name) => ({ name, service: name, port: 8080, protocol: 'TCP' })), needs: ['model'] }, volumes: [] },
    readme: 'Stands between your apps and the model. It takes the model itself, `provide model llm:api`, and an app then gets `provide model turnstile:people` or `provide model turnstile:jobs`.\n',
  },
  'voice-booth': {
    version: '1.1.0',
    card: { title: 'Voice booth', tagline: 'Turns speech into text and text into speech, for your other apps.', category: 'Talk & think' },
    spec: { network: { ports: [{ name: 'api', service: 'booth', port: 9000, protocol: 'TCP' }], egress: { internet: true } }, gpu: { memory: '6G' }, resources: { cpu: '2', memory: '6Gi' }, volumes: [{ name: 'voices', backup: false }], chart: { url: 'oci://registry.example/charts/booth', version: '1.0.0' } },
    readme: 'Hears and speaks for the apps you name. It has no page of its own.\n\n## Speech\n\n```yaml\napps:\n  voice-booth-speech:\n    app: voice-booth\n    version: v1.1.0\n    grants:\n      - gpu\n      - internet\n    values:\n      voices: [talk]\n```\n\n## Songs\n\n```yaml\napps:\n  voice-booth-songs:\n    app: voice-booth\n    version: v1.1.0\n    resources: {cpu: "3", memory: 10Gi}\n    grants:\n      - gpu 12G <node>\n      - internet\n    values:\n      voices: [talk, sing]\n```\n',
  },
  weather: {
    version: '0.8.0',
    card: { extras: ['mqtt'] },
    spec: { network: { web: [{ service: 'web', port: 80 }], needs: ['mqtt'], egress: { internet: true } }, volumes: [] },
    readme: 'The week ahead on one page, corrected by the thermometer in your own garden. The thermometer\'s readings come through an app that passes messages on.\n',
  },
};

/** What the env lists, and how each is. */
const HERE = [
  { name: 'library', needs: { cluster: 'platform-cluster-read/cluster-read:8080/TCP' } },
  { name: 'assistant', needs: { model: 'app-llm/llm:8080/TCP' }, internet: true, crash: true },
  { name: 'chess' },
  { name: 'field-notes', version: '0.4.2', spec: { network: { web: [{ service: 'web', port: 80 }], ports: [{ name: 'files', service: 'web', port: 80, protocol: 'TCP' }] }, volumes: [{ name: 'data', backup: true }] } },
  { name: 'llm', gpu: 'node3', internet: true },
  { name: 'llm-small', folder: 'llm', gpu: 'node2', internet: true, version: '2.0.0' },
  { name: 'postbox', lan: { mqtt: 1883 } },
  { name: 'recipe-box' },
  { name: 'turnstile', needs: { model: 'app-llm/llm:8080/TCP' } },
  { name: 'weather' },
];

const CARDS = [['node2', 'GPU 8 GB', '8188Mi'], ['node3', 'GPU 16 GB', '16311Mi'], ['node4', 'GPU 8 GB', '8188Mi']];
const NVIDIA = 'gpu.nvidia.com';
const ready = [{ type: 'Ready', status: 'True', message: 'Applied revision' }];

function objectsOf(entry) {
  const { name, folder = name, needs = {}, lan = {} } = entry;
  const app = SHELF[folder];
  const spec = entry.spec ?? app.spec;
  const space = `app-${name}`;
  const commit = '4c1d'.repeat(10);
  const ref = `refs/tags/${folder}/v${entry.version ?? app.version}`;
  const flux = (kind, object, more = {}) => ({ kind, metadata: { namespace: 'flux-system', name: object }, status: { conditions: ready, lastAppliedRevision: `${ref}@sha1:${commit}` }, ...more });
  const policy = (object, more = {}) => ({ kind: 'NetworkPolicy', metadata: { namespace: space, name: object, ...more } });
  return [
    flux('Kustomization', `${space}-wiring`, { spec: {
      path: `./envs/home/flux/apps/${name}`,
      postBuild: { substitute: { app_name: name, app_folder: folder, app_ref: ref, app_commit: commit, apps_git_repo_url: REPOSITORY,
        app_grant_privileged: 'false', app_grant_root: 'false', app_grant_host_network: 'false', app_grant_host_path: 'false', app_grant_gpu: String(Boolean(entry.gpu)), app_gpu_node: entry.gpu ?? '' } } } }),
    flux('Kustomization', `${space}-file`),
    flux(spec.chart ? 'HelmRelease' : 'Kustomization', space),
    { kind: 'Namespace', metadata: { name: space, annotations: { 'hosting.jarvis.io/apps-domain': DOMAIN } } },
    { kind: 'App', metadata: { namespace: space, name }, spec },
    { kind: 'ResourceQuota', metadata: { namespace: space, name: 'env-quota' }, spec: { hard: { 'limits.memory': spec.resources?.memory ?? '512Mi', 'requests.cpu': spec.resources?.cpu ?? '500m' } } },
    ...(spec.network?.web ?? []).map((web) => ({ kind: 'HTTPRoute', metadata: { namespace: space, name: `app-web${web.name ? `-${web.name}` : ''}` }, spec: { hostnames: [`${name}${web.name ? `-${web.name}` : ''}.${DOMAIN}`] } })),
    ...(entry.internet ? [policy('env-internet')] : []),
    ...Object.entries(needs).map(([need, origin]) => policy(`env-need-${need}`, { annotations: { 'hosting.jarvis.io/copied-from': origin } })),
    ...Object.entries(lan).map(([port, number]) => ({ kind: 'Service', metadata: { namespace: space, name: `lan-${port}` }, spec: { type: 'LoadBalancer', ports: [{ name: port, port: number, protocol: 'TCP' }] } })),
    ...spec.volumes.filter((volume) => volume.backup).map((volume) => ({ kind: 'ReplicationSource', metadata: { namespace: space, name: volume.name }, spec: { sourcePVC: volume.name }, status: { lastSyncTime: minutesAgo(190) } })),
    ...(entry.gpu ? [{ kind: 'ResourceClaim', metadata: { namespace: space, name: `${name}-gpu` }, status: { allocation: { devices: { results: [{ driver: NVIDIA, pool: entry.gpu, device: 'gpu-0' }] } } } }] : []),
    { kind: 'Pod', metadata: { namespace: space, name: `${name}-7d9f4b6c5-x2kqp`, creationTimestamp: minutesAgo(3000) }, status: entry.crash
      ? { phase: 'Running', startTime: minutesAgo(3000), conditions: [{ type: 'PodScheduled', status: 'True' }, { type: 'Ready', status: 'False' }],
        containerStatuses: [{ name: 'web', restartCount: 14, state: { waiting: { reason: 'CrashLoopBackOff', message: 'back-off 5m0s restarting failed container=web' } }, lastState: { terminated: { reason: 'OOMKilled', exitCode: 137 } } }] }
      : { phase: 'Running', startTime: minutesAgo(3000), conditions: [{ type: 'PodScheduled', status: 'True' }, { type: 'Ready', status: 'True' }] } },
  ];
}

export const cluster = () => ({
  fetchedAt: minutesAgo(2),
  ttlSeconds: 300,
  items: [
    { kind: 'GitRepository', metadata: { namespace: 'flux-system', name: 'flux-system' }, spec: { url: 'ssh://git@github.com/example/home-cluster', ref: { name: 'refs/heads/main' } } },
    { kind: 'Service', metadata: { namespace: 'platform-cluster-read', name: 'cluster-read' }, spec: { type: 'ClusterIP' } },
    ...HERE.flatMap(objectsOf),
    ...CARDS.map(([node, card, memory]) => ({ kind: 'ResourceSlice', metadata: { name: `${node}-gpus` }, spec: { driver: NVIDIA, nodeName: node, pool: { name: node },
      devices: [{ name: 'gpu-0', attributes: { type: { string: 'gpu' }, productName: { string: card } }, capacity: { memory: { value: memory } } }] } })),
  ],
});

function repositoryFiles() {
  const files = new Map([['README.md', '# home-apps\n']]);
  for (const [name, app] of Object.entries(SHELF)) {
    files.set(`${name}/app.yaml`, JSON.stringify({ apiVersion: 'hosting.jarvis.io/v1alpha1', kind: 'App', metadata: { name }, spec: app.spec }));
    files.set(`${name}/README.md`, `# ${name}\n\n${app.readme}`);
    files.set(`${name}/VERSION`, `${app.version ?? '0.1.0'}\n`);
    if (app.card) files.set(`${name}/catalog.yaml`, JSON.stringify(app.card));
    if (app.icon) files.set(`${name}/icon.svg`, app.icon);
  }
  return files;
}

/** GitHub, made up: answers as the real one would, or doesn't (`silent`, `limit`, `missing`). */
export function github(mood = '') {
  const files = repositoryFiles();
  const reply = (status, body, headers = {}) => ({ ok: status === 200, status, headers: new Map(Object.entries(headers)), text: async () => body });
  return async (url) => {
    if (mood === 'silent') throw new TypeError('Failed to fetch');
    if (mood === 'limit') return reply(403, '{}', { 'x-ratelimit-remaining': '0', 'x-ratelimit-reset': String(Math.round(Date.now() / 1000) + 1500) });
    if (mood === 'missing') return reply(404, '{}');
    if (url.includes('/git/trees/')) return reply(200, JSON.stringify({ tree: [...files.keys()].map((path) => ({ path, type: 'blob' })) }));
    if (url.includes('/git/matching-refs/')) return reply(200, JSON.stringify(Object.entries(SHELF).filter(([, app]) => app.version).map(([name, app]) => ({ ref: `refs/tags/${name}/v${app.version}` }))));
    const [, tag, path] = /\/example\/home-apps\/(?:HEAD|refs\/tags\/([^/]+)\/v[^/]+)\/(.+)$/.exec(url) ?? [];
    return files.has(path) && (!tag || SHELF[tag].version) ? reply(200, files.get(path)) : reply(404, '404: Not Found');
  };
}
