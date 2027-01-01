// The page: starts everything with one tap, shows the words, and offers typing, holding and reading to whoever needs it.
import { createEar } from './ear.js';
import { createKept } from './kept.js';
import { LINES } from './lines.js';
import { createLink } from './link.js';
import { createSample } from './sample.js';
import { createStage } from './stage.js';
import { createTalk, readBack } from './talk.js';

const $ = id => document.getElementById(id), body = document.body, query = new URLSearchParams(location.search);
const sampling = query.get('source') === 'sample';
const LINGER = 9000;                              // how long the last words stay
const HINTS = { again: 'I didn\u2019t catch that', name: 'Say \u201cJarvis\u201d to interrupt me' };

// Small choices, for this device only.
const keep = { get(key) { try { return localStorage.getItem(key); } catch { return null; } }, set(key, value) { try { localStorage.setItem(key, value); } catch { /* not kept, then */ } } };
let captions = keep.get('captions') !== 'off', silent = keep.get('sound') === 'off', mode = keep.get('mode') ?? 'open', voice = keep.get('voice') ?? '';
$('caption').checked = captions;

let audio = null, talk = null, ear = null, sample = null, needs = null, lost = 0;
let voices = [], speakAs = null, speaks = null;   // whom the speech server lists; who says the fixed lines; and who does now
let library = '';                                 // what the home's library calls itself
let canHear = false, granted = false;              // whether there's a microphone now, and whether there has been one
let newer = false;                                // whether the server has a newer page than this
// Before the tap there is only the figure, resting.
const still = { state: 'asleep', user: 0, voice: 0 };
const stage = createStage($('figure'), () => talk?.now ?? still);
const recording = async name => (await fetch(`sound/${name}.mp3`)).arrayBuffer();
const fetched = Object.keys(LINES).map(name => [name, recording(name).catch(() => null)]);

// ---- starting

async function start() {
  body.dataset.started = 'yes';
  audio = new (window.AudioContext ?? window.webkitAudioContext)({ latencyHint: 'interactive' });
  void audio.resume();                            // inside the tap, or a phone stays silent
  const clips = {};
  await Promise.all(fetched.map(async ([name, early]) => { try { clips[name] = await audio.decodeAudioData(await early ?? await recording(name)); } catch { /* shown, then, not said */ } }));
  if (sampling) sample = await createSample({ audio, onMessage: receive });
  const link = sample ?? createLink(receive, online);
  talk = createTalk({ audio, link, clips, doze: Number(query.get('doze')) * 1000 || undefined });
  speakAs = createKept(audio, clips, () => needs?.voice === 'ok' && talk.now.online && talk.now.floor === 'free' && talk.now.state !== 'hearing');
  talk.voice = voice;
  if (sampling) mode = 'open';                    // nobody holds anything in a recording
  talk.quieten(silent); setMode(mode, false); settle();
  setInterval(() => talk.tick(), 100);
  stayAwake();
  if (sample) { talk.line(true); sample.start(talk); } else link.start(talk.greeting);
  for (let attempt = 0; !ear; attempt++) {
    try { ear = await createEar(audio, talk.bus, frame => talk.frame(frame), () => { if (!document.hidden) void listen(); }, attempt); } catch (error) {
      // Its own files didn't come: that's the line, not the microphone.
      console.warn('no ear yet:', error.message ?? error.type); await sleep(2000);
    }
  }
  if (sample) { sample.person.connect(audio.destination); ear.from(sample.person); canHear = true; settle(); } else await listen();
  // It says it's listening once that's true, unless they've already begun. What's missing is said by receive().
  while (!needs) await sleep(50);
  if (needs.model === 'ok' && !talk.now.deaf && !talk.log.some(({ asked }) => asked)) talk.hello();
  if (sample) void sample.play();
}
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));

