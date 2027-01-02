// Before there's a result: starting, what it's doing now, and stopping.
import { plural } from '../shared/compare';
import { list } from '../shared/names';
import type { JobInfo, SeatName, StartWish, State } from '../shared/state';
import { KIND_NAMES } from '../shared/types';
import { choose, h, put } from './dom';
import { letterFor, Rig, ticks, vial, wheels } from './level';
import { sized } from './results';

/** A button that says when its press is being worked on, and what went wrong if it was. */
export function press(label: string, act: () => Promise<unknown>, how = ''): HTMLElement {
  const say = h('p.oops', { role: 'alert', hidden: true });
  const button: HTMLButtonElement = h(`button.btn${how}` as 'button', { type: 'button', onclick: async () => {
    button.disabled = true;
    say.hidden = true;
    try { await act(); } catch (e) { say.textContent = (e as Error).message; say.hidden = false; }
    button.disabled = false;
  } }, label);
  return h('div.press', button, say);
}

const timeLeft = (minutes: number) => (minutes < 1.5 ? 'About a minute left' : minutes < 90 ? `About ${minutes < 20 ? Math.round(minutes) : Math.round(minutes / 5) * 5} minutes left`
  : `About ${(Math.round(minutes / 30) / 2).toString().replace('.5', '½')} hours left`);

/** What it's doing. The section stays and only its words change, so that nobody loses their place in it. */
export function running(act: { stop: () => Promise<unknown>; resume: () => Promise<unknown> }): { el: HTMLElement; update: (job: JobInfo) => void } {
  let now: JobInfo, wasGoing: boolean | null = null;
  const drums = h('div.drums', { role: 'img' }), beside = h('p'), tape = h('div.ticks', { 'aria-hidden': 'true' }), shut = h('div.shut', { 'aria-hidden': 'true' });
  const cover = h('p.small'), title = h('h1', { id: 'rh' }), text = h('p'), next = h('p.next'), button = h('div'), after = h('p.small');
  const strip = (w = tape.clientWidth) => { if (w) put(tape, ticks(w, now.done, now.of)); };
  sized(tape, strip);
  sized(shut, (w) => put(shut, vial(w, { scale: 30, step: 10, minor: 10, shut: '', r: 15 })));
  const update = (job: JobInfo) => {
    now = job;
    const who = job.runs.find((r) => r.id === job.asking?.run)?.name ?? 'the model', going = job.state === 'going';
    const [head, body] = !going ? [`Stopped after ${job.done}`, job.note || 'Nothing is lost. It goes on from the next question.'] : {
      busy: [`Waiting: ${who} is answering someone else`, 'Another chat or app on your server is using it. Bench carries on when it’s done.'],
      loading: [`Waiting: ${who} is still loading`, 'Bench carries on as soon as the model is ready.'],
      silent: [`Waiting: ${who}’s server doesn’t answer`, 'Bench tries again every so often, and carries on when it does.'],
      changed: job.instead?.changes ? [`Waiting: ${who} is set up differently now`, `It has ${job.instead.changes}. Put that back to finish this run, or stop here and measure it as it is.`]
        : [`Waiting: ${who} isn’t on its server`, `${job.instead?.name ?? 'Another model'} is there now. Put ${who} back to finish this run, or stop here and measure what’s there.`],
      now: [`Asking ${who}`, 'One question at a time, so anyone else waits for one answer at most.'],
    }[job.waiting ?? 'now'] as [string, string];
    title.textContent = head;
    text.textContent = body;
    drums.setAttribute('aria-label', String(job.done));
    put(drums, wheels(job.done).map((d) => h('span', d)));
    put(beside, `of ${plural(job.of, 'question')}`, h('br'), going ? (job.minutes === null ? 'Working out how long' : timeLeft(job.minutes)) : 'Paused');
    strip();
    cover.textContent = going ? 'The result stays covered until the last question, so that nobody reads much into half of it.' : 'What’s been answered so far counts.';
    const a = job.asking;
    next.hidden = !going || !a || job.waiting === 'changed';
    next.textContent = a ? `${job.waiting ? 'Next' : 'Now'}: ${a.what === 'speed' ? a.title.charAt(0).toLowerCase() + a.title.slice(1) : `“${a.title}”${a.kind ? `, ${KIND_NAMES[a.kind].name.toLowerCase()}` : ''}`}` : '';
    after.textContent = going ? 'It picks up where it left off, and you can close this page.' : '';
    if (going !== wasGoing) put(button, going ? press('Stop', act.stop, '.pale') : press('Carry on', act.resume));
    wasGoing = going;
  };
  return { update, el: h('section.run', { 'aria-labelledby': 'rh' }, h('div.wrap',
    h('div.count.enamel', h('div.wheels', drums, beside), tape, shut, cover), h('div.now', title, text, next, button, after))) };
}

const NEEDS = `bench:
  grants:
    - provide baseline <app>:<port>`;

/** What was chosen, kept while the page looks again. */
const chosen: StartWish = { passes: 3, again: false };

