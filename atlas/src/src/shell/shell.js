// shell/shell.js: the interface around the world: what needs attention, the elevations, the floating panels and
// inspector, the timeline, the top bar, search and commands, keys, back and forward, help and the data dialog.
//
// It holds every fact and every behavior, and no markup: it hands plain data to the theme in use (themes/index.js) and
// puts the HTML it gets back where the theme's frame has a place for it. Clicks are caught at the interface's root by
// their data- attribute, so a control works wherever a theme puts it, and a theme can be swapped while everything runs.
//
// createShell(root, options) builds all of it inside one root element, starts the data source, and returns
// the pieces the public API (src/index.js) is made of. Nothing here touches the page outside the root except
// what the options allow: keys on window ('global' or 'focus'), the URL hash (hash: true) and window.__atlas
// (debug: true). destroy() removes every listener, timer, the renderer and the markup.
import { createStore } from '../core/store.js';
import { rampCSS, rampGradient, clamp, rate, rateText, STATUS_TEXT, clip, sinceRead } from '../core/util.js';
import { morph, drawSparks, copyBeside } from './dom.js';
import { THEMES, themeOf } from '../themes/index.js';
import { sampleSource, itemsOf, DUMP_COMMAND } from '../data/source.js';
import { LAB_MODELS, modelSpec } from '../data/lab.js';
import { createStage } from '../gfx/stage.js';
import { createAtlas, ALTS, ALL_METRICS, metricsFor, NET_LENSES, podUse } from '../world/atlas.js';
import { layerOf, LAYER_C } from '../world/layout.js';
import { workloadOf } from '../data/incidents.js';
import { offline } from '../data/offline.js';
import { EK } from '../world/net.js';
import { KEY_HTML } from '../world/key.js';
import { createTimeline } from './timeline.js';

/** The world's own place in the page, the same in every theme; the theme's frame fills .ui over it. */
const SCENE = `<div class="stage" id="stage">
  <div class="labels" id="labels"></div>
  <div class="tip" id="tip" hidden></div>
  <div class="load" id="load"><span>loading…</span></div>
</div>
<div class="ui"></div>`;

/** A source that loads nothing: the host feeds data through the API. */
export const NO_SOURCE = { kind: 'none', async start() {}, stop() {} };

/**
 * opts (resolved by src/index.js): source, keys ('global' | 'focus' | 'none'), hash, view ({ elevation, lens,
 * mode }), prefs ({ get, set }), pixelRatio, dataDialog, chrome ('full' | 'bare'), debug, onError.
 */
