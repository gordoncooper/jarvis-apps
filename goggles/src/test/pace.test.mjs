// How finely the page draws, on phones that get hot, cool down, or never keep up.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createPace } from '../src/gfx/pace.js';

/** Draws for `s` seconds at 30 pictures a second, each taking cost(ratio) ms. Returns the ratios it drew at, in order. */
function draw(pace, s, cost, clock) {
  const ratios = [pace.ratio];
  for (const end = clock.now + s * 1000; clock.now < end; clock.now += 1000 / 30) { pace.push(cost(pace.ratio), clock.now); if (pace.ratio !== ratios.at(-1)) ratios.push(pace.ratio); }
  return ratios.map((r) => Math.round(r * 100));
}

test('a hot spell makes the picture coarse, and it gets finer again once the phone is quick', () => {
  const pace = createPace(), clock = { now: 0 };
  assert.deepEqual(draw(pace, 60, () => 12, clock), [100]);
  assert.deepEqual(draw(pace, 60, () => 40, clock), [100, 80, 64, 51], 'no further than half');
  assert.equal(pace.ms, 40);
  assert.deepEqual(draw(pace, 9, () => 12, clock), [51], 'not before ten seconds');
  assert.deepEqual(draw(pace, 60, () => 12, clock), [51, 64, 80, 100]);
});

test('a step that proves too slow is not tried again', () => {
  const pace = createPace(), clock = { now: 0 }, slowAt = (most) => (ratio) => (ratio > most ? 30 : 12);
  assert.deepEqual(draw(pace, 120, slowAt(0.9), clock), [100, 80, 100, 80]);
  assert.deepEqual(draw(pace, 600, slowAt(0.9), clock), [80], 'it stays there');
  assert.deepEqual(draw(pace, 60, () => 40, clock), [80, 64, 51], 'and still gets coarser when it must');
  assert.deepEqual(draw(pace, 600, slowAt(0.9), clock), [51, 64, 80], 'back to where it was good');
});

test('pictures that are neither quick nor slow change nothing', () => {
  const pace = createPace(), clock = { now: 0 };
  draw(pace, 4, () => 40, clock);
  assert.deepEqual(draw(pace, 120, () => 19, clock), [80]);
});
