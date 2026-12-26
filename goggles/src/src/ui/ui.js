// ui/ui.js: everything that isn't in the picture: the welcome, the hints, a pod's card, and the machines as a list.
import { createLampOf, hit } from '../view.js';
import { heatOf } from '../gfx/wax.js';
import { BASE, BLOBS, CAP, GLASS } from '../gfx/shape.js';
import { ago, bytes, cores, label, percent, quiet, speed, state, then, why } from './say.js';
import { h, renew } from './dom.js';
import { how, trust } from './trust.js';

const HELP = {
  untrusted: ['This phone doesn’t trust this page yet, so there’s no camera', trust],
  refused: ['The camera is off for this page', () => how('tap the button beside the address, then Website Settings, and set Camera to Allow.', 'tap the icon before the address, then Permissions, and allow the camera. If it isn’t there: Settings, Apps, Chrome, Permissions, Camera.')],
  none: ['No camera here', () => [h('p', null, 'Open this page on a phone to see the machines through it.')]],
  busy: ['The camera didn’t start', () => [h('p', null, 'Another app may be using it. Close that one and try again.')]],
  gpu: ['This browser can’t draw the lamps', () => [h('p', null, 'It has no WebGL 2, or it is turned off. The readings are below.')]],
};
/** A long name breaks at its dots. */
const dots = (name) => name.split('.').flatMap((part, i) => (i ? ['.', h('wbr'), part] : [part]));
const LEGEND = 'Each blob is a pod. Bigger holds more memory, hotter and higher uses more CPU.';

const swatch = (v) => { const stops = [[0, [92, 33, 219]], [0.38, [237, 33, 128]], [0.7, [255, 102, 26]], [1, [255, 219, 97]]], i = Math.max(1, stops.findIndex(([s]) => s >= v)), [[a, p], [b, q]] = [stops[i - 1], stops[i]], k = (v - a) / (b - a); return `rgb(${p.map((c, j) => Math.round(c + (q[j] - c) * k)).join()})`; };

