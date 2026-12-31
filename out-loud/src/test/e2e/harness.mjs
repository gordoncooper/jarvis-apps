// A browser with someone in the room: their recorded speech is its microphone, its speaker can leak back into it, and
// both are measured on one clock.
import { spawn } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { createResampler } from '../../src/page/pcm.js';

// As the server reads it: 16-bit, one channel, its header 44 bytes long.
const unwav = bytes => { const view = new DataView(bytes.buffer); return { rate: view.getUint32(24, true), pcm: new Int16Array(bytes.buffer.slice(44)) }; };
const { chromium } = createRequire(import.meta.url)('playwright');
export const APP = new URL('../..', import.meta.url).pathname, BUN = process.env.BUN ?? 'bun';
export const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));

export async function home({ needs = ['MODEL', 'VOICE', 'CLUSTER'], port = 8100 } = {}) {
  const run = (file, env) => spawn(BUN, [APP + file], { env: { ...process.env, ...env }, stdio: ['ignore', 'inherit', 'inherit'] });
  const at = port + 1, standin = run('test/standin.ts', { PORT: at });
  // The real Recall, with the made-up house in it.
  const recall = needs.includes('KNOWLEDGE') ? spawn(BUN, [`${APP}test/home.ts`], { stdio: ['ignore', 'pipe', 'inherit'] }) : null, shelf = recall && JSON.parse(await new Promise(done => { let said = ''; recall.stdout.on('data', part => { said += part; const line = said.split('\n').find(each => each.startsWith('{') && each.endsWith('}')); if (line) done(line); }); }));
  const where = { MODEL: `model.localhost:${at}`, VOICE: `voice.localhost:${at}`, CLUSTER: `127.0.0.1:${at}`, ...(shelf ? { KNOWLEDGE: new URL(shelf.house).host } : {}) };
  let app;
  const up = async url => { for (let i = 0; i < 100; i++) { try { if ((await fetch(url)).ok) return; } catch { /* not yet */ } await sleep(50); } throw new Error(`${url} never came up`); };
  const start = async () => { app = run('src/server.ts', { PORT: port, ...Object.fromEntries(Object.entries(where).map(([name, value]) => [name, needs.includes(name) ? value : `${name.toLowerCase()}.invalid`])) }); await up(`http://127.0.0.1:${port}/healthz`); };
  await up(`http://127.0.0.1:${at}/health`); await start();
  const ask = async (path, body) => { const answer = await fetch(`http://127.0.0.1:${at}${path}`, body === undefined ? {} : { method: 'POST', body: JSON.stringify(body) }); return path === '/log' ? answer.json() : null; };
  return {
    url: `http://localhost:${port}/`, pace: paces => ask('/pace', paces), says: (...list) => ask('/say', list), knows: names => ask('/knows', names), hears: words => ask('/hears', words), log: () => ask('/log'),
    // What its voice makes of a text, at this rate.
    async speech(text, rate) { const { pcm, rate: from } = unwav(new Uint8Array(await (await fetch(`http://127.0.0.1:${at}/whole`, { method: 'POST', body: JSON.stringify({ input: text }) })).arrayBuffer())); return createResampler(from, rate)(pcm, true); },
    // What it was told, as it stands in Recall; and Recall going away.
    told: async () => (await (await fetch(shelf.house, { method: 'POST', body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'list', arguments: { source: 'told to jarvis' } } }) })).json()).result.structuredContent.docs.map(({ title }) => title), shut: () => { recall.kill(); },
    stop: () => { app.kill(); }, start, close() { app.kill(); standin.kill(); recall?.kill(); },
  };
}

const clip = name => readFileSync(`${APP}test/clips/${name}.wav`).toString('base64');

