// The page: starts everything with one tap, shows the words, and offers typing, holding and reading to whoever needs it.
import { createEar } from './ear.js';
import { LINES } from './lines.js';
import { createLink } from './link.js';
import { createSample } from './sample.js';
import { createStage } from './stage.js';
import { createTalk } from './talk.js';

const $ = id => document.getElementById(id), body = document.body, query = new URLSearchParams(location.search);
const sampling = query.get('source') === 'sample';
const LINGER = 9000;                              // how long the last words stay

// Small choices, for this device only.
const keep = { get(key) { try { return localStorage.getItem(key); } catch { return null; } }, set(key, value) { try { localStorage.setItem(key, value); } catch { /* not kept, then */ } } };
let captions = keep.get('captions') !== 'off', silent = keep.get('sound') === 'off', mode = keep.get('mode') ?? 'open';
$('caption').checked = captions;

let audio = null, talk = null, ear = null, sample = null, waking = null, canHear = false, needs = null, lost = 0;
// Before the tap there is only the figure, resting.
const still = { state: 'asleep', user: 0, voice: 0 };
const stage = createStage($('figure'), () => talk?.now ?? still);
const fetched = Object.keys(LINES).map(async name => [name, await (await fetch(`sound/${name}.mp3`)).arrayBuffer()]);

// ---- starting

async function start() {
  body.dataset.started = 'yes';
  audio = new (window.AudioContext ?? window.webkitAudioContext)({ latencyHint: 'interactive' });
  void audio.resume();                            // inside the tap, or a phone stays silent
  audio.onstatechange = () => { if (audio.state !== 'running' && !document.hidden) hint(); };
  const clips = {};
  await Promise.all(fetched.map(each => each.then(async ([name, bytes]) => { clips[name] = await audio.decodeAudioData(bytes); }).catch(() => {})));
  if (sampling) sample = await createSample({ audio, onMessage: receive });
  const link = sample ?? createLink(receive, online);
  talk = createTalk({ audio, link, clips, doze: Number(query.get('doze')) * 1000 || undefined });
  talk.quieten(silent);
  try {
    ear = await createEar(audio, talk.bus, frame => talk.frame(frame));
    if (sample) { sample.person.connect(audio.destination); ear.from(sample.person); canHear = true; } else canHear = await listen();
  } catch (error) { console.warn('no microphone:', error.name, error.message); canHear = false; }
  setMode(canHear || sampling ? mode : 'open', false);
  link.start(sample ? talk : talk.greeting);
  setInterval(() => talk.tick(), 100);
  stayAwake();
  // What's missing decides what it says first.
  for (let i = 0; i < 20 && !needs; i++) await new Promise(resolve => setTimeout(resolve, 50));
  settle();
  if (!talk.said) { if (canHear) talk.hello(); else talk.say('nomic'); }
  if (sample) void sample.play();
}
async function listen() {
  if (navigator.audioSession) navigator.audioSession.type = 'play-and-record';
  const clean = await ear.open();
  if (!clean && mode === 'open') { setMode('hold', false); talk.say('echo'); }
  return true;
}
function receive(message) {
  talk.receive(message);
  if (message.t !== 'needs') return;
  const before = needs; needs = message.needs;
  settle();
  const worse = key => needs[key] !== 'ok' && before?.[key] !== needs[key];
  if (worse('voice')) talk.say(canHear ? 'neither' : 'novoice'); else if (worse('model')) talk.say('nomodel');
}
function online(up) {
  talk.line(up);
  clearTimeout(lost);
  if (!up) lost = setTimeout(() => talk.say('lost'), 2500);
}
// It listens only while there's a microphone, somewhere to send what it hears, and someone looking.
function settle() {
  talk.deafen(!canHear || document.hidden || Boolean(needs && needs.voice !== 'ok'));
  $('mic').hidden = !canHear;
}

