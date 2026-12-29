// themes/faceplate/frame.js: the panel's HTML. What the ids and data- attributes stand for: themes/contract.js.
import { dialogs } from '../default/frame.js';

const icon = (d) => `<svg viewBox="0 0 16 16" aria-hidden="true">${d}</svg>`;
const tool = (k, t, d) => `<button type="button" data-cam="${k}" title="${t}" aria-label="${t.replace(/ \(.*/, '')}">${icon(d)}</button>`;
const lit = (k, t, name) => `<button type="button" class="lit" data-cam="${k}" title="${t}" aria-pressed="true"><i></i>${name}</button>`;

export const frame = `
<div class="screen" data-trim aria-hidden="true"></div>

<div class="badge" data-panel><button type="button" id="themeBtn" data-act="themes" aria-expanded="false" aria-controls="themeMenu" aria-label="Themes" title="Themes"><i aria-hidden="true"></i></button></div>
<div class="themes" id="themeMenu" role="group" aria-label="Themes" hidden></div>

<header class="head" data-panel>
  <b class="name">Jarvis Atlas</b>
  <span class="ctx" id="ctxName">k3s</span>
  <button type="button" class="src" id="srcBtn" data-act="data" aria-haspopup="dialog" title="Where this data comes from"><i></i><span id="srcName">Sample cluster</span></button>
  <nav class="path" aria-label="Where you are">
    <button type="button" class="ic" id="navBack" data-act="back" title="Back (Alt+←, Backspace, mouse back button)" aria-label="Back" disabled>${icon('<path d="M10 3 5 8l5 5"/>')}</button><button type="button" class="ic" id="navFwd" data-act="forward" title="Forward (Alt+→)" aria-label="Forward" disabled>${icon('<path d="m6 3 5 5-5 5"/>')}</button>
    <ol id="crumbs"></ol>
  </nav>
  <button type="button" class="key refresh" id="refreshBtn" data-act="refresh" hidden title="Refresh cluster topology snapshot">${icon('<path d="M13 8a5 5 0 1 1-1.5-3.6M13 2.5v3h-3"/>')}<span id="refreshAge"></span></button>
  <button type="button" class="key live" id="live" data-act="live" aria-pressed="true" title="Pause or resume live data (Space)"><i></i><span id="liveText">Live</span></button>
  <button type="button" class="key find" data-act="search" title="Search and commands (⌘K or /)" aria-label="Search">${icon('<circle cx="7" cy="7" r="4.2"/><path d="m10.2 10.2 3.3 3.3"/>')}<span>Search</span><kbd>⌘K</kbd></button>
  <button type="button" class="key" data-act="help" title="Shortcuts and key (?)" aria-label="Help">?</button>
  <button type="button" class="key fold" data-fold="left" title="Hide the controls (\\)" aria-label="Hide controls">${icon('<rect x="2" y="3" width="12" height="10" rx="1.5"/><path d="M10 3v10"/>')}</button><button type="button" class="key" id="unfold" data-fold="left" title="Show the controls (\\)" aria-label="Show controls" hidden>${icon('<rect x="2" y="3" width="12" height="10" rx="1.5"/><path d="M10 3v10M12 5.5v5"/>')}</button>
</header>

<div class="rail" data-panel>
  <div class="levels" id="alti" role="group" aria-label="Elevation"></div>
  <div class="cam" role="toolbar" aria-label="Camera and view">
    ${tool('in', 'Zoom in (wheel)', '<path d="M8 3v10M3 8h10"/>')}${tool('out', 'Zoom out (wheel)', '<path d="M3 8h10"/>')}${tool('home', 'Reset the view (R)', '<path d="M2.5 7.5 8 3l5.5 4.5M4 6.5V13h8V6.5"/>')}${tool('focus', 'Fly to the selection (F)', '<circle cx="8" cy="8" r="2.2"/><path d="M8 1.5v2.5M8 12v2.5M1.5 8H4M12 8h2.5"/>').replace('<button', '<button disabled')}
    ${lit('xray', 'X-ray: while something is selected, the rest turns see-through (X)', 'X-ray')}${lit('labels', 'Labels (L)', 'Labels')}${lit('fx', 'Glow and shadows (E)', 'Glow')}
  </div>
</div>

<section class="readouts" data-panel aria-label="At a glance">
  <button type="button" class="status" id="statusBtn" data-act="findings" title="What needs attention (W)"></button>
  <div class="kpis" id="kpis"></div>
</section>
<aside class="dock" data-panel aria-label="Controls"><div class="scroll" id="leftBody"></div></aside>
<aside class="sheet" data-panel aria-label="Inspector" aria-live="polite"><div class="scroll" id="rightBody"></div></aside>

<section class="deck" data-panel aria-label="Under the screen">
  <div class="keys" data-slot="lenses"></div>
  <div class="keys" data-slot="metric"></div>
  <div class="tape" id="tl">
    <div class="tapeh"><button type="button" class="tfold" data-fold="timeline" aria-expanded="true" title="Collapse the timeline, or open it again"><b>Last 15 min</b> <span data-tl="metric"></span><svg viewBox="0 0 16 16" aria-hidden="true"><path d="m4 6 4 4 4-4"/></svg></button><small data-tl="note"></small></div>
    <div class="steps"><button type="button" class="key" data-tl="back" title="Step back 15 s (,)" aria-label="Step back 15 seconds">‹ 15s</button><button type="button" class="key" data-tl="fwd" title="Step forward 15 s (.)" aria-label="Step forward 15 seconds">15s ›</button><button type="button" class="key" data-tl="live" aria-pressed="true" title="Back to now (End)">Now</button></div>
    <div class="names" data-tl="names"></div>
    <div class="track" data-tl="cvw"><canvas></canvas><div class="head2 now" data-tl="head"></div><div class="hov" data-tl="hov" hidden></div></div>
    <div class="ticks" aria-hidden="true"><span>−15:00</span><span>−12:00</span><span>−9:00</span><span>−6:00</span><span>−3:00</span><span>now</span></div>
  </div>
</section>
` + dialogs;
