/** Every app once, from both sides: the copies this env runs and what the apps repository says of it. */

import { asksOf } from './entry.js';
import { firstSentence, firstWords, outright } from './readme.js';

const SHOUTED = new Set(['ai', 'api', 'dns', 'gpu', 'lan', 'llm', 'mqtt', 'nas', 'pdf', 'rss', 'tv', 'ui', 'vpn']);

/** A folder's name as a title, for an app with no catalog.yaml. */
export function titleOf(name) {
  const [first, ...rest] = name.split('-').map((word) => (SHOUTED.has(word) ? word.toUpperCase() : word));
  return [first.charAt(0).toUpperCase() + first.slice(1), ...rest].join(' ');
}

/** The kind of app, from what its file asks for, when no catalog.yaml says. */
function kindOf(spec) {
  const asks = asksOf(spec);
  return asks.webs.length ? 'Has a page' : asks.ports.length ? 'Serves other apps' : 'Works on its own';
}

export function books(env, shelf) {
  const names = [...new Set([...env.apps.map((app) => app.folder), ...shelf.map((app) => app.name)])];
  return names.map((name) => {
    const onShelf = shelf.find((app) => app.name === name) ?? null;
    const copies = env.apps.filter((app) => app.folder === name).sort((a, b) => a.name.localeCompare(b.name));
    const spec = onShelf?.spec ?? copies[0]?.spec;
    const about = firstWords(onShelf?.readme);
    const tagline = onShelf?.tagline || outright(firstSentence(about));
    return {
      name, copies, shelf: onShelf, tagline,
      about: onShelf?.tagline ? about : about.slice(firstSentence(about).length).trim(),
      title: onShelf?.title || titleOf(name),
      category: onShelf?.category || (spec ? kindOf(spec) : ''),
      icon: onShelf?.icon ?? '',
    };
  }).sort((a, b) => a.title.localeCompare(b.title));
}

/** Whether every word looked for is somewhere in what the shelf says of a book, or in what's told of it besides. */
export function matches(book, looked, told = '') {
  const text = [book.title, book.name, book.tagline, told, book.category, ...book.copies.map((copy) => copy.name)].join(' ').toLowerCase();
  return looked.toLowerCase().split(/\s+/).every((word) => text.includes(word));
}
