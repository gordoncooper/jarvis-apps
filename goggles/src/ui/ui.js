// ui/ui.js: everything that isn't in the picture: the welcome, the hints, a pod's card, and the machines as a list.
import { createLampOf, hit } from '../view.js';
import { heatOf } from '../gfx/wax.js';
import { BASE, CAP, GLASS } from '../gfx/shape.js';
import { bytes, cores, percent, quiet, speed, state } from './say.js';
import { h } from './dom.js';

const HELP = {
  untrusted: ['This page isn’t trusted, so the browser keeps the camera from it', () => trust()],
  refused: ['The camera is off for this page', () => h('div.how', null,
    h('p', null, h('b', null, 'iPhone: '), 'tap the button beside the address, then Website Settings, and set Camera to Allow.'),
    h('p', null, h('b', null, 'Android: '), 'tap the icon before the address, then Permissions, and allow the camera. If it isn’t there: Settings, Apps, Chrome, Permissions, Camera.'))],
  none: ['No camera here', () => h('p', null, 'Open this page on a phone to see the machines through it.')],
  busy: ['The camera didn’t start', () => h('p', null, 'Another app may be using it. Close that one and try again.')],
  gpu: ['This browser can’t draw the lamps', () => h('p', null, 'It has no WebGL 2, or it is turned off. The readings are below.')],
};
const trust = () => h('div.how', null,
  h('p', null, 'Your cluster signs its pages with a certificate authority of its own. Each phone has to be told once to trust it. The file is ', h('code', null, 'ca.crt'), ', in your env’s folder of your own repository. Send it to the phone, then:'),
  h('p', null, h('b', null, 'iPhone: '), 'open it in Safari or Mail and allow the profile. In Settings, tap Profile Downloaded and install it. Then General, About, Certificate Trust Settings: turn it on there too.'),
  h('p', null, h('b', null, 'Android: '), 'Settings, Security, Encryption & credentials, Install a certificate, CA certificate, and pick the file. The names differ a little between makers.'),
  h('p', null, `Then open https://${location.host} again.`));

const swatch = (v) => { const stops = [[0, [92, 33, 219]], [0.38, [237, 33, 128]], [0.7, [255, 102, 26]], [1, [255, 219, 97]]], i = Math.max(1, stops.findIndex(([s]) => s >= v)), [[a, p], [b, q]] = [stops[i - 1], stops[i]], k = (v - a) / (b - a); return `rgb(${p.map((c, j) => Math.round(c + (q[j] - c) * k)).join()})`; };