async function stayAwake() {
  try { waking = await navigator.wakeLock?.request('screen'); } catch { waking = null; }
}
document.addEventListener('visibilitychange', async () => {
  if (!talk) return;
  settle();
  if (document.hidden) { if (!sample) { talk.hush(); ear?.close(); } return; }
  void audio.resume(); void stayAwake();
  if (canHear && !sample) try { await ear.open(); } catch { canHear = false; }
  settle();
});

// ---- touching, holding, typing

let pressed = 0;
const holds = () => talk && canHear;
$('touch').addEventListener('pointerdown', event => {
  if (!talk) return;
  void audio.resume();
  $('touch').setPointerCapture(event.pointerId);
  pressed = performance.now();
  // Held, it listens for as long as it's held. A tap is something else, unless holding is how one talks here.
  if (holds() && talk.now.mode === 'hold') talk.press(); else setTimeout(() => { if (pressed && holds() && performance.now() - pressed > 240) talk.press(); }, 250);
});
const letGo = () => {
  if (!pressed) return;
  const tap = performance.now() - pressed < 240; pressed = 0;
  talk.release();
  if (!tap) return;
  if (talk.now.asleep) talk.wake(); else if (talk.now.floor !== 'free') talk.hush();
};
$('touch').addEventListener('pointerup', letGo);
$('touch').addEventListener('pointercancel', letGo);
$('touch').addEventListener('contextmenu', event => event.preventDefault());
$('touch').addEventListener('click', () => { if (!audio) void start(); });
addEventListener('keydown', event => {
  if (!talk || event.target.matches('input, dialog *') || event.ctrlKey || event.metaKey || event.altKey) return;
  if (event.code === 'Space' && !event.target.matches('nav button')) { event.preventDefault(); if (!event.repeat && holds()) talk.press(); }
  else if (event.key === 'Escape') { if ($('type').hidden) talk.hush(); else type(false); }
  else if (event.key.length === 1 && !event.repeat) type(true);
});
addEventListener('keyup', event => { if (event.code === 'Space') talk?.release(); });

function type(open) {
  $('type').hidden = !open; body.classList.toggle('typing', open); $('typing').setAttribute('aria-expanded', open);
  if (open) $('line').focus(); else { $('line').blur(); $('touch').focus({ preventScroll: true }); }
}
$('typing').addEventListener('click', () => type(true));
$('line').addEventListener('keydown', event => { if (event.key === 'Escape') type(false); });
$('line').addEventListener('blur', () => setTimeout(() => { if (!$('line').value && !$('type').contains(document.activeElement)) type(false); }, 150));
$('type').addEventListener('submit', event => {
  event.preventDefault();
  const text = $('line').value.trim();
  if (text) { $('line').value = ''; void audio.resume(); talk.type(text); }
});

function setMode(how, remember = true) {
  mode = how; talk?.mode(how); if (remember) keep.set('mode', how);
  $('mic').textContent = how === 'open' ? 'Listening' : 'Hold to talk'; $('mic').setAttribute('aria-pressed', how === 'open');
}
function setSound(off, remember = true) {
  silent = off; talk?.quieten(off); if (remember) keep.set('sound', off ? 'off' : 'on');
  $('sound').setAttribute('aria-pressed', !off);
}
$('mic').addEventListener('click', () => setMode(mode === 'open' ? 'hold' : 'open'));
$('sound').addEventListener('click', () => setSound(!silent));
setMode(mode, false); setSound(silent, false);

$('read').addEventListener('click', () => { list(); $('log').showModal(); $('lines').scrollTop = 1e6; });
$('close').addEventListener('click', () => $('log').close());
$('caption').addEventListener('change', event => { captions = event.target.checked; keep.set('captions', captions ? 'on' : 'off'); });
function list() {
  const row = (kind, text) => { const li = document.createElement('li'); li.className = kind; li.textContent = text; return li; };
  $('lines').replaceChildren(...talk.log.flatMap(({ asked, answer }) => [asked && row('asked', asked), answer && row('answer', answer)].filter(Boolean)));
}

