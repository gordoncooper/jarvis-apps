/** The part of Markdown a README needs, as elements. */

import { h } from './dom.js';

const plain = (text) => text.replace(/!\[([^\]]*)\]\([^)]*\)/g, '$1').replace(/\[([^\]]+)\]\([^)]*\)/g, '$1').replace(/(\*\*|__|`)(.+?)\1/g, '$2').replace(/\s+/g, ' ').trim();

/** The first paragraph under the title, as plain text: what its maker says it is. */
export function firstWords(markdown) {
  const lines = String(markdown ?? '').replace(/<!--[\s\S]*?-->/g, '').split('\n');
  const start = lines.findIndex((line) => line.trim() && !/^\s*(#|\[?!\[|<|---|===|```|\|)/.test(line));
  if (start < 0) return '';
  const end = lines.findIndex((line, index) => index > start && !line.trim());
  return plain(lines.slice(start, end < 0 ? undefined : end).join(' '));
}

/** A text without its asides in brackets. */
export const outright = (text) => text.replace(/\s*\([^()]*\)/g, '');

/** The first sentence of a text, for a line under a cover. */
export const firstSentence = (text) => /^.+?[.!?](?=\s+[A-Z“"]|$)/.exec(text)?.[0] ?? text;

// One pattern says both that a line starts a list and what its first item holds, so the list always moves on.
const ITEM = /^(\s*)([-*+]|\d+[.)])\s+(.*)$/s;

/** base: where a relative link leads, on the site that holds the file. */
export function markdown(text, base) {
  const lines = String(text ?? '').replace(/<!--[\s\S]*?-->/g, '').split(/\r\n?|\n/);
  const out = [];
  let at = 0;
  const take = (matches) => {
    const from = at;
    while (at < lines.length && matches(lines[at])) at += 1;
    return lines.slice(from, at);
  };
  while (at < lines.length) {
    const line = lines[at];
    const fence = /^(\s*)(```+|~~~+)/.exec(line);
    const heading = /^(#{1,6})\s+(.+?)\s*#*$/.exec(line);
    if (!line.trim() || /^\s*([-*_])(\s*\1){2,}\s*$/.test(line)) {
      at += 1;
    } else if (fence) {
      at += 1;
      const body = take((each) => !each.trim().startsWith(fence[2]));
      at += 1;
      out.push(h('pre', { tabindex: 0 }, h('code', {}, body.map((each) => (each.startsWith(fence[1]) ? each.slice(fence[1].length) : each)).join('\n'))));
    } else if (heading) {
      at += 1;
      // Its title is the app's, which the page has already said.
      if (heading[1].length > 1) out.push(h('h3', {}, inline(heading[2], base)));
    } else if (/^\s*\|.*\|\s*$/.test(line)) {
      const [head, , ...body] = take((each) => /^\s*\|/.test(each)).map((row) => row.trim().replace(/^\||\|$/g, '').split(/(?<!\\)\|/).map((cell) => cell.trim()));
      out.push(h('div', { class: 'wide', tabindex: 0 }, h('table', {}, h('thead', {}, h('tr', {}, head.map((cell) => h('th', {}, inline(cell, base))))),
        h('tbody', {}, body.map((row) => h('tr', {}, row.map((cell) => h('td', {}, inline(cell, base)))))))));
    } else if (ITEM.test(line)) {
      const indent = /^\s*/.exec(line)[0].length;
      const ordered = /^\s*\d/.test(line);
      const items = [];
      while (at < lines.length) {
        const item = ITEM.exec(lines[at]);
        if (!item || item[1].length !== indent) break;
        at += 1;
        const deeper = take((each) => !each.trim() || /^\s*/.exec(each)[0].length > indent);
        const inner = indent + item[2].length + 1;
        items.push(h('li', {}, markdown([item[3], ...deeper.map((each) => each.slice(Math.min(inner, /^\s*/.exec(each)[0].length)))].join('\n'), base)));
      }
      out.push(h(ordered ? 'ol' : 'ul', {}, items));
    } else {
      const body = take((each) => each.trim() && !/^\s*(#{1,6}\s|```|~~~|\||([-*+]|\d+[.)])\s)/.test(each));
      if (!body.length) body.push(lines[at++]);
      out.push(h('p', {}, inline(body.map((each) => each.replace(/^\s*>\s?/, '')).join(' '), base)));
    }
  }
  return out;
}

// A backtick inside a link's words belongs to a code word alone: matched two ways, a long list of them never ends.
const SPAN = /`([^`]+)`|!\[([^\]]*)\]\([^)]*\)|\[((?:[^[\]`]|`[^`]*`)+)\]\(([^)\s]+)[^)]*\)|\*\*(.+?)\*\*|\*([^*\s][^*]*)\*|<(https?:[^>\s]+)>/;

function inline(text, base) {
  const out = [];
  let rest = text;
  for (let found = SPAN.exec(rest); found; found = SPAN.exec(rest)) {
    const [whole, code, image, words, target, strong, soft, bare] = found;
    out.push(rest.slice(0, found.index));
    if (code) out.push(h('code', {}, code));
    else if (words) out.push(link(target, inline(words, base), base));
    else if (strong) out.push(h('strong', {}, inline(strong, base)));
    else if (soft) out.push(h('em', {}, inline(soft, base)));
    else if (bare) out.push(link(bare, [bare], base));
    else out.push(image);
    rest = rest.slice(found.index + whole.length);
  }
  return [...out, rest];
}

/** Where a README's link leads, when that's somewhere on the web, or ''. */
export function webAddress(target, base) {
  try {
    const address = new URL(target, base.endsWith('/') ? base : `${base}/`);
    return ['https:', 'http:'].includes(address.protocol) ? address.href : '';
  } catch {
    return '';
  }
}

function link(target, words, base) {
  const href = webAddress(target, base);
  return href ? h('a', { href, target: '_blank', rel: 'noreferrer' }, words) : h('span', {}, words);
}
