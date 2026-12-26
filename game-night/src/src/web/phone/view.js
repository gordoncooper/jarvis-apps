/* view.js: a page is drawn from a view as if from nothing, and only what differs is touched. So a
   view can arrive while a thumb is on a button or halfway through a word, and neither notices.

     h('button', { class: 'choice', paper: 'mine', onclick: f }, 'words')     describe
     View.draw(element, [ h(...), ... ])                                      make it so

   Besides ordinary attributes: `key` (who this is, when others come and go around it), `paper` (a cut
   card to lie behind it), `icon` and `size`, `canvas` (a drawing to put in it), `once` (called with
   the element when it's first made, for gestures; the newest props are always in element.now).      */
const h = (tag, props, ...kids) => ({ tag, p: props || {}, kids: kids.flat(9).filter(k => k !== undefined && k !== null && k !== false && k !== '') })
const View = (() => {
'use strict'
const OWN = new Set(['key', 'paper', 'icon', 'size', 'canvas', 'once', 'value'])
let waiting = [], busy = false

/* Cards are cut to the size their words turned out to need, and again when that changes. */
const sizes = new ResizeObserver(list => { for (const { target } of list) if (!waiting.includes(target)) waiting.push(target); cut() })
function cut() {
  busy = false
  const until = performance.now() + 24
  while (waiting.length) {
    lay(waiting.shift())
    if (performance.now() > until && waiting.length) { if (!busy) { busy = true; requestAnimationFrame(cut) } return }
  }
}
function lay(el) {
  const kind = el.now && el.now.paper, w = el.offsetWidth, h = el.offsetHeight
  if (!kind || !w || !h || !el.isConnected) return
  const key = `${kind}|${w}|${h}`
  if (el.laid === key) return
  el.laid = key
  const from = Cut.card(kind, w, h, (el.dataset.cut || 0) * 1 + 1), c = el.card
  c.width = from.width; c.height = from.height
  c.style.width = from.style.width; c.style.height = from.style.height
  c.getContext('2d').drawImage(from, 0, 0)
}
function make(v) {
  const el = document.createElement(v.tag)
  el.now = {}; el.kids = []
  if (v.p.paper) { el.card = document.createElement('canvas'); el.card.className = 'card'; el.card.setAttribute('aria-hidden', 'true'); el.append(el.card); sizes.observe(el) }
  if (v.p.value !== undefined) el.value = v.p.value
  return el
}
function set(el, p) {
  const was = el.now
  el.now = p
  for (const k in was) if (!(k in p) && !OWN.has(k)) put(el, k, undefined)
  for (const k in p) if (p[k] !== was[k] && !OWN.has(k)) put(el, k, p[k])
  if (p.icon && (p.icon !== was.icon || p.size !== was.size)) { el.style.width = el.style.height = `${p.size / 16}rem`; el.style.backgroundImage = `url(${Cut.icon(p.icon, p.size)})` }
  if (p.canvas && p.canvas !== was.canvas) { const c = document.createElement('canvas'); c.width = p.canvas.width; c.height = p.canvas.height; c.getContext('2d').drawImage(p.canvas, 0, 0); c.style.width = p.canvas.style.width; c.style.height = p.canvas.style.height; if (el.pic) el.pic.replaceWith(c); else el.prepend(c); el.pic = c }
  if (p.paper && was.paper && p.paper !== was.paper) lay(el)
}
function put(el, k, v) {
  if (k.slice(0, 2) === 'on') el[k] = v || null
  else if (k === 'class') { if (el.className !== (v || '')) el.className = v || '' }
  else if (v === undefined || v === false || v === null) el.removeAttribute(k)
  else el.setAttribute(k, v === true && k.slice(0, 5) !== 'aria-' ? '' : v)
}
function draw(el, list) {
  const old = new Map(), seen = {}, name = (v, count) => typeof v === 'object' ? v.p.key !== undefined ? `${v.tag}=${v.p.key}` : `${v.tag}#${count[v.tag] = (count[v.tag] || 0) + 1}` : `text#${count.text = (count.text || 0) + 1}`
  for (const k of el.kids || []) old.set(k.name, k.el)
  let next = [], after = el.pic || el.card || null
  for (const v of list.flat(9)) {
    if (v === undefined || v === null || v === false || v === '') continue
    const n = name(v, seen)
    let node = old.get(n)
    old.delete(n)
    if (typeof v !== 'object') { if (!node) node = document.createTextNode(v); else if (node.data !== String(v)) node.data = v }
    else {
      const fresh = !node
      if (fresh) node = make(v)
      set(node, v.p)
      draw(node, v.kids)
      if (fresh && v.p.once) v.p.once(node)
    }
    const spot = after ? after.nextSibling : el.firstChild
    if (node !== spot) el.insertBefore(node, spot)
    after = node
    next.push({ name: n, el: node })
  }
  for (const gone of old.values()) gone.remove()
  el.kids = next
}
return { draw }
})()
