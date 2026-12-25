// main.js: which page this is, and what holds it together.
import { openCamera } from './camera.js';
import { openSource } from './data/source.js';
import { createRoom } from './gfx/room.js';
import { createView } from './view.js';
import { createUi } from './ui/ui.js';
import { printPage } from './ui/tags.js';

const query = new URLSearchParams(location.search), sample = query.get('source') === 'sample', host = sample ? 'sample.goggles' : location.host;
const $ = (id) => document.getElementById(id);

if (/^\/tags\/?$/.test(location.pathname)) printPage($('page'), { sample });
else goggles();

function goggles() {
  let machines = null, view = null, camera = null, room = null, waiting = false, dead = '';
  const ui = createUi($('page'), {
    sample,
    look: () => look(true),
    leave: () => { view?.pause(); camera?.close(); camera = null; if (view) view.source = null; },
    pick: (p) => { if (view) view.pick = p; },
  });

  openSource(sample, (list, error) => {
    if (list) { const first = !machines; machines = list; view?.setMachines(list); if (first && waiting) startSample(); }
    ui.data(machines, error);
  });

  function open() {
    if (view || dead) return view;
    try {
      view = createView($('view'), { host, onPick: ui.picked, onSeen: ui.seen, onError: (e) => ui.trouble(e), probe: window.gogglesProbe });
    } catch (e) { dead = String(e); console.error(e); }
    if (!view) dead ||= 'no WebGL 2';
    else {
      ui.view = view;
      if (machines) view.setMachines(machines);
      document.fonts?.ready.then(() => view.repaint());
      $('view').addEventListener('webglcontextlost', () => location.reload());
    }
    return view;
  }

  function startSample() {
    waiting = false;
    if (!room) { room = createRoom(view.gl, machines.map((m) => m.name)); drag($('view'), room); }
    view.source = room;
    view.start();
    ui.on();
  }

  /** `asked`: from a tap, so a browser may show its question again. */
  async function look() {
    if (!open()) return ui.cannot('gpu');
    ui.waiting();
    if (sample) { waiting = true; if (machines) startSample(); return; }
    try {
      camera = await openCamera($('cam'));
      view.source = camera;
      view.start();
      ui.on();
      wake();
    } catch (e) { ui.cannot(e.why || 'busy'); }
  }

  // the screen stays on while the camera does
  const wake = () => { if (camera && !document.hidden) navigator.wakeLock?.request('screen').catch(() => {}); };
  document.addEventListener('visibilitychange', wake);
  $('view').addEventListener('click', (e) => { if (!$('view').dataset.dragged) view?.tap(e.clientX, e.clientY); });

  // a code read by the phone's own camera app opens its machine, and asks for nothing
  const at = () => /^#node=([a-z0-9][-a-z0-9.]*)$/.exec(location.hash)?.[1];
  window.addEventListener('hashchange', () => at() && ui.node(at()));
  if (at()) { open(); ui.node(at()); } else look();
}

/** In the sample a finger or a mouse walks round the shelf. */
function drag(el, room) {
  const down = new Map();
  let far = 0;
  el.addEventListener('pointerdown', (e) => { down.set(e.pointerId, [e.clientX, e.clientY]); el.setPointerCapture(e.pointerId); if (down.size === 1) far = 0; delete el.dataset.dragged; });
  el.addEventListener('pointermove', (e) => {
    const was = down.get(e.pointerId);
    if (!was) return;
    const now = [e.clientX, e.clientY], other = [...down].find(([id]) => id !== e.pointerId)?.[1];
    if (other) room.zoom(Math.hypot(was[0] - other[0], was[1] - other[1]) / Math.max(1, Math.hypot(now[0] - other[0], now[1] - other[1])));
    else room.turn(now[0] - was[0], now[1] - was[1]);
    far += Math.hypot(now[0] - was[0], now[1] - was[1]);
    if (far > 8) el.dataset.dragged = '1';
    down.set(e.pointerId, now);
  });
  for (const type of ['pointerup', 'pointercancel']) el.addEventListener(type, (e) => down.delete(e.pointerId));
  el.addEventListener('wheel', (e) => { e.preventDefault(); room.zoom(Math.exp(e.deltaY * 0.0012)); }, { passive: false });
}