// Opens the microphone, at the start and whenever it was lost.
async function listen() {
  const before = canHear;
  if (navigator.audioSession) navigator.audioSession.type = 'play-and-record';
  try {
    const clean = await ear.open();
    canHear = granted = true;
    if (document.hidden) ear.close();
    if (!clean && mode !== 'hold') { setMode('hold', false); talk.say('echo'); }
  } catch (error) {
    console.warn('no microphone:', error.name);
    canHear = false;
    if ((before || !granted) && !(needs && needs.voice !== 'ok')) talk.say('nomic');
    // One that was unplugged, or that another app holds, may come back.
    if (granted) setTimeout(() => { if (!canHear && !document.hidden) void listen(); }, 5000);
  }
  settle();
}
function receive(message) {
  talk.receive(message);
  if (message.t !== 'needs') return;
  const before = needs; needs = message.needs; library = message.library;
  newer = Boolean(message.edition) && message.edition !== document.documentElement.dataset.edition;
  if (needs.voice === 'ok' && !sample) offer(message.voices ?? []);
  settle();
  // An answer on its way finds out for itself what's missing, and a page nobody sees says nothing.
  if (document.hidden || talk.now.floor !== 'free') return;
  const worse = key => needs[key] !== 'ok' && before?.[key] !== needs[key];
  if (worse('voice')) talk.say('neither'); else if (worse('model')) talk.say(needs.model === 'waking' ? 'waking' : 'nomodel');
}
function online(up) {
  talk.line(up);
  clearTimeout(lost);
  const say = () => { if (talk.now.floor === 'sounding') lost = setTimeout(say, 500); else if (!document.hidden) talk.say('lost'); };
  if (!up) lost = setTimeout(say, 2500);
}
// It listens only while there's a microphone, somewhere to send what it hears, and someone looking.
function settle() {
  talk.deafen(!canHear || document.hidden || Boolean(needs && needs.voice !== 'ok'));
  $('mic').hidden = !canHear;
  $('kept').textContent = `Kept only on this page, until you close it.${needs?.knowledge ? ` What I was asked to remember is in ${library || 'your library'}.` : ''}`;
}

async function stayAwake() { try { await navigator.wakeLock?.request('screen'); } catch { /* it dims, then */ } }
document.addEventListener('visibilitychange', () => {
  if (!talk) return;
  settle();
  if (document.hidden) { if (!sample) { talk.hush(); ear?.close(); } return; }
  void audio.resume(); void stayAwake(); talk.wake();
  if (granted && !sample) void listen();
});

// ---- touching, holding, typing

let pressed = 0, finger = null, offered = false;
const holds = () => talk && canHear;
// It's never loaded unasked: a new page needs a tap before it can listen. Where it doesn't sleep, any lull will do.
const offers = () => newer && (talk.now.asleep || (talk.now.state === 'ready' && (talk.now.mode === 'hold' || talk.now.deaf)));
const tapped = () => { if (offered || offers()) location.reload(); else if (talk.now.asleep || talk.now.floor === 'free') talk.wake(); else if (!sample) talk.hush(); };
$('touch').addEventListener('pointerdown', event => {
  if (!talk || pressed) return;
  // After a call or a lock the first touch only brings the sound back.
  if (audio.state !== 'running') { void audio.resume(); return; }
  finger = event.pointerId; $('touch').setPointerCapture(finger); offered = offers();
  pressed = performance.now();
  // Held, it listens for as long as it's held. A tap is something else, unless holding is how one talks here.
  if (holds() && talk.now.mode === 'hold') talk.press(); else setTimeout(() => { if (pressed && holds() && performance.now() - pressed > 240) talk.press(); }, 250);
});
const letGo = event => {
  if (!pressed || (event.pointerId ?? finger) !== finger) return;
  const tap = performance.now() - pressed < 240; pressed = 0;
  talk.release();
  if (tap) tapped();
};
for (const end of ['pointerup', 'pointercancel']) $('touch').addEventListener(end, letGo);
$('touch').addEventListener('contextmenu', event => event.preventDefault());
// The first tap, and later the ones that are no touch: Enter, or a screen reader's.
$('touch').addEventListener('click', event => { if (!audio) { void start(); return; } void audio.resume(); if (talk && !event.detail) tapped(); });
addEventListener('keydown', event => {
  if (!talk || event.target.matches('input, dialog *') || event.ctrlKey || event.metaKey || event.altKey) return;
  if (event.code === 'Space') { if (event.target.matches('button:not(#touch)')) return; event.preventDefault(); if (audio.state !== 'running') void audio.resume(); else if (!event.repeat && holds()) talk.press(); }
  else if (event.key === 'Escape') { if ($('type').hidden) talk.hush(); else type(false); }
  else if (event.key.length === 1 && !event.repeat) type(true);
});
addEventListener('keyup', event => { if (event.code === 'Space') talk?.release(); });
addEventListener('blur', event => { if (event.target === window) { letGo({}); talk?.release(); } });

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

