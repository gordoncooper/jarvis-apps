// Biscuit, the robot who builds the games and tries them out. A biscuit tin for a body, a folded paper
// hat, a pencil behind one ear. A pose is two elbows, two hands, a face and what is being held.
const INK = '#26203A',
  TIN = '#E2492F',
  TIN2 = '#B5321F',
  CREAM = '#FFF3DC',
  STEEL = '#8FA3AD',
  STEEL2 = '#6C808B',
  PLY = '#E6BC7E';
const arm = (cls, sx, sy, [ex, ey, hx, hy], tool = '') =>
  `<g class="arm ${cls}" style="transform-origin:${sx}px ${sy}px"><path d="M${sx} ${sy}Q${ex} ${ey} ${hx}
  ${hy}" fill="none" stroke="${STEEL2}" stroke-width="13" stroke-linecap="round"/><path d="M${sx} ${sy}Q${ex} ${ey} ${hx}
    ${hy}" fill="none" stroke="${STEEL}" stroke-width="9" stroke-linecap="round"/><g transform="translate(${hx} ${hy})">${tool}<circle r="10"
      fill="${TIN2}"/><circle cx="-1.4" cy="-1.4" r="8" fill="${TIN}"/></g></g>`;

const TOOLS = {
  none: '',
  hammer: `<g transform="rotate(20)"><path d="M0 14V-34" stroke="${PLY}" stroke-width="7" stroke-linecap="round"/><path d="M-16 -46H12Q20 -46 20
    -34H-16Z" fill="${INK}"/></g>`,
  brush: `<g transform="rotate(28)"><path d="M0 16V-26" stroke="${PLY}" stroke-width="6" stroke-linecap="round"/><path d="M-7 -40H7V-24H-7Z"
    fill="${STEEL}"/><path class="bristle" d="M-7 -40C-9 -54 -2 -56 1 -64C6 -56 9 -52 7 -40Z" fill="var(--dip,#E2492F)"/></g>`,
  pencil: `<g transform="rotate(35)"><path d="M-3.5 12H3.5V-24H-3.5Z" fill="#F3B93A"/><path d="M-3.5 -24L0 -34L3.5 -24Z" fill="${CREAM}"/><path
    d="M-1.4 -30L0 -34L1.4 -30Z" fill="${INK}"/></g>`,
  mug: `<g transform="translate(4 -10)"><path d="M12 -8h8a7 7 0 0 1 0 14h-8" fill="none" stroke="#1F6F73" stroke-width="5"/><path d="M-13
    -14H13V10Q13 16 6 16H-6Q-13 16 -13 10Z" fill="#2C8A8C"/><path d="M-13 -6H13V0H-13Z" fill="${CREAM}"/><g class="steam" stroke="#fff"
      stroke-width="3.4" fill="none" stroke-linecap="round" opacity=".85"><path d="M-5 -20c-5 -6 5 -10 0 -17"/><path d="M5 -20c-5 -6 5 -10 0
        -17"/></g></g>`,
  spring: `<g transform="translate(0 -8)"><path d="M0 -2l-9 -5l18 -5l-18 -5l18 -5l-18 -5l18 -5l-9 -5" fill="none"
    stroke="${INK}" stroke-width="3" stroke-linejoin="round"/></g>`,
  knob: `<g transform="translate(0 -14)"><circle r="13" fill="#F3B93A"/><circle cx="-4" cy="-4" r="4" fill="#fff" opacity=".8"/></g>`,
  screwdriver: `<g transform="rotate(-70)"><rect x="-5" y="-8" width="10" height="24" rx="4" fill="#F3B93A"/><path d="M0 -8V-34"
    stroke="${INK}" stroke-width="4"/></g>`,
  sheet: '',
  paddle: '',
};

