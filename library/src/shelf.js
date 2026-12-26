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
  /** kind: elsewhere (not GitHub's), unknown (no address yet), missing, limit (until: when it opens again), silent, or part (some apps came, not all). */
  constructor(kind, more = {}) {
    super(kind);
    Object.assign(this, { kind, ...more });
  }
}

export const newer = (a, b) => {
  const [left, right] = [a, b].map((version) => String(version).replace(/^v/, '').split('.').map(Number));
  return (left[0] - right[0] || left[1] - right[1] || left[2] - right[2] || 0) > 0;
};

/** What stands at an address, to its last byte, or null for nothing there. A lost answer is asked for once more. */
async function get(fetcher, url, tries = 2) {
  try {
    const answer = await fetcher(url);
    if (answer.ok) return await answer.text();
    if (answer.status === 404) return null;
    if (answer.status === 429 || (answer.status === 403 && answer.headers.get('x-ratelimit-remaining') === '0')) {
      throw new ShelfError('limit', { until: Number(answer.headers.get('x-ratelimit-reset') ?? 0) * 1000 });
    }
  } catch (problem) {
    if (problem instanceof ShelfError) throw problem;
  }
  if (tries > 1) return get(fetcher, url, tries - 1);
  throw new ShelfError('silent');
}

function json(text) {
  try {
    return JSON.parse(text);
  } catch {
    throw new ShelfError('silent');
  }
}

function yaml(text) {
  try {
    return load(text ?? '');
  } catch {
    return undefined;
  }
}

const words = (value, limit) => (typeof value === 'string' && value.trim() ? value.trim().slice(0, limit) : '');

/**
 * Every app in the repository at its newest release: {name, version, spec, readme, title, tagline, category, icon, url}, or {name, lost}
 * for one whose files didn't all come, or with plain: true for one that lacks only its looks. whole says whether every last piece came.
 */
export async function readShelf(address, fetcher = fetch) {
  const repo = repository(address);
  if (!repo) throw new ShelfError('unknown');
  if (repo.host !== 'github.com') throw new ShelfError('elsewhere', { host: repo.host });
  const api = `https://api.github.com/repos/${repo.path}/git`;
  const answer = await get(fetcher, `${api}/trees/HEAD?recursive=1`);
  if (answer === null) throw new ShelfError('missing');
  const files = new Set(json(answer).tree.filter((entry) => entry.type === 'blob').map((entry) => entry.path));
  const names = [...files].map((path) => /^([^/]+)\/app\.yaml$/.exec(path)?.[1]).filter((name) => name && APP_NAME.test(name));

  const raw = (ref, path) => get(fetcher, `https://raw.githubusercontent.com/${repo.path}/${ref}/${path}`);
  // Asked for once, and only when a VERSION doesn't lead to a release: core requires the tag alone.
  let tags;
  const released = async (name) => {
    tags ??= get(fetcher, `${api}/matching-refs/tags`).then((found) => json(found ?? '[]'));
    const own = (await tags).map(({ ref }) => /^refs\/tags\/(.+)\/(v\d+\.\d+\.\d+)$/.exec(ref) ?? []).filter(([, app]) => app === name).map(([, , version]) => version);
    return own.reduce((best, version) => (best && newer(best, version) ? best : version), '');
  };
  let limit = null;
  let whole = true;
  const cards = yaml(files.has(CARDS) ? await raw('HEAD', CARDS).catch(() => { whole = false; }) : '') ?? {};
  const read = async (name) => {
    // What only changes how an app looks may be missing for once.
    let plain = false;
    const looks = (asked) => asked.catch(() => { plain = true; whole = false; });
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
    const own = async (path) => (files.has(`${name}/${path}`) ? raw(ref, `${name}/${path}`) : null);
    // An app with a page of ours has its icon where the page serves it, so it needs no second copy.
    const [readme, catalog, icon] = await Promise.all([own('README.md'), looks(own('catalog.yaml')), looks(own(files.has(`${name}/icon.svg`) ? 'icon.svg' : 'src/icon.svg'))]);
    const spec = yaml(file)?.spec;
    const card = yaml(catalog) ?? cards[name] ?? {};
    return {
      name,
      version: ref === 'HEAD' ? '' : version,
      spec: spec && typeof spec === 'object' ? spec : null,
      readme: (readme ?? '').replace(/\r\n?/g, '\n'),
      title: words(card.title, 40),
      tagline: words(card.tagline, 140),
      category: words(card.category, 28),
      icon: /<svg\b/.test(icon ?? '') && icon.length < ICON_CHARS ? icon : '',
      url: `${repo.url}/tree/${ref === 'HEAD' ? 'HEAD' : `${name}/${version}`}/${name}`,
      ...(plain ? { plain } : {}),
    };
  };
  const apps = await Promise.all(names.map((name) => read(name).catch((problem) => {
    if (!(problem instanceof ShelfError)) throw problem;
    if (problem.kind === 'limit') limit = problem;
    whole = false;
    return { name, lost: true };
  })));
  if (apps.length && apps.every((app) => app.lost)) throw limit ?? new ShelfError('silent');
  return { apps: apps.sort((a, b) => a.name.localeCompare(b.name)), whole, problem: apps.some((app) => app.lost) ? limit ?? new ShelfError('part') : null };
}

/** The browser's own store, or null where a visitor keeps sites from having one: only asking for it can throw. */
function browserStore() {
  try {
    return globalThis.localStorage ?? null;
  } catch {
    return null;
  }
}

/** What an earlier visit read, as {apps, at, whole}, or null. */
export function kept(address, store = browserStore()) {
  try {
    const found = JSON.parse(store.getItem(`library.shelf ${address}`));
    return Array.isArray(found?.apps) ? found : null;
  } catch {
    return null;
  }
}

/**
 * readShelf, kept in the browser for ten minutes, since GitHub answers one address 60 calls an hour without a login.
 * What it said last stands in for what doesn't come: {apps, at, problem}.
 */
export async function shelf(address, { fetcher = fetch, store = browserStore(), again = false, now = Date.now() } = {}) {
  const last = kept(address, store);
  if (last?.whole && !again && now - last.at < FRESH_MS) return { apps: last.apps, at: last.at, problem: null };
  try {
    const found = await readShelf(address, fetcher);
    const apps = found.apps.map((app) => {
      const before = last?.apps.find((each) => each.name === app.name && !each.lost);
      return before && (app.lost || (app.plain && before.version === app.version)) ? before : app;
    });
    try {
      store.setItem(`library.shelf ${address}`, JSON.stringify({ apps, at: now, whole: found.whole }));
    } catch { /* a full or closed store only costs the next visit a call */ }
    return { apps, at: now, problem: found.problem };
  } catch (problem) {
    if (!(problem instanceof ShelfError)) throw problem;
    return { apps: last?.apps ?? [], at: last?.at ?? 0, problem };
  }
}
