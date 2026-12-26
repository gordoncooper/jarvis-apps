// The wall as the page sees it. A game runs in a frame with an origin of its own, and all it can do
// is send messages down one port. Everything that comes back is checked here before it's believed.
const text = (v, n = 300) => (typeof v === 'string' ? v.slice(0, n) : '');
const number = (v, or = 0) => (typeof v === 'number' && Number.isFinite(v) ? v : or);
const picture = (v) => (typeof ImageBitmap !== 'undefined' && v instanceof ImageBitmap ? v : null);

/**
 * Put a game in `box`. `src` is /play/<id> or /play/try/<build>.
 * mode: 'play', 'demo' (the robot plays, for show) or 'trial' (hidden, as fast as it goes).
 * hear(type, message) gets: ready, start, score, paused, resumed, over, broke, leave, press, peek, alive, report, and `gone`
 * when the game tried to leave its frame, which ends it.
 */
export function open(
  box,
  src,
  {
    mode = 'play',
    muted = false,
    rivals = [],
    calm = matchMedia('(prefers-reduced-motion: reduce)').matches,
    top = 0,
    bottom = 0,
    title = 'Game',
    hear = () => {},
  } = {},
) {
  const frame = document.createElement('iframe');
  frame.setAttribute('sandbox', 'allow-scripts'); // no origin, no forms, no pop-ups, no way up
  frame.allow = 'autoplay *; gamepad *'; // the star, since a frame with no origin matches no name
  frame.title = title;
  frame.referrerPolicy = 'no-referrer';
  let port = null,
    loads = 0,
    over = false;
  const close = () => {
    if (over) return;
    over = true;
    window.removeEventListener('message', hello);
    port?.close();
    frame.remove();
  };
  const hello = (e) => {
    if (e.source !== frame.contentWindow || e.data?.arcade !== 1 || port || over) return;
    const c = new MessageChannel();
    port = c.port1;
    port.onmessage = ({ data }) => {
      if (!over && data && typeof data.t === 'string') said(data);
    };
    frame.contentWindow.postMessage(
      { arcade: 1, mode, muted, calm, top, bottom, rivals: rivals.map((r) => ({ name: String(r.name), score: Number(r.score) })) },
      '*',
      [c.port2],
    );
  };
  const problem = (p) => ({ kind: text(p?.kind, 12), message: text(p?.message), line: number(p?.line, null), at: number(p?.at) });
  const said = (m) => {
    if (m.t === 'score') hear('score', { score: Math.round(number(m.score)) });
    else if (m.t === 'over')
      hear('over', { score: Math.round(number(m.score)), won: m.won === true, text: text(m.text, 60), secs: number(m.secs) });
    else if (m.t === 'broke') hear('broke', problem(m));
    else if (m.t === 'peek') {
      const pic = picture(m.pic);
      if (pic) hear('peek', { pic, play: number(m.play), of: number(m.of, 1), secs: number(m.secs) });
    } else if (m.t === 'report') {
      const r = m.report ?? {},
        pic = picture(m.reel?.pic);
      hear('report', {
        ok: r.ok === true,
        problems: (Array.isArray(r.problems) ? r.problems : []).slice(0, 6).map(problem),
        secs: number(r.secs),
        reel: pic && { pic, w: number(m.reel.w), h: number(m.reel.h), frames: number(m.reel.frames), cols: number(m.reel.cols, 1) },
      });
    } else if (['ready', 'start', 'paused', 'resumed', 'leave', 'press', 'alive'].includes(m.t)) hear(m.t, {});
  };
  // A frame loads once. A second load means the game sent itself somewhere; the page's policy has
  // already refused the address, and here the frame goes too.
  frame.addEventListener('load', () => {
    if (++loads > 1 && !over) {
      close();
      hear('gone', {});
    }
  });
  window.addEventListener('message', hello);
  frame.src = src;
  box.append(frame);
  const tell = (t, more) => port?.postMessage({ t, ...more });
  return {
    frame,
    close,
    focus: () => frame.focus(),
    again: (r) => {
      tell('again', { rivals: r });
      frame.focus();
    },
    pause: () => tell('pause'),
    resume: () => {
      tell('resume');
      frame.focus();
    },
    mute: (on) => tell('mute', { muted: on }),
    key: (code, down, again) => tell('key', { code, down, again }),
  };
}
