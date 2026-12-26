// Carpentry. A cabinet is a plywood profile pushed sideways, and this is every profile we can cut.
// Units are about a centimetre: y goes up from the floor, z goes back into the room, x runs across.
import { dice } from './colour.js';

/** The glass, by the game's view. */
export const SCREEN = { tall: [66, 117.3], square: [88, 88], wide: [136, 76.5] };

/** Draws a profile from the floor at the front, up over the top. Each piece has a role, which decides its paint. */
function pen(z, y) {
  const points = [{ z, y }],
    p = {
      points,
      to(z, y, role) {
        points.push({ z, y, role });
        return p;
      },
      curve(cz, cy, z, y, role, n = 8) {
        // a bend, sawn in n flat strips
        const a = points.at(-1);
        for (let i = 1; i <= n; i++) {
          const t = i / n,
            u = 1 - t;
          points.push({ z: u * u * a.z + 2 * u * t * cz + t * t * z, y: u * u * a.y + 2 * u * t * cy + t * t * y, role });
        }
        return p;
      },
    };
  return p;
}

// Each body takes the glass's height and gives: the profile (`path`, then `back` down to the floor), its
// depth, where the score plate sits (`belly`), where the kick plate is fixed (`foot`: from, to, z), and
// where the sign hangs (`sign`: width as a share of the body, height, y, z). t is the top of the glass.
const BODIES = {
  upright(sh) {
    const s = 62,
      t = s + sh + 10;
    return {
      depth: 80,
      belly: [22, 50],
      foot: [1, 17, 10],
      sign: [1, 32, t + 22, 4],
      signs: ['slab', 'ticket', 'pediment'],
      path: pen(10, 0)
        .to(10, 18, 'kick')
        .to(5, 50, 'belly')
        .to(-7, 52, 'under')
        .to(-7, 57, 'lip')
        .to(16, s, 'panel')
        .to(28, t, 'screen')
        .to(7, t, 'under')
        .to(3, t + 30, 'head')
        .to(80, t + 30, 'top'),
      back: [[80, 0]],
    };
  },
  legs(sh) {
    const s = 62,
      t = s + sh + 10;
    return {
      depth: 68,
      legs: 24,
      belly: [27, 50],
      foot: [4, 21, 8],
      sign: [1.16, 38, t + 24, -4],
      signs: ['kidney', 'cloud', 'boomerang'],
      path: pen(8, 24)
        .curve(-6, 34, 0, 52, 'belly')
        .to(-9, 53, 'under')
        .to(-9, 58, 'lip')
        .to(12, s, 'panel')
        .to(20, t, 'screen')
        .to(4, t, 'under')
        .to(2, t + 24, 'head')
        .curve(6, t + 32, 22, t + 32, 'dome', 5)
        .to(56, t + 32, 'top'),
      back: [
        [70, t + 8],
        [66, 60],
        [58, 24],
      ],
    };
  },
  tower(sh) {
    const s = 64,
      t = s + sh + 10;
    return {
      depth: 82,
      belly: [21, 52],
      foot: [1, 15, 8],
      sign: [1.04, 40, t + 24, 2],
      signs: ['arch', 'burst', 'pediment'],
      path: pen(8, 0)
        .to(8, 16, 'kick')
        .curve(-12, 30, -4, 54, 'belly')
        .to(-10, 55, 'under')
        .to(-10, 60, 'lip')
        .to(14, s + 2, 'panel')
        .to(24, t, 'screen')
        .to(6, t, 'under')
        .to(6, t + 10, 'head')
        .curve(6, t + 42, 42, t + 42, 'dome', 9),
      back: [
        [60, t + 40],
        [76, t + 26],
        [82, t + 4],
        [82, 0],
      ],
    };
  },
  kiosk(sh) {
    const s = 58,
      t = s + sh + 8;
    return {
      depth: 74,
      belly: [20, 46],
      foot: [1, 15, 8],
      awning: true,
      sign: [1.02, 32, t + 58, 14],
      signs: ['ticket', 'slab', 'kidney'],
      path: pen(8, 0)
        .to(8, 16, 'kick')
        .to(8, 47, 'belly')
        .to(-14, 48, 'under')
        .to(-14, 53, 'lip')
        .to(12, s, 'panel')
        .to(18, t, 'screen')
        .to(-16, t + 9, 'under')
        .to(-16, t + 12, 'valance')
        .to(20, t + 33, 'awning')
        .to(74, t + 33, 'top'),
      back: [[74, 0]],
    };
  },
  slab(sh) {
    const s = 62,
      t = s + sh + 8;
    return {
      depth: 88,
      belly: [21, 49],
      foot: [1, 14, 4.5],
      sign: [1.2, 34, t + 24, 26],
      signs: ['ribbon', 'boomerang', 'cloud'],
      path: pen(4, 0)
        .to(5, 15, 'kick')
        .curve(26, 24, 10, 50, 'belly')
        .to(-6, 51, 'under')
        .to(-6, 56, 'lip')
        .to(16, s, 'panel')
        .to(46, t, 'screen')
        .to(32, t + 1, 'under')
        .to(26, t + 26, 'head')
        .curve(28, t + 32, 40, t + 32, 'dome', 4)
        .to(62, t + 32, 'top'),
      back: [
        [88, t + 4],
        [64, 74],
        [84, 0],
      ],
    };
  },
  rocket(sh) {
    // fins at the foot, a nose on top
    const s = 64,
      t = s + sh + 9;
    return {
      depth: 70,
      belly: [22, 52],
      foot: [1, 16, 12],
      fins: true,
      sign: [1.06, 34, t + 20, 0],
      signs: ['burst', 'slab', 'boomerang'],
      path: pen(12, 0)
        .to(12, 18, 'kick')
        .curve(-8, 34, -2, 54, 'belly')
        .to(-9, 55, 'under')
        .to(-9, 60, 'lip')
        .to(14, s, 'panel')
        .to(22, t, 'screen')
        .to(6, t, 'under')
        .to(5, t + 20, 'head')
        .curve(12, t + 52, 40, t + 58, 'dome', 9),
      back: [
        [58, t + 48],
        [68, t + 22],
        [70, 0],
      ],
    };
  },
  icebox(sh) {
    // a round-shouldered fridge on stubby feet
    const s = 62,
      t = s + sh + 9;
    return {
      depth: 74,
      feet: 7,
      belly: [27, 51],
      foot: [9, 23, 0],
      handle: true,
      sign: [0.96, 32, t + 21, -2],
      signs: ['blind', 'kidney', 'arch'],
      path: pen(16, 7)
        .curve(0, 7, 0, 25, 'kick', 5)
        .to(0, 53, 'belly')
        .to(-9, 54, 'under')
        .to(-9, 59, 'lip')
        .to(12, s, 'panel')
        .to(18, t, 'screen')
        .to(0, t, 'under')
        .to(0, t + 14, 'head')
        .curve(0, t + 40, 30, t + 40, 'dome', 8)
        .to(48, t + 40, 'top'),
      back: [
        [66, t + 36],
        [74, t + 18],
        [74, 20],
        [62, 7],
      ],
    };
  },
  longcase(sh) {
    // stepped like a grandfather clock
    const s = 66,
      t = s + sh + 9;
    return {
      depth: 66,
      belly: [28, 53],
      foot: [1, 19, 0],
      sign: [1.12, 38, t + 28, -8],
      signs: ['pediment', 'arch', 'ribbon'],
      path: pen(0, 0)
        .to(0, 20, 'kick')
        .to(10, 25, 'ledge')
        .to(10, 54, 'belly')
        .to(-8, 56, 'under')
        .to(-8, 61, 'lip')
        .to(14, s, 'panel')
        .to(20, t, 'screen')
        .to(8, t, 'under')
        .to(8, t + 14, 'head')
        .to(-4, t + 16, 'under')
        .to(-4, t + 24, 'lip')
        .to(4, t + 28, 'ledge')
        .to(4, t + 38, 'head')
        .to(66, t + 38, 'top'),
      back: [[66, 0]],
    };
  },
  squat(sh) {
    const s = 60,
      t = s + sh + 9;
    return {
      depth: 90,
      belly: [20, 49],
      foot: [1, 14, 15],
      sign: [0.92, 38, t + 25, 0],
      signs: ['arch', 'cloud', 'burst'],
      path: pen(16, 0)
        .to(14, 15, 'kick')
        .curve(-20, 28, -6, 51, 'belly')
        .to(-12, 52, 'under')
        .to(-12, 56, 'lip')
        .to(16, s + 2, 'panel')
        .to(26, t, 'screen')
        .to(8, t, 'under')
        .to(8, t + 8, 'head')
        .curve(8, t + 44, 50, t + 44, 'dome', 10),
      back: [
        [72, t + 40],
        [90, t + 18],
        [94, 60],
        [84, 0],
      ],
    };
  },
  table(sh) {
    // sit down at this one
    return {
      depth: 66,
      legs: 38,
      belly: [40, 53],
      foot: [12, 30, -4],
      stool: true,
      posts: 130,
      sign: [0.96, 34, 154, 60],
      signs: ['ticket', 'slab', 'cloud'],
      path: pen(-4, 38)
        .to(-6, 54, 'lip')
        .to(48, 54 + sh - 4, 'screen')
        .to(66, 54 + sh - 4, 'top'),
      back: [[66, 38]],
    };
  },
  range(sh) {
    const s = 62,
      t = s + sh + 8;
    return {
      depth: 66,
      legs: 22,
      belly: [25, 46],
      foot: [3, 19, 10],
      sign: [0.98, 44, t + 24, -6],
      signs: ['boomerang', 'ribbon', 'kidney'],
      path: pen(10, 22)
        .to(2, 50, 'belly')
        .to(-20, 51, 'under')
        .to(-20, 56, 'lip')
        .to(16, s, 'panel')
        .to(28, t, 'screen')
        .to(10, t, 'under')
        .to(8, t + 18, 'head')
        .to(56, t + 24, 'top'),
      back: [
        [72, 70],
        [60, 22],
      ],
    };
  },
  ride(sh) {
    // wheels, headlamps, and a plinth to stand on
    const s = 70,
      t = s + sh + 7;
    return {
      depth: 104,
      plinth: 14,
      belly: [33, 54],
      foot: [1, 13, -44],
      sign: [0.84, 26, t + 21, -2],
      signs: ['blind', 'ticket'],
      path: pen(-26, 21)
        .to(-28, 31, 'kick')
        .curve(-30, 54, -6, 60, 'belly')
        .to(10, s, 'panel')
        .to(26, t, 'screen')
        .to(4, t, 'under')
        .to(4, t + 20, 'head')
        .curve(6, t + 32, 26, t + 32, 'dome', 6)
        .to(86, t + 32, 'top'),
      back: [
        [104, t + 20],
        [106, 21],
      ],
    };
  },
  telly(sh) {
    const s = 60,
      t = s + sh + 8;
    return {
      depth: 60,
      legs: 34,
      belly: [36, 51],
      foot: [9, 28, 6],
      aerial: true,
      sign: [0.9, 32, t + 24, 0],
      signs: ['kidney', 'cloud', 'blind'],
      path: pen(4, 34)
        .curve(-6, 36, -4, 50, 'belly')
        .to(-10, 51, 'under')
        .to(-10, 55, 'lip')
        .to(8, s, 'panel')
        .to(14, t, 'screen')
        .to(4, t, 'under')
        .to(4, t + 6, 'head')
        .curve(4, t + 14, 16, t + 14, 'dome', 4)
        .to(48, t + 14, 'top'),
      back: [
        [64, t],
        [64, 44],
        [54, 34],
      ],
    };
  },
  theatre(sh) {
    const s = 60,
      t = s + sh + 10;
    return {
      depth: 78,
      belly: [21, 47],
      foot: [1, 16, 10],
      sign: [0.8, 46, t + 30, 2],
      signs: ['arch', 'burst', 'pediment'],
      path: pen(10, 0)
        .to(10, 18, 'kick')
        .to(4, 48, 'belly')
        .to(-10, 50, 'under')
        .to(-10, 55, 'lip')
        .to(16, s, 'panel')
        .to(24, t, 'screen')
        .to(4, t, 'under')
        .to(4, t + 28, 'head')
        .to(78, t + 28, 'top'),
      back: [[78, 0]],
    };
  },
};

