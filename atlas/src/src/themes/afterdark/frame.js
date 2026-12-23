// themes/afterdark/frame.js: the interface's HTML. What the ids and data- attributes stand for: themes/contract.js.
import { dialogs } from '../default/frame.js';

const icon = (d) => `<svg viewBox="0 0 16 16" aria-hidden="true">${d}</svg>`;
const tool = (k, t, d, more = '') => `<button type="button" class="key" data-cam="${k}" title="${t}" aria-label="${t.replace(/[:(].*/, '').trim()}"${more}>${icon(d)}</button>`;
const lit = ' aria-pressed="true"';
const NEXT = icon('<path d="m6 3 5 5-5 5"/>'), PREV = icon('<path d="M10 3 5 8l5 5"/>');

/* The metal. The stylesheet gives a plate its color and says where light falls on it; these filters give it a surface:
   orange peel, dents and standing water lit from one side, and dirt that ran down. The browser draws all of it. */
const noise = (f, o, seed, r) => `<feTurbulence type="fractalNoise" baseFrequency="${f}" numOctaves="${o}" seed="${seed}" result="${r}"/>`;
const gray = (k, b) => `<feColorMatrix values="${`${k} 0 0 0 ${b} `.repeat(3)}0 0 0 0 1" result="g"/>`;
const all = 'x="0" y="0" width="100%" height="100%" color-interpolation-filters="sRGB"';
const steel = (id, from) => `<filter id="atlas-afterdark-${id}" ${all}>
  ${noise('.85', 2, 3, 'n')}<feColorMatrix values="0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 .3 0 0 0 0" result="peel"/>
  ${noise('.1', 2, 8, 'w')}<feColorMatrix values="0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 24 0 0 -16.2"/><feGaussianBlur stdDeviation=".65" result="drops"/>
  <feComposite in="peel" in2="drops" operator="arithmetic" k2="1" k3=".2" result="h"/>
  <feDiffuseLighting in="h" surfaceScale="2" diffuseConstant="1.45" lighting-color="#fff" result="d"><feDistantLight azimuth="${from}" elevation="44"/></feDiffuseLighting>
  ${noise('.09 .012', 3, 21, 's')}${gray(1.25, .33)}<feComposite in="d" in2="g" operator="arithmetic" k1="1.12" result="t"/>
  <feComposite in="SourceGraphic" in2="t" operator="arithmetic" k1=".92" result="c"/>
  <feSpecularLighting in="h" surfaceScale="2" specularConstant=".7" specularExponent="18" lighting-color="#fff" result="q"><feDistantLight azimuth="${from}" elevation="22"/></feSpecularLighting>
  <feComposite in="SourceGraphic" in2="q" operator="arithmetic" k1="1.9" result="r"/><feComposite in="c" in2="r" operator="arithmetic" k2="1" k3="1"/></filter>`;
const filters = `<svg class="defs" aria-hidden="true"><defs>${steel('left', 180)}${steel('right', 0)}${steel('below', 90)}
  <filter id="atlas-afterdark-worn" ${all}>${noise('.24', 3, 5, 'n')}${gray(3, -.55)}<feComposite in="SourceGraphic" in2="g" operator="arithmetic" k1=".95" k2=".22"/></filter>
  <filter id="atlas-afterdark-tube" x="-12%" y="-20%" width="124%" height="140%" color-interpolation-filters="sRGB">
    <feMorphology in="SourceAlpha" operator="erode" radius="1"/><feGaussianBlur stdDeviation=".6" result="e"/><feFlood flood-color="#ffb08a"/><feComposite in2="e" operator="in" result="core"/>
    <feOffset in="SourceAlpha" dy="5"/><feGaussianBlur stdDeviation="1.6"/><feColorMatrix values="0 0 0 0 .03 0 0 0 0 0 0 0 0 0 0 0 0 0 .75 0" result="shade"/>
    <feGaussianBlur in="SourceGraphic" stdDeviation="2.2"/><feComponentTransfer result="near"><feFuncA type="linear" slope=".62"/></feComponentTransfer>
    <feGaussianBlur in="SourceGraphic" stdDeviation="9"/><feComponentTransfer result="far"><feFuncA type="linear" slope=".7"/></feComponentTransfer>
    <feMerge><feMergeNode in="shade"/><feMergeNode in="far"/><feMergeNode in="near"/><feMergeNode in="SourceGraphic"/><feMergeNode in="core"/></feMerge></filter>
</defs></svg>`;

