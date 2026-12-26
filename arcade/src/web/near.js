// Builds only what is near the view, and takes it down again when it's far, so a room of sixty
// cabinets costs no more than a room of six. Things keep their place because their size is known.
export function near(
  root,
  {
    fill,
    empty = (el) => {
      el.textContent = '';
    },
    margin = '60%',
  },
) {
  const full = new Set(),
    due = [];
  let frame = 0;
  // One at a time, a frame each: a flick through the room must not stop to build a whole row.
  const work = () => {
    let el;
    do el = due.shift();
    while (el && !full.has(el));
    if (el) fill(el);
    frame = due.length ? requestAnimationFrame(work) : 0;
  };
  const eyes = new IntersectionObserver(
    (all) => {
      for (const { target, isIntersecting } of all) {
        if (isIntersecting && !full.has(target)) {
          full.add(target);
          due.push(target);
        } else if (!isIntersecting && full.has(target)) {
          full.delete(target);
          empty(target);
        }
      }
      if (due.length && !frame) {
        frame = 1;
        work();
      }
    },
    { root, rootMargin: margin },
  );
  return {
    watch: (els) => {
      for (const el of els) eyes.observe(el);
    },
    has: (el) => full.has(el),
    again: (el) => {
      if (full.has(el)) fill(el);
    },
    stop: () => {
      eyes.disconnect();
      cancelAnimationFrame(frame);
    },
  };
}
