// track/watcher.js: one picture in, every machine in it out. Ties the eye, the tracker and the reader together.
import { mul } from './homography.js';
import { drift, pyramid, STILL } from './drift.js';
import { createTracker } from './tracker.js';

const REST = 600, MOVED = 200;            // ms between readings while codes are locked: at rest, and once the picture has moved on
const IDLE = 20_000;                      // ms with no code in view after which it looks at rest's pace too, to stay cool

export function createWatcher(eye, { onError } = {}) {
  const tracker = createTracker(), worker = new Worker(new URL('./finder.worker.js', import.meta.url), { type: 'module' });
  let last = null, busy = true, sent = -Infinity, read = 0, held = false, way = 0, missed = -Infinity, some = null;
  worker.onmessage = ({ data }) => {
    busy = false;
    if (data.error && data.list) console.warn(data.error);     // one picture it choked on: there are more
    else if (data.error) onError?.(data.error);
    if (data.list) { read = data.ms; tracker.found(data.list, data.at); }
  };
  worker.onerror = (e) => onError?.(e.message || 'the reader did not start');

  return {
    tracker,
    get readMs() { return read; },
    /** After eye.take(): `now` in ms, `dt` in seconds since the last picture. */
    see(now, dt) {
      const { w: W, h: H } = eye;
      // two looks: how the picture moved says where the patches are
      const thumb = eye.look([]).thumb, p = pyramid(thumb), same = last && last[0].w === thumb.w && last[0].h === thumb.h, d = same ? drift(last, p) : [1, 0, 0, 0, 1, 0, 0, 0, 1], sx = W / thumb.w, sy = H / thumb.h;
      last = p;
      const by = mul([sx, 0, sx / 2, 0, sy, sy / 2, 0, 0, 1], mul(d, [1 / sx, 0, -0.5, 0, 1 / sy, -0.5, 0, 0, 1])), patches = tracker.plan(W, H, by, d !== STILL);
      if (patches.length) { const seen = eye.look(patches); tracker.track(seen.cell, dt, (more) => eye.look(more).cell); }
      const list = tracker.list(), any = list.some((t) => t.state === 'held'), lost = any && !held, got = eye.done();
      held = any;
      if (list.length || some == null) some = now;
      if (lost) missed = now;
      way += Math.hypot(d[2], d[5]) / Math.max(thumb.w, thumb.h);
      if (got) worker.postMessage({ ...got, known: list.filter((t) => t.state === 'locked').map((t) => ({ x: t.x, y: t.y, r: t.size * 0.7 })) }, [got.grey.buffer]);
      const wait = lost ? 0 : !list.some((t) => t.state === 'locked') ? (now - some > IDLE ? REST : 0) : way > 0.04 || now - missed < 3000 ? MOVED : REST;
      if (!busy && now - sent > wait && eye.start(tracker.frame)) { busy = true; sent = now; way = 0; }
      return list;
    },
    /** Another picture comes next: what was seen is somewhere else. */
    forget() { tracker.clear(); last = null; held = false; some = null; },
    stop() { worker.terminate(); },
  };
}
