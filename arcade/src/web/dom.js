// Markup that is safe by default. Titles, names, requests and code are other people's words, so
// html`` escapes everything put into it, except markup that html`` or raw() made.
const CODES = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
export const esc = (s) => String(s).replace(/[&<>"']/g, (c) => CODES[c]);

class Markup {
  constructor(text) {
    this.text = text;
  }
  toString() {
    return this.text;
  }
}
/** For markup made here from our own numbers and drawings, never from words that came in. */
export const raw = (text) => new Markup(String(text));

const out = (v) => {
  if (v instanceof Markup) return v.text;
  if (Array.isArray(v)) return v.map(out).join('');
  return v === null || v === undefined || v === false ? '' : esc(v);
};
export const html = (parts, ...vals) => new Markup(parts.reduce((s, part, i) => s + out(vals[i - 1]) + part));

export const put = (el, markup) => {
  el.innerHTML = out(markup);
  return el;
};
export const make = (markup) => put(document.createElement('div'), markup).firstElementChild;
/** Change words only when they differ, so a screen reader isn't told the same thing twice. */
export const say = (el, words) => {
  if (el && el.textContent !== words) el.textContent = words;
};

/** el.on for things that must end with the screen: every listener is dropped by the one signal. */
export const listen = (target, type, fn, signal, more) => target.addEventListener(type, fn, { signal, ...more });

export const big = matchMedia('(min-width: 1000px) and (min-aspect-ratio: 5/4) and (min-height: 521px)');
export const low = matchMedia('(orientation: landscape) and (max-height: 520px)');
export const calm = matchMedia('(prefers-reduced-motion: reduce)');
