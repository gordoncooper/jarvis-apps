// shell/dom.js: what the shell does to the page itself: update a panel in place, draw sparklines, copy text.
import { clamp } from '../core/util.js';

/**
 * Make el's content match html by changing only what differs, so nothing is lost under the pointer: focus, hover, an
 * open <details>, a bar's transition. A [data-hold] element under the pointer is left alone, and so is a button that has
 * just said "Copied".
 */
export function morph(el, html) {
  const t = document.createElement('template');
  t.innerHTML = html;
  children(el, t.content);
}
function children(a, b) {
  let x = a.firstChild;
  for (const y of [...b.childNodes]) {
    const next = x?.nextSibling ?? null;
    if (!x) a.append(y);
    else if (x.nodeName !== y.nodeName) x.replaceWith(y);
    else if (x.nodeType !== 1) { if (x.data !== y.data) x.data = y.data; }
    else if (!x.matches('[data-hold]:hover,[data-said]')) {
      for (const { name, value } of [...y.attributes]) if (x.getAttribute(name) !== value && name !== 'open') x.setAttribute(name, value);
      for (const { name } of [...x.attributes]) if (!y.hasAttribute(name) && name !== 'open') x.removeAttribute(name);
      if (x.nodeName === 'INPUT') x.checked = y.checked;
      children(x, y);
    }
    x = next;
  }
  while (x) { const next = x.nextSibling; x.remove(); x = next; }
}

/** Draw the sparklines of the tiles a card shows: <canvas data-spark="<index>">. */
export function drawSparks(root, tiles, colors) {
  root.querySelectorAll('canvas[data-spark]').forEach((cv) => {
    const t = tiles[+cv.dataset.spark], s = t.spark;
    const W = cv.clientWidth, H = cv.clientHeight, pr = Math.min(devicePixelRatio || 1, 2);
    if (!W || !s?.length) return;
    cv.width = W * pr; cv.height = H * pr;
    const g = cv.getContext('2d'); g.scale(pr, pr);
    const max = t.max ?? Math.max(1e-6, ...s), n = s.length;
    const px = (i) => (i / Math.max(1, n - 1)) * W, py = (v) => H - 1 - (clamp(v / max, 0, 1)) * (H - 3);
    g.beginPath(); g.moveTo(0, H);
    for (let i = 0; i < n; i++) g.lineTo(px(i), py(s[i]));
    g.lineTo(W, H); g.closePath();
    g.fillStyle = g.strokeStyle = colors[t.metric]; g.globalAlpha = 0.16; g.fill(); g.globalAlpha = 1;
    g.beginPath(); for (let i = 0; i < n; i++) i ? g.lineTo(px(i), py(s[i])) : g.moveTo(0, py(s[0]));
    g.lineWidth = 1.3; g.stroke();
  });
}

/** A copy button: copies the <code> beside it. */
export function copyBeside(btn) {
  const say = (t) => { btn.textContent = t; btn.dataset.said = ''; };
  navigator.clipboard.writeText(btn.parentElement.querySelector('code').textContent).then(() => say('Copied'), () => say('Copy failed'));
}