// Which bodies suit which game: the first list by its controls, the second is anything its glass fits.
const FIRST = {
  tall: {
    tap: ['legs', 'upright', 'rocket'],
    steer: ['longcase', 'upright', 'rocket'],
    stick: ['tower', 'icebox'],
    point: ['kiosk', 'icebox'],
    drag: ['slab', 'legs'],
    swipe: ['slab', 'longcase'],
  },
  square: {
    tap: ['telly', 'squat'],
    steer: ['squat', 'telly'],
    stick: ['squat', 'legs'],
    point: ['table', 'kiosk'],
    drag: ['table', 'telly'],
    swipe: ['telly', 'table'],
  },
  wide: {
    tap: ['theatre', 'range'],
    steer: ['ride'],
    stick: ['ride', 'range'],
    point: ['theatre', 'telly'],
    drag: ['range', 'theatre'],
    swipe: ['theatre', 'range'],
  },
};
const ANY = {
  tall: ['upright', 'legs', 'tower', 'kiosk', 'slab', 'rocket', 'icebox', 'longcase'],
  square: ['squat', 'table', 'telly', 'legs', 'theatre', 'icebox'],
  wide: ['range', 'ride', 'theatre', 'telly', 'squat'],
};

/** The same game always gets the same body; two games with the same controls usually don't. */
export function pickBody(view, controls, seed) {
  const r = dice(`${seed} body`),
    first = (FIRST[view] ?? FIRST.tall)[controls] ?? ANY.tall,
    any = ANY[view] ?? ANY.tall;
  const list = r() < 0.72 ? first : any;
  return list[Math.floor(r() * list.length)];
}

export function cut(name, view) {
  const [glassW, glassH] = SCREEN[view] ?? SCREEN.tall,
    body = BODIES[name](glassH),
    points = body.path.points;
  return { ...body, name, points, glassW, glassH, width: glassW + 18, height: Math.max(...points.map((p) => p.y)) };
}
