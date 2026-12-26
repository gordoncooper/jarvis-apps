// ui/dom.js: h('div.card', { onclick }, 'text', child).
export function h(sel, props, ...kids) {
  const [tag, ...cls] = sel.split('.'), e = document.createElement(tag || 'div');
  if (cls.length) e.className = cls.join(' ');
  for (const [k, v] of Object.entries(props || {})) if (v != null && v !== false) { if (k.startsWith('on')) e[k] = v; else if (k === 'style') e.style.cssText = v; else e.setAttribute(k, v === true ? '' : v); }
  e.append(...kids.flat().filter((k) => k != null && k !== false && k !== ''));
  return e;
}
/** Makes `el` hold what `kids` say and keeps the elements it can: a finger, the focus and the scroll stay where they are. */
export function renew(el, ...kids) {
  const want = kids.flat().filter((k) => k != null && k !== false && k !== ''), have = [...el.childNodes];
  want.forEach((k, i) => {
    const o = have[i];
    if (!o) el.append(k);
    else if (typeof k === 'string' ? o.nodeType !== 3 : o.nodeName !== k.nodeName) o.replaceWith(k);
    else if (typeof k === 'string') { if (o.data !== k) o.data = k; }
    else {
      if (o.style.cssText !== k.style.cssText) o.style.cssText = k.style.cssText;   // not as an attribute: the CSP
      for (const { name, value } of [...k.attributes]) if (name !== 'style' && o.getAttribute(name) !== value) o.setAttribute(name, value);
      for (const { name } of [...o.attributes]) if (!k.hasAttribute(name)) o.removeAttribute(name);
      o.onclick = k.onclick;
      renew(o, [...k.childNodes].map((c) => (c.nodeType === 3 ? c.data : c)));
    }
  });
  for (const o of have.slice(want.length)) o.remove();
}