/* What the plates hang on. It is only drawn over the world, so labels ignore it. */
const wire = (d, c) => `<path d="${d}" class="w0"/><path d="${d}" stroke="${c}"/>`;
const wires = (k, w, h, x) => `<svg class="wires ${k}" viewBox="0 0 ${w} ${h}">${x}</svg>`;
const rig = `<div class="rig" data-trim aria-hidden="true">${filters}
  <i class="haze"></i><i class="post a"></i><i class="post b"></i><i class="post c"></i><i class="post d"></i><i class="beam"></i>
  ${wires('top l', 400, 60, wire('M4 14C84 50 174 34 264 13C324 40 344 30 394 12', '#4a1a14') + wire('M4 18C104 28 154 20 224 12', '#33291f'))}
  ${wires('top r', 400, 60, wire('M30 13C100 46 200 40 310 14C350 24 370 20 400 40', '#1c4650') + wire('M180 12C250 30 320 26 396 24', '#5e2142'))}
  ${wires('edge l', 60, 700, wire('M40 100C14 134 16 244 38 284', '#c42a1c') + wire('M38 414C10 444 20 504 36 534', '#a32317'))}
  ${wires('edge r', 60, 700, wire('M10 94C36 170 26 270 8 324', '#35a9c4'))}
  ${wires('foot l', 60, 160, wire('M8 6C40 50 36 110 10 156', '#8a4a1e') + wire('M14 16C48 66 44 112 22 158', '#6d2a1c'))}
  ${wires('foot r', 60, 160, wire('M50 6C18 50 22 110 52 156', '#2a6f80'))}
  <i class="tube red"></i><i class="tube teal"></i><i class="tube flat red"></i><i class="tube flat teal"></i>
  <span class="night pl"><i></i><svg viewBox="0 0 48 48"><path d="M16.8 46Q16.7 45.6 16.3 44.9Q15.9 44.1 15.5 43.4Q15.1 42.6 14.7 42.3Q18.3 41.2 21.5 39.6Q24.7 37.9 27.4 35.7Q25.6 33.9 24.1 31.8Q22.7 29.8 21.7 27.6Q20.7 28.7 19.7 29.7Q18.6 30.7 17.6 31.5Q16.9 30.9 16.1 30Q15.3 29.1 14.5 28.6Q16.4 27.2 18.3 25.1Q20.1 23.1 21.7 20.7Q23.4 18.3 24.6 15.9Q25.8 13.4 26.4 11.1H15.2L18.3 12.5Q17.4 14.6 16.2 16.6Q15 18.7 13.6 20.6V45.7H9.2V26Q6.6 28.7 3.9 30.9Q3.6 30.5 3 29.9Q2.4 29.2 1.8 28.6Q1.2 28 0.7 27.8Q2.4 26.7 4.4 24.8Q6.4 23 8.3 20.6Q10.1 18.2 11.7 15.8Q13.2 13.3 14.2 11.1H2.9V7.3H21.6V2H26.4V7.3H45.1V11.1H26.9L30.7 12.2Q30.4 13.3 29.9 14.4Q29.5 15.5 28.9 16.6H40.7L42.8 17.8Q41.7 22.9 39.3 27.4Q37 32 33.6 35.7Q36.2 37.7 39.5 39.2Q42.7 40.7 46.2 41.5Q45.8 41.9 45.3 42.7Q44.8 43.5 44.4 44.4Q44.1 45.2 43.9 45.6Q40.4 44.8 37 43Q33.5 41.2 30.4 38.6Q27.6 41 24.2 42.9Q20.8 44.7 16.8 46ZM30.3 32.9Q35.5 27.5 37.7 20.4H26.9Q25.7 22.4 24.2 24.5Q25.3 26.7 26.9 28.9Q28.4 31 30.3 32.9ZM31.2 29Q30.5 27.8 29.1 26.3Q27.7 24.7 26.5 23.7L29.2 21.5Q30.6 22.5 32 24Q33.4 25.5 34.2 26.5Q33.9 26.6 33.3 27.2Q32.7 27.7 32.1 28.2Q31.5 28.8 31.2 29Z"/></svg></span>
</div>`;

