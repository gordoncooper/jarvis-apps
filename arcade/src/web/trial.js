// Trying a new game out: this browser plays it hidden, before anyone sees it, and tells the server.
// Whoever has the arcade open can do it; the maker's own device is asked first.
import { api } from './api.js';
import { open } from './frame.js';

const jpeg = (pic) => {
  const c = document.createElement('canvas');
  c.width = pic.width;
  c.height = pic.height;
  c.getContext('2d').drawImage(pic, 0, 0);
  return c.toDataURL('image/jpeg', 0.74).split(',')[1];
};
let busy = null;

/** Offer to try `job`. peek(pic) gets small pictures of the robot at work; it owns them and closes them. */
export async function tryOut(job, { peek = (p) => p.pic.close() } = {}) {
  if (busy || job.state !== 'trying') return false;
  busy = job.id;
  try {
    const { lease } = await api.claim(job.id);
    const box = document.createElement('div');
    box.className = 'trial';
    box.setAttribute('aria-hidden', 'true');
    box.inert = true;
    document.body.append(box);
    let heard = Date.now(),
      told = Date.now();
    const report = await new Promise((done) => {
      const end = (r) => {
        clearInterval(watch);
        game.close();
        done(r);
      };
      const bad = (kind, message) => end({ ok: false, problems: [{ kind, message }] });
      const watch = setInterval(() => {
          if (Date.now() - heard > 12_000)
            bad('stuck', heard === start ? 'The game never started.' : 'The game stopped answering: a loop never ends.');
        }, 1000),
        start = heard;
      const game = open(box, `/play/try/${job.id}`, {
        mode: 'trial',
        muted: true,
        hear: (t, m) => {
          heard = Date.now();
          if (heard - told > 8000) {
            told = heard;
            api.alive(job.id, lease).catch(() => {});
          }
          if (t === 'peek') peek(m);
          else if (t === 'gone') bad('crash', 'The game tried to leave the page.');
          else if (t === 'report')
            end({
              ok: m.ok,
              problems: m.problems,
              reel: m.reel && { w: m.reel.w, h: m.reel.h, frames: m.reel.frames, cols: m.reel.cols, jpeg: jpeg(m.reel.pic) },
            });
        },
      });
    });
    box.remove();
    await api.report(job.id, { lease, ...report });
    return true;
  } catch {
    return false;
  } finally {
    busy = null;
  }
}
