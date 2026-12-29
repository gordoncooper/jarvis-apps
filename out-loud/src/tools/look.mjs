// Writes test/look.html: the figure as it ships and nothing else, in one file that opens without a server.
//   node src/tools/look.mjs        after a change to the page's figure.js, paper.js, stage.js or page.css
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const page = new URL('../src/page/', import.meta.url), target = new URL('../test/look.html', import.meta.url);
const read = name => readFileSync(new URL(name, page), 'utf8');

// A module as a function that gets what it imports and gives what it exports. A page opened from a disk may load none.
function module_(name) {
  const given = [], out = [], code = read(`${name}.js`)
    .replace(/^import \{ (.+) \} from '\.\/(\w+)\.js';\n/gm, (_, names, from) => { given.push(`const { ${names} } = ${from}_;\n`); return ''; })
    .replace(/^export function (\w+)/gm, (_, one) => { out.push(one); return `function ${one}`; })
    .replace(/^export const (.+)$/gm, (_, line) => { out.push(...[...line.matchAll(/(?:^|, )(\w+) = /g)].map(([, one]) => one)); return `const ${line}`; });
  return `const ${name}_ = (() => {\n${given.join('')}${code}return { ${out.join(', ')} };\n})();\n`;
}

export function look() {
  const css = read('page.css').replace(/^@font-face.*\n/m, '');
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<title>Jarvis out loud: its look</title>
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<!-- Written by src/tools/look.mjs: do not edit. -->
<style>
${css}
#touch { cursor: default; }
#tools button[aria-pressed="true"] { color: var(--paper); }
#read-out { position: fixed; top: env(safe-area-inset-top); left: 0; padding: .7rem .9rem; font: 13px/1.5 ui-monospace, monospace; color: var(--dim); white-space: pre; }
</style>
</head>
<body>
<div id="figure"></div>
<div id="touch"></div>
<div id="foot">
<section id="words"><p id="answer"></p><p id="hint"></p></section>
<nav id="tools" aria-label="States"></nav>
</div>
<pre id="read-out"></pre>
<script type="module">
${['paper', 'figure', 'stage'].map(module_).join('')}
const SAID = {
  asleep: ['', 'Say \\u201cJarvis\\u201d, or tap me'], ready: ['', 'Go ahead, I\\u2019m listening'], hearing: ['', ''], thinking: ['', ''],
  speaking: ['Roast a big tray of vegetables, and there\\u2019s dinner for tomorrow too.', ''], trouble: ['', 'I can\\u2019t think right now. I\\u2019ll keep trying'],
}, ROUND = [['asleep', 5], ['ready', 5], ['hearing', 6], ['thinking', 4], ['speaking', 8], ['ready', 4], ['trouble', 7]];
const $ = id => document.getElementById(id), still = { state: 'ready', user: 0, voice: 0 }, buttons = {};
let round = null;

// A made-up voice: syllables of all sizes, four or five a second, in phrases with a breath between them.
const chance = n => { const x = Math.sin(n * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); };
function voice(t) {
  const at = t * 4.6 + 0.5 * Math.sin(t * 2.1), n = Math.floor(at), part = at - n, phrase = Math.sin(t * 1.15) + 0.45 * Math.sin(t * 2.7 + 1);
  return phrase < -0.75 ? 0 : (0.25 + 0.75 * chance(n)) * Math.pow(Math.sin(Math.PI * Math.min(1, part * 1.25)), 0.8);
}

function show(state) {
  still.state = state; document.body.dataset.state = state;
  [$('answer').textContent, $('hint').textContent] = SAID[state];
  for (const name in buttons) buttons[name].setAttribute('aria-pressed', name === (round ? 'round' : state));
}
function add(name, text, press) { const b = document.createElement('button'); b.type = 'button'; b.textContent = text; b.addEventListener('click', press); $('tools').append(b); buttons[name] = b; }
const NAMES = { asleep: 'Asleep', ready: 'Your turn', hearing: 'Hearing you', thinking: 'Thinking', speaking: 'Speaking', trouble: 'Trouble' };
for (const state in NAMES) add(state, NAMES[state], () => { round = null; show(state); });
add('round', 'All in turn', () => { round = round ? null : { k: 0, since: performance.now() }; show(ROUND[0][0]); });
addEventListener('keydown', event => { const state = Object.keys(NAMES)[Number(event.key) - 1]; if (state) { round = null; show(state); } else if (event.key === 'h') $('read-out').hidden = !$('read-out').hidden; });

const stage = stage_.createStage($('figure'), () => {
  const t = performance.now() / 1000;
  if (round && performance.now() - round.since > ROUND[round.k][1] * 1000) { round.k = (round.k + 1) % ROUND.length; round.since = performance.now(); show(ROUND[round.k][0]); }
  still.voice = still.state === 'speaking' ? voice(t) : 0; still.user = still.state === 'hearing' ? 0.3 + 0.7 * voice(t + 40) : 0.1;
  return still;
});
show('ready');

let frames = 0, since = performance.now();
setInterval(() => {
  const now = performance.now(), rate = (stage.frames - frames) * 1000 / (now - since), costs = [...stage.costs].sort((a, b) => a - b), [all, own] = stage.points; frames = stage.frames; since = now;
  $('read-out').textContent = [
    \`\${stage.size.join(' x ')} points, \${(all / 1e6).toFixed(1)} million\`,
    \`the paper at \${Math.round(stage.scale * 100)}%, \${(own / 1e6).toFixed(1)} million\${stage.lean ? ', with less light' : ''}\`,
    stage.still ? 'no graphics chip: a picture for each state' : \`\${Math.round(rate)} frames a second\${['ready', 'asleep', 'trouble'].includes(still.state) ? ', 60 once it moves' : ''}\`,
    \`script \${costs[costs.length >> 1]?.toFixed(1) ?? '-'} ms, at worst \${costs[Math.floor(costs.length * 0.98)]?.toFixed(1) ?? '-'}\`,
    stage.chip === null ? 'graphics: the browser doesn\\u2019t say' : \`graphics \${stage.chip.toFixed(1)} ms\`,
  ].join('\\n');
}, 1000);
</script>
</body>
</html>
`;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) writeFileSync(target, look());