const MODES = { open: 'Listening', name: 'By name', hold: 'Hold to talk' };
function setMode(how, remember = true) {
  mode = how; talk?.mode(how); if (remember) keep.set('mode', how);
  $('mic').textContent = MODES[how]; $('mic').setAttribute('aria-pressed', how !== 'hold');
}
function setSound(off, remember = true) {
  silent = off; talk?.quieten(off); if (remember) keep.set('sound', off ? 'off' : 'on');
  $('sound').toggleAttribute('data-on', !off); $('speaks').checked = !off;
  // Where there's nobody to choose from, the button only turns the sound off and on.
  if (voices.length) { $('sound').setAttribute('aria-haspopup', 'dialog'); $('sound').removeAttribute('aria-pressed'); } else { $('sound').removeAttribute('aria-haspopup'); $('sound').setAttribute('aria-pressed', !off); }
}

// ---- whose voice it is

function offer(list) {
  if (JSON.stringify(list) !== JSON.stringify(voices)) { voices = list; setSound(silent, false); choices(); if (!list.length) $('voices').close(); }
  // One that's gone may be back one day. Until then the server speaks in its own.
  const who = list.some(({ id }) => id === voice) ? voice : '';
  if (who !== speaks) void speakAs(speaks = who);
}
function choices() {
  const several = new Set(voices.map(({ model }) => model)).size > 1, add = (tag, props, ...inside) => { const it = Object.assign(document.createElement(tag), props); it.append(...inside); return it; };
  $('speakers').replaceChildren(...[{ id: '', name: 'The usual voice' }, ...voices].map(({ id, name, model }) => {
    const pick = add('button', { type: 'button', className: 'pick', value: id }, add('span', { textContent: name }), ...(several && model ? [' ', add('small', { textContent: model })] : [])), hear = add('button', { type: 'button', className: 'hear', textContent: 'Hear', ariaLabel: `Hear ${name}` });
    pick.addEventListener('click', () => { voice = id; keep.set('voice', id); talk.speakAs(id); offer(voices); chosen(); });
    hear.addEventListener('click', async () => { void audio.resume(); if (silent) setSound(false); hear.textContent = 'Listen\u2026'; hear.textContent = await talk.hear(id) ? 'Hear' : 'No sound'; });
    return add('li', {}, pick, hear);
  }));
  chosen();
}
function chosen() { const now = voices.some(({ id }) => id === voice) ? voice : ''; for (const pick of $('speakers').querySelectorAll('.pick')) pick.setAttribute('aria-pressed', pick.value === now); }
$('speaks').addEventListener('change', event => setSound(!event.target.checked));
$('voices').addEventListener('click', event => { if (event.target === $('voices') || event.target === $('enough')) $('voices').close(); });
// The button that says "Hold to talk" can be held too. A tap on it changes the way of talking.
let heldAt = 0;
$('mic').addEventListener('pointerdown', event => { heldAt = 0; if (mode !== 'hold' || !holds()) return; heldAt = performance.now(); $('mic').setPointerCapture(event.pointerId); void audio.resume(); talk.press(); });
for (const end of ['pointerup', 'pointercancel']) $('mic').addEventListener(end, () => { if (heldAt) talk.release(); });
$('mic').addEventListener('contextmenu', event => event.preventDefault());
$('mic').addEventListener('click', () => { if (heldAt && performance.now() - heldAt > 240) return; const ways = Object.keys(MODES); setMode(ways[(ways.indexOf(mode) + 1) % ways.length]); $('touch').focus({ preventScroll: true }); });
$('sound').addEventListener('click', () => { if (!voices.length) { setSound(!silent); return; } $('voices').showModal(); $('speakers').querySelector('[aria-pressed="true"]').focus(); });
setMode(mode, false); setSound(silent, false);