export function createUi(root, { sample, timings, look, leave, pick }) {
  let machines = null, mode = 'welcome', chosen = null, view = null, seen = false, empty = 0, raf = 0, told = false, blind = false, first = null, from = null;
  const cards = new Map(), paper = sample ? '/tags?source=sample' : '/tags';

  const greeting = h('canvas', { 'aria-hidden': 'true' });
  const welcome = h('section.welcome', null, h('h1', null, 'Goggles'), h('p', null, sample ? 'Setting up the shelf…' : 'Allow the camera, then point at the code on a machine.'), !sample && h('p.small', null, 'The picture stays on this phone.'), greeting);
  const tip = h('p.tip', { role: 'status' }), bar = h('header.bar', null, h('p.mark', null, sample ? 'Goggles, made-up data' : 'Goggles'), h('button.plain', { onclick: () => list() }, 'List'));
  const news = h('p.news', { role: 'status', hidden: true }), sheet = h('section.sheet', { hidden: true, role: 'dialog', 'aria-label': 'Details', tabindex: -1 });
  const cover = h('main.list', { hidden: true }), notice = h('section.notice', { hidden: true }), rows = h('div.cards');
  const start = h('button.go', { onclick: () => { cover.hidden = true; look(); } }, sample ? 'Look at the shelf' : 'Open the camera');
  cover.append(h('header.top', null, h('h1', null, 'Goggles')), notice, h('div.top', null, h('p', null, `${sample ? 'A made-up cluster. ' : ''}Each lamp is a machine. ${LEGEND}`), h('div.acts', null, start, h('a.plain', { href: paper }, 'Print the codes'))), rows);
  root.append(bar, tip, news, welcome, sheet, cover);
  if (timings) time(root.appendChild(h('p.timings', { hidden: true })));
  bar.hidden = tip.hidden = true;
  sheet.addEventListener('keydown', (e) => e.key === 'Escape' && choose(null));
  // on a phone, Back closes a card
  window.addEventListener('popstate', () => { if (!sheet.hidden && !history.state?.card) choose(null); });

  /** ?timings: how this phone keeps up, once a second. */
  function time(line) {
    let was = 0, at = performance.now();
    setInterval(() => {
      const now = performance.now(), { taken = 0, page, reader, fine } = view?.timings() || {}, ms = (v) => (v ? `${Math.round(v)} ms` : '–');
      line.hidden = mode !== 'on';
      line.textContent = `${Math.round(((taken - was) * 1000) / (now - at))} pictures/s · page ${ms(page)} · reader ${ms(reader)} · resolution ${percent(fine)}`;
      was = taken; at = now;
    }, 1000);
  }

  const show = (m) => { mode = m; welcome.hidden = m !== 'welcome'; bar.hidden = tip.hidden = m !== 'on'; cover.hidden = m !== 'list'; document.body.dataset.mode = m; if (m !== 'on') choose(null); };

  // ---- a pod, or a machine, up close ----
  const fact = (name, value) => h('div', null, h('dt', null, name), h('dd', null, value));
  function pod(n, p) {
    const part = p.mem != null && n.memBytes ? `, ${percent(p.mem / n.memBytes)} of ${n.name}` : '', bad = p.trouble || (p.ready === false ? 'Not ready' : '');
    return [h('h2', null, p.app), h('p.sub', null, `${p.name} in ${p.ns}`), bad && h('p.bad', null, bad + then(p.told)), p.gpu && h('p.good', null, 'Holds the GPU'),
      h('dl', null, fact('Memory', bytes(p.mem) + part), fact('CPU', p.cores != null && n.cores ? `${cores(p.cores).replace(/ cores$/, '')} of ${n.cores} cores` : cores(p.cores)),
        fact('Restarts', p.restarts == null ? 'not read yet' : String(p.restarts)), fact('Network', p.shared ? 'the machine’s own' : `↓ ${speed(p.rx)}\n↑ ${speed(p.tx)}`)),
      quiet(n) && h('p.sub', null, 'This is what was last read.')];
  }
  const line = (n, p) => h('button.pod', { onclick: () => choose({ node: n.name, key: p.key }) }, h('i', { style: `background:${quiet(n) ? '#5d6270' : swatch(heatOf(p.cores, n.cores))}` }), h('span', null, label(n, p)), h('small', null, p.trouble || bytes(p.mem)), h('small', null, p.cores == null ? '' : cores(p.cores)));

  /** `c` is { node, key }: a pod, '…' for those drawn as one, or null for the machine. */
  function choose(c) {
    const was = !sheet.hidden;
    if (c && !was) { from = document.activeElement; if (!history.state?.card) history.pushState({ card: true }, ''); }
    if (!c && was && history.state?.card) history.back();    // the card's own step back
    chosen = c;
    pick(c?.key ? c : null);
    tell();
    if (!sheet.hidden) { sheet.scrollTop = 0; sheet.focus({ preventScroll: true }); } else if (was) from?.focus?.({ preventScroll: true });
  }
  function tell() {
    const n = chosen && machines?.find((m) => m.name === chosen.node), p = n?.pods.find((q) => q.key === chosen.key), rest = chosen?.key === '…';
    if (chosen && !n) chosen = null;
    sheet.hidden = !n;
    if (!n) return;
    const pods = rest ? n.pods.slice(BLOBS - 1) : n.pods;
    const body = p ? pod(n, p) : chosen.key && !rest ? [h('h2', null, chosen.key.split('/')[1]), h('p.sub', null, `${n.name} no longer reports it.`)]
      : [h('h2', null, dots(n.name)), h('p.sub', null, `${state(n)}. ${rest ? `${pods.length} small pods, drawn as one` : `${pods.length} ${pods.length === 1 ? 'pod' : 'pods'}`}`), h('div.pods', null, pods.map((q) => line(n, q)))];
    renew(sheet, h('button.shut', { onclick: () => choose(null), 'aria-label': 'Close' }, '×'), body);
  }

  // ---- the list ----
  function card(n) {
    let c = cards.get(n.name);
    if (!c) {
      const pic = h('canvas', { width: 1, height: 1, 'aria-hidden': 'true' }), side = h('div.side'), el = h('article.card', { id: `m-${n.name}` }, pic, side);
      cards.set(n.name, (c = { el, pic, side, lamp: createLampOf(), ctx: pic.getContext('2d'), look: null }));
      pic.onclick = (e) => {
        const r = pic.getBoundingClientRect(), px = r.height / (CAP.hi - BASE.lo + 0.3), q = [(e.clientX - r.left - r.width * 0.46) / px, (r.bottom - e.clientY) / px + BASE.lo - 0.12];
        choose({ node: n.name, key: q[1] > GLASS.lo && c.look ? hit(c.look.blobs, q, 10 / px) : null });
      };
    }
    c.lamp.set(n);
    const many = n.pods.length > 5;
    renew(c.side, h('h2', null, dots(n.name)), h('p.sub', null, state(n)), h(quiet(n) ? 'dl.few.old' : 'dl.few', null,
      quiet(n) && fact(n.everHeard ? 'What was last read' : 'Nothing was read', ''),
      fact('CPU', percent(n.cpu)), fact('Memory', `${percent(n.mem)} of ${bytes(n.memBytes)}`), fact('Network in', speed(n.rx)), fact('Network out', speed(n.tx)),
      ...n.gpus.map((g) => fact('GPU', g.taken ? n.pods.find((p) => p.key === g.by)?.app || 'taken' : g.taken === false ? 'free' : 'yes'))),
    h('div.pods', null, n.pods.slice(0, many ? 4 : 5).map((p) => line(n, p)), many && h('button.pod.all', { onclick: () => choose({ node: n.name, key: null }) }, `All ${n.pods.length} pods`)));
    return c.el;
  }
  function fill() {
    if (cover.hidden || !machines) return;
    const els = machines.length ? [...machines].sort((a, b) => (b.name === first) - (a.name === first)).map(card) : [h('p', null, 'cluster-read lists no machines yet.')];
    if (els.length !== rows.children.length || els.some((e, i) => rows.children[i] !== e)) rows.replaceChildren(...els);
    for (const k of [...cards.keys()]) if (!machines.some((m) => m.name === k)) cards.delete(k);
  }
  /** Draws `lamp` onto a canvas on the page, as large as that is. */
  function portrait(c, now, dt, key) {
    const k = Math.min(2, devicePixelRatio || 1), w = Math.round(c.pic.clientWidth * k), hh = Math.round(c.pic.clientHeight * k);
    if (!w || !hh) return;
    if (c.pic.width !== w || c.pic.height !== hh) { c.pic.width = w; c.pic.height = hh; }
    c.look = view.portrait(c.ctx, c.lamp, now / 1000, dt, key);
  }
  let prev = 0, hello = null;
  function draw(now) {
    raf = mode === 'on' ? 0 : requestAnimationFrame(draw);
    const dt = Math.min(0.1, (now - prev) / 1000);
    if (dt < 0.03 || !view || !machines) return;              // 30 a second is plenty for wax
    prev = now;
    if (mode === 'list') {
      for (const [name, c] of cards) { const r = c.pic.getBoundingClientRect(); if (r.bottom > 0 && r.top < innerHeight) portrait(c, now, dt, chosen?.node === name ? chosen.key : null); }
      return;
    }
    // while the browser asks about the camera: the busiest machine's own lamp, coming on
    const n = machines.filter((m) => !quiet(m)).sort((a, b) => (b.cpu || 0) - (a.cpu || 0))[0];
    if (!n || sample) return;
    if (!hello) { hello = { pic: greeting, ctx: greeting.getContext('2d'), lamp: createLampOf() }; hello.lamp.set(n); hello.lamp.cool(); }
    hello.lamp.set(n);
    portrait(hello, now, dt, null);
  }
  const animate = () => { if (!raf) raf = requestAnimationFrame(draw); };

  function list(reason) {
    leave();
    show('list');
    const [head, help] = HELP[reason] || [];
    notice.hidden = !head;
    if (head) notice.replaceChildren(h('h2', null, head), ...help().filter(Boolean));
    start.textContent = reason && reason !== 'none' ? 'Try again' : sample ? 'Look at the shelf' : 'Open the camera';
    start.hidden = reason === 'untrusted' || reason === 'gpu';
    fill();
    animate();
  }
  /** The machine a code asked for comes first. */
  function go() {
    if (!first || !machines || cover.hidden) return;
    cover.classList.add('one');
    if (!cards.has(first)) { notice.hidden = false; notice.replaceChildren(h('h2', null, `There is no ${first} in this cluster`), h('p', null, 'The code may be from before a machine was renamed or taken out. Print new ones.')); }
  }

  return {
    set view(v) { view = v; },
    waiting() { if (mode !== 'on') { show('welcome'); animate(); } },
    on() { show('on'); seen = false; empty = performance.now(); hint(); },
    cannot: (reason) => list(reason),
    /** One machine, asked for by its code. */
    node(name) { first = name; list(); go(); },
    data(m, error) {
      const once = !machines && m, old = Math.max(0, ...(m || []).map((n) => n.overdue && n.told));
      const late = Math.max(0, ...(m || []).map((n) => n.late));
      const text = error && !m ? why(error) : late ? (error ? `No news from the cluster. ${why(error)}` : `cluster-read answers, but its last reading is from ${ago(late)} ago.`) : old ? `Ready, GPUs and the list of pods are from ${ago(old)} ago: cluster-read can’t renew them.` : '';
      machines = m;
      news.hidden = !text;
      if (news.textContent !== text) news.textContent = text;
      fill(); tell();
      if (once) go();
    },
    picked(n, key) { choose(n?.state ? { node: n.name, key } : null); },
    /** Every drawn picture: which lamps are up. */
    seen(up) {
      if (mode !== 'on' || blind) return;
      const now = performance.now(), quietFor = now - empty;
      if (up.length) {
        empty = now;
        if (!seen && !told) { told = true; say(`${LEGEND} Tap one.`); setTimeout(() => { if (tip.textContent.startsWith(LEGEND)) say(); }, 9000); } else if (tip.textContent.startsWith(POINT)) say();
        seen = true;
      } else if (quietFor > 7000 && !tip.childElementCount) say(POINT, h('a', { href: paper }, 'Print the codes'));
      else if (quietFor > 1200 && !tip.childNodes.length) say(POINT);
    },
    /** The code reader didn't start: without it no lamp will ever stand. */
    blind(e) { console.error(e); blind = true; hint(); },
  };
  function say(...what) { tip.replaceChildren(...what); }
  function hint() { if (blind) say('The code reader didn’t load.', h('a', { href: location.href, onclick: () => location.reload() }, 'Try again')); else say(); }
}
const POINT = 'Point at the code on a machine';