/** The one button, with as much about it as someone needs who has never been here. */
export function start(s: State, go: (w: StartWish) => Promise<unknown>): HTMLElement {
  const seats = (['baseline', 'candidate'] as SeatName[]).filter((n) => s.seats[n].models.length && !s.seats[n].twin);
  const mute = Object.values(s.seats).some((x) => x.state === 'ready' && !x.models.length);
  const measured = s.runs.some((r) => r.answered > 0), waiting = Object.values(s.seats).some((x) => x.state === 'loading'), silent = Object.values(s.seats).some((x) => x.state === 'silent');
  const model = (n: SeatName) => s.seats[n].models.find((m) => m.id === chosen[n]) ?? s.seats[n].models[0]!;
  for (const n of seats) chosen[n] = model(n).id;
  // A server that holds several offers another for the second seat, so that there's something to compare.
  if (seats.length === 2 && chosen.baseline === chosen.candidate) chosen.candidate = (s.seats.candidate.models.find((m) => m.id !== chosen.baseline) ?? model('candidate')).id;
  const picked = () => seats.map(model).filter((m, i, all) => all.findIndex((o) => o.id === m.id) === i || s.seats.baseline.models.length === 1);
  const button = h('div.slot'), after = h('p.small'), why = h('div');
  const draw = () => {
    const all = picked(), n = all.reduce((t, m) => t + (chosen.again ? m.asks.all : m.asks.left)[chosen.passes]!, 0), whole = all.reduce((t, m) => t + m.asks.all[chosen.passes]!, 0);
    const [x, y] = all.map((m) => m.name), label = !n ? 'Nothing left to ask' : !y ? `Measure ${x}` : x === y ? `Compare the two ${x}s` : `Compare ${y} with ${x}`;
    // Asked for once: left ticked, it would offer to ask everything a third time.
    const el = press(label, async () => {
      const wish = { ...chosen };
      chosen.again = false;
      try { await go(wish); } catch (e) { chosen.again = wish.again; throw e; }
    });
    if (!n) el.querySelector('button')!.disabled = true;
    put(button, el);
    put(why, named());
    const each = chosen.passes === 1 ? 'ten minutes' : 'half an hour';
    after.textContent = !n ? 'Every question has been asked. Tick “from scratch” to go again, or put another model on the server.'
      : n < whole / 4 ? `${plural(n, 'question')} to ask: only what’s new.`
        : `${plural(n, 'question')} in all: ${chosen.passes === 1 ? 'each once' : 'each three times'}, a few for you to judge, and some to time. About ${each} a model, and longer for one that thinks before it answers. You can close this page.`;
  };
  /** Why a start can't add to a kept run, where that's so. */
  const named = () => {
    const only = list(picked().filter((m) => m.onlyNamed).map((m) => `“${m.name}”`));
    return only && h('p.small', `All that’s known of ${only} is the name, so Bench can’t tell when another model is put behind it. Each start is a new run, and the model has to stay put until it’s done.`);
  };
  const chooser = (n: SeatName) => s.seats[n].models.length > 1 && h('label.pickmodel', h('span.field', n === 'baseline' ? 'The one you run' : 'The newcomer'),
    h('select', { onchange: (e: Event) => { chosen[n] = (e.target as HTMLSelectElement).value; draw(); } }, s.seats[n].models.map((m) => h('option', { value: m.id, selected: m.id === chosen[n] }, m.name))));

  const fresh = seats.map(model).find((m) => !m.measured);
  const title = !measured ? 'Nothing measured yet' : fresh ? `${fresh.name} hasn’t been measured` : 'Measure again';
  const body = seats.length
    ? !measured || fresh
      ? h('p.b', `Bench asks ${seats.length > 1 ? 'both models' : 'the model'} ${s.tasks} everyday questions, marks the answers and times them, then tells you which to run.` +
        (seats.length > 1 ? '' : s.seats[seats[0]!].models.length > 1 ? ' One at a time: choose another afterwards and press this again. Every run is kept.'
          : ' Then put another model on the same server and press this again. Every run is kept, and the two are compared.'))
      : h('p.b', seats.every((n) => model(n).onlyNamed) ? 'Every run is kept, and any two can be compared.'
        : 'Everything is kept, so this asks only what’s new: a model that changed, a task you added, or more goes at each question.')
    : h('p.b', waiting ? 'The model server is still loading its model. This page looks again by itself.' : silent
      ? 'The model server doesn’t answer. Look at the app that serves it: this page tries again by itself.'
      : (mute ? 'The server Bench was given has no language model. ' : 'No model server is within reach. ') + 'In your env’s values/apps.yaml, give Bench the one you run. It’s enough: measure, put another model on it, and measure again. A newcomer with a server of its own can come in beside it, as candidate.');
  if (seats.length) draw();
  const host = h('div.rig'), first = !measured && seats.length > 0;
  if (first) {
    const [x, y] = picked().map((m) => m.name);
    letterFor(x!, y ?? '');
    const rig = new Rig(host, { a: x!, b: y ?? 'The next one' }, true);
    sized(host, () => rig.build(null));
  }
  const note = s.job?.state === 'done' && s.job.note;
  return h(`section.first${measured ? '.again' : ''}`, { 'aria-labelledby': 'fh' }, h('div.wrap',
    h('div.left', h(measured ? 'h2' : 'h1', { id: 'fh' }, title), note && h('p.oops', note), body),
    h('div.right', seats.length ? [
      seats.map(chooser),
      h('div', h('span.field', 'Ask each question'), choose<'3' | '1'>('Ask each question', [['3', 'Three times'], ['1', 'Once']], String(chosen.passes) as '3' | '1', (v) => { chosen.passes = Number(v); draw(); })),
      measured && !seats.every((n) => model(n).onlyNamed) && h('label.tick', h('input', { type: 'checkbox', checked: chosen.again, onchange: (e: Event) => { chosen.again = (e.target as HTMLInputElement).checked; draw(); } }), h('span', 'From scratch, beside what’s kept')),
      button, after, why] : !waiting && !silent && [h('pre', NEEDS),
        h('p.small', 'The app that serves your model, and its port: Bench’s README has examples. Where a queue stands in front of it, name the queue and its port for background jobs, so that chats go first.')])),
    first && [host, h('div.plate')]);
}
