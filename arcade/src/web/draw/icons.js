// Small painted signs. The line drawings share one brush.
import { raw } from '../dom.js';

const i = (d, f = '') =>
  `<svg class="ico" viewBox="0 0 32 32" aria-hidden="true" focusable="false"><path
  d="${d}" fill="none" stroke="currentColor" stroke-width="3.6" stroke-linecap="round" stroke-linejoin="round"/>${f}</svg>`;
export const icon = Object.fromEntries(
  Object.entries({
    back: i('M27 16.5H6M13 8.5L5 16.5l8 7.5'),
    go: i('M5 16.5H26M19 8.5l8 8-8 7.5'),
    pause: i('M11 7v18M21 7v18'),
    play: '<svg class="ico" viewBox="0 0 32 32" aria-hidden="true"><path d="M9 6.5C9 5 10.5 4.5 11.8 5.3L26 14.5c1.2.8 1.2 2.2 0 3L11.8 26.7C10.5' +
      ' 27.5 9 27 9 25.5Z" fill="currentColor"/></svg>',
    sound: i('M5 12.5v7h5l7 5.5V7l-7 5.5ZM22 12c2 2.5 2 5.5 0 8M25.5 8.5c4 4.5 4 10.5 0 15'),
    hush: i('M5 12.5v7h5l7 5.5V7l-7 5.5ZM23 13l6 6M29 13l-6 6'),
    brush: i('M18 14L27 5M18 14c-3-2-7-1-8 3-.8 3.2-3 4.5-5 5 3 4 11 5 14 0 1.8-3 1-6-1-8Z'),
    again: i('M25 12A10.5 10.5 0 1 0 26.5 18M26 5v7.5h-7.5'),
    room: i('M5 27V9l4-4h4v22M19 27V9l4-4h4v22M5 27h8M19 27h8M5 15h8M19 15h8'),
    close: i('M8 8l16 16M24 8L8 24'),
    dice: i(
      'M6 9l10-5 10 5v14l-10 5-10-5ZM6 9l10 5 10-5M16 14v14',
      '<circle cx="11" cy="18" r="1.7" fill="currentColor"/><circle cx="21" cy="18" r="1.7" fill="currentColor"/>',
    ),
    hand: '<svg class="ico hand" viewBox="0 0 64 34" aria-hidden="true"><path d="M2 8h13v20H2Z" fill="#1F6F73"/><path d="M15 9c8 0 11-4 17-4 4 0 6' +
      ' 1.5 6 4h21c4.5 0 4.5 7 0 7H42c2 0 3 5-1 5.5 1.5 2-0 5-3 4.5 0 3-4 4-8 4-6 0-9-3-15-3Z" fill="#FFF6E3" stroke="#26203A" stroke-width="2"' +
      ' stroke-linejoin="round"/></svg>',
  }).map(([k, v]) => [k, raw(v)]),
);
