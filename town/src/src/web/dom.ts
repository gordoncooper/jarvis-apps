// The least that makes building a page bearable. Text only ever goes in as text.

type Kid = Node | string | number | false | null | undefined;
type Props = Record<string, string | number | boolean | EventListener | undefined>;

export function h<K extends keyof HTMLElementTagNameMap>(tag: K, props: Props | null, ...kids: (Kid | Kid[])[]): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  for (const key in props) {
    const v = props[key];
    if (v === undefined || v === false) continue;
    if (typeof v === "function") el.addEventListener(key.slice(2), v);
    else if (key === "class") el.className = String(v);
    else el.setAttribute(key, v === true ? "" : String(v));
  }
  for (const kid of kids.flat()) if (kid !== false && kid !== null && kid !== undefined) el.append(typeof kid === "object" ? kid : String(kid));
  return el;
}

export const swap = (el: Element, ...kids: (Kid | Kid[])[]): void => el.replaceChildren(...kids.flat().filter((k): k is Node | string | number => k !== false && k !== null && k !== undefined).map((k) => (typeof k === "object" ? k : String(k))));

/** Light memory for this browser. A private window may refuse it, and nothing depends on it. */
export const memo = {
  get(key: string): string | null { try { return localStorage.getItem(`town.${key}`); } catch { return null; } },
  set(key: string, value: string): void { try { localStorage.setItem(`town.${key}`, value); } catch { /* it's only a convenience */ } },
};