const FACE = {
  happy: [
    '<circle cx="-15" cy="-166" r="6.4"/><circle cx="15" cy="-166" r="6.4"/>',
    '<path d="M-10 -150Q0 -140 10 -150" fill="none" stroke-width="3.6"/>',
  ],
  busy: [
    '<circle cx="-13" cy="-164" r="6.4"/><circle cx="17" cy="-164" r="6.4"/>',
    '<path d="M-6 -147H8" fill="none" stroke-width="3.6"/><path d="M4 -147v5a4 4 0 0 0 7 0v-5" stroke="none" fill="#E2492F"/>',
  ],
  doze: [
    '<path d="M-22 -164q7 6 14 0M8 -164q7 6 14 0" fill="none" stroke-width="3.6"/>',
    '<path d="M-6 -149Q0 -145 6 -149" fill="none" stroke-width="3.6"/>',
  ],
  oh: [
    '<circle cx="-15" cy="-167" r="7.4"/><circle cx="15" cy="-167" r="7.4"/>',
    '<ellipse cx="0" cy="-147" rx="5.6" ry="6.4" stroke="none"/>',
  ],
  sorry: [
    '<circle cx="-14" cy="-163" r="6"/><circle cx="14" cy="-163" r="6"/><path d="M-24 -174L-9 -178M24 -174L9 -178" fill="none" stroke-width="3.4"/>',
    '<path d="M-9 -146Q0 -152 9 -146" fill="none" stroke-width="3.6"/>',
  ],
  proud: [
    '<path d="M-22 -163q7 -8 14 0M8 -163q7 -8 14 0" fill="none" stroke-width="3.8"/>',
    '<path d="M-12 -152Q0 -136 12 -152Z" stroke-width="2"/>',
  ],
};

const POSES = {
  stand: { L: [-66, -92, -56, -62], R: [66, -92, 56, -62], face: 'happy' },
  wave: { L: [-66, -92, -56, -62], R: [74, -120, 70, -176], face: 'happy' },
  sip: { L: [-64, -80, -44, -58], R: [70, -86, 44, -116], face: 'doze', toolR: 'mug', sit: true },
  paint: { L: [-64, -88, -46, -70], R: [74, -104, 90, -134], face: 'busy', toolR: 'brush' },
  draw: { L: [-64, -88, -40, -76], R: [70, -96, 84, -104], face: 'busy', toolR: 'pencil' },
  hammer: { L: [-64, -88, -50, -70], R: [76, -110, 82, -140], face: 'busy', toolR: 'hammer' },
  mend: { L: [-60, -90, -30, -84], R: [72, -96, 88, -104], face: 'busy', toolR: 'screwdriver' },
  play: { L: [70, -84, 74, -90], R: [66, -88, 92, -92], face: 'oh' },
  oops: { L: [-72, -118, -40, -150], R: [72, -118, 40, -150], face: 'oh' },
  proud: { L: [-74, -110, -92, -156], R: [74, -110, 92, -156], face: 'proud' },
  sorry: { L: [-76, -86, -82, -118], R: [76, -86, 82, -118], face: 'sorry', toolL: 'spring', toolR: 'knob' },
};

