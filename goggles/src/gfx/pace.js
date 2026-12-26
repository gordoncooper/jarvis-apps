// gfx/pace.js: how finely the page draws. A phone that can't keep up draws fewer pixels: that is all that is given up.
// Once it has been quick for a while, say because it has cooled, it draws finer again.
const MANY = 45;                          // pictures it is judged by
const SLOW = 22, QUICK = 16;              // ms for one picture, at the median
const STEP = 0.8, STEPS = 3;              // of the width; at most down to about half
const WAIT = 10_000;                      // ms of quick pictures before it tries a finer step

export function createPace() {
  let down = 0, most = 0, least = 0, slow = 0, since = null, cost = [], ms = null;
  return {
    /** How much of the full width to draw. */
    get ratio() { return STEP ** down; },
    /** What a picture took lately, or null. */
    get ms() { return ms; },
    /** A picture took `took` ms and was done at `now`. */
    push(took, now) {
      cost.push(took);
      if (cost.length < MANY) return;
      ms = cost.sort((a, b) => a - b)[MANY >> 1];
      cost = [];
      slow = ms > SLOW ? slow + 1 : 0;
      since = ms > QUICK ? null : since ?? now;
      if (slow >= 2 && down < STEPS) {
        // too slow here before: it was tried again and proved so
        if (down < most) least = down + 1;
        most = Math.max(most, ++down);
        slow = 0;
      } else if (since != null && now - since >= WAIT && down > least) { down--; since = null; }
    },
  };
}