// ---- the words

// The stretch of an answer that's on screen: a sentence or so, whichever is being said.
function stretch(parts) {
  let group = [], length = 0;
  for (const part of parts) {
    if (length && length + part.text.length > 100) { if (group.some(each => each.done < 1)) break; group = []; length = 0; }
    group.push(part); length += part.text.length;
  }
  return group;
}
let shown = '', question = '', until = 0, aloud = '';
function words() {
  const now = talk.now, said = talk.said, t = performance.now();
  if (now.mode !== mode) setMode(now.mode, false);   // it found that it hears itself
  body.dataset.state = now.state;
  if (said?.parts.length) {
    const group = stretch(said.parts), text = group.map(part => part.text).join(' ');
    if (text !== shown) { shown = text; $('answer').replaceChildren(...text.split(/\s+/).flatMap(word => { const span = document.createElement('span'); span.textContent = word; return [span, ' ']; })); }
    let index = 0;
    const spans = $('answer').children;
    for (const part of group) { const count = part.text.split(/\s+/).length, upTo = part.done >= 1 ? count : Math.ceil(part.done * count); for (let i = 0; i < count; i++, index++) spans[index]?.classList.toggle('said', i < upTo); }
    until = t + LINGER;
    const whole = said.parts.map(part => part.text).join(' ');
    if (whole !== aloud) { aloud = whole; if (silent) $('aloud').textContent = whole; }
  } else if (now.state === 'hearing' || now.state === 'thinking') { if (shown) { shown = ''; $('answer').textContent = ''; } until = t + LINGER; }
  if (question !== talk.heard.text) { question = talk.heard.text; $('asked').textContent = question.length > 60 ? `\u2026${question.slice(-60).replace(/^\S*/, '')}` : question; }
  const gone = t > until || !captions;
  $('asked').classList.toggle('gone', gone); $('answer').classList.toggle('gone', gone);
  hint(gone);
}
function hint(room = true) {
  const now = talk?.now;
  let text = '';
  if (!talk) text = audio ? 'One moment' : 'Tap to start';
  else if (audio.state !== 'running') text = 'Tap to go on';
  else if (!now.online) text = 'Looking for home\u2026';
  else if (needs?.model === 'waking' ) text = LINES.waking;
  else if (room && now.state === 'trouble') text = LINES.nomodel;
  else if (room && now.state === 'ready') text = !canHear || now.deaf ? 'Type to me' : now.mode === 'hold' ? 'Hold me while you talk' : talk.log.some(({ asked }) => asked) ? '' : 'Go ahead, I\u2019m listening';
  else if (now.state === 'asleep') text = 'Say \u201cJarvis\u201d, or tap me';
  if ($('hint').textContent !== text) $('hint').textContent = text;
}
let moved = 0;
for (const event of ['pointermove', 'pointerdown', 'keydown', 'focusin']) addEventListener(event, () => { moved = performance.now(); }, { passive: true });
(function show() {
  requestAnimationFrame(show);
  if (talk) words(); else hint();
  body.classList.toggle('still', performance.now() - moved > 8000);
})();
body.dataset.started = 'no';

if (query.has('timings')) {
  $('timings').hidden = false;
  setInterval(() => {
    if (!talk) return;
    const costs = [...stage.costs].sort((a, b) => a - b);
    $('timings').textContent = ['heard you stop to first sound, ms', ...talk.timings.slice(-6).map(({ gap, over, words: text, first, piece, sound }) => `${gap}  (turn over ${over ?? '-'}, words ${text ?? '-'}, model ${first ?? '-'}, first piece ${piece ?? '-'}, voice ${sound ?? '-'})`), `figure ${costs[costs.length >> 1]?.toFixed(1)} ms, ${Math.round(stage.scale * 100)}% size`].join('\n');
  }, 500);
}
if (query.has('timings') || sampling) window.jarvis = { get talk() { return talk; }, stage };
