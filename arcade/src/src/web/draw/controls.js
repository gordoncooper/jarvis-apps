// What stands on the control panel, by how the game is played. Each is drawn round 0,0, the panel's middle.
import { apart, mix, PLY } from './colour.js';

/** A fat round button seen from a little above. */
const button = (x, y, r, fill, dark, ink) =>
  `<g transform="translate(${x} ${y})"><ellipse rx="${r * 1.25}" ry="${r * 0.5}" fill="${dark}"/>` +
  `<path d="M${-r} -1V${-r * 0.42}A${r} ${r * 0.36} 0 0 1 ${r} ${-r * 0.42}V-1A${r} ${r * 0.36} 0 0 1 ${-r} -1Z" fill="${mix(fill, ink, 0.3)}"/>` +
  `<ellipse cy="${-r * 0.5}" rx="${r}" ry="${r * 0.38}" fill="${fill}"/>` +
  `<ellipse cx="${-r * 0.3}" cy="${-r * 0.6}" rx="${r * 0.34}" ry="${r * 0.1}" fill="${mix(fill, '#ffffff', 0.55)}"/></g>`;

export function controls(kind, w, coat, pal) {
  const dark = mix(coat.front, pal.ink, 0.55),
    loud = apart(pal.foe, pal.paper) > 0.12 ? pal.foe : pal.hero;
  const press = (x, y, r, fill = loud) => button(x, y, r, fill, dark, pal.ink),
    knob = pal.hero === coat.trim ? pal.foe : pal.hero;
  switch (kind) {
    case 'stick':
      return (
        `<g transform="translate(${-w * 0.22} 1)"><ellipse rx="13" ry="5" fill="${dark}"/>` +
        `<path d="M0 0L-3 -20" stroke="${pal.ink}" stroke-width="4" stroke-linecap="round"/>` +
        `<circle cx="-3.4" cy="-24" r="8" fill="${knob}"/><circle cx="-6" cy="-27" r="2.4" fill="#fff" opacity=".7"/></g>${press(w * 0.2, 1, 9)}`
      );
    case 'steer':
      return (
        `<ellipse rx="25" ry="12" cy="-4" fill="none" stroke="${pal.ink}" stroke-width="5.5"/>` +
        `<path d="M-22 -4H22M0 -4V7" stroke="${pal.ink}" stroke-width="4.5"/><circle cy="-4" r="6" fill="${loud}"/>`
      );
    case 'drag': // a catapult, pulled back
      return (
        `<g transform="translate(0 -5)"><path d="M-16 2C-16 -8 -26 -10 -26 -22M16 2C16 -8 26 -10 26 -22"
        stroke="${PLY.edge}" stroke-width="7" fill="none"` +
        ` stroke-linecap="round"/><path d="M-26 -20Q-4 -2 0 6Q4 -2 26 -20" stroke="${pal.foe}" stroke-width="3.4" fill="none"/>` +
        `<circle cy="7" r="8.5" fill="${pal.gold}"/><circle cx="-2.6" cy="4.4" r="2.4" fill="#fff" opacity=".8"/></g>`
      );
    case 'swipe': // a slider in a groove
      return (
        `<rect x="${-w * 0.36}" y="-5" width="${w * 0.72}" height="8" rx="4" fill="${dark}"/>` +
        `<path d="M${-w * 0.29} -5l-5 4l5
        4M${w * 0.29} -5l5 4l-5 4" stroke="${pal.paper}" stroke-width="2" fill="none" stroke-linecap="round" stroke-linejoin="round"/>` +
        `<rect x="-10" y="-11" width="20" height="16" rx="6" fill="${mix(pal.foe, pal.ink, 0.3)}"/><rect x="-10" y="-13" width="20" height="14"
        rx="6" fill="${pal.foe}"/>` +
        `<path d="M-4 -10V-3M0 -10V-3M4 -10V-3" stroke="${pal.paper}" stroke-width="1.6"/>`
      );
    case 'point': {
      // a wooden finger on a curly lead
      const hand = 'M-7 12V-4H-4V-19A3.8 3.8 0 0 1 3.6 -19V-7H12V12Z';
      return (
        `<path d="M${w * 0.4} 3C${w * 0.44} 14 ${w * 0.2} 15
        ${w * 0.23} 3" stroke="${pal.ink}" stroke-width="2.4" fill="none" stroke-dasharray="2.6 1.6"/>` +
        `<g transform="translate(${w * 0.2} -8) rotate(-24)"><path d="${hand}" fill="${PLY.dark}" transform="translate(1.6 .8)"/><path
        d="${hand}" fill="${PLY.light}"/>` +
        `<rect x="-8" y="8" width="21" height="7" rx="2" fill="${pal.foe}"/></g>`
      );
    }
    default:
      return press(0, 2, Math.min(w * 0.26, 21));
  }
}