/** SVG group with the feet at 0,0 and about 215 units tall. */
export function biscuit(pose = 'stand', { flip = false } = {}) {
  const q = POSES[pose] || POSES.stand,
    [eyes, mouth] = FACE[q.face];
  const legs = q.sit
    ? `<path d="M-16 -50Q-34 -50 -34 -4M16 -50Q34 -50 34 -4" fill="none" stroke="${PLY}" stroke-width="11" stroke-linecap="round"/><path d="M-52
      0C-52 -13 -26 -13 -24 0ZM24 0C26 -13 52 -13 52 0Z" fill="${INK}"/>`
    : `<path d="M-17 -52V-6M17 -52V-6" stroke="${PLY}" stroke-width="11"/><path d="M-34 0C-34 -14 -8 -14 -8 0ZM8 0C8 -14 34 -14 34 0Z"
      fill="${INK}"/>`;
  return `<g class="biscuit pose-${pose}"${flip ? ' transform="scale(-1 1)"' : ''}>
    <g class="key"><path d="M-40 -88h-10" stroke="${INK}" stroke-width="5"/><g class="key-turn" style="transform-origin:-58px -88px"><path d="M-58
    -88C-50 -102 -66 -102 -58 -88C-50 -74 -66 -74 -58 -88Z" fill="none" stroke="${INK}" stroke-width="5"/></g></g>
    ${legs}
    <g class="torso">
      <path d="M-40 -122V-52C-40 -42 40 -42 40 -52V-122Z" fill="${TIN}"/><path d="M20 -122V-45C32 -46 40 -48 40 -52V-122Z" fill="${TIN2}"/>
      <path d="M-40 -106C-40 -98 40 -98 40 -106V-70C40 -62 -40 -62 -40 -70Z" fill="${CREAM}"/>
      <g fill="#D99A4E"><circle cx="-22" cy="-81" r="10"/><circle cx="4" cy="-79" r="10"/><circle cx="29" cy="-82" r="8.6"/></g><g
      fill="#8E5B2C"><circle cx="-25" cy="-84" r="1.5"/><circle cx="-19" cy="-84" r="1.5"/><circle cx="-22" cy="-78" r="1.5"/><circle cx="1"
        cy="-82" r="1.5"/><circle cx="7" cy="-82" r="1.5"/><circle cx="4" cy="-76" r="1.5"/><circle cx="27" cy="-85" r="1.4"/><circle cx="32"
          cy="-84" r="1.4"/><circle cx="29" cy="-79" r="1.4"/></g>
      <ellipse cy="-122" rx="43" ry="8" fill="#F3B93A"/><path d="M-43 -122v5C-43 -107 43 -107 43 -117v-5C43 -112 -43 -112 -43 -122Z" fill="#CE8F1C"/>
      <path d="M-7 -124l14 -4l-14 -4l14 -4" fill="none" stroke="${INK}" stroke-width="4" stroke-linejoin="round"/>
    </g>
    ${arm('arm-l', -38, -108, q.L, TOOLS[q.toolL || 'none'])}
    <g class="head" style="transform-origin:0px -134px">
      <path d="M-38 -148H-46V-168H-38ZM38 -148H46V-168H38Z" fill="${STEEL2}"/>
      <rect x="-39" y="-186" width="78" height="52" rx="15" fill="${CREAM}"/><path d="M22 -186H24Q39 -186 39 -171V-149Q39 -134 24 -134H14Q26 -140
      26 -154V-172Q26 -182 22 -186Z" fill="#E9D3AE"/>
      <circle cx="-26" cy="-151" r="5.4" fill="#F29A82"/><circle cx="25" cy="-151" r="5.4" fill="#F29A82"/>
      <g fill="${INK}" stroke="${INK}" stroke-width="0" stroke-linecap="round" class="eyes">${eyes}</g><g
      fill="${INK}" stroke="${INK}" stroke-linecap="round">${mouth}</g>
      <path d="M-46 -182L-30 -214Q0 -222 30 -214L46 -182Q0 -192 -46 -182Z" fill="#fff"/><path d="M-46 -182Q0 -192 46 -182L42 -191Q0 -201 -42
      -191Z" fill="#D8E4E4"/><path d="M4 -217L8 -198M-30 -214L4 -217" stroke="#B9CBCC" stroke-width="2" fill="none"/>
      <path d="M34 -190L62 -160" stroke="#2C8A8C" stroke-width="6"/><path d="M62 -160L68 -153" stroke="${CREAM}" stroke-width="6"/><path d="M66
      -155L69 -152" stroke="${INK}" stroke-width="4"/>
    </g>
    ${arm('arm-r', 38, -108, q.R, TOOLS[q.toolR || 'none'])}
  </g>`;
}

/** The workshop cat, asleep in the shavings. */
export const cat = `<g class="cat"><path d="M-62 0C-66 -30 -30 -46 4 -42C40 -40 62 -26 62 0Z" fill="${INK}" class="cat-body"/><path d="M20 -30C22
  -46 26 -56 28 -58L38 -48C42 -50 50 -50 54 -48L64 -58C68 -44 68 -34 66 -26C62 -10 26 -10 20 -30Z" fill="${INK}"/><path d="M30 -32q5 4 9 0M47
    -32q5 4 9 0" stroke="${CREAM}" stroke-width="2.4" fill="none" stroke-linecap="round"/><path d="M41 -25h4l-2 3Z" fill="#F29A82"/><path
      class="tail" d="M-54 -8C-70 -4 -40 8 0 0" stroke="${INK}" stroke-width="11" fill="none" stroke-linecap="round"/><path d="M-2 0C0 -6 14 -6 18
        0Z" fill="${CREAM}"/></g>`;
export const shaving = (x, y, k = 1, f = '#F1D3A0') =>
  `<path transform="translate(${x} ${y})
  scale(${k})" d="M0 0c-2 -14 18 -18 20 -5c2 10 -12 12 -12 3c0 -5 7 -5 7 0" fill="none" stroke="${f}" stroke-width="5" stroke-linecap="round"/>`;

/** A drawing in one flat colour: a shadow on a sheet. */
export const shadowed = (svg, colour) => svg.replace(/(fill|stroke)="(?!none)[^"]*"/g, `$1="${colour}"`).replace(/opacity="[^"]*"/g, '');