export function createShell(root, opts) {
let dead = false;
const ac = new AbortController();
const on = (target, type, fn, o = {}) => target.addEventListener(type, fn, { ...o, signal: ac.signal });
// timers die with the shell
const timers = new Set();
const setTimeout = (fn, ms) => { const id = window.setTimeout(() => { timers.delete(id); if (!dead) fn(); }, ms); timers.add(id); return id; };
const clearTimeout = (id) => { window.clearTimeout(id); timers.delete(id); };
root.classList.add('atlas');
if (opts.chrome === 'bare') root.classList.add('bare');
root.innerHTML = SCENE;
const $ = (sel) => root.querySelector(sel);

/* ---------------- the theme ---------------- */
const ui = $('.ui');
let theme = null;
/** Put a theme's frame in place. State classes (noleft, noright, notimeline, w-lg, w-md, w-sm) stay on ui across themes. */
function setFrame(id) {
  if (theme) ui.classList.remove('atlas-' + theme.id);
  theme = themeOf(id);
  ui.classList.add('atlas-' + theme.id);
  ui.innerHTML = theme.frame;
  ui.querySelector('[data-fold=timeline]').ariaExpanded = !ui.classList.contains('notimeline');
  theme.backdrop.sky.forEach((c, i) => root.style.setProperty('--sky' + i, c));      // until the world's first frame
}
/** Blocks (themes/contract.js) → HTML, each through the theme's part for its type. */
const html = (blocks) => blocks.map((b) => theme.parts[b.type](b, html)).join('');
setFrame(opts.prefs.get('theme'));

// keys act when allowed: everywhere ('global'), or while the pointer is over Atlas or focus is inside it ('focus')
let pointerIn = false;
on(root, 'pointerenter', () => (pointerIn = true)); on(root, 'pointerleave', () => (pointerIn = false));
const keysOn = () => opts.keys === 'global' || (opts.keys === 'focus' && (pointerIn || root.contains(document.activeElement)));

const store = createStore();
const stageEl = $('#stage'), labelsEl = $('#labels'), tip = $('#tip');
const ALT_IDS = ALTS.map((a) => a.id);

/* ---------------- the stage and the world ---------------- */
let stage, W;
try {
  stage = createStage(stageEl, { onFrame: (dt, T) => W?.update(dt, T), onPick, onHover, onDouble, pixelRatio: opts.pixelRatio });
} catch (e) {   // no WebGL (disabled, blocked, or a remote desktop without a GPU): say so instead of a blank page
  stageEl.dataset.loading = 'loading'; stageEl.classList.add('nogl');
  $('#load span').textContent = 'Atlas draws its world with WebGL, which this browser has turned off or cannot start. Turn on hardware acceleration, or open this on another device.';
  throw e;
}
stageEl.dataset.loading = 'loading';
// the panels floating over the world, in canvas pixels: labels keep off them
const panelRects = () => { const c = stage.canvas.getBoundingClientRect(); return [...ui.querySelectorAll('[data-panel]')].filter((el) => el.getClientRects().length).map((el) => { const r = el.getBoundingClientRect(); return { x: r.left - c.left, y: r.top - c.top, w: r.width, h: r.height }; }); };
W = createAtlas({ stage, store, labelsEl, blockers: panelRects, prefs: opts.prefs });
W.setBackdrop(theme.backdrop);
if (opts.debug) window.__atlas = { store, stage, W };      // for tests and the console
requestAnimationFrame(() => !dead && layoutInsets());

function onPick(e) { store.select(W.pick(e), { from: 'scene' }); }
/** Double-click: fly to what is under the cursor, or zoom in on that spot. */
function onDouble(e) {
  const id = W.pick(e);
  if (id) { store.select(id, { from: 'scene' }); W.flyTo(id); commit(true); }
  else { stage.orbit.zoomAt(e, stage.canvas.getBoundingClientRect()); camTouch(); }
}
function onHover(e) {
  if (!e) { store.setHover(null); W.setHover(null); tip.hidden = true; return; }
  const id = W.pick(e);
  store.setHover(id); W.setHover(id);
  stage.canvas.style.cursor = id ? 'pointer' : 'grab';
  const t = id ? W.tip(id) : '';
  tip.hidden = !t;
  if (t) { const rr = root.getBoundingClientRect(); tip.textContent = t; tip.style.left = Math.min(e.clientX - rr.left + 14, rr.width - tip.offsetWidth - 8) + 'px'; tip.style.top = e.clientY - rr.top + 16 + 'px'; }
}
labelsEl.addEventListener('click', (e) => {
  const id = e.target.closest('.lb[data-id]')?.dataset.id;
  if (!id || /^(band:|pending)/.test(id)) return;
  if (id.startsWith('inc:')) { const x = store.incidents.find((q) => 'inc:' + q.key === id); if (x) go(x.id); return; }
  store.select(id.startsWith('top:') ? W.topOf(id) : id, { from: 'label' });
});

/* ---------------- panels and the camera's free space ---------------- */
function layoutInsets(instant = false) {
  const rr = root.getBoundingClientRect(), w = rr.width, h = rr.height;
  // the interface's breakpoints follow the root's own width, not the window's; the world's labels follow them too
  for (const el of [root, ui]) { el.classList.toggle('w-lg', w <= 1380); el.classList.toggle('w-md', w <= 1100); el.classList.toggle('w-sm', w <= 760); }
  const box = (sel) => { const el = ui.querySelector(sel); if (!el?.getClientRects().length) return null; const r = el.getBoundingClientRect(); return { left: r.left - rr.left, right: r.right - rr.left, top: r.top - rr.top, bottom: r.bottom - rr.top }; };
  stage.insets(theme.insets({ box, w, h, small: w <= 760 }), { instant });
  W.labels.resetSizes();
}
const ro = new ResizeObserver(() => !dead && layoutInsets());
ro.observe(root);
function fold(which, on) {
  ui.classList.toggle('no' + which, on);
  $('#unfold').hidden = !ui.classList.contains('noleft'); $('[data-fold=timeline]').ariaExpanded = !ui.classList.contains('notimeline');
  layoutInsets();
}
/* What the right panel holds while nothing is selected: '', 'attention' (W, or the pill), or 'details', what the lens on
   show lists. sec: the section they were opened at. */
let panel = '', sec = '';
function syncRight() {
  const hide = focusMode || (!store.sel && !panel);
  if (ui.classList.contains('noright') !== hide) { ui.classList.toggle('noright', hide); layoutInsets(); }
}
/** at: the section of the details to show, or '' for their start. */
function openPanel(which, at = '') {
  store.select(null); panel = which; sec = at;
  renderRight(); syncRight(); renderLeft(); showSection(); commit();
}
function closePanel() { panel = sec = ''; syncRight(); renderLeft(); commit(); }
const isOpen = (which, at) => panel === which && !store.sel && (at == null || sec === at);
const toggleAttention = () => { if (W.built) isOpen('attention') ? closePanel() : openPanel('attention'); };
/** A lens's details, at one section; the same one again puts them away. */
const toggleDetails = (at) => (isOpen('details', at) ? closePanel() : openPanel('details', at));
/** A lens picked, by its key or in the list; the one already on show opens or closes its details. */
const pickLens = (id) => { if (W.st.alt === 2 && id === W.st.lens) isOpen('details') ? closePanel() : openPanel('details'); else W.setLens(id); };
function showSection() {
  const body = $('#rightBody'), el = sec && body.querySelector(`[data-sec="${CSS.escape(sec)}"]`);
  body.scrollTop = 0;
  if (el) body.scrollTop += el.getBoundingClientRect().top - body.getBoundingClientRect().top - (body.firstElementChild?.offsetHeight ?? 0);
}
ui.classList.add('noright');
if (root.getBoundingClientRect().width <= 760) { ui.classList.add('noleft'); $('#unfold').hidden = false; }

/* ---------------- back and forward: every step remembers what the world showed ----------------
   A step is the elevation, lens, layers and colors, the machines' metric, the selection, what the right
   panel held, and the camera (X-ray is a setting, not a step). Navigating (changing elevation or lens, selecting, flying) makes a
   new step once things settle; turning or zooming the camera by hand updates the current step's camera, so going
   back and then forward returns to exactly where you were looking. */
const H = { list: [], i: -1, t: 0, restoring: false };
const snap = () => ({ alt: W.st.alt, lens: W.st.lens, mode: W.st.mode, colorBy: W.st.colorBy, layers: { ...W.st.layers }, dnsEdges: W.st.dnsEdges,
  sel: store.sel, panel, cam: W.camState() });
const stepKey = (s) => JSON.stringify([s.alt, s.alt === 2 ? s.lens : '', s.alt === 2 ? '' : s.mode, s.colorBy, s.layers, s.dnsEdges, s.sel, s.panel]);
const camMoved = (a, b) => a.t.distanceTo(b.t) + Math.abs(a.p.distanceTo(a.t) - b.p.distanceTo(b.t)) > 0.04 * a.p.distanceTo(a.t);
/** Something navigated: record a step once the world has settled. force: a camera jump counts as a step. */
function commit(force = false) {
  clearTimeout(H.t);
  H.t = setTimeout(function run() {
    if (!W.built || H.restoring) return;
    if (W.busy || stage.orbit.busy) { H.t = setTimeout(run, 250); return; }
    const s = snap(), cur = H.list[H.i];
    if (cur && stepKey(cur) === stepKey(s) && !(force && camMoved(cur.cam, s.cam))) { cur.cam = s.cam; return; }
    H.list = H.list.slice(0, H.i + 1); H.list.push(s);
    if (H.list.length > 80) H.list.shift();
    H.i = H.list.length - 1; navUI();
  }, 600);
}
/** The camera was moved by hand: the current step remembers it. */
let camT = 0;
function camTouch() { clearTimeout(camT); camT = setTimeout(() => { if (!H.restoring && H.list[H.i] && !stage.orbit.busy) H.list[H.i].cam = W.camState(); }, 350); }
function go2(step) {
  const j = H.i + step;
  if (j < 0 || j >= H.list.length || !W.built) return;
  if (!H.restoring && H.list[H.i]) H.list[H.i].cam = W.camState();
  H.i = j; restore(H.list[j]);
}
const back = () => go2(-1), forward = () => go2(1);
function restore(e) {
  H.restoring = true; clearTimeout(H.t);
  const st = W.st;
  st.mode = e.mode; st.colorBy = e.colorBy; Object.assign(st.layers, e.layers); st.dnsEdges = e.dnsEdges; st.lens = e.lens;
  panel = e.panel; sec = '';
  if (e.alt !== st.alt) W.setAlt(e.alt, { cam: e.cam });
  else { W.applyLens(); stage.orbit.flyTo(e.cam.p, e.cam.t, 1000); }
  store.select(e.sel, { from: 'history' });
  W.setMode(e.mode);
  renderLeft(); renderRight(); syncRight(); tl.draw(); setHash(); navUI();
  const t0 = performance.now();
  (function idle() { if (performance.now() - t0 < 900 || W.busy || stage.orbit.busy) setTimeout(idle, 200); else H.restoring = false; })();
}
function resetHistory() { H.list = []; H.i = -1; navUI(); commit(); }
// the mouse's own back and forward buttons
on(window, 'mouseup', (e) => { if ((e.button === 3 || e.button === 4) && keysOn()) { e.preventDefault(); e.button === 3 ? back() : forward(); } });

/** The breadcrumb: the elevation (and lens), what the selection sits in, the selection. */
function crumbs() {
  if (!W.built) return [];
  const a = W.st.alt, A = W.A, lens = W.net.lensesNow().find((l) => l.id === W.st.lens);
  const out = a === 2 && lens ? [{ t: lens.t, top: 1 }] : [];
  const id = store.sel; if (!id) return out;
  const r = A.R[id], dv = W.hw.byId(id);
  let parent = null;
  if (r?.kind === 'Pod') parent = a === 2 ? 'ns:' + r.ns : r.node?.id ?? null;
  else if (r?.ns && r.kind !== 'Namespace' && a === 2) parent = 'ns:' + r.ns;
  if (parent && A.R[parent]) out.push({ t: A.R[parent].short || A.R[parent].name, id: parent });
  const arc = /^(seg:|phys\|)/.test(id) && W.arcOf(id), nm = (x) => W.hw.byId(x)?.name ?? (x === 'lab:router' ? 'Router · LAN' : W.net.describe0(x).t);
  const d = arc ? { t: nm(arc.ids[0]) + ' to ' + nm(arc.ids[1]), k: 'Path' } : dv && !dv.nodeRec ? { t: dv.name, k: 'Switch' } : id === 'lab:router' ? { t: 'Router · LAN', k: 'Lab' } : W.net.describe0(id);
  out.push({ t: (d.t || id).replace(/^[^/]+\//, r?.kind === 'Pod' || r?.ns ? '' : '$&'), k: (d.k || '').replace(/ ·.*/, ''), cur: 1 });
  return out;
}
let trail = [];
function navUI() {
  if (!W.built) return;
  $('#navBack').disabled = H.i <= 0; $('#navFwd').disabled = H.i >= H.list.length - 1;
  trail = crumbs();
  $('#crumbs').innerHTML = theme.parts.crumbs({ items: trail.map((c, i) => ({ i, t: c.t, k: c.k, cur: !!c.cur, title: c.cur ? c.t : c.top ? 'Clear the selection and reset the view' : 'Select ' + c.t })) });
  const cam = (k) => ui.querySelector(`[data-cam=${k}]`), lit = (k, v) => cam(k).setAttribute('aria-pressed', String(v));
  cam('focus').disabled = !store.sel || !W.placed?.(store.sel);
  lit('labels', W.st.labels); lit('xray', W.st.xray); lit('fx', stage.Q.fx);
}
function toggleXray() { W.setXray(!W.st.xray); renderRight(); navUI(); }
function camera(k) {
  if (k === 'in' || k === 'out') { stage.orbit.zoomBy(k === 'in' ? 0.7 : 1 / 0.7); camTouch(); }
  else if (k === 'home') { W.reset(); commit(true); }
  else if (k === 'focus') { W.flyTo(store.sel); commit(true); }
  else if (k === 'labels') { W.st.labels = !W.st.labels; renderLeft(); navUI(); }
  else if (k === 'xray') toggleXray();
  else if (k === 'fx') { stage.setFx(!stage.Q.fx); navUI(); }
}
stage.canvas.addEventListener('pointerup', camTouch);
stageEl.addEventListener('wheel', camTouch, { passive: true });

/* ---------------- the elevations ---------------- */
function renderAlti() {
  const a = W.st.alt;
  $('#alti').innerHTML = theme.parts.elevations({ items: [0, 1, 2].map((i) => {
    const off = i === 0 && !W.hasLab;
    return { i, t: ALTS[i].t, title: off ? 'No lab layout for this cluster' : `${ALTS[i].d} (${i === 2 ? '↑' : i === 0 ? '↓' : '↑ ↓'})`, on: a === i, off };
  }) });
}
function elevate(i) {
  if (i === W.st.alt) { store.select(null, { from: 'crumb' }); W.reset(); commit(true); } else W.setAlt(i);
}

/* ---------------- left panel: what this elevation is about, and its controls ---------------- */
const modelLabel = (dv) => modelSpec(dv.model)?.label || dv.d?.manifest?.name || dv.model;
function nodeTags(nr) {
  const tags = [];
  if (nr?.cp) tags.push({ k: 'cp', t: 'CP', title: 'Control plane' });
  if (nr?.jroles?.includes('edge')) tags.push({ k: 'edge', t: 'Edge', title: 'Labeled node-role.jarvis.io/edge' });
  if (nr?.gpus?.length) {
    const used = nr.gpus.filter((g) => g.claimedBy).length;
    tags.push({ k: 'gpu', busy: used > 0, t: `GPU${used ? ` ${used}/${nr.gpus.length}` : ''}`, title: nr.gpus.map((g) => g.product).join(', ') });
  }
  return tags;
}
/** The cluster's machines, in shelf order: what the list of machines and the timeline show. The switches are in the world
    and in search. */
const nodes = () => W.hw.devices.filter((d) => d.kind === 'node');
const machines = () => ({ type: 'devices', items: nodes().map((dv) => {
  const m = W.hw.metric(dv, W.st.mode);
  return { id: dv.id, t: dv.nodeRec?.short || dv.name, title: dv.ip, on: store.sel === dv.id, tags: nodeTags(dv.nodeRec), s: store.status(dv.id).s, v: store.metrics ? m.txt : '–', x: clamp(m.x, 0, 1), color: rampCSS(m.x) };
}) });
const heading = (t, sub) => ({ type: 'heading', t, sub }), note = (t) => ({ type: 'note', t });
const layerColor = (ns) => '#' + LAYER_C[layerOf(W.A.nsMap[ns])].toString(16).padStart(6, '0');
let lastMetricSig = '';
function activeMetrics() { return metricsFor(store.metrics); }
function syncMetricMode() {
  const list = activeMetrics();
  lastMetricSig = list.map((x) => x.id).join(',');
  if (!list.some((x) => x.id === W.st.mode)) {
    const swap = W.st.mode === 'temp' ? 'mem' : W.st.mode === 'power' ? 'disk' : W.st.mode === 'mem' ? 'temp' : W.st.mode === 'disk' ? 'power' : 'cpu';
    W.setMode(list.some((x) => x.id === swap) ? swap : 'cpu');
  }
  return list;
}
function metricSection() {
  const list = syncMetricMode();
  const m = list.find((x) => x.id === W.st.mode) || list[0];
  return { key: 'metric', blocks: [heading('Color by'),
    { type: 'choice', pick: 'mode', label: 'Metric', items: list.map((x, i) => ({ v: x.id, t: x.b || x.t, title: `${x.t} (${i + 1})`, on: W.st.mode === x.id })) },
    { type: 'ramp', css: rampGradient(), from: m.axis[0], to: m.axis[1] }] };
}
/** The six pods using the most of the metric on show. */
function topUses() {
  const u = podUse(W.st.mode), U = W.use, top = U.list.slice(0, 6).filter((x) => x.v > 0);
  return { type: 'uses', items: top.map((x) => ({ id: x.p.id, t: `${workloadOf(x.p)} · ${x.p.node?.short ?? 'no node'}`, title: `${x.p.ns}/${x.p.name}`, v: u.fmt(x.v), x: x.v / U.max, color: W.A.st[x.p.id] === 'bad' ? theme.colors.bad : layerColor(x.p.ns) })),
    empty: store.playT != null ? 'Pod readings are live only: they have no history to replay.' : store.metrics?.pods ? 'No readings yet.' : 'No pod telemetry for this cluster.' };
}
/** Sections that show only where a frame has a place for them: this elevation's name and what it is, the metrics again,
    for beside the timeline, and the machines on Network too. */
const extras = () => [
  { key: 'where', blocks: [heading(ALTS[W.st.alt].t)] },
  { key: 'about', blocks: [{ type: 'lead', t: ALTS[W.st.alt].d }] },
  { key: 'replay', blocks: [metricSection().blocks[1]] },
  ...(W.st.alt === 2 ? [{ key: 'machines', blocks: [heading('Machines'), machines()] }] : [])];
/** What the controls hold on this elevation: sections of blocks, in the order they read. */
function controls() {
  const a = W.st.alt, A = W.A, hw = W.hw;
  if (a === 0) {
    const synth = !!W.lab?.synthetic;
    return [metricSection(),
      { key: 'machines', blocks: [heading(synth ? 'Logical shelf (inferred)' : 'On the shelf'), machines()] },
      { key: 'view', blocks: [{ type: 'switches', items: [{ id: 'tFlows', t: 'Flows', sub: 'Traffic on the Ethernet, power on the cords', on: W.st.flows }, { id: 'tLabels', t: 'Labels', sub: 'Names and readings over each box', on: W.st.labels }] },
        note(synth ? 'Inferred from the cluster\'s nodes and GPUs. Kubernetes cannot see the real cabling.' : 'Boxes and cabling come from the lab layout file. Kubernetes cannot see them.')] }];
  }
  if (a === 1) {
    const kinds = [...new Map(A.pods.filter((p) => !p.svclb).map((p) => [layerOf(A.nsMap[p.ns]), layerColor(p.ns)]))].sort((p, q) => p[0] - q[0]);
    return [metricSection(),
      { key: 'uses', blocks: [heading('Pods using the most', podUse(W.st.mode).t), topUses(), { type: 'legend', of: 'layers', items: kinds.map(([k, c]) => [c, ['System', 'Platform', 'Apps', A.detect.jarvis ? 'Other' : 'Workloads'][k]]) }] },
      { key: 'machines', blocks: [heading('Machines'), machines()] },
      ...(W.pending.length ? [{ key: 'pending', blocks: [heading('Not scheduled'), { type: 'rows', items: W.pending.map((p) => ({ id: p.id, t: p.name, sub: p.ns + (p.phase ? ' · ' + p.phase : ''), sev: 'warn' })) }] }] : []),
      { key: 'view', blocks: [{ type: 'switches', items: [{ id: 'tLabels', t: 'Labels', sub: 'Names and readings', on: W.st.labels }] }] }];
  }
  const tally = (n, bad) => ({ n, s: !n ? 'ok' : bad ? 'bad' : 'warn' });
  const badge = (l) => (l.id === 'health' ? tally(store.incidents.length, store.incidents.some((i) => i.sev === 'bad'))
    : l.id === 'jarvis' ? tally(A.japps.reduce((t, x) => t + x.find.filter((f) => f.sev !== 'info').length, 0), A.japps.some((x) => x.sev === 'bad')) : null);
  const kind = (l) => (!l ? '' : l.id === 'combined' ? 'c' : l.report ? 'r' : 'v');
  return [
    { key: 'lenses', blocks: [heading('Lenses'), { type: 'lenses', items: W.net.lensesNow().map((l, i, ls) => ({ id: l.id, t: l.t, d: l.d, n: i + 1, on: W.st.lens === l.id, gap: i > 0 && kind(l) !== kind(ls[i - 1]), badge: badge(l) })) }] },
    { key: 'lens', blocks: lensBlocks() }];
}
/** The lens on show: what it is, what its details hold, and its own controls. */
function lensBlocks() {
  const { head, more, sections } = W.net.lensPanel(W.st.lens);
  return [...head, ...(sections.length ? [{ type: 'contents', items: sections.map(({ id, t, n }) => ({ id, t, n, on: panel === 'details' && sec === id })) }] : []), ...more];
}
const folds = new Map();      // which [data-keep] details are open, by key: a rebuilt panel keeps them as they were left
on(ui, 'toggle', (e) => { if (e.target.dataset?.keep) folds.set(e.target.dataset.keep, e.target.open); }, { capture: true });
/** Fill the frame's places for the extras. Returns the places left, by key. */
function placeExtras(put) {
  const slots = new Map([...ui.querySelectorAll('[data-slot]')].map((el) => [el.dataset.slot, el]));
  if (slots.size) for (const s of extras()) { const el = slots.get(s.key); if (el) { put(el, theme.parts.section(s, html)); slots.delete(s.key); } }
  return slots;
}
/** Each section goes to the frame's own place for it, [data-slot=<key>], and the rest to the controls' body. */
function placeControls(put) {
  const slots = placeExtras(put), rest = [];
  for (const s of controls()) {
    const h = theme.parts.section(s, html), el = slots.get(s.key);
    if (el) { put(el, h); slots.delete(s.key); } else rest.push(h);
  }
  slots.forEach((el) => put(el, ''));
  put($('#leftBody'), rest.join(''));
}
function renderLeft() {
  if (!W.built) return;
  const f = document.activeElement, key = f?.closest?.('#leftBody,[data-slot]') && ui.contains(f) ? (f.id ? '#' + f.id : ['lens', 'details', 'mode', 'preset', 'group', 'color', 'go'].map((k) => f.dataset[k] != null && `[data-${k}="${CSS.escape(f.dataset[k])}"]`).find(Boolean)) : null;
  placeControls((el, h) => { el.innerHTML = h; el.querySelectorAll('details[data-keep]').forEach((d) => { if (folds.has(d.dataset.keep)) d.open = folds.get(d.dataset.keep); }); });
  if (key) ui.querySelector(key)?.focus({ preventScroll: true });      // the same control again, so nothing moves
}
/** The controls again after a reading or a selection, changed in place. On Network only the extras hold readings. */
const refreshLeft = () => { if (W.built) (W.st.alt < 2 ? placeControls : placeExtras)(morph); };
/** A row or chip was clicked: a lens (lens:<id>, or lens:<id>/<section> for its details there), a detection, or something to select and fly to. */
function go(id) {
  if (id.startsWith('lens:')) { const [l, at = ''] = id.slice(5).split('/'); W.setLens(l); if (panel === 'details') openPanel('details', at); return; }
  store.select(id, { from: 'list' });
  if (W.placed(id)) { W.flyTo(id); commit(true); }            // a detection is a card, not a place: the camera stays
}

/* ---------------- right panel: the selection, what needs attention, or a lens's details ---------------- */
/** What can cross the router for the cluster is at most what its machines' own ports carry: nothing reads the router. */
function crossing() {
  const xs = nodes().map((d) => store.at(d.key)).filter(Boolean), sum = (k) => rateText(xs.reduce((a, x) => a + (x[k] || 0), 0));
  return xs.length ? [['Cluster traffic', `At most ${sum('rx')} in and ${sum('tx')} out\nEvery machine's port added up. What the machines send each other is in it too, and nothing here can tell it apart.`]] : [];
}
function card(id) {
  const A = W.A, hw = W.hw, dv = hw.byId(id), r = A.R[id], synth = !!W.lab?.synthetic;
  if (id.startsWith('phys|')) {
    const a = W.physOf(id), l = a?.link, x = l && store.at(l.a[0]);
    return { kind: 'Cable · Ethernet' + (synth ? ' (inferred)' : ''), title: a ? W.linkName(a) : id,
      made: synth ? 'A stand-in: Kubernetes cannot see cables, so every machine is drawn on one switch.' : 'From the lab layout: which port is cabled to which. Kubernetes cannot see cables.',
      rows: !l ? [] : [...(synth ? [] : [['From', `${l.a[0]} ${l.a[1]}`], ['To', `${l.b[0]} ${l.b[1]}`], ['Link', l.speed || 'not named']]),
        ...(x?.kind === 'node' ? [['Traffic', `${rateText(x.rx)} in and ${rateText(x.tx)} out, at the machine's port`]] : store.metrics ? [['Traffic', 'Not measured: no machine is on this cable.']] : [])],
      actions: [{ act: 'fly', t: 'Fly to it' }] };
  }
  if (id === 'lab:router') {
    const l = W.lab.links.find((x) => x.kind === 'wan');
    return { kind: synth ? 'Inferred from cluster' : 'From the lab layout', title: 'Router · LAN',
      made: synth
        ? 'Where the cluster meets the rest of the network. A stand-in: Kubernetes cannot see the router or the cables.'
        : 'Where the lab meets the rest of the network. Traffic from outside comes in here and down the switches to the node that publishes the port. Kubernetes cannot see it; the layout names it.',
      rows: [...crossing(), ...(l && !synth ? [['Cabled to', `${W.hw.devices.find((d) => d.key === l.a[0])?.name || l.a[0]} ${l.a[1]}`], ['Link', l.speed || 'not named'], ['Peer', l.peer || 'not named']] : [])], actions: [{ act: 'fly', t: 'Fly to it' }] };
  }
  if (id.startsWith('seg:')) {
    const a = W.arcOf(id), rail = a?.ids[0] === 'bus:np', deck = a?.ids[1].startsWith('ns:') && !a.ids[0].startsWith('pod:'), fs = a ? a.edges.map((k) => W.FL.find((f) => f.key === k)).filter(Boolean) : [];
    const nm = (x) => W.hw.byId(x)?.name ?? (x === 'lab:router' ? 'Router · LAN' : W.net.describe0(x).t);
    return { kind: 'Cable · ' + (a ? EK[a.k].t : ''), title: a ? nm(a.ids[0]) + ' to ' + nm(a.ids[1]) : id,
      made: rail ? 'Every node opens these ports, so they are drawn once. Select a Service or a node to see its own paths.' : deck ? 'Several paths between the same two places, drawn as one. Select either end to see each of them.' : 'One stretch of cable that several paths share. Selecting it lights every path that runs through it.',
      rows: [['Carries', [...new Set(fs.map((f) => (rail ? f.meta.t.replace(/^NodePort on \S+ to /, '') + ' on ' + f.meta.ports : f.meta.t)))].join('\n')], ['Read from', (a?.k === 'in' ? 'The lab layout for the cabling; ' : '') + (fs[0] ? W.net.RF[fs[0].k] : '')]], actions: [{ act: 'fly', t: 'Fly to it' }] };
  }
  const d = dv && !dv.nodeRec
    ? { k: 'Switch', t: dv.name,
        made: synth
          ? 'A stand-in for whatever joins the machines: Kubernetes cannot see switches. The readings are the machines\' own.'
          : 'A physical device from the lab layout. Kubernetes cannot see it. The traffic is what the machines on it send and receive.',
        rows: [] }
    : W.net.describe(id);
  const c = { kind: d.k, title: d.t, made: d.made, rows: (d.rows || []).slice(), cmd: d.cmd, actions: [], sections: [] };
  if (dv || r?.kind === 'Node') {
    const s = store.status(id); c.status = { s: s.s, t: r?.kind === 'Node' && s.s === 'ok' ? 'Ready' : STATUS_TEXT[s.s] };
    const why = s.why.filter((w) => !/Ready|NetworkUnavailable/.test(w.t));
    if (why.length) c.sections.push({ h: 'Alerts', blocks: [{ type: 'alerts', items: why }] });
  } else if (A.st[id]) c.status = { s: A.st[id], t: STATUS_TEXT[A.st[id]] };
  const a = W.st.alt, inc = incidentFor(id);
  if (inc && inc.sev !== 'info') c.incident = inc;
  const also = inc ? store.incidents.filter((x) => x !== inc && x.id === id && x.where !== 'Machine') : [];      // a machine's alerts have their own list
  if (also.length) c.sections.unshift({ h: 'Also here', blocks: [{ type: 'rows', items: also.map((x) => ({ id, t: x.title, sub: x.why, sev: x.sev })) }] });
  const off = ifOffline(id);
  if (off) c.offline = { t: 'If this goes offline', line: off.line, open: whatIf && off.groups.length > 0, groups: off.groups, note: offlineNote() };
  if (dv) {
    c.rows.unshift(['Hardware', modelLabel(dv) + ' · ' + dv.key + (dv.layout.extras ? ', ' + dv.layout.extras.map((e) => e.name).join(', ') : '') + (synth ? ' (inferred)' : '')]);
    c.tiles = tiles(dv);
    if (dv.kind === 'node' && r) {
      const pods = r.pods.filter((p) => !p.svclb), lb = r.pods.length - pods.length;
      if (pods.length) {
        const u = podUse(W.st.mode), S = store.metrics?.pods, use = (p) => (S?.[`${p.ns}/${p.name}`] ? u.of(S[`${p.ns}/${p.name}`]) : 0), max = Math.max(1e-6, ...pods.map(use));
        c.sections.push({ h: `Pods (${pods.length}${lb ? ` and ${lb} svclb` : ''})`, sub: S ? `by ${u.t}` : '', live: true, blocks: [{ type: 'uses', items: pods.slice().sort((p, q) => use(q) - use(p)).map((p) => ({ id: p.id, t: workloadOf(p), title: p.ns + '/' + p.name, v: S ? u.fmt(use(p)) : '', x: use(p) / max, color: layerColor(p.ns), sev: A.st[p.id] !== 'ok' ? A.st[p.id] : '' })) }] });
      }
    }
    const x = store.at(dv.key);
    if (x?.ports) c.sections.push({ h: 'Ports', blocks: [{ type: 'ports', items: Object.entries(x.ports).map(([port, v]) => {
      const u = clamp((v.gbps ?? 0) / 5, 0, 1);      // the scale the machines are colored by
      return { port, to: hw.devices.find((q) => q.key === v.peer)?.name || v.peer || '', link: v.link, load: v.gbps == null ? 'not read' : rateText(v.gbps), x: u, color: rampCSS(u) };
    }) }] });
    if (a !== 0 && W.hasLab) c.actions.push({ act: 'alt0', t: 'See the box' });
    if (a !== 1) c.actions.push({ act: 'alt1', t: 'On the Floor' });
    if (a !== 2 && dv.kind === 'node') c.actions.push({ act: 'alt2', t: 'Up to Network' });
  }
  if (r?.kind === 'Node') {
    const roles = [...(r.cp ? ['control-plane'] : []), ...(r.jroles || []).filter((x) => x !== 'control_plane')];
    if (roles.length) c.rows.unshift(['Roles', roles.join(', ')]);
  }
  if (r?.kind === 'Node' && r.gpus?.length) {
    c.sections.push({ h: `GPUs (${r.gpus.length})`, blocks: [{ type: 'gpus', items: r.gpus.map((g) => ({ t: g.product, sub: [g.memory, g.driver ? `driver ${g.driver}` : ''].filter(Boolean).join(' · '), by: g.claimedBy ? { id: g.claimedBy.id, t: `${g.claimedBy.ns}/${g.claimedBy.name}` } : null })) }] });
  }
  if (r?.kind === 'Pod') {
    const pm = store.metrics?.pods?.[`${r.ns}/${r.name}`];
    if (pm) {
      const kbps = (pm.rx_kbps || 0) + (pm.tx_kbps || 0);
      c.tiles = [
        { k: 'CPU', v: pm.cpu_m >= 1000 ? (pm.cpu_m / 1000).toFixed(2) : Math.round(pm.cpu_m), u: pm.cpu_m >= 1000 ? 'cores' : 'm' },
        { k: 'Memory', v: pm.mem_mi >= 1024 ? (pm.mem_mi / 1024).toFixed(2) : Math.round(pm.mem_mi), u: pm.mem_mi >= 1024 ? 'GiB' : 'MiB' },
        { k: 'Net RX', v: pm.rx_kbps >= 1000 ? (pm.rx_kbps / 1000).toFixed(2) : Math.round(pm.rx_kbps), u: pm.rx_kbps >= 1000 ? 'Mb/s' : 'kb/s' },
        { k: 'Net TX', v: pm.tx_kbps >= 1000 ? (pm.tx_kbps / 1000).toFixed(2) : Math.round(pm.tx_kbps), u: pm.tx_kbps >= 1000 ? 'Mb/s' : 'kb/s' },
      ];
      if (kbps < 0) c.tiles = null;
    }
    if (r.gpuClaim) c.rows.unshift(['GPU', `${r.gpuClaim.product}${r.gpuClaim.memory ? ' (' + r.gpuClaim.memory + ')' : ''}`]);
    c.rows = c.rows.filter(([k]) => k !== 'Node');
    if (r.node) c.rows.unshift(['Runs on', r.node.name + ' · ' + r.node.ip]);
    if (r.node) c.actions.push({ act: 'node', t: 'Its node' });
    c.actions.push(a === 2 ? { act: 'alt1', t: 'Down to its node' } : { act: 'alt2', t: 'Up to its namespace' });
  }
  const traceable = r && !!W.net?.tracePath(id);      // nothing leads to it or from it: nothing to trace
  const trActive = !!(W.trace && (W.trace.rootId === id || W.trace.ids.has(id)));
  if (traceable || trActive) {
    c.actions.unshift({ act: trActive ? 'untrace' : 'trace', t: trActive ? 'Clear trace' : 'Trace path', pressed: trActive });
  }
  if (trActive && W.trace.hops.length) {
    c.sections.unshift({ h: `Traced path · ${W.trace.title}`, blocks: [{ type: 'trace', items: W.trace.hops.map((hp) => ({ id: hp.id, t: hp.label, sub: hp.sub || '', kind: hp.kind || '', with: hp.with, on: hp.id === id })) }] });
  }
  if ((!dv || a !== 0) && W.placed(id)) c.actions.unshift({ act: 'fly', t: 'Fly to it' });
  c.actions.push({ act: 'xray', t: 'X-ray', pressed: W.st.xray });
  // the few facts people look for first; the rest one click away
  const first = FIRST[r?.kind];
  if (first && c.rows.length > first.length + 1) { c.more = c.rows.filter(([k]) => !first.includes(k)); c.rows = first.map((k) => c.rows.find((x) => x[0] === k)).filter(Boolean); }
  if (store.playT != null && dv) c.sections.unshift({ h: 'Replay', blocks: [{ type: 'replay', t: `Readings from ${fmtAgo(store.metrics.t - store.playT)} ago. Live returns to now.` }] });
  return c;
}
/* ---- "If this goes offline": the same question as an incident's "Takes down", asked while all is well. Never both. ---- */
let whatIf = false;      // opened; it stays so from one selection to the next, until it or the selection is closed
const offlineNote = () => { const { detect: { jarvis }, keeps } = W.A; return `Read from the cluster's objects: owners, endpoints, routes${keeps ? ', volumes' : ''}${jarvis ? ' and the needs apps declare' : ''}. What is set only inside an app does not show${jarvis ? '' : ', nor which app needs which'}, nor whether something would start again on another machine${keeps ? ', unless a volume ties it to its own' : ''}.`; };
/** The problem behind a selection; an app's is its pod's. */
const incidentFor = (id) => store.incidentOf(id) ?? (W.A.R[id]?.kind === 'App' ? W.A.nsMap[W.A.R[id].ns].pods.map((p) => store.incidentOf(p.id)).find(Boolean) : null) ?? null;
function ifOffline(id) {
  const o = offline(W.A, id), inc = incidentFor(id);
  if (!o || inc?.sev === 'bad' || inc?.impact.length) return null;
  const cut = (xs) => (xs.length > 9 ? [...xs.slice(0, 8), { t: `${xs.length - 8} more`, sub: xs.slice(8).map((x) => x.t).join(', ') }] : xs);
  const groups = [['Stops', o.stops], [o.needs.length === 1 ? 'Loses something it needs' : 'Lose something they need', o.needs], ['Keeps running', o.stops.length || o.needs.length || W.A.R[id].kind === 'Node' ? o.stays : []]];
  return { line: o.line, ids: o.ids, groups: groups.filter(([, xs]) => xs.length).map(([t, xs]) => ({ t, items: cut(xs) })) };
}
/** Light up what it names, or put the light out. */
function showOffline() { const o = whatIf && store.sel ? ifOffline(store.sel) : null; W.setOutage(o?.groups.length ? o.ids : null); }
function toggleOffline(on = !whatIf) { whatIf = on; if (on && W.trace) W.clearTrace(); showOffline(); renderRight(true); }
const FIRST = {
  Node: ['Roles', 'Hardware', 'InternalIP', 'Version'],
  Pod: ['Runs on', 'GPU', 'Pod IP', 'Ports', 'Behind', 'Images'],
  Service: ['ClusterIP', 'Ports', 'Endpoints', 'status.loadBalancer'],
  Namespace: ['Holds', 'Ingress', 'Egress', 'Reached from', 'Reaches', 'Leaves the cluster'],
};
const fmtAgo = (s) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
function tiles(dv) {
  const m = store.metrics?.dev[dv.key], x = store.at(dv.key); if (!m || !x) return null;
  if (dv.kind === 'node') {
    const t2 = x.temp != null
      ? { k: 'Temp', v: x.temp.toFixed(0), u: '°C', spark: m.h.temp, max: 100, metric: 'temp' }
      : { k: 'Memory', v: x.mem != null ? Math.round(x.mem) : '–', u: x.mem != null ? '%' : '', spark: m.h.mem, max: 100, metric: 'mem' };
    const [net, netU] = rate((x.rx || 0) + (x.tx || 0));
    const t4 = x.w != null
      ? { k: 'Power', v: x.w.toFixed(1), u: 'W', spark: m.h.w, metric: 'power' }
      : { k: 'Disk', v: x.disk != null ? Math.round(x.disk) : '–', u: x.disk != null ? '%' : '', spark: m.h.disk, max: 100, metric: 'disk' };
    return [
      { k: 'CPU', v: x.cpu != null ? Math.round(x.cpu) : '–', u: x.cpu != null ? '%' : '', spark: m.h.cpu, max: 100, metric: 'cpu' },
      t2,
      { k: 'Network', v: net, u: netU, spark: m.h.net, max: 2.5, metric: 'net' },
      t4,
    ];
  }
  const [v, u] = x.gbps == null ? ['Not read', ''] : rate(x.gbps);
  return [
    { k: 'Traffic', v, u, spark: x.gbps == null ? null : m.h.net, metric: 'net' },
    ...(x.w != null ? [{ k: 'Power', v: x.w.toFixed(1), u: 'W', spark: m.h.w, metric: 'power' }] : []),
  ];
}
// what is in the panel: the card of an id, or null and a list's HTML; which list, and how far down each was read
let shown = undefined, lastRight = '', lastKey = '';
const readAt = new Map();
/** soft: only readings changed, so the panel is updated in place. */
function renderRight(soft) {
  if (!W.built) return;
  const id = store.sel, body = $('#rightBody');
  if (lastRight) readAt.set(lastKey, body.scrollTop);
  if (id) {
    const c = { ...card(id), back: H.i > 0 }, h = theme.parts.card(c, html);
    if (soft && shown === id) morph(body, h); else body.innerHTML = h;
    lastRight = '';
    if (c.tiles) drawSparks(body, c.tiles, theme.colors.spark);
    shown = id;
    return;
  }
  const from = shown; shown = null;
  const lens = panel === 'details' && W.st.alt === 2 && W.net.lensPanel(W.st.lens).sections;
  if (panel === 'details' && !lens?.length) { panel = sec = ''; syncRight(); }      // no lens on show, or nothing to list
  if (!panel) { lastRight = ''; return; }
  const replay = store.playT != null ? `Replaying ${fmtAgo(store.metrics.t - store.playT)} ago. The machines, their lights and readings show that moment; the cluster objects are as last read.` : '';
  const h = lens?.length ? theme.parts.details({ t: W.net.lensesNow().find((l) => l.id === W.st.lens).t, replay, sections: lens }, html)
    : theme.parts.findings({ replay, incidents: store.incidents.map((x) => ({ ...x, why: clip(x.why) })), clear: ['Nothing is broken in what was read.', W.A?.part].filter(Boolean).join(' ') }, html);
  if (h === lastRight) return;
  const key = lens ? W.st.lens : panel;
  if (soft && lastRight) morph(body, h);
  else { body.innerHTML = h; body.scrollTop = from || key === lastKey ? readAt.get(key) ?? 0 : 0; }      // back from a card: where it was left
  lastRight = h; lastKey = key;
}
/** The add-ons that were recognized, each a card of its own. */
const foundItems = (A) => A.det.map((d) => ({ id: 'det:' + d.id, t: d.t, own: d.id === 'jarvis' }));

/* ---------------- timeline ---------------- */
function setModeUI(m) {
  if (!ALL_METRICS.some((x) => x.id === m)) return;
  W.setMode(m);
  renderLeft();
  if (store.sel) renderRight();
  tl.draw();
  setHash();
  commit();
}
function tlValue(d, i, md, text) {
  const H = d.h, f = (v, s, k) => (text ? s : v / k);
  if (md === 'temp') { const v = H.temp?.[i]; return v == null ? null : text ? Math.round(v) + ' °C' : (v - 30) / 60; }
  if (md === 'mem') { const v = H.mem?.[i]; return v == null ? null : f(v, Math.round(v) + '%', 100); }
  if (md === 'net') {
    const v = H.net?.[i];
    if (v == null) return null;
    return text ? rateText(v) : Math.sqrt(clamp(v / 2.5, 0, 1));
  }
  if (md === 'power') { const v = H.w?.[i]; return v == null ? null : f(v, v.toFixed(1) + ' W', 60); }
  if (md === 'disk') { const v = H.disk?.[i]; return v == null ? null : f(v, Math.round(v) + '%', 100); }
  const v = H.cpu?.[i]; return v == null ? null : f(v, Math.round(v) + '%', 100);
}
const mountTimeline = () => createTimeline($('#tl'), store, {
  rows: () => (W.built ? nodes() : []).map((d) => ({ id: d.id, key: d.key, name: d.nodeRec?.short || d.name })),
  value: tlValue,
  mode: () => W.st.mode,
  describe: (m) => (ALL_METRICS.find((x) => x.id === m) || ALL_METRICS[0]).t,
  onSelect: (id) => go(id),
  colors: theme.colors, look: theme.tape,
});
let tl = mountTimeline();

/* ---------------- top bar ---------------- */
function updateTop() {
  const A = store.cluster, m = store.metrics, kind = store.source.kind, own = kind !== 'sample';
  $('#srcName').textContent = kind === 'live' ? 'Live cluster' : kind === 'sample' ? 'Sample cluster' : store.source.name;
  $('#srcBtn').classList.toggle('own', own);
  $('#srcBtn').disabled = opts.dataDialog === false;
  $('#ctxName').textContent = clusterName() || distro();
  const refreshable = kind === 'live' && typeof source.refresh === 'function';
  $('#refreshBtn').hidden = !refreshable;
  const read = sinceRead(store.source), old = read.old && !store.paused;      // paused: it isn't asked for
  if (refreshable) $('#refreshAge').textContent = read.t;
  const live = $('#live'); live.hidden = !m;
  live.classList.toggle('replay', store.playT != null || old);
  live.setAttribute('aria-pressed', String(!store.paused));
  $('#liveText').textContent = store.playT != null ? 'Replay −' + fmtAgo(m.t - store.playT) : store.paused ? 'Paused' : old ? `Read ${read.t}` : 'Live';
  if (!A) return;
  const ready = A.nodes.filter((n) => n.ready).length, pods = A.pods.filter((p) => !p.svclb), pr = pods.filter((p) => p.ready || p.done).length;
  const xs = store.incidents, bad = xs.filter((x) => x.sev === 'bad').length, risk = xs.length - bad, sb = $('#statusBtn');
  sb.classList.remove('ok', 'warn', 'bad'); sb.classList.add(bad ? 'bad' : risk || old ? 'warn' : 'ok');
  morph(sb, theme.parts.status(bad ? { n: bad, t: 'broken', more: risk ? `${risk} at risk` : '', bad, risk } : { n: risk || '', t: risk ? 'at risk' : old ? read.t.replace('ago', 'old') : A.part ? 'None found' : 'All clear', more: '', bad, risk, old }));
  const kpi = (t, v, u, w, go, title, s = '') => ({ t, v: String(v), u, w, go, title, s }), k = [
    kpi('Nodes', ready, `/${A.nodes.length}`, 'ready', 'floor', 'The machines on the Floor', ready < A.nodes.length ? 'bad' : ''),
    kpi('Pods', pr, `/${pods.length}`, 'ready', 'floor', 'Where the pods run, on the Floor', pr < pods.length ? 'warn' : ''),
  ];
  if (m) {
    const [v, u] = rate((m.totals.rx || 0) + (m.totals.tx || 0));
    k.push(kpi('CPU', Math.round(m.totals.cpu || 0), '%', '', 'cpu', 'Color the machines by CPU'));
    const gpus = A.nodes.flatMap((n) => n.gpus || []);
    if (m.totals.watts != null) k.push(kpi('Power', m.totals.watts.toFixed(0), 'W', '', 'power', 'Color the machines by power'));
    else if (gpus.length) k.push(kpi('GPUs', gpus.filter((g) => g.claimedBy).length, `/${gpus.length}`, 'used', 'floor', 'GPU nodes on the Floor'));
    k.push(kpi('Traffic', v, u, '', 'net', 'What every machine\'s network port sends and receives, added up. Colors the machines by traffic'));
  }
  // changed in place, so a click is never lost to a rebuild under the pointer
  morph($('#kpis'), theme.parts.kpis({ items: k }));
}
/** A number at the top was clicked: the Floor, colored by it. */
function openKpi(g) {
  if (!W.built) return;
  if (g === 'floor') W.setAlt(1);
  else { W.setMode(g); if (W.st.alt === 2) W.setAlt(1); renderLeft(); tl.draw(); setHash(); commit(); }
}
function togglePause() { store.paused = !store.paused; updateTop(); }
async function refreshSource() {
  const b = $('#refreshBtn');
  if (typeof source.refresh !== 'function') return;
  b.disabled = true; b.classList.add('busy');
  try { await source.refresh(store); updateTop(); } catch (e) { opts.onError?.(e); }
  finally { b.disabled = false; b.classList.remove('busy'); }
}

/* ---------------- clicks: each data- attribute and what it does ---------------- */
const layersOnly = (ks) => { Object.keys(W.st.layers).forEach((k) => (W.st.layers[k] = ks.includes(k) ? 1 : 0)); W.applyLens(); };
const ACTS = {
  themes: () => showThemes($('#themeMenu').hidden),
  data: () => openSrc(), search: () => openPal(), help: () => openHelp(),
  findings: () => toggleAttention(), unpin: () => closePanel(),
  refresh: () => refreshSource(), live: () => (store.playT != null ? store.setPlay(null) : togglePause()),
  back: () => back(), forward: () => forward(),
  deselect: () => store.select(null), fly: () => { W.flyTo(store.sel); commit(true); }, xray: () => toggleXray(), node: () => go(W.A.R[store.sel].node.id),
  trace: () => { W.setTrace(store.sel); renderRight(); navUI(); }, untrace: () => { W.clearTrace(); renderRight(); navUI(); },
  offline: () => toggleOffline(),
  alt0: () => standAt(0), alt1: () => standAt(1), alt2: () => standAt(2),
  copy: copyBeside, dismiss: (b) => b.closest('dialog').close(),
  'to-live': () => backToLive(), 'to-sample': () => backToSample(), load: () => loadPasted(),
};
/** Change the elevation and follow the selection there. */
function standAt(i) { const id = store.sel; W.setAlt(i); setTimeout(() => W.flyTo(id), 50); }
const CLICKS = {
  act: (v, b) => ACTS[v]?.(b),
  go: (v, b) => { b.closest('dialog')?.close(); go(v); },
  cam: (v) => camera(v),
  alt: (v) => elevate(+v),
  crumb: (v) => { const id = trail[+v].id; if (id) go(id); else { store.select(null, { from: 'crumb' }); W.reset(); commit(true); } },
  kpi: (v) => openKpi(v),
  fold: (v) => fold(v, !ui.classList.contains('no' + v)),
  mode: (v) => setModeUI(v),
  lens: (v) => pickLens(v), details: (v) => toggleDetails(v),
  preset: (v) => layersOnly(W.net.PRESET[v].ks),
  group: (v) => { const ks = v.split(','), on = !ks.every((k) => W.st.layers[k]); ks.forEach((k) => (W.st.layers[k] = on ? 1 : 0)); W.applyLens(); },
  color: (v) => { W.st.colorBy = v; W.applyLens(); },
  result: (v) => { const c = palItems[+v]; closePal(); c.run(); },
  settheme: (v) => setTheme(v),
};
const CLICKABLE = Object.keys(CLICKS).map((k) => `[data-${k}]`).join();
on(ui, 'click', (e) => {
  if (e.target.matches('dialog')) { e.target.close(); return; }      // on its backdrop
  if (e.target.id === 'palM') { closePal(); return; }
  const b = e.target.closest(CLICKABLE); if (!b || b.disabled) return;
  const k = Object.keys(CLICKS).find((x) => b.dataset[x] != null);
  CLICKS[k](b.dataset[k], b);
});
on(ui, 'change', (e) => {
  const { id, checked } = e.target;
  if (id.startsWith('ly-')) { W.st.layers[id.slice(3)] = checked ? 1 : 0; W.applyLens(); }
  else if (id === 'dnsE') { W.st.dnsEdges = checked; W.applyLens(); }
  else if (id === 'tFlows') W.st.flows = checked;
  else if (id === 'tLabels') W.st.labels = checked;
  else if (id === 'files') loadFiles(e.target.files);
});

/* ---------------- themes ---------------- */
function showThemes(show) {
  const menu = $('#themeMenu');
  if (show) menu.innerHTML = theme.parts.themes({ items: THEMES.map((t) => ({ id: t.id, t: t.name, on: t === theme })) });
  menu.hidden = !show;
  $('#themeBtn').setAttribute('aria-expanded', String(show));
}
on(window, 'pointerdown', (e) => { if (!$('#themeMenu').hidden && !e.target.closest?.('#themeMenu,#themeBtn')) showThemes(false); });
/** Change the look and nothing else: what is in the world, the selection, the view, history and data stay as they are. */
function setTheme(id) {
  if (themeOf(id) !== theme) {
    tl.destroy();
    setFrame(id); W.setBackdrop(theme.backdrop);
    opts.prefs.set('theme', theme.id);
    tl = mountTimeline();
    shown = undefined; lastRight = '';
    $('#unfold').hidden = !ui.classList.contains('noleft');
    if (W.built) { renderAlti(); renderLeft(); renderRight(); navUI(); tl.draw(); }
    updateTop(); layoutInsets();
  } else showThemes(false);
  $('#themeBtn').focus();
}

/* ---------------- store and world events ---------------- */
const ageTimer = window.setInterval(() => { if (!dead && store.source.kind === 'live') updateTop(); }, 15000);
timers.add(ageTimer);
store.on('data', async (d = {}) => {
  if (!store.cluster) return;
  if (!d.preserve) stageEl.dataset.loading = 'loading';
  try { await W.build({ preserve: !!d.preserve }); } finally { stageEl.dataset.loading = ''; }
});
store.on('world', ({ what, preserve }) => {
  if (what === 'built') { showOffline(); syncMetricMode(); renderAlti(); if (preserve) placeControls(morph); else renderLeft(); renderRight(preserve); tl.draw(); updateTop(); layoutInsets(!preserve); if (!preserve) { W.reset(true); resetHistory(); } setHash(); }
  if (what === 'alt') { renderAlti(); renderLeft(); renderRight(); setHash(); navUI(); commit(); }
  if (what === 'lens') { if (W.st.alt === 2) renderLeft(); renderRight(); setHash(); navUI(); commit(); }
  if (what === 'trace') { if (W.trace && whatIf) { whatIf = false; showOffline(); } renderRight(); navUI(); }
});
store.on('select', ({ id, from }) => {
  tip.hidden = true;      // the view moves for the card, so what the pointer was on is no longer under it
  if (!id) whatIf = false;
  showOffline();
  W.select(id);
  navUI(); commit();
  renderRight();
  refreshLeft();
  syncRight();
});
store.on('metrics', () => {
  const sig = activeMetrics().map((x) => x.id).join(',');
  if (W.built && sig !== lastMetricSig) {
    syncMetricMode();
    if (W.st.alt < 2) renderLeft();
    setHash();
  }
  W.tick(); refreshLeft(); renderRight(true); tl.draw(); updateTop();
});
store.on('playhead', () => { W.tick(); refreshLeft(); renderRight(true); updateTop(); });

/* ---------------- the URL hash: #hardware-temp, #floor-cpu, #network-exposure ---------------- */
function setHash() {
  if (!opts.hash || !W.built) return;
  const a = ALT_IDS[W.st.alt], h = '#' + a + '-' + (W.st.alt === 2 ? W.st.lens : W.st.mode);
  if (location.hash !== h) try { history.replaceState(null, '', h); } catch { /* sandboxed */ }
}
function readHash() {
  if (!opts.hash) return null;
  const [a, r] = location.hash.slice(1).split('-'), i = ALT_IDS.indexOf(a);
  if (i < 0) return null;
  return { alt: i, lens: i === 2 && r ? r : null, mode: i < 2 && ALL_METRICS.some((m) => m.id === r) ? r : null };
}
function applyHash(h, initial) {
  if (!h) return;
  if (h.mode) W.st.mode = h.mode;
  if (h.lens && NET_LENSES.some((l) => l.id === h.lens)) W.st.lens = h.lens;
  if (initial) { W.st.want = W.st.alt = h.alt; return; }
  if (h.alt === 2 && h.lens) W.setLens(h.lens); else W.setAlt(h.alt);
  renderLeft();
}
if (opts.hash) on(window, 'hashchange', () => applyHash(readHash()));

/* ---------------- search and commands ---------------- */
let palItems = [], palIdx = 0, index = null;
store.on('data', () => (index = null));
function buildIndex() {
  const A = W.A, out = [];
  A.nodes.forEach((n) => out.push({ id: n.id, t: n.name, k: 'node', al: [n.ip, n.short] }));
  W.hw.devices.filter((d) => !d.nodeRec).forEach((d) => out.push({ id: d.id, t: d.name, k: 'switch', al: [d.key] }));
  A.nsList.filter((n) => !n.empty).forEach((n) => out.push({ id: n.id, t: n.name, k: 'namespace', al: [] }));
  A.pods.filter((p) => !p.svclb).forEach((p) => out.push({ id: p.id, t: p.name, k: 'pod · ' + p.ns, al: [p.ip] }));
  A.svcs.forEach((s) => out.push({ id: s.id, t: s.name, k: 'Service · ' + s.ns, al: [s.cip, ...(s.lb || [])] }));
  A.gws.forEach((g) => out.push({ id: g.id, t: g.name, k: 'Gateway · ' + g.ns, al: g.listeners.map((l) => l.host).filter(Boolean) }));
  [...A.routes, ...A.ings].forEach((r) => out.push({ id: r.id, t: r.name, k: (r.kind || 'Ingress') + ' · ' + r.ns, al: r.hosts || [] }));
  A.japps.forEach((x) => out.push({ id: x.id, t: x.name, k: 'Jarvis app', al: [] }));
  A.certs.forEach((c) => out.push({ id: c.id, t: c.name, k: 'Certificate · ' + c.ns, al: c.dns || [] }));
  A.vols.forEach((v) => out.push({ id: v.id, t: v.name, k: 'volume · ' + v.ns, al: [v.pv] }));
  A.wks.filter((w) => !w.pods.length).forEach((w) => out.push({ id: w.id, t: w.name, k: w.kind + ' · ' + w.ns, al: [] }));      // with pods, those are what stands for it
  return out.filter((x) => W.has(x.id) || /^(node|dev|ns|wk):/.test(x.id));
}
function entityHits(q) {
  index ??= buildIndex();
  const hs = [];
  for (const x of index) {
    const nl = x.t.toLowerCase();
    if (nl.includes(q)) hs.push({ ...x, sc: nl === q ? 0 : nl.startsWith(q) ? 1 : 2 });
    else { const a = x.al.find((v) => v && String(v).toLowerCase().includes(q)); if (a) hs.push({ ...x, k: x.k + ' · ' + a, sc: 3 }); }
  }
  return hs.sort((a, b) => a.sc - b.sc).slice(0, 12);
}
const low = (t) => (t === 'CPU' ? t : t.toLowerCase());
function commands() {
  const a = W.st.alt, out = [];
  ALTS.forEach((x, i) => { if (i !== a && (i || W.hasLab)) out.push({ t: `Go to ${x.t}`, k: i > a ? '↑' : '↓', run: () => W.setAlt(i) }); });
  W.net?.lensesNow().forEach((l, i) => out.push({ t: `Lens: ${l.t}`, k: a === 2 ? String(i + 1) : 'Network', run: () => W.setLens(l.id) }));
  activeMetrics().forEach((m, i) => out.push({ t: `Color machines by ${low(m.t)}`, k: a < 2 ? String(i + 1) : 'Floor', run: () => { W.setMode(m.id); if (a === 2) W.setAlt(1); renderLeft(); tl.draw(); setHash(); } }));
  if (store.sel) out.push({ t: 'Fly to the selection', k: 'F', run: () => W.flyTo(store.sel) }, { t: W.st.xray ? 'Turn X-ray off' : 'Turn X-ray on', k: 'X', run: toggleXray });
  if (W.trace) out.push({ t: 'Clear path trace', k: 'T', run: () => W.clearTrace() });
  else if (store.sel && W.net?.tracePath(store.sel)) out.push({ t: 'Trace full path', k: 'T', run: () => W.setTrace(store.sel) });
  if (store.metrics) out.push({ t: store.paused ? 'Resume live data' : 'Pause live data', k: 'Space', run: togglePause });
  if (store.playT != null) out.push({ t: 'Back to live', k: 'End', run: () => store.setPlay(null) });
  if (liveSource && store.source.kind !== 'live') out.push({ t: 'Switch to live cluster', k: 'Data', run: () => backToLive() });
  if (store.source.kind !== 'sample') out.push({ t: 'Switch to sample cluster', k: 'Data', run: () => backToSample() });
  if (H.i > 0) out.unshift({ t: 'Back', k: 'Alt+←', run: back });
  if (H.i < H.list.length - 1) out.unshift({ t: 'Forward', k: 'Alt+→', run: forward });
  out.push({ t: 'Reset the camera', k: 'R', run: () => { W.reset(); commit(true); } },
    { t: stage.Q.fx ? 'Effects off (glow, shadows)' : 'Effects on', k: 'E', run: () => stage.setFx(!stage.Q.fx) },
    { t: 'What needs attention', k: 'W', run: () => openPanel('attention') },
    ...(W.st.alt === 2 ? [{ t: `Details: ${W.net.lensesNow().find((l) => l.id === W.st.lens).t}`, k: String(W.net.lensesNow().findIndex((l) => l.id === W.st.lens) + 1), run: () => openPanel('details') }] : []),
    { t: 'Hide or show the panels', k: '\\', run: togglePanels },
    { t: 'Load a cluster dump…', k: 'data', run: openSrc });

  out.push({ t: 'How Atlas works, and shortcuts', k: '?', run: openHelp });
  return out;
}
function filterPal() {
  const q = $('#palIn').value.toLowerCase().trim(), words = q.split(/\s+/).filter(Boolean);
  const ents = q && W.built ? entityHits(q) : [];
  const cmds = commands().filter((c) => words.every((w) => (c.t + ' ' + c.k).toLowerCase().includes(w))).slice(0, q ? 8 : 16);
  palItems = [...ents.map((e) => ({ t: e.t, k: e.k, run: () => go(e.id), ent: 1 })), ...cmds];
  palIdx = Math.min(palIdx, Math.max(0, palItems.length - 1));
  const list = $('#palList');
  list.innerHTML = theme.parts.results({ items: palItems.map((c, i) => ({ i, t: c.t, k: c.k, ent: !!c.ent, on: i === palIdx })) });
  list.querySelector('[aria-selected=true]')?.scrollIntoView({ block: 'nearest' });
}
function openPal() { $('#palM').hidden = false; $('#palIn').value = ''; palIdx = 0; filterPal(); $('#palIn').focus(); }
function closePal() { $('#palIn').blur(); $('#palM').hidden = true; }
on(ui, 'input', (e) => { if (e.target.id === 'palIn') { palIdx = 0; filterPal(); } });
on(ui, 'keydown', (e) => {
  if (e.target.id !== 'palIn') return;
  if (e.key === 'ArrowDown') { palIdx = Math.min(palIdx + 1, palItems.length - 1); filterPal(); e.preventDefault(); }
  if (e.key === 'ArrowUp') { palIdx = Math.max(palIdx - 1, 0); filterPal(); e.preventDefault(); }
  if (e.key === 'Enter' && palItems[palIdx]) { const c = palItems[palIdx]; closePal(); c.run(); }
  if (e.key === 'Escape') closePal();
});

let focusMode = false;
/** Hide every panel but the timeline, for a clear view of the world. */
function togglePanels() { focusMode = !focusMode; fold('left', focusMode); syncRight(); }

/* ---------------- help and data ---------------- */
const KEYS = () => [
  ['Mouse', 'drag to turn · right or middle drag (or Shift + drag) to pan · wheel to zoom toward the pointer · double-click to fly to something'],
  [['Alt', '←', '→'], 'back and forward through what you looked at: elevation, lens, selection and camera (Backspace and the mouse\'s back button go back too)'],
  [['↑', '↓'], 'rise or descend an elevation (PageUp, PageDown too)'],
  [['1', '–', '9'], `Network: lenses, and the same key again for what that lens lists · Hardware and Floor: ${activeMetrics().map((m) => low(m.t)).join(', ')}`],
  [['⌘K', '/'], 'search everything and run commands'],
  [['F'], 'fly to the selection'],
  [['X'], 'X-ray on or off: while something is selected, what it does not touch turns see-through'],
  [['T'], 'trace an app, route, Service or pod end to end (ingress → backend → GPU)'],
  [['W'], 'what needs attention: each problem once, with its cause and what it takes down'],
  [['J', 'K'], 'next or previous machine'],
  [[',', '.', 'End'], 'replay: step back or forward 15 seconds, back to live'],
  [['R'], 'reset the camera'],
  [['Esc'], 'clear the selection, close dialogs'],
  [['Space'], 'pause or resume live data'],
  [['L', 'E', '\\'], 'labels, effects (glow and shadows), hide the panels'],
];
function openHelp() {
  $('#helpBody').innerHTML = theme.parts.help({
    intro: 'One world, three elevations. Nothing is swapped when you move between them: the same machines lie down and stand up, the same pods fly from their node to their namespace and back, and whatever you selected stays selected. The status at the top opens what needs attention; Floor and Network mark it where it is, Hardware marks only the machines\' own trouble.',
    elevations: ALTS.map(({ t, d }) => ({ t, d })), keys: KEYS(),
    lenses: (W.net ? W.net.lensesNow() : NET_LENSES).map((l, i) => ({ n: String(i + 1), t: l.t, d: l.d })),
    paths: Object.values(EK).map((v) => [v.c, v.t]), shapes: KEY_HTML,
  }, html);
  $('#helpDlg').showModal();
}
/** What the lab layout calls this cluster, or '' without one: Kubernetes has no name for it. */
/** What the nodes say they run. */
const distro = () => (W.A && !W.A.detect.k3s ? 'Kubernetes' : 'k3s');
const clusterName = () => (!store.lab?.synthetic && store.lab?.name ? `${distro()} · ${store.lab.name}` : '');
function openSrc() {
  const A = store.cluster, kind = store.source.kind;
  // the name is here too, for where a theme has no room for it
  const name = clusterName();
  $('#srcSub').textContent = (name && `${name}. `) + (kind === 'live'
    ? 'Showing live cluster data (read-only via cluster-read).'
    : kind === 'own'
      ? `Showing ${store.source.name}. Nothing here left this tab.`
      : 'Showing the sample cluster: an example seven-node cluster running Jarvis, with simulated telemetry.');
  $('#srcDet').innerHTML = A ? theme.parts.found({ items: foundItems(A) }) : '';
  $('#dumpCmd').textContent = DUMP_COMMAND; $('#loadMsg').textContent = '';
  $('#liveBtn').hidden = !liveSource || kind === 'live';
  $('#backBtn').hidden = kind === 'sample';
  $('#srcDlg').showModal();
}
const liveSource = opts.source?.kind === 'live' ? opts.source : null;
let source = opts.source || NO_SOURCE;
async function loadOwn(items, name) {
  try {
    source.stop(); source = { kind: 'own', start: async () => {}, stop() {} };
    store.setMetrics(null); store.setPlay(null);
    store.clearLab();
    store.setCluster(items, { kind: 'own', name });
    $('#loadMsg').textContent = `Read ${items.length} objects from ${name}.`;
    setTimeout(() => $('#srcDlg').close(), 700);
  } catch (e) { $('#loadMsg').textContent = "Couldn't read that: " + e.message; }
}
async function backToSample() {
  source.stop(); source = sampleSource();
  store.setMetrics(null); store.setPlay(null);
  store.clearLab();
  await source.start(store);
  $('#loadMsg').textContent = 'Switched to sample cluster.';
  setTimeout(() => $('#srcDlg').close(), 400);
}
async function backToLive() {
  if (!liveSource) return;
  try {
    $('#loadMsg').textContent = 'Reconnecting to live cluster…';
    source.stop(); source = liveSource;
    store.setMetrics(null); store.setPlay(null);
    store.clearLab();
    await source.start(store);
    $('#loadMsg').textContent = 'Switched to live cluster.';
    setTimeout(() => $('#srcDlg').close(), 400);
  } catch (e) {
    $('#loadMsg').textContent = "Couldn't reconnect: " + e.message;
  }
}
async function readFiles(list) { let items = []; const names = []; for (const f of list) { items = items.concat(itemsOf(await f.text())); names.push(f.name); } return { items, name: names.join(', ') }; }
const unreadable = (x) => { $('#loadMsg').textContent = "Couldn't read that: " + x.message; };
async function loadFiles(list) { try { const r = await readFiles(list); loadOwn(r.items, r.name); } catch (x) { unreadable(x); } }
function loadPasted() { try { loadOwn(itemsOf($('#paste').value), 'pasted JSON'); } catch (x) { unreadable(x); } }
for (const t of ['dragenter', 'dragover', 'dragleave', 'drop']) on(ui, t, (e) => {
  const d = e.target.closest?.('#drop'); if (!d) return;
  if (t !== 'dragleave') e.preventDefault();
  d.classList.toggle('on', t === 'dragenter' || t === 'dragover');
  if (t === 'drop') loadFiles(e.dataTransfer.files);
});

/* ---------------- keys ---------------- */
on(window, 'keydown', (e) => {
  if (!keysOn()) return;
  if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); $('#palM').hidden ? openPal() : closePal(); return; }
  if (e.key === 'Escape' && !$('#themeMenu').hidden) { showThemes(false); $('#themeBtn').focus(); return; }
  // a field being typed in keeps its keys; a switch that was just clicked keeps only Space, which flips it
  const field = e.target.closest('input,textarea,select'), flips = field?.type === 'checkbox';
  if (!$('#palM').hidden || root.querySelector('dialog[open]') || (field && !flips)) return;
  if (e.altKey && (e.key === 'ArrowLeft' || e.key === 'ArrowRight')) { e.preventDefault(); e.key === 'ArrowLeft' ? back() : forward(); return; }
  if (e.metaKey || e.ctrlKey || e.altKey || !W.built) return;
  const k = e.key;
  if (k === 'Backspace') { e.preventDefault(); back(); return; }
  if (k === 'ArrowUp' || k === 'PageUp') { e.preventDefault(); W.setAlt(W.st.alt + 1); }
  else if (k === 'ArrowDown' || k === 'PageDown') { e.preventDefault(); W.setAlt(W.st.alt - 1); }
  else if (/^[1-9]$/.test(k)) {
    const i = +k - 1;
    if (W.st.alt === 2) { const l = W.net.lensesNow()[i]; if (l) pickLens(l.id); }
    else if (activeMetrics()[i]) { setModeUI(activeMetrics()[i].id); }
  }
  else if (k === '/') { e.preventDefault(); openPal(); }
  else if (k === '?') openHelp();
  else if (k === 'Escape') { if (W.trace) { W.clearTrace(); return; } if (whatIf) { toggleOffline(false); return; } if (!store.sel && panel) closePanel(); else store.select(null); }
  else if (k === ' ' && flips) return;
  else if (k === ' ' && store.metrics) { e.preventDefault(); togglePause(); }
  else if (k === 'f') { W.flyTo(store.sel); commit(true); }
  else if (k === 'r') { W.reset(); commit(true); }
  else if (k === 'x') toggleXray();
  else if (k === 't') { if (W.trace) W.clearTrace(); else if (store.sel) W.setTrace(store.sel); }
  else if (k === 'e') { stage.setFx(!stage.Q.fx); navUI(); }
  else if (k === 'l') { W.st.labels = !W.st.labels; renderLeft(); navUI(); }
  else if (k === '\\') togglePanels();
  else if (k === 'w') toggleAttention();
  else if (k === ',') tl.step(-15);
  else if (k === '.') tl.step(15);
  else if (k === 'End') store.setPlay(null);
  else if (k === 'j' || k === 'k') {
    const ds = W.hw.devices.filter((d) => W.st.alt < 2 || d.kind === 'node'), i = ds.findIndex((d) => d.id === store.sel);
    const n = ds[(i + (k === 'j' ? 1 : -1) + ds.length) % ds.length] ?? ds[0];
    if (n) { store.select(n.id, { from: 'key' }); W.flyTo(n.id); }
  }
});

/* ---------------- boot, and the pieces the API is made of ---------------- */
// Start fetching and decoding the models now, in parallel with the data.
import('../core/assets.js').then((a) => a.loadCatalog().finally(() => Object.keys(LAB_MODELS).forEach((m) => a.dropIn(m).catch(() => {}))));
if (opts.hash && readHash()) applyHash(readHash(), true);
else if (opts.view) applyHash(viewOf(opts.view), true);
/** { elevation: 'hardware'|'floor'|'network'|0|1|2, lens, mode } → the hash's shape. */
function viewOf(v) {
  const i = typeof v.elevation === 'number' ? v.elevation : ALT_IDS.indexOf(v.elevation ?? '');
  return i < 0 && !v.lens && !v.mode ? null : { alt: i < 0 ? (v.lens ? 2 : W.st.alt) : i, lens: v.lens ?? null, mode: ALL_METRICS.some((m) => m.id === v.mode) ? v.mode : null };
}
const built = new Promise((res) => store.on('world', ({ what }) => what === 'built' && res()));
const started = (async () => {
  try { await source.start(store); }
  catch (e) {
    stageEl.dataset.loading = 'loading';
    $('#load span').textContent = "Couldn't start: " + e.message;
    opts.onError?.(e);
    throw e;
  }
})();

/** What the API can do: the same steps the interface takes, so panels, history and hash stay in step. */
const actions = {
  setElevation(a) { W.setAlt(typeof a === 'number' ? a : ALT_IDS.indexOf(a)); },
  setLens(id) { W.setLens(id); },
  setMode(m) { setModeUI(m); },
  setLayers(layers) { for (const [k, v] of Object.entries(layers)) if (k in W.st.layers) W.st.layers[k] = v ? 1 : 0; W.applyLens(); },
  setPreset(name) { const P = W.net?.PRESET[name]; if (P) layersOnly(P.ks); },
  setColorBy(c) { W.st.colorBy = c; W.applyLens(); },
  setXray(v) { if (W.st.xray !== !!v) toggleXray(); },
  setLabels(v) { W.st.labels = !!v; renderLeft(); navUI(); },
  setEffects(v) { stage.setFx(!!v); navUI(); },
  select(id, { fly = false } = {}) { store.select(id ?? null, { from: 'api' }); if (fly && id) { W.flyTo(id); commit(true); } },
  flyTo(id) { W.flyTo(id); commit(true); },
  reset() { W.reset(); commit(true); },
  trace(id) { return id ? W.setTrace(id) : (W.clearTrace(), null); },
  setPaused(p) { if (store.paused !== !!p) togglePause(); },
  setPanels(show) { if (focusMode === !!show) togglePanels(); },
  back, forward, openSearch: openPal, openHelp, openData: openSrc, layout: layoutInsets,
  /** Swap the data source: the old one stops, the new one starts. */
  async setSource(s) { source.stop(); source = s || NO_SOURCE; store.lab = null; await source.start(store); },
};

function destroy() {
  if (dead) return;
  dead = true;
  ac.abort(); ro.disconnect();
  timers.forEach((id) => { window.clearTimeout(id); window.clearInterval(id); }); timers.clear();
  try { source.stop(); } catch { /* already stopped */ }
  tl.destroy(); stage.dispose();
  if (opts.debug && window.__atlas?.store === store) delete window.__atlas;
  root.innerHTML = '';
  root.classList.remove('atlas', 'bare', 'w-lg', 'w-md', 'w-sm');
  [0, 1, 2].forEach((i) => root.style.removeProperty('--sky' + i));
}

return { store, stage, world: W, built, started, actions, destroy };
}