$('read').addEventListener('click', () => { list(); $('log').showModal(); $('lines').scrollTop = 1e6; });
$('close').addEventListener('click', () => $('log').close());
$('caption').addEventListener('change', event => { captions = event.target.checked; keep.set('captions', captions ? 'on' : 'off'); });
function list() {
  const row = (kind, text) => { const li = document.createElement('li'); li.className = kind; li.textContent = text; return li; };
  $('lines').replaceChildren(...readBack(talk.log).map(([kind, text]) => row(kind, text)));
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
let shown = '', question = '', until = 0, unheard = false, aloud = { id: 0, parts: 0 };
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
    until = t + LINGER; unheard = said.parts.some(part => !part.sound);
    // A screen reader reads each piece as it's added, if it comes without a sound of its own.
    if (aloud.id !== said.id) { aloud = { id: said.id, parts: 0 }; $('aloud').replaceChildren(); }
    for (; aloud.parts < said.parts.length; aloud.parts++) if (silent || !said.parts[aloud.parts].sound) $('aloud').append(Object.assign(document.createElement('p'), { textContent: said.parts[aloud.parts].text }));
  } else if (now.state === 'hearing' || now.state === 'thinking') { if (shown) { shown = ''; $('answer').textContent = ''; } until = t + LINGER; }
  // Where it has it from, once it's known, for as long as the answer stands there.
  const from = said?.parts.length ? talk.log.find(({ id }) => id === said.id)?.from ?? '' : shown ? $('from').textContent : '';
  if ($('from').textContent !== from) $('from').textContent = from;
  if (question !== talk.heard.text) { question = talk.heard.text; $('asked').textContent = question.length > 60 ? `\u2026${question.slice(-60).replace(/^\S*/, '')}` : question; }
  // What can't be heard is shown, whether or not they want to read along.
  const gone = t > until || !(captions || silent || unheard);
  $('asked').classList.toggle('gone', gone); $('answer').classList.toggle('gone', gone); $('from').classList.toggle('gone', gone);
  hint(gone);
}
function hint(room = true) {
  const now = talk?.now;
  let text = '';
  if (!talk) text = audio ? 'One moment' : 'Tap to start';
  else if (audio.state !== 'running') text = 'Tap to go on';
  else if (!now.online) text = talk.waiting ? 'Looking for home, then I\u2019ll ask' : 'Looking for home\u2026';
  else if (now.hint) text = HINTS[now.hint];
  else if (room && offers()) text = 'There\u2019s a newer me. Tap to load it';
  else if (room && now.state === 'trouble') text = needs?.model === 'waking' ? LINES.waking : LINES.nomodel;
  else if (room && now.state === 'ready') text = !canHear || now.deaf ? 'Type to me' : now.mode === 'hold' ? 'Hold me while you talk' : talk.log.some(({ asked }) => asked) ? '' : `Go ahead, I\u2019m listening${needs?.knowledge ? '. Or say \u201cJarvis, remember that\u2026\u201d' : ''}`;
  else if (now.state === 'asleep') text = now.mode === 'hold' || now.deaf ? 'Tap me' : 'Say \u201cJarvis\u201d, or tap me';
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
