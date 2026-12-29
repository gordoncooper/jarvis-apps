// themes/graphite/frame.js: the interface's HTML. What the ids and data- attributes stand for: themes/contract.js.
import { dialogs } from '../default/frame.js';

const icon = (d) => `<svg viewBox="0 0 24 24" aria-hidden="true">${d}</svg>`;
const tool = (k, t, d, more = '') => `<button type="button" data-cam="${k}" title="${t}" aria-label="${t.replace(/[:(].*/, '').trim()}"${more}>${icon(d)}</button>`;
const lit = ' aria-pressed="true"';
const PANEL = icon('<rect x="4" y="5" width="16" height="14" rx="2.5"/><path d="M9.5 5v14"/>');

export const frame = `
<header class="bar" data-panel>
  <button type="button" class="mark" id="themeBtn" data-act="themes" aria-expanded="false" aria-controls="themeMenu" aria-label="Themes" title="Themes"><i aria-hidden="true"></i></button>
  <span class="name"><b>jarvis</b> atlas</span>
  <button type="button" class="src" id="srcBtn" data-act="data" aria-haspopup="dialog" title="Where this data comes from"><span id="ctxName">k3s</span><i></i><span id="srcName">Sample cluster</span></button>
  <div class="where">
    <button type="button" class="ic fold" data-fold="left" title="Hide the controls (\\)" aria-label="Hide controls">${PANEL}</button><button type="button" class="ic" id="unfold" data-fold="left" title="Show the controls (\\)" aria-label="Show controls" hidden>${PANEL}</button>
    <button type="button" class="ic" id="navBack" data-act="back" title="Back (Alt+←, Backspace, mouse back button)" aria-label="Back" disabled>${icon('<path d="m14.5 6-6 6 6 6"/>')}</button><button type="button" class="ic" id="navFwd" data-act="forward" title="Forward (Alt+→)" aria-label="Forward" disabled>${icon('<path d="m9.5 6 6 6-6 6"/>')}</button>
    <div class="here" data-slot="where"></div><ol id="crumbs"></ol>
  </div>
  <button type="button" class="tx" id="refreshBtn" data-act="refresh" hidden title="Refresh cluster topology snapshot">${icon('<path d="M19.5 10A8 8 0 0 0 5.6 7.2L4 9M4 4.5V9h4.5M4.5 14a8 8 0 0 0 13.9 2.8L20 15M20 19.5V15h-4.5"/>')}<span id="refreshAge"></span></button>
  <button type="button" class="btn live" id="live" data-act="live" aria-pressed="true" title="Pause or resume live data (Space)"><i></i><span id="liveText">Live</span></button>
  <button type="button" class="find" data-act="search" title="Search and commands (⌘K or /)" aria-label="Search">${icon('<circle cx="11" cy="11" r="6.5"/><path d="m16 16 4.5 4.5"/>')}<span>Search</span><kbd>⌘K</kbd></button>
  <button type="button" class="ic" data-act="help" title="Shortcuts and key (?)" aria-label="Help">${icon('<circle cx="12" cy="12" r="8.5"/><path d="M9.7 9.4a2.4 2.4 0 1 1 3.4 2.2c-.7.4-1.1.9-1.1 1.7M12 16.4v.1"/>')}</button>
</header>
<div class="themes" id="themeMenu" role="group" aria-label="Themes" hidden></div>

<aside class="side" data-panel aria-label="Controls">
  <nav class="levels" id="alti" data-panel aria-label="Elevation"></nav>
  <div class="scroll" data-panel><div data-slot="about"></div><div id="leftBody"></div></div>
</aside>

<div class="veil" data-trim></div>
<section class="glance" data-panel aria-label="At a glance">
  <div class="kpis" id="kpis"></div>
  <button type="button" class="btn status" id="statusBtn" data-act="findings" title="What needs attention (W)"></button>
</section>
<aside class="insp" data-panel aria-label="Inspector" aria-live="polite"><div class="scroll" id="rightBody"></div></aside>

<div class="cam" data-panel role="toolbar" aria-label="Camera and view">
  ${tool('in', 'Zoom in (wheel)', '<path d="M12 5v14M5 12h14"/>')}${tool('out', 'Zoom out (wheel)', '<path d="M5 12h14"/>')}${tool('home', 'Reset the view (R)', '<path d="M4 9V6.5A2.5 2.5 0 0 1 6.5 4H9M15 4h2.5A2.5 2.5 0 0 1 20 6.5V9M20 15v2.5a2.5 2.5 0 0 1-2.5 2.5H15M9 20H6.5A2.5 2.5 0 0 1 4 17.5V15"/>')}${tool('focus', 'Fly to the selection (F)', '<circle cx="12" cy="12" r="7.5"/><path d="M12 2.5v5M12 16.5v5M2.5 12h5M16.5 12h5"/>', ' disabled')}
  <span class="sep" aria-hidden="true"></span>
  ${tool('xray', 'X-ray: while something is selected, the rest turns see-through (X)', '<circle cx="9.5" cy="14.5" r="5.5"/><circle cx="14.5" cy="9.5" r="5.5"/>', lit)}${tool('labels', 'Labels (L)', '<path d="M4 5.5A1.5 1.5 0 0 1 5.5 4h6a2 2 0 0 1 1.4.6l6.5 6.5a2 2 0 0 1 0 2.8l-5.5 5.5a2 2 0 0 1-2.8 0L4.6 12.9A2 2 0 0 1 4 11.5zM8.3 8.3v.1"/>', lit)}${tool('fx', 'Glow and shadows (E)', '<circle cx="12" cy="12" r="3.5"/><path d="M12 3.5v1.8M12 18.7v1.8M3.5 12h1.8M18.7 12h1.8M6 6l1.2 1.2M16.8 16.8 18 18M6 18l1.2-1.2M16.8 7.2 18 6"/>', lit)}
</div>

<section class="dock" id="tl" data-panel aria-label="Machines and their last fifteen minutes">
  <div class="cols"><span>Machine</span><span>Role</span><span>Address</span><span data-tl="metric"></span></div>
  <div class="tapeh"><h3><button type="button" class="tfold" data-fold="timeline" aria-expanded="true" title="Collapse the machines and their timeline, or open them again"><b>Last 15 min</b><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m7 9.5 5 5 5-5"/></svg></button></h3><div data-slot="replay"></div><p data-tl="note"></p><button type="button" class="btn" data-tl="back" title="Step back 15 s (,)" aria-label="Step back 15 seconds">−15 s</button><button type="button" class="btn" data-tl="fwd" title="Step forward 15 s (.)" aria-label="Step forward 15 seconds">+15 s</button><button type="button" class="btn" data-tl="live" aria-pressed="true" title="Back to now (End)">Now</button></div>
  <div class="sheet"><div class="rows" data-slot="machines"></div><div class="names" data-tl="names"></div><div class="track" data-tl="cvw"><canvas></canvas><div class="ph now" data-tl="head"></div><div class="hov" data-tl="hov" hidden></div></div></div>
  <div class="ticks" aria-hidden="true"><span>−15:00</span><span>−12:00</span><span>−9:00</span><span>−6:00</span><span>−3:00</span><span>now</span></div>
</section>
` + dialogs;
