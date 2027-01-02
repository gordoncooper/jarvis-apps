// Small helpers. Whatever a server or a model said goes in as text, never as markup.

type Child = Node | string | number | null | undefined | false | Child[];
type Props = Record<string, unknown>;

/** An element: h('p.after', { hidden: true }, 'text', child). on* are listeners; true sets an attribute, false leaves it out. */
export function h<K extends string>(what: K, props?: Props | Child, ...children: Child[]): K extends keyof HTMLElementTagNameMap ? HTMLElementTagNameMap[K] : HTMLElement {
  const [tag, ...classes] = what.split('.');
  const el = document.createElement(tag!);
  if (classes.length) el.className = classes.join(' ');
  if (props !== null && typeof props === 'object' && !(props instanceof Node) && !Array.isArray(props)) {
    for (const [k, v] of Object.entries(props)) {
      if (k.startsWith('on')) el.addEventListener(k.slice(2), v as EventListener);
      else if (v === true) el.setAttribute(k, '');
      else if (v !== false && v !== null && v !== undefined) el.setAttribute(k, String(v));
    }
  } else children.unshift(props as Child);
  fill(el, children);
  return el as never;
}
export function fill(el: Element, children: Child[]): void {
  for (const c of children) {
    if (Array.isArray(c)) fill(el, c);
    else if (c !== null && c !== undefined && c !== false) el.append(c instanceof Node ? c : String(c));
  }
}
export function put(el: Element, ...children: Child[]) { el.replaceChildren(); fill(el, children); }

export const esc = (s: unknown) => String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
/** Drawn markup from this app's own code. Any text in it has been through esc. */
export function drawn(markup: string): SVGSVGElement {
  const t = document.createElement('template');
  t.innerHTML = markup;
  return t.content.firstElementChild as SVGSVGElement;
}

/** One of a few, as engraved plates in a row. */
export function choose<T extends string>(label: string, options: [T, string][], now: T, then: (v: T) => void): HTMLElement {
  const name = `c${Math.random().toString(36).slice(2)}`;
  return h('div.seg', { role: 'radiogroup', 'aria-label': label }, options.map(([v, text]) =>
    h('label', h('input', { type: 'radio', name, value: v, checked: v === now, onchange: () => then(v) }), h('span', text))));
}

export const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
export const wide = () => innerWidth >= 1020;
/** The page's words are English, and a date is written as it is where the browser is set to. */
const here = () => `en-${new Intl.Locale(new Intl.DateTimeFormat().resolvedOptions().locale).maximize().region}`;
export const day = (t: number) => new Date(t).toLocaleDateString(here(), { day: 'numeric', month: 'long', ...(new Date(t).getFullYear() === new Date().getFullYear() ? {} : { year: 'numeric' }) });

/**
 * A model's Markdown as plain elements, so that stars and hashes don't get in the way of reading it. Only bold, italics,
 * code, headings, lists and paragraphs; everything else stays as it was typed.
 */
export function prose(text: string): HTMLElement {
  const out = h('div.prose');
  let list = null as HTMLElement | null, code = null as HTMLElement | null, para = null as HTMLElement | null;
  const spans = (s: string): Child[] => s.split(/(\*\*[^*]+\*\*|`[^`]+`|(?<![\w*])\*[^*\s][^*]*\*(?!\w))/).map((p) =>
    /^\*\*.+\*\*$/.test(p) ? h('strong', p.slice(2, -2)) : /^`.+`$/.test(p) ? h('code', p.slice(1, -1)) : /^\*.+\*$/.test(p) ? h('em', p.slice(1, -1)) : p);
  for (const line of text.trim().split('\n')) {
    if (/^\s*```/.test(line)) { code = code ? null : out.appendChild(h('pre')); list = para = null; continue; }
    if (code) { code.append(`${line}\n`); continue; }
    if (!line.trim()) { para = null; continue; }
    const item = line.match(/^\s*(?:[-*•]|(\d+)[.)])\s+(.*)$/), head = line.match(/^#{1,6}\s+(.*)$/);
    if (item) {
      const kind = item[1] ? 'ol' : 'ul';
      if (list?.localName !== kind) list = out.appendChild(h(kind, kind === 'ol' ? { start: item[1] } : null));
      list.append(h('li', spans(item[2]!)));
      para = null;
    } else if (head) {
      out.append(h('p.head', spans(head[1]!)));
      list = para = null;
    } else {
      list = null;
      if (para) para.append(h('br'));
      else para = out.appendChild(h('p'));
      fill(para, spans(line));
    }
  }
  return out;
}
