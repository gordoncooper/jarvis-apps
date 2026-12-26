/** Small made-up clusters and repositories for the tests, in the shapes core renders and GitHub answers. */
import { createHash } from 'node:crypto';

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

const sha1 = (text) => createHash('sha1').update(text).digest('hex');

/** GitHub with these files on main and these tags, losing what `lost` says and still handing out `old` files of main's; it counts what it was asked. */
export function github(files, tags = [], { status = 200, headers = {}, lost = () => false, old = {} } = {}) {
  const asked = [];
  // Files by the hash git gives them, and each app's folder by one that changes with any file in it.
  const blobs = Object.entries(files).map(([path, text]) => ({ path, type: 'blob', sha: sha1(`blob ${Buffer.byteLength(text)}\0${text}`) }));
  const folders = [...new Set(blobs.filter(({ path }) => path.includes('/')).map(({ path }) => path.split('/')[0]))];
  const tree = [...blobs, ...folders.map((path) => ({ path, type: 'tree', sha: sha1(blobs.filter((blob) => blob.path.startsWith(`${path}/`)).map((blob) => blob.path + blob.sha).join()) }))];
  const reply = (code, body) => ({ ok: code === 200, status: code, headers: new Map(Object.entries(headers)), text: async () => body, });
  const fetcher = async (url) => {
    asked.push(url);
    // An answer that starts and breaks off.
    if (lost(url)) return { ...reply(200, ''), text: async () => { throw new TypeError('network error'); } };
    if (status !== 200) return reply(status, '{}');
    if (url.endsWith('/git/trees/HEAD?recursive=1')) return reply(200, JSON.stringify({ tree }));
    if (url.endsWith('/git/matching-refs/tags')) return reply(200, JSON.stringify(tags.map((tag) => ({ ref: `refs/tags/${tag}` }))));
    const [, tag, path] = /\/(?:HEAD|refs\/tags\/([^/]+\/v[^/]+))\/(.+)$/.exec(url);
    return path in files && (!tag || tags.includes(tag)) ? reply(200, (!tag && old[path]) || files[path]) : reply(404, '404: Not Found');
  };
  return Object.assign(fetcher, { asked });
}
