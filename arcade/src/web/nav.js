// Going round the arcade without a pointer: arrows or a gamepad's cross move to the nearest thing that
// way, Enter or A opens it, Escape or B goes back. A game that has the keyboard keeps it.

// Every place in the browser's history carries how deep in the arcade it is, so going back never
// leaves the arcade by surprise, whichever way someone came in.
let depth = 0,
  swap = false;
export function arrived() {
  const was = history.state?.depth;
  if (was === undefined) history.replaceState({ depth: (depth = swap ? depth : depth + 1) }, '');
  else depth = was;
  swap = false;
}
export const start = () => {
  depth = history.state?.depth ?? 0;
  history.replaceState({ depth }, '');
};
/** Go on to another room, leaving this one out of the way back: an order that's been handed in. */
export const onward = (hash) => {
  swap = true;
  location.replace(hash);
};
/** One room back: the way you came, or to `or` when you came straight in. A room may have its own idea. */
export function back(or = '#/') {
  if (document.querySelector('.room:not(.leaving)')?.dispatchEvent(new CustomEvent('back', { cancelable: true })) === false) return;
  if (depth > 0) history.back();
  else if (!/^#?\/?$/.test(location.hash)) onward(or);
}

const PRESS = ':is(a[href], button, input, textarea):not([tabindex="-1"])';
const typing = (el) => el && (el.tagName === 'TEXTAREA' || (el.tagName === 'INPUT' && !['radio', 'checkbox'].includes(el.type)));
const shown = (el) => {
  const r = el.getBoundingClientRect();
  return r.width > 1 && r.height > 1 && getComputedStyle(el).visibility !== 'hidden' && !el.disabled && !el.closest('[inert]');
};

/** What can be reached: all of the open dialog, or of the room and the sign that hangs over every room. */
const reachable = () => {
  const top = document.querySelector('[data-top]:not([hidden])') ?? document.querySelector('.room:not(.leaving)');
  return [...(top?.querySelectorAll(PRESS) ?? []), ...document.querySelectorAll('#tag:not([hidden])')].filter(shown);
};

export function move(way) {
  const from = document.activeElement,
    all = reachable();
  if (!all.length) return false;
  if (!all.includes(from)) {
    (all.find((el) => el.matches('[data-first]')) ?? all[0]).focus();
    return true;
  }
  const a = from.getBoundingClientRect(),
    side = way === 'left' || way === 'right',
    sign = way === 'right' || way === 'down' ? 1 : -1;
  let win = null,
    least = Infinity;
  for (const el of all) {
    if (el === from) continue;
    const b = el.getBoundingClientRect();
    // How far on in the way we're going, from edge to edge, and how far off to the side.
    const on = side ? (sign > 0 ? b.left - a.right : a.left - b.right) : sign > 0 ? b.top - a.bottom : a.top - b.bottom;
    const middle = side ? ((b.left + b.right - a.left - a.right) / 2) * sign : ((b.top + b.bottom - a.top - a.bottom) / 2) * sign;
    if (middle <= 4 || on < -Math.min(side ? a.width : a.height, side ? b.width : b.height) * 0.6) continue;
    const off = side
      ? Math.max(0, b.top - a.bottom, a.top - b.bottom) + Math.abs(b.top + b.bottom - a.top - a.bottom) * 0.1
      : Math.max(0, b.left - a.right, a.left - b.right) + Math.abs(b.left + b.right - a.left - a.right) * 0.1;
    const cost = Math.max(0, on) + off * 2.4;
    if (cost < least) {
      least = cost;
      win = el;
    }
  }
  if (!win) return false;
  win.focus({ preventScroll: true });
  win.scrollIntoView({ block: 'nearest', inline: win.closest('.row') ? 'center' : 'nearest', behavior: 'smooth' });
  return true;
}

const WAYS = { ArrowLeft: 'left', ArrowRight: 'right', ArrowUp: 'up', ArrowDown: 'down' };
export function begin() {
  addEventListener('keydown', (e) => {
    if (e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey) return;
    if (e.key === 'Escape') {
      e.preventDefault();
      return back();
    }
    const way = WAYS[e.key];
    if (!way || typing(e.target) || (e.target.type === 'radio' && way !== 'up' && way !== 'down')) return;
    if (move(way)) e.preventDefault();
  });

  let was = '',
    held = 0,
    polling = false;
  const poll = (ms) => {
    const pads = [...(navigator.getGamepads?.() ?? [])].filter((p) => p?.connected);
    if (!pads.length) {
      polling = false;
      return;
    }
    requestAnimationFrame(poll);
    if (!document.hasFocus() || document.activeElement?.tagName === 'IFRAME') {
      was = 'x';
      return;
    } // the game has it
    let now = '';
    for (const p of pads) {
      const b = (i) => p.buttons[i]?.pressed,
        [x = 0, y = 0] = p.axes;
      now ||= b(0)
        ? 'a'
        : b(1)
          ? 'b'
          : b(14) || x < -0.6
            ? 'left'
            : b(15) || x > 0.6
              ? 'right'
              : b(12) || y < -0.6
                ? 'up'
                : b(13) || y > 0.6
                  ? 'down'
                  : '';
    }
    if (was === 'x') {
      if (now) return;
      was = '';
    } // a button still down from the game isn't a press here
    if (now === was && !(now && !'ab'.includes(now) && ms - held > 260)) return;
    if (now !== was || ms - held > 260) held = now !== was ? ms + 200 : ms;
    was = now;
    if (now === 'a') {
      if (document.activeElement && document.activeElement !== document.body) document.activeElement.click();
      else move('down');
    } else if (now === 'b') back();
    else if (now) move(now);
  };
  const wake = () => {
    if (!polling) {
      polling = true;
      requestAnimationFrame(poll);
    }
  };
  addEventListener('gamepadconnected', wake);
  if ([...(navigator.getGamepads?.() ?? [])].some(Boolean)) wake();
}