// Runs in the page before anything of its own: one clock, the person, the speaker, and the leak between them.
function room({ leak, mic }) {
  const Real = window.AudioContext, room = window.room = { mic: [], out: [], voice: [], gain: leak, clips: {} };
  window.AudioContext = class extends Real {
    constructor(options) {
      super({ ...options, sampleRate: 48000 });    // three times the stand-in's, so a stretch cut off anywhere is still the same samples
      const real = this.destination, speaker = this.createGain(), listen = this.createAnalyser(); listen.fftSize = 1024; speaker.connect(real); speaker.connect(listen);
      room.audio = this; room.speaker = speaker; room.person = this.createGain(); room.sent = this.createMediaStreamDestination(); room.person.connect(room.sent);
      const noise = super.createBufferSource(), hiss = this.createBuffer(1, this.sampleRate, this.sampleRate); hiss.getChannelData(0).forEach((_, i, all) => { all[i] = (Math.random() - 0.5) * 0.004; }); noise.buffer = hiss; noise.loop = true; noise.connect(room.sent); noise.start();
      const delay = this.createDelay(1), wall = this.createBiquadFilter(), back = room.back = this.createGain(); delay.delayTime.value = 0.09; wall.frequency.value = 3000; back.gain.value = leak; speaker.connect(delay).connect(wall).connect(back).connect(room.sent);
      const heard = this.createAnalyser(); heard.fftSize = 1024; room.person.connect(heard);
      const wave = new Float32Array(1024), loud = node => { node.getFloatTimeDomainData(wave); let sum = 0; for (const x of wave.subarray(512)) sum += x * x; return Math.sqrt(sum / 512); };
      setInterval(() => { const t = performance.now(); room.mic.push([t, loud(heard)]); room.out.push([t, loud(listen)]); }, 5);
      Object.defineProperty(this, 'destination', { get: () => speaker });
    }
    // When Jarvis's voice starts, which the tap that fills a wait isn't.
    createBufferSource() {
      const sound = super.createBufferSource(), start = sound.start.bind(sound);
      sound.start = (when = 0, ...more) => { if (!sound.theirs) room.voice.push(performance.now() + Math.max(0, when - this.currentTime) * 1000); start(when, ...more); };
      return sound;
    }
  };
  // `fall`: so much softer after its first three seconds, in dB.
  room.say = (name, fall = 0) => new Promise(async done => {
    room.clips[name] ??= await room.audio.decodeAudioData(Uint8Array.from(atob(room.data[name]), x => x.charCodeAt(0)).buffer);
    const sound = room.audio.createBufferSource(); sound.buffer = room.clips[name]; sound.theirs = true; const voice = room.audio.createGain(); voice.gain.setTargetAtTime(10 ** (-fall / 20), room.audio.currentTime + 3, 0.2); sound.connect(voice).connect(room.person); sound.onended = () => done(performance.now()); sound.start();
  });
  // A television, going round with this much quiet between its sentences, until it's off.
  room.tv = async (names, gap, gain = 1) => {
    const set = room.set = room.audio.createGain(); set.gain.value = gain; set.connect(room.person);
    for (let n = 0; room.set === set; n++) await new Promise(async done => {
      const name = names[n % names.length], sound = room.audio.createBufferSource(); sound.theirs = true;
      sound.buffer = room.clips[name] ??= await room.audio.decodeAudioData(Uint8Array.from(atob(room.data[name]), x => x.charCodeAt(0)).buffer);
      sound.connect(set); sound.onended = () => setTimeout(done, gap); sound.start();
    });
  };
  // A cough: two bursts of noise with a little voice in them. Not one the detector takes for speech, so also a worse one, a growl.
  room.noise = (ms, voiced) => { const { audio } = room, n = audio.sampleRate * ms / 1000, buffer = audio.createBuffer(1, n, audio.sampleRate), data = buffer.getChannelData(0); let y = 0; for (let i = 0; i < n; i++) { const t = i / audio.sampleRate; y += 0.3 * (Math.random() * 2 - 1 - y); data[i] = (y + (voiced ? 0.5 * Math.sign(Math.sin(2 * Math.PI * 140 * t)) * (1 + Math.sin(2 * Math.PI * 700 * t)) : 0)) * 0.5 * Math.exp(-t * 6); } const sound = audio.createBufferSource(); sound.buffer = buffer; sound.theirs = true; sound.connect(room.person); sound.start(); };
  navigator.mediaDevices.getUserMedia = async () => { if (!mic) throw new DOMException('Permission denied', 'NotAllowedError'); return room.stream = room.sent.stream.clone(); };
}

// Everything the page plays, sample by sample. The page's rules leave no room for that, so `visit` gets `bypassCSP`.
const TAP = `registerProcessor('tap', class extends AudioWorkletProcessor { process([[sound]]) { this.port.postMessage(sound ? sound.slice() : new Float32Array(128)); return true; } });`;
const record = async page => {
  await page.evaluate(async code => { const { audio, speaker } = room, played = room.played = []; await audio.audioWorklet.addModule(URL.createObjectURL(new Blob([code], { type: 'text/javascript' }))); const tap = new AudioWorkletNode(audio, 'tap'); tap.port.onmessage = ({ data }) => played.push(data); speaker.connect(tap).connect(audio.createMediaStreamDestination()); }, TAP);
};
const played = async page => { const [rate, text] = await page.evaluate(async () => { const bytes = new Uint8Array(await new Blob(room.played).arrayBuffer()); let text = ''; for (let i = 0; i < bytes.length; i += 32768) text += String.fromCharCode(...bytes.subarray(i, i + 32768)); return [room.audio.sampleRate, btoa(text)]; }), bytes = Buffer.from(text, 'base64'); return { rate, sound: new Float32Array(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.length)) }; };

