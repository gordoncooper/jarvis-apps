// themes/default/frame.js: the interface's HTML. What the ids and data- attributes stand for: themes/contract.js.
export const panels = `
<header class="top glass" id="top" data-panel>
  <div class="brand"><button type="button" class="badgebtn" id="themeBtn" data-act="themes" aria-expanded="false" aria-controls="themeMenu" aria-label="Themes" title="Themes"><i class="logo" aria-hidden="true"></i></button><b>jarvis</b><span>atlas</span></div>
  <div class="ctx"><span id="ctxName">k3s</span><button type="button" class="src" id="srcBtn" data-act="data" aria-haspopup="dialog" title="Where this data comes from"><i></i><span id="srcName">Sample cluster</span></button></div>
  <button type="button" class="status" id="statusBtn" data-act="findings" title="What needs attention (W)"></button>
  <div class="kpis" id="kpis"></div>
  <div class="tools">
    <button type="button" class="cmdbtn refresh" id="refreshBtn" data-act="refresh" hidden title="Refresh cluster topology snapshot"><span class="spin" aria-hidden="true">↻</span><span id="refreshAge"></span></button>
    <button type="button" class="live" id="live" data-act="live" aria-pressed="true" title="Pause or resume live data (Space)"><i></i><span id="liveText">Live</span></button>
    <button type="button" class="cmdbtn" id="cmdOpen" data-act="search" title="Search and commands (⌘K or /)" aria-label="Search"><svg viewBox="0 0 16 16" aria-hidden="true"><circle cx="7" cy="7" r="4.2"/><path d="m10.2 10.2 3.3 3.3"/></svg><span>Search</span><span class="kbd">⌘K</span></button>
    <button type="button" class="cmdbtn" id="helpOpen" data-act="help" title="Shortcuts and key (?)" aria-label="Help">?</button>
  </div>
</header>
<div class="themes glass" id="themeMenu" role="group" aria-label="Themes" hidden></div>

<nav class="nav glass" id="nav" data-panel aria-label="Where you are">
  <button type="button" class="nb" id="navBack" data-act="back" title="Back (Alt+←, Backspace, mouse back button)" aria-label="Back" disabled><svg viewBox="0 0 16 16" aria-hidden="true"><path d="M10 3 5 8l5 5"/></svg></button><button type="button" class="nb" id="navFwd" data-act="forward" title="Forward (Alt+→)" aria-label="Forward" disabled><svg viewBox="0 0 16 16" aria-hidden="true"><path d="m6 3 5 5-5 5"/></svg></button>
  <div class="alti" id="alti" role="group" aria-label="Elevation"></div>
  <ol class="crumbs" id="crumbs"></ol>
</nav>
<div class="camtools glass" id="camtools" data-panel role="toolbar" aria-label="Camera and view">
  <button type="button" data-cam="in" title="Zoom in (wheel)" aria-label="Zoom in"><svg viewBox="0 0 16 16" aria-hidden="true"><path d="M8 3v10M3 8h10"/></svg></button>
  <button type="button" data-cam="out" title="Zoom out (wheel)" aria-label="Zoom out"><svg viewBox="0 0 16 16" aria-hidden="true"><path d="M3 8h10"/></svg></button>
  <button type="button" data-cam="home" title="Reset the view (R)" aria-label="Reset the view"><svg viewBox="0 0 16 16" aria-hidden="true"><path d="M2.5 7.5 8 3l5.5 4.5M4 6.5V13h8V6.5"/></svg></button>
  <button type="button" data-cam="focus" title="Fly to the selection (F)" aria-label="Fly to the selection" disabled><svg viewBox="0 0 16 16" aria-hidden="true"><circle cx="8" cy="8" r="2.2"/><path d="M8 1.5v2.5M8 12v2.5M1.5 8H4M12 8h2.5"/></svg></button>
  <span class="sep" aria-hidden="true"></span>
  <button type="button" data-cam="xray" title="X-ray: while something is selected, the rest turns see-through (X)" aria-label="X-ray" aria-pressed="true"><svg viewBox="0 0 16 16" aria-hidden="true"><rect x="2.5" y="4" width="6" height="8.5" rx="1" stroke-dasharray="1.6 1.4"/><rect x="7.5" y="3.5" width="6" height="9" rx="1"/></svg></button>
  <button type="button" data-cam="labels" title="Labels (L)" aria-label="Labels" aria-pressed="true"><svg viewBox="0 0 16 16" aria-hidden="true"><path d="M2.5 4.5h7l3 3.5-3 3.5h-7z"/></svg></button>
  <button type="button" data-cam="fx" title="Glow and shadows (E)" aria-label="Glow and shadows" aria-pressed="true"><svg viewBox="0 0 16 16" aria-hidden="true"><path d="M8 2v3M8 11v3M2 8h3M11 8h3M3.8 3.8l2 2M10.2 10.2l2 2M3.8 12.2l2-2M10.2 5.8l2-2"/></svg></button>
</div>
<aside class="panel left glass" id="left" data-panel aria-label="Controls"><div class="pin"><button type="button" class="fold" data-fold="left" aria-label="Hide controls" title="Hide (\)">‹</button></div><div class="body" id="leftBody"></div></aside>
<aside class="panel right glass" id="right" data-panel aria-label="Inspector" aria-live="polite"><div class="body" id="rightBody"></div></aside>
<button type="button" class="unfold left glass" id="unfold" data-fold="left" aria-label="Show controls" hidden>›</button>
<section class="tl glass" id="tl" data-panel aria-label="Timeline"><div class="tlh"><button type="button" class="tfold" data-fold="timeline" aria-expanded="true" title="Collapse the timeline, or open it again"><b>Last 15 min <span class="tlm" data-tl="metric"></span></b><svg viewBox="0 0 16 16" aria-hidden="true"><path d="m4 6 4 4 4-4"/></svg></button><small class="tls" data-tl="note"></small><div class="steps"><button class="btn sm" type="button" data-tl="back" title="Step back 15 s (,)" aria-label="Step back 15 seconds">‹ 15s</button><button class="btn sm" type="button" data-tl="fwd" title="Step forward 15 s (.)" aria-label="Step forward 15 seconds">15s ›</button><button class="btn sm" type="button" data-tl="live" aria-pressed="true" title="Back to now (End)">Now</button></div></div>
  <div class="plot"><div class="names" data-tl="names"></div><div class="cvw" data-tl="cvw"><canvas></canvas><div class="head now" data-tl="head"></div><div class="hov" data-tl="hov" hidden></div></div>
  <div class="ax"><span>−15:00</span><span>−12:00</span><span>−9:00</span><span>−6:00</span><span>−3:00</span><span>now</span></div></div></section>
`;

