// The arcade's own two sounds, made on the spot: a chime when a build is done, a thud when one falls over.
import { me } from './api.js';

let ctx = null;
// A browser lets a page make sound only after someone has touched it.
addEventListener(
  'pointerdown',
  () => {
    ctx ??= new (window.AudioContext ?? window.webkitAudioContext)();
  },
  { once: true },
);

const tone = (hz, at, long, { type = 'sine', loud = 0.12, to = hz } = {}) => {
  const o = ctx.createOscillator(),
    g = ctx.createGain(),
    t = ctx.currentTime + at;
  o.type = type;
  o.frequency.setValueAtTime(hz, t);
  o.frequency.exponentialRampToValueAtTime(to, t + long);
  g.gain.setValueAtTime(0, t);
  g.gain.linearRampToValueAtTime(loud, t + 0.01);
  g.gain.exponentialRampToValueAtTime(0.0001, t + long);
  o.connect(g).connect(ctx.destination);
  o.start(t);
  o.stop(t + long);
};
const ok = () => ctx && !me.muted && (ctx.state !== 'suspended' || (ctx.resume(), true));
export const chime = () => {
  if (ok()) [523, 659, 784, 1047].forEach((hz, i) => tone(hz, i * 0.09, 0.7));
};
export const thud = () => {
  if (ok()) {
    tone(150, 0, 0.35, { to: 45, loud: 0.3 });
    tone(90, 0.06, 0.3, { type: 'triangle', to: 40, loud: 0.2 });
  }
};
