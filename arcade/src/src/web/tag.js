// The small sign that hangs in every room while something of yours is being built: its state and its
// time, and a tap goes to it. When a build ends it says so, once, and a play is never interrupted.
import { biscuit } from './draw/biscuit.js';
import { html, put, raw, say } from './dom.js';
import { headline } from './news.js';
import { isQuiet, live, mine, mineNow, now, on, state } from './state.js';
import { chime } from './sound.js';
import { clock, doing, jobTitle as planned } from './words.js';

/** What it's called: the plan's name while it's being built, the game's own once there is one. */
const jobTitle = (job) => state.byId.get(job.game)?.title ?? planned(job);

export function hangTag() {
  const tag = document.getElementById('tag'),
    news = document.getElementById('news');
  let drawn = '',
    flash = 0,
    unseen = null; // what ended while this tab was behind another

  const tell = () => headline(unseen ? `${doing(unseen)}: ${jobTitle(unseen)}` : '');
  const show = () => {
    const [, room, id] = location.hash.split('/'),
      all = mineNow(),
      job = all[0];
    const playing = document.body.dataset.playing === '1',
      hide = !job || (room === 'build' && id === job.id) || (playing && !flash);
    tag.hidden = hide;
    document.body.toggleAttribute('data-tagged', !hide);
    if (hide) return;
    const quiet = isQuiet(job),
      going = live(job),
      pose = !going
        ? job.state === 'ready'
          ? 'proud'
          : 'sorry'
        : job.note
          ? 'stand'
          : quiet
            ? 'sip'
            : { queued: 'stand', thinking: 'draw', writing: 'paint', trying: 'play', mending: 'mend' }[job.state];
    const key = `${job.id} ${pose} ${jobTitle(job)}`;
    if (key !== drawn) {
      drawn = key;
      put(
        tag,
        html`<svg viewBox="-56 -224 146 134" aria-hidden="true">${raw(biscuit(pose))}</svg
          ><span class="what"><b>${jobTitle(job)}</b><span></span></span>`,
      );
      tag.classList.toggle('done', job.state === 'ready');
    }
    tag.href = `#/build/${job.id}`;
    const more = all.length > 1 ? `, and ${all.length - 1} more` : '';
    say(
      tag.lastElementChild.lastElementChild,
      going ? `${clock(Math.max(0, now() - (job.began ?? job.made)) / 1000)} ${doing(job, quiet)}${more}` : doing(job),
    );
  };

  on('job', ({ job, was }) => {
    const ended = job && was && live(was) && !live(job) && mine(job) && job.state !== 'stopped';
    if (ended && document.hidden && (job.state === 'ready' || unseen?.state !== 'ready')) {
      unseen = job; // one that's ready is what they're waiting for
      tell();
    }
    if (ended && location.hash !== `#/build/${job.id}`) {
      say(news, job.state === 'ready' ? `${jobTitle(job)} is ready to play.` : `${jobTitle(job)} didn't work out.`);
      if (document.body.dataset.playing === '1') {
        clearTimeout(flash);
        flash = setTimeout(() => {
          flash = 0;
          show();
        }, 6000);
      } else if (job.state === 'ready') chime();
      tag.classList.remove('news');
      void tag.offsetWidth;
      tag.classList.add('news');
    }
    show();
  });
  on('shelf', () => {
    show();
    tell(); // the game's own name, once it's on the shelf
  });
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) return;
    unseen = null;
    tell();
  });
  addEventListener('hashchange', () => setTimeout(show));
  setInterval(show, 1000);
  show();
}