export const frame = `${rig}
<header class="brand pl" data-panel>
  <button type="button" class="mark" id="themeBtn" data-act="themes" aria-expanded="false" aria-controls="themeMenu" aria-label="Themes" title="Themes"><i aria-hidden="true"></i></button><b>Jarvis Atlas</b>
  <button type="button" class="src" id="srcBtn" data-act="data" aria-haspopup="dialog" title="Where this data comes from"><i></i><span id="srcName">Sample cluster</span><span id="ctxName">k3s</span></button>
</header>
<div class="themes" id="themeMenu" role="group" aria-label="Themes" hidden></div>

<div class="stack" data-panel>
  <div class="sign pl"><i class="mesh"></i><div data-slot="where"></div><svg viewBox="0 0 296 100" preserveAspectRatio="none" aria-hidden="true">${wire('M34 74C32 86 50 92 62 99', '#c42a1c')}${wire('M262 74C262 88 238 92 230 99', '#c42a1c')}</svg></div>
  <button type="button" class="status" id="statusBtn" data-act="findings" title="What needs attention (W)"></button>
  <div class="kpis" id="kpis"></div>
  <div class="about pl"><div><div data-slot="about"></div><p class="note">Press ↑ or ↓ to change the view.</p></div></div>
  <div class="cam pl" role="toolbar" aria-label="Camera and view">
    ${tool('in', 'Zoom in (wheel)', '<path d="M8 3v10M3 8h10"/>')}${tool('out', 'Zoom out (wheel)', '<path d="M3 8h10"/>')}${tool('home', 'Reset the view (R)', '<path d="M2.5 6V2.5H6M10 2.5h3.5V6M13.5 10v3.5H10M6 13.5H2.5V10"/>')}${tool('focus', 'Fly to the selection (F)', '<circle cx="8" cy="8" r="4.6"/><path d="M8 1.5v3.4M8 11.1v3.4M1.5 8h3.4M11.1 8h3.4"/>', ' disabled')}${tool('xray', 'X-ray: while something is selected, the rest turns see-through (X)', '<circle cx="6" cy="10" r="4"/><circle cx="10" cy="6" r="4"/>', lit)}${tool('labels', 'Labels (L)', '<path d="M2.5 2.5h5.4l5.9 5.9-5.4 5.4-5.9-5.9z"/><path d="M5.6 5.6h.01"/>', lit)}${tool('fx', 'Glow and shadows (E)', '<circle cx="8" cy="8" r="2.4"/><path d="M8 1.8v1.6M8 12.6v1.6M1.8 8h1.6M12.6 8h1.6M3.6 3.6l1.1 1.1M11.3 11.3l1.1 1.1M3.6 12.4l1.1-1.1M11.3 4.7l1.1-1.1"/>', lit)}
  </div>
</div>

<nav class="hang" data-panel aria-label="Elevation and history">
  <span class="nk pl"><button type="button" class="key" id="navBack" data-act="back" title="Back (Alt+←, Backspace, mouse back button)" aria-label="Back" disabled>${PREV}</button></span>
  <div class="views" id="alti" role="group" aria-label="Elevation"></div>
  <span class="nk pl"><button type="button" class="key" id="navFwd" data-act="forward" title="Forward (Alt+→)" aria-label="Forward" disabled>${NEXT}</button></span>
</nav>
<ol class="crumbs" id="crumbs" data-panel></ol>

<div class="tools pl" data-panel>
  <button type="button" class="key age" id="refreshBtn" data-act="refresh" hidden title="Refresh cluster topology snapshot">${icon('<path d="M13 8a5 5 0 1 1-1.5-3.6M13 2.5v3h-3"/>')}<span id="refreshAge"></span></button>
  <button type="button" class="key find" data-act="search" title="Search and commands (⌘K or /)" aria-label="Search">${icon('<circle cx="7" cy="7" r="4.2"/><path d="m10.2 10.2 3.3 3.3"/>')}<span>Search</span><kbd>⌘K</kbd></button>
  <button type="button" class="key" data-act="help" title="Shortcuts and key (?)" aria-label="Help">${icon('<circle cx="8" cy="8" r="6"/><path d="M6.2 6.3a1.9 1.9 0 1 1 2.6 1.8c-.5.2-.8.5-.8 1.1M8 11.3h.01"/>')}</button>
  <button type="button" class="key fold" data-fold="left" title="Hide the controls (\\)" aria-label="Hide controls">${NEXT}</button><button type="button" class="key" id="unfold" data-fold="left" title="Show the controls (\\)" aria-label="Show controls" hidden>${PREV}</button>
</div>
<aside class="insp pl" data-panel aria-label="Inspector" aria-live="polite"><div class="scroll" id="rightBody"></div></aside>
<aside class="ctl" data-panel aria-label="Controls"><div class="scroll" id="leftBody"></div></aside>

<section class="board pl" id="tl" data-panel aria-label="Timeline">
  <div class="tapeh"><h3><button type="button" class="tfold" data-fold="timeline" aria-expanded="true" title="Collapse the timeline, or open it again"><b>Last 5 min <span data-tl="metric"></span></b>${icon('<path d="m4 6 4 4 4-4"/>')}</button></h3><small data-tl="note"></small><div data-slot="replay"></div><i class="slots" aria-hidden="true"></i></div>
  <div class="names" data-tl="names"></div>
  <div class="glass"><div class="track" data-tl="cvw"><canvas></canvas><div class="ph now" data-tl="head"></div><div class="hov" data-tl="hov" hidden></div></div></div>
  <div class="ticks" aria-hidden="true"><span>−5:00</span><span>−4:00</span><span>−3:00</span><span>−2:00</span><span>−1:00</span><span>now</span></div>
  <div class="run"><span class="big pl"><button type="button" class="live" id="live" data-act="live" aria-pressed="true" title="Pause or resume live data (Space)"><span id="liveText">Live</span></button></span>
    <div><button type="button" class="key" data-tl="back" title="Step back 5 s (,)" aria-label="Step back 5 seconds">−5 s</button><button type="button" class="key" data-tl="fwd" title="Step forward 5 s (.)" aria-label="Step forward 5 seconds">+5 s</button><button type="button" class="key" data-tl="live" aria-pressed="true" title="Back to now (End)">Now</button></div></div>
</section>
` + dialogs;
