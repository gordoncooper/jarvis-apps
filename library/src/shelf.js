/** The apps repository, as GitHub shows it to anyone: one call for its files, then each app's own from raw.githubusercontent.com. */

import { load } from './vendor/js-yaml.mjs';
import { repository } from './cluster.js';

// A folder core accepts as an app (its values.schema.json).
const APP_NAME = /^[a-z0-9]([a-z0-9-]{0,57}[a-z0-9])?$/;
const FRESH_MS = 10 * 60 * 1000;
const ICON_CHARS = 100_000;
// The repository's words for its apps that have no catalog.yaml of their own, by folder.
const CARDS = 'library/cards.yaml';

export class ShelfError extends Error {
  /** kind: elsewhere (not GitHub's), missing, limit (until: when it opens again) or silent. */
  constructor(kind, more = {}) {
    super(kind);
    Object.assign(this, { kind, ...more });
  }
}

export const newer = (a, b) => {
  const [left, right] = [a, b].map((version) => String(version).replace(/^v/, '').split('.').map(Number));
  return (left[0] - right[0] || left[1] - right[1] || left[2] - right[2] || 0) > 0;
};

async function get(fetcher, url) {
  let answer;
  try {
    answer = await fetcher(url);
  } catch {
    throw new ShelfError('silent');
  }
  if (answer.ok) return answer;
  if (answer.status === 404) return null;
  if (answer.status === 429 || (answer.status === 403 && answer.headers.get('x-ratelimit-remaining') === '0')) {
    throw new ShelfError('limit', { until: Number(answer.headers.get('x-ratelimit-reset') ?? 0) * 1000 });
  }
  throw new ShelfError('silent');
}

function yaml(text) {
  try {
    return load(text ?? '');
  } catch {
    return undefined;
  }
}

const words = (value, limit) => (typeof value === 'string' && value.trim() ? value.trim().slice(0, limit) : '');

/** Every app in the repository at its newest release: {name, version, released, spec, readme, title, tagline, category, icon}. */
export async function readShelf(address, fetcher = fetch) {
  const repo = repository(address);
  if (repo?.host !== 'github.com') throw new ShelfError('elsewhere', { host: repo?.host ?? '' });
  const api = `https://api.github.com/repos/${repo.path}/git`;
  const answer = await get(fetcher, `${api}/trees/HEAD?recursive=1`);
  if (!answer) throw new ShelfError('missing');
  const files = new Set((await answer.json()).tree.filter((entry) => entry.type === 'blob').map((entry) => entry.path));
  const names = [...files].map((path) => /^([^/]+)\/app\.yaml$/.exec(path)?.[1]).filter((name) => name && APP_NAME.test(name));

  const raw = (ref, path) => get(fetcher, `https://raw.githubusercontent.com/${repo.path}/${ref}/${path}`).then((found) => found?.text());
  // Asked for once, and only when a VERSION doesn't lead to a release: core requires the tag alone.
  let tags;
  const released = async (name) => {
    tags ??= get(fetcher, `${api}/matching-refs/tags`).then((found) => found?.json() ?? []);
    const own = (await tags).map(({ ref }) => /^refs\/tags\/(.+)\/(v\d+\.\d+\.\d+)$/.exec(ref) ?? []).filter(([, app]) => app === name).map(([, , version]) => version);
    return own.reduce((best, version) => (best && newer(best, version) ? best : version), '');
  };

  const cards = yaml(files.has(CARDS) ? await raw('HEAD', CARDS) : '') ?? {};
  return (await Promise.all(names.map(async (name) => {
    const says = files.has(`${name}/VERSION`) ? (await raw('HEAD', `${name}/VERSION`))?.trim() : '';
    let version = /^\d+\.\d+\.\d+$/.test(says ?? '') ? `v${says}` : '';
    let file = version && await raw(`refs/tags/${name}/${version}`, `${name}/app.yaml`);
    if (!file) {
      version = await released(name);
      file = version && await raw(`refs/tags/${name}/${version}`, `${name}/app.yaml`);
    }
    // Never released: shown as main has it, though an env can't run it yet.
    const ref = file ? `refs/tags/${name}/${version}` : 'HEAD';
    file ||= await raw('HEAD', `${name}/app.yaml`);
    const own = (path) => (files.has(`${name}/${path}`) ? raw(ref, `${name}/${path}`) : undefined);
    // An app with a page of ours has its icon where the page serves it, so it needs no second copy.
    const [readme, catalog, icon] = await Promise.all([own('README.md'), own('catalog.yaml'), own(files.has(`${name}/icon.svg`) ? 'icon.svg' : 'src/icon.svg')]);
    const spec = yaml(file)?.spec;
    const card = yaml(catalog) ?? cards[name] ?? {};
    return {
      name,
      version: ref === 'HEAD' ? '' : version,
      spec: spec && typeof spec === 'object' ? spec : null,
      readme: readme ?? '',
      title: words(card.title, 40),
      tagline: words(card.tagline, 140),
      category: words(card.category, 28),
      icon: /<svg\b/.test(icon ?? '') && icon.length < ICON_CHARS ? icon : '',
      url: `${repo.url}/tree/${ref === 'HEAD' ? 'HEAD' : `${name}/${version}`}/${name}`,
    };
  }))).sort((a, b) => a.name.localeCompare(b.name));
}

/**
 * readShelf, kept in the browser for ten minutes, since GitHub answers one address 60 calls an hour without a login.
 * When it can't answer, what it said last stands in: {apps, at, problem}.
 */
export async function shelf(address, { fetcher = fetch, store = globalThis.localStorage, again = false, now = Date.now() } = {}) {
  const key = `library.shelf ${address}`;
  let kept = null;
  try {
    kept = JSON.parse(store.getItem(key));
  } catch { /* nothing kept, or no store */ }
  if (kept && !again && now - kept.at < FRESH_MS) return { ...kept, problem: null };
  try {
    const apps = await readShelf(address, fetcher);
    try {
      store.setItem(key, JSON.stringify({ apps, at: now }));
    } catch { /* a full or closed store only costs the next visit a call */ }
    return { apps, at: now, problem: null };
  } catch (problem) {
    if (!(problem instanceof ShelfError)) throw problem;
    return { apps: kept?.apps ?? [], at: kept?.at ?? 0, problem };
  }
}
