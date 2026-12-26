/** Small made-up clusters and repositories for the tests, in the shapes core renders and GitHub answers. */

export const READY = [{ type: 'Ready', status: 'True' }];
const COMMIT = 'ab'.repeat(20);

/** The objects of one listed app: its wiring, its App, and whatever the case adds. */
export function app(name, { folder = name, version = 'v1.0.0', spec = { volumes: [] }, set = {}, pods = [{ status: { phase: 'Running', conditions: READY } }], more = [], wiring = {}, applied = COMMIT } = {}) {
  const space = `app-${name}`;
  return [
    { kind: 'Kustomization', metadata: { namespace: 'flux-system', name: `${space}-wiring` }, status: { conditions: READY }, spec: { path: `./envs/home/flux/apps/${name}`, postBuild: { substitute: {
      app_name: name, app_folder: folder, app_ref: `refs/tags/${folder}/${version}`, app_commit: COMMIT, apps_git_repo_url: 'https://github.com/someone/apps', app_grant_gpu: 'false', app_gpu_node: '', ...set } } }, ...wiring },
    { kind: 'Kustomization', metadata: { namespace: 'flux-system', name: `${space}-file` }, spec: {}, status: { conditions: READY, lastAppliedRevision: `refs/tags/${folder}/v0.9.0@sha1:${applied}` } },
    { kind: 'App', metadata: { namespace: space, name }, spec },
    { kind: 'Namespace', metadata: { name: space, annotations: { 'hosting.jarvis.io/apps-domain': 'apps.home.lan' } } },
    ...(spec.network?.web ?? []).map((web) => ({ kind: 'HTTPRoute', metadata: { namespace: space, name: 'r' }, spec: { hostnames: [`${name}${web.name ? `-${web.name}` : ''}.apps.home.lan`] } })),
    ...pods.map((pod, index) => ({ kind: 'Pod', ...pod, metadata: { namespace: space, name: `${name}-${index}`, ...pod.metadata } })),
    ...more.map((each) => ({ ...each, metadata: { namespace: space, ...each.metadata } })),
  ];
}

export const policy = (name, spec = {}, origin) => ({ kind: 'NetworkPolicy', metadata: { name, annotations: origin && { 'hosting.jarvis.io/copied-from': origin } }, spec });
export const card = (node, memory, driver = 'gpu.nvidia.com') => ({ kind: 'ResourceSlice', metadata: { name: node }, spec: { driver, nodeName: node, pool: { name: node }, devices: [
  { name: 'gpu-0', attributes: { type: { string: 'gpu' }, productName: { string: `Card of ${node}` } }, capacity: { memory: { value: memory } } }] } });
export const claim = (namespace, node, driver = 'gpu.nvidia.com') => ({ kind: 'ResourceClaim', metadata: { namespace, name: 'gpu' }, status: { allocation: { devices: { results: [{ driver, pool: node, device: 'gpu-0' }] } } } });
export const cluster = (...items) => ({ fetchedAt: '2026-01-01T12:00:00Z', items: items.flat() });

/** GitHub with these files on main and these tags, losing what `lost` says; it counts what it was asked. */
export function github(files, tags = [], { status = 200, headers = {}, lost = () => false } = {}) {
  const asked = [];
  const reply = (code, body) => ({ ok: code === 200, status: code, headers: new Map(Object.entries(headers)), text: async () => body, });
  const fetcher = async (url) => {
    asked.push(url);
    // An answer that starts and breaks off.
    if (lost(url)) return { ...reply(200, ''), text: async () => { throw new TypeError('network error'); } };
    if (status !== 200) return reply(status, '{}');
    if (url.endsWith('/git/trees/HEAD?recursive=1')) return reply(200, JSON.stringify({ tree: Object.keys(files).map((path) => ({ path, type: 'blob' })) }));
    if (url.endsWith('/git/matching-refs/tags')) return reply(200, JSON.stringify(tags.map((tag) => ({ ref: `refs/tags/${tag}` }))));
    const [, tag, path] = /\/(?:HEAD|refs\/tags\/([^/]+\/v[^/]+))\/(.+)$/.exec(url);
    return path in files && (!tag || tags.includes(tag)) ? reply(200, files[path]) : reply(404, '404: Not Found');
  };
  return Object.assign(fetcher, { asked });
}