/** Search, help and the data dialog: apart from the panels, so another theme can keep them and restyle them. */
export const dialogs = `
<div class="modal" id="palM" hidden><div class="pal" role="dialog" aria-label="Search and commands"><input id="palIn" placeholder="Find a node, pod, Service, hostname or IP, or a command…" aria-label="Search" autocomplete="off"><ul id="palList" role="listbox"></ul></div></div>

<dialog class="dlg" id="helpDlg" aria-labelledby="helpH"><div class="dlgh"><h2 id="helpH">How Atlas works</h2><button class="x" type="button" data-act="dismiss" aria-label="Close">×</button></div><div id="helpBody"></div></dialog>

<dialog class="dlg" id="srcDlg" aria-labelledby="srcH"><div class="dlgh"><h2 id="srcH">Cluster data source</h2><button class="x" type="button" data-act="dismiss" aria-label="Close">×</button></div>
  <p id="srcSub" class="made"></p><div class="det" id="srcDet"></div>
  <div class="acts"><button class="btn" type="button" id="liveBtn" data-act="to-live" hidden>Live cluster</button><button class="btn" type="button" id="backBtn" data-act="to-sample">Sample cluster</button></div>
  <p class="note" id="loadMsg" role="status"></p>
  <details class="offline-load">
    <summary>Load an offline snapshot…</summary>
    <p class="note">Run this where kubectl reaches a cluster, then drop or paste the JSON here. Everything stays in this browser tab; Secrets are never read.</p>
    <div class="cmd"><code id="dumpCmd"></code><button class="btn sm" type="button" data-act="copy">Copy</button></div>
    <div class="drop" id="drop"><label class="note" for="files">Drop JSON files here, or choose them:</label> <input type="file" id="files" accept=".json,application/json" multiple></div>
    <label class="note" for="paste">Or paste one or more JSON documents:</label>
    <textarea id="paste" spellcheck="false"></textarea>
    <div class="acts"><button class="btn" type="button" data-act="load">Show this cluster</button></div>
  </details>
</dialog>
`;

export const frame = panels + dialogs;
