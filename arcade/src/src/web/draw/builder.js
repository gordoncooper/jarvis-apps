// Turns a finished cabinet back into a job on the bench: every part is hidden until it's told to come.
const PARTS = ['side', 'kick', 'ledge', 'belly', 'lip', 'panel', 'screen', 'head', 'dome', 'top', 'board'];

export function builder(el) {
  el.classList.add('bench');
  const on = (sel, i = 0) =>
    el.querySelectorAll(sel).forEach((n) => {
      if (!n.classList.contains('on')) {
        n.style.transitionDelay = `${i * 90}ms`;
        n.classList.add('on');
      }
    });
  const b = {
    /** Bare timber, piece by piece. */
    assemble(parts = PARTS) {
      if (parts.length > 2) on('.k-legs');
      parts.forEach((p, i) => {
        on(`.raw-${p}`, i);
        if (p === 'side') on('.k-edge', i);
        if (p === 'screen') on('.k-hole', i);
        if (p === 'board') on('.k-board', i);
      });
      return b;
    },
    paint(parts) {
      parts.forEach((p, i) => on(`.paint-${p}`, i));
      return b;
    },
    letter() {
      on('.paint-board');
      on('.k-letters', 2);
      return b;
    },
    controls() {
      on('.k-controls');
      return b;
    },
    figure(i) {
      on(`.cast-${i}`);
      if (i === 0) on('.k-topper');
      return b;
    },
    kick() {
      on('.k-kick');
      return b;
    },
    finish() {
      b.assemble().paint(PARTS).letter().controls().kick();
      on('.k-lamps');
      for (let i = 0; i < 6; i++) b.figure(i);
      return b;
    },
    patch(n) {
      el.querySelectorAll('.patch').forEach((p, i) => p.classList.toggle('on', i < n));
      return b;
    },
    light(on = true) {
      el.classList.toggle('lit', on);
      return b;
    },
  };
  return b;
}