// Holds what was played against what the voice made. Returns where the two part, in seconds of that speech: how long it
// waited there, and how loud the speech is in the 20 ms before. Nothing is left out or said twice if `whole`. `from`, `to`:
// which stretch of what was played that is.
export function seams({ rate, sound }, speech, from = 0) {
  const loudest = speech.reduce((most, x) => Math.max(most, Math.abs(x)), 0), start = speech.findIndex(x => Math.abs(x) > loudest * 0.1), CLOSE = 0.004;
  let end = speech.length; while (Math.abs(speech[end - 1]) < loudest * 0.02) end--;
  // Where the speech from `at` on is in what was played, from `from` on.
  const find = (at, from) => { for (let lag = from; lag + 1200 < sound.length; lag++) { let n = 0; while (n < 1200 && Math.abs(sound[lag + n] - speech[at + n]) < CLOSE) n++; if (n === 1200) return lag - at; } return null; };
  const parts = []; let lag = find(start, from), at = start;
  if (lag === null) return { whole: false, parts, worst: 1 };
  let worst = 0;
  for (; at < end; at++) {
    const off = Math.abs(sound[at + lag] - speech[at]);
    if (off < CLOSE) { worst = Math.max(worst, off); continue; }
    // It goes on with the next sound there is. Quiet that it waited through may be missing.
    let on = at; while (on < end && Math.abs(speech[on]) < loudest * 0.02) on++;
    let loud = 0; for (let i = Math.max(0, at - rate / 50); i <= at; i++) loud = Math.max(loud, Math.abs(speech[i]));
    const next = find(on, at + lag); parts.push({ at: +(at / rate).toFixed(2), waited: next === null ? null : Math.round((next + on - lag - at) / rate * 1000), loud: +(loud / loudest).toFixed(3) });
    if (next === null) return { whole: false, parts, worst };
    lag = next; at = on;
  }
  return { whole: true, parts, worst: +worst.toFixed(5), to: at + lag };
}

// Where the processor has to draw, it takes so much of it that a scene would time the drawing and not the talking.
function noFigure() { const real = HTMLCanvasElement.prototype.getContext; HTMLCanvasElement.prototype.getContext = function (kind, options) { const gl = real.call(this, kind, options), named = gl?.getExtension?.('WEBGL_debug_renderer_info'); return named && /swiftshader|llvmpipe|software/i.test(gl.getParameter(named.UNMASKED_RENDERER_WEBGL)) ? null : gl; }; }

export async function visit(browser, url, { leak = 0, mic = true, clips = [], viewport = { width: 800, height: 1280 }, query = '?timings', figure = false, ...context } = {}) {
  const page = await (await browser.newContext({ viewport, ...context })).newPage(), complaints = [];
  page.on('pageerror', error => complaints.push(error.message)); page.on('console', message => { if (['error', 'warning'].includes(message.type()) && !/GL Driver|no figure: no WebGL/.test(message.text())) complaints.push(message.text()); });
  page.setDefaultTimeout(20_000);
  if (!figure) await page.addInitScript(noFigure);
  if (!query.includes('sample')) { await page.addInitScript(room, { leak, mic }); await page.addInitScript(data => { window.room.data = data; }, Object.fromEntries(clips.map(name => [name, clip(name)]))); }
  await page.goto(url + query);
  const it = {
    page, complaints,
    start: async () => { await page.click('#touch'); await page.waitForFunction(() => window.jarvis?.talk?.log.length); },
    now: () => page.evaluate(() => { const { state, asleep, mode, floor } = jarvis.talk.now; return { state, asleep, mode, floor }; }),
    log: () => page.evaluate(() => jarvis.talk.log.map(({ asked, answer }) => [asked, answer])),
    state: (state, timeout) => page.waitForFunction(state => jarvis.talk?.now.state === state, state, { timeout, polling: 20 }),
    quiet: async () => { await page.waitForFunction(() => jarvis.talk.now.floor === 'free' && !jarvis.talk.said && ['ready', 'asleep', 'trouble'].includes(jarvis.talk.now.state), null, { polling: 30 }); },
    say: (name, fall) => page.evaluate(([name, fall]) => room.say(name, fall), [name, fall]),
    tv: (gap, gain) => page.evaluate(([gap, gain]) => { void room.tv(['tv-rain', 'tv-letter', 'tv-football'], gap, gain); }, [gap, gain]), tvOff: () => page.evaluate(() => { room.set?.disconnect(); room.set = null; }),
    talks: async () => { await page.waitForFunction(() => jarvis.talk.now.state === 'speaking', null, { polling: 10 }); },
    // Its fixed lines have been spoken, in the server's own voice or this one.
    kept: async (voice = '') => { while (!await page.evaluate(async voice => { const { LINES } = await import('/lines.js'); return (await (await caches.open('lines')).keys()).filter(({ url }) => new URL(url).searchParams.get('voice') === voice).length === Object.keys(LINES).length; }, voice)) await sleep(200); },
    // When the first sound louder than `least` came out after t.
    out: async (t, least = 0.01) => (await page.waitForFunction(([t, least]) => room.out.find(([at, loud]) => at > t && loud > least)?.[0], [t, least], { polling: 20 })).jsonValue(),
    voice: async (t, timeout) => (await page.waitForFunction(t => room.voice.find(at => at > t), t, { polling: 20, timeout })).jsonValue(),
    record: () => record(page), played: () => played(page),
    outs: () => page.evaluate(() => room.out), mics: () => page.evaluate(() => room.mic),
    close: () => page.context().close(),
  };
  return it;
}
export const launch = () => chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--autoplay-policy=document-user-activation-required', '--use-fake-ui-for-media-stream'] });