export function createUi(root, { sample, look, leave, pick }) {
  let machines = null, mode = 'welcome', chosen = null, view = null, seen = false, empty = 0, raf = 0, told = false, first = null;
  const cards = new Map();

  const title = h('p.mark', null, 'Goggles');
  const welcome = h('section.welcome', null, h('h1', null, 'Goggles'), h('p', null, sample ? 'Setting up the shelf…' : 'Allow the camera, then point it at a machine.'), h('p.small', null, sample ? '' : 'The picture stays on this phone.'));
  const tip = h('p.tip', { role: 'status' }), bar = h('header.bar', null, title, h('button.plain', { onclick: () => list() }, 'List'));
  const news = h('p.news', { role: 'status', hidden: true }), sheet = h('section.sheet', { hidden: true, 'aria-live': 'polite' });
  const cover = h('main.list', { hidden: true }), notice = h('section.notice', { hidden: true }), rows = h('div.cards');
  const start = h('button.go', { onclick: () => { cover.hidden = true; look(); } }, sample ? 'Look at the shelf' : 'Look through Goggles');
  cover.append(h('header.top', null, h('h1', null, 'Goggles'), h('p', null, 'Each lamp is a machine and each blob of wax a pod: bigger holds more memory, hotter and higher uses more CPU.'), h('div.acts', null, start, h('a.plain', { href: sample ? '/tags?source=sample' : '/tags' }, 'Print the codes'))), notice, rows);
  root.append(bar, tip, news, welcome, sheet, cover);
  bar.hidden = tip.hidden = true;

  const show = (m) => { mode = m; welcome.hidden = m !== 'welcome'; bar.hidden = tip.hidden = m !== 'on'; cover.hidden = m !== 'list'; document.body.dataset.mode = m; if (m !== 'on') choose(null); };

  // ---- a pod, or a machine, up close ----
  const fact = (name, value) => h('div', null, h('dt', null, name), h('dd', null, value));
  function pod(n, p) {
    const part = p.mem != null && n.memBytes ? `, ${percent(p.mem / n.memBytes)} of ${n.name}` : '', bad = p.trouble || (p.ready === false ? 'Not ready' : '');
    return [h('h2', null, p.app), h('p.sub', null, `${p.name} in ${p.ns}`), bad && h('p.bad', null, bad), p.gpu && h('p.good', null, 'Holds the GPU'),
      h('dl', null, fact('Memory', bytes(p.mem) + part), fact('CPU', cores(p.cores)), fact('Restarts', p.restarts == null ? 'not read yet' : String(p.restarts)), fact('Network', `↓ ${speed(p.rx)}\n↑ ${speed(p.tx)}`)),
      quiet(n) && h('p.sub', null, 'This is what was last read.')];
  }
  // one app's pods go by their own names
  const label = (n, p) => (n.pods.some((q) => q !== p && q.app === p.app) ? p.name : p.app);
  const line = (n, p) => h('button.pod', { onclick: () => choose({ node: n.name, key: p.key }) }, h('i', { style: `background:${quiet(n) ? '#5d6270' : swatch(heatOf(p.cores, n.cores))}` }), h('span', null, label(n, p)), h('small', null, p.trouble || bytes(p.mem)), h('small', null, p.cores == null ? '' : cores(p.cores)));

  function choose(c) {
    chosen = c;
    pick(c?.key ? c : null);
    tell();
  }
  function tell() {
    const n = chosen && machines?.find((m) => m.name === chosen.node), p = n?.pods.find((q) => q.key === chosen.key);
    sheet.hidden = !n;
    if (!n) return;
    const more = chosen.key === '…', body = p ? pod(n, p) : [h('h2', null, n.name), h('p.sub', null, `${state(n)}. ${more ? 'The smallest pods, drawn as one' : `${n.pods.length} pods`}`), h('div.pods', null, (more ? n.pods.slice(39) : n.pods).map((q) => line(n, q)))];
    const at = sheet.querySelector('.pods')?.scrollTop;
    sheet.replaceChildren(h('button.shut', { onclick: () => choose(null), 'aria-label': 'Close' }, '×'), ...body.filter(Boolean));
    if (at) sheet.querySelector('.pods')?.scrollTo(0, at);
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
    c.side.replaceChildren(h('h2', null, n.name), h('p.sub', null, state(n)), h(quiet(n) ? 'dl.few.old' : 'dl.few', null,
      quiet(n) && fact(n.everHeard ? 'What was last read' : 'Nothing was read', ''),
      fact('CPU', percent(n.cpu)), fact('Memory', `${percent(n.mem)} of ${bytes(n.memBytes)}`), fact('Network in', speed(n.rx)), fact('Network out', speed(n.tx)),
      ...n.gpus.map((g) => fact('GPU', g.taken ? n.pods.find((p) => p.key === g.by)?.app || 'taken' : g.taken === false ? 'free' : 'yes'))), h('div.pods', null, n.pods.map((p) => line(n, p))));
    return c.el;
  }
  function fill() {
    if (cover.hidden || !machines) return;
    const at = [...rows.querySelectorAll('.pods')].map((p) => p.scrollTop), els = [...machines].sort((a, b) => (b.name === first) - (a.name === first)).map(card);
    if (els.length !== rows.children.length || els.some((e, i) => rows.children[i] !== e)) rows.replaceChildren(...els);
    rows.querySelectorAll('.pods').forEach((p, i) => { p.scrollTop = at[i] || 0; });
    for (const k of [...cards.keys()]) if (!machines.some((m) => m.name === k)) cards.delete(k);
  }
  let prev = 0;
  function draw(now) {
    raf = cover.hidden ? 0 : requestAnimationFrame(draw);
    const dt = Math.min(0.1, (now - prev) / 1000);
    if (dt < 0.03 || !view) return;                          // 30 a second is plenty for wax
    prev = now;
    for (const [name, c] of cards) {
      const r = c.pic.getBoundingClientRect(), k = Math.min(2, devicePixelRatio || 1), w = Math.round(r.width * k), hh = Math.round(r.height * k);
      if (r.bottom < 0 || r.top > innerHeight || !w) continue;
      if (c.pic.width !== w || c.pic.height !== hh) { c.pic.width = w; c.pic.height = hh; }
      c.look = view.portrait(c.ctx, c.lamp, now / 1000, dt, chosen?.node === name ? chosen.key : null);
    }
  }
  function list(why) {
    leave();
    show('list');
    const [head, how] = HELP[why] || [];
    notice.hidden = !head;
    if (head) notice.replaceChildren(h('h2', null, head), how());
    start.textContent = why && why !== 'none' ? 'Try again' : sample ? 'Look at the shelf' : 'Look through Goggles';
    start.hidden = why === 'untrusted' || why === 'gpu';
    fill();
    if (!raf) raf = requestAnimationFrame(draw);
  }

  /** The machine a code asked for comes first, right under the finger's page. */
  function go() {
    if (!first || !machines || cover.hidden) return;
    cover.classList.add('one');
    if (!cards.has(first)) { notice.hidden = false; notice.replaceChildren(h('h2', null, `There is no ${first} in this cluster`), h('p', null, 'The code may be from before a machine was renamed or taken out. Print new ones.')); }
  }

  return {
    set view(v) { view = v; },
    waiting() { if (mode !== 'on') show('welcome'); },
    on() { show('on'); seen = false; empty = performance.now(); tip.replaceChildren(); },
    cannot: (why) => list(why),
    /** One machine, asked for by its code. */
    node(name) { first = name; list(); go(); },
    data(m, error) {
      const once = !machines && m, text = error && !m ? `Goggles can’t read the cluster: ${error}. Its entry in the env needs the grant “provide cluster cluster-read:http”.` : error && m.some((n) => n.late) ? `Goggles can’t read the cluster now: ${error}.` : '';
      machines = m;
      news.hidden = !text;
      if (news.textContent !== text) news.textContent = text;
      fill(); tell();
      if (once) go();
    },
    picked(n, key) { choose(n?.state ? { node: n.name, key } : null); },
    /** Every drawn picture: which lamps are up. */
    seen(up) {
      if (mode !== 'on') return;
      const now = performance.now();
      if (up.length) empty = now;
      if (up.length && !seen) { seen = true; if (!told) { told = true; say('Tap a blob to see which pod it is'); setTimeout(() => say(), 5000); } }
      if (!up.length && now - empty > 4000 && !tip.childElementCount) say('Point it at the code on a machine', h('a', { href: '/tags' }, 'Print the codes'));
      else if (up.length && tip.childElementCount) say();
    },
    trouble(e) { console.error(e); },
  };
  function say(...what) { tip.replaceChildren(...what); }
}
