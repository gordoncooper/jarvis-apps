// The kit's words: what a game may say, what else means the same, and how a near miss is understood.
// Models and people reach for the words other kits taught them, so those work too.
K.random = (seed) => {
  let h = 2166136261;
  for (const ch of String(seed)) h = Math.imul(h ^ ch.charCodeAt(0), 16777619);
  return () => {
    h = (h + 0x6d2b79f5) | 0;
    let t = Math.imul(h ^ (h >>> 15), 1 | h);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
};
// The closest name in a list, or null: 'hedgehogs' finds 'hedgehog', 'red car' finds 'car'.
K.near = (word, list, slips) => {
  const w = String(word)
    .slice(0, 40)
    .toLowerCase()
    .replace(/[^a-z0-9 ]/g, '');
  if (!w) return null;
  if (list.includes(w)) return w;
  const parts = w.split(' ').reverse();
  for (const p of parts) if (list.includes(p)) return p;
  const gap = (a, b) => {
    let row = [...Array(b.length + 1).keys()];
    for (let i = 1; i <= a.length; i++) {
      let d = i - 1;
      row[0] = i;
      for (let j = 1; j <= b.length; j++) {
        const o = row[j];
        row[j] = Math.min(row[j] + 1, row[j - 1] + 1, d + (a[i - 1] !== b[j - 1]));
        d = o;
      }
    }
    return row[b.length];
  };
  let best = null,
    score = (slips ?? (w.length < 5 ? 0 : w.length < 8 ? 1 : 2)) + 1; // a short word one letter off is another word
  for (const n of list) {
    const d = w === n + 's' ? 0 : gap(w, n);
    if (d < score) {
      score = d;
      best = n;
    }
  }
  return best;
};
// Other words for a drawing we have.
K.alias = {
  spaceship: 'ship',
  spacecraft: 'ship',
  starship: 'ship',
  plane: 'plane',
  airplane: 'plane',
  aeroplane: 'plane',
  kitten: 'cat',
  kitty: 'cat',
  puppy: 'dog',
  hound: 'dog',
  chicken: 'chick',
  hen: 'chick',
  bunny: 'rabbit',
  hare: 'rabbit',
  rat: 'mouse',
  lamb: 'sheep',
  bug: 'beetle',
  ladybug: 'beetle',
  insect: 'beetle',
  dino: 'dinosaur',
  trex: 'dinosaur',
  squid: 'octopus',
  jellyfish: 'octopus',
  shark: 'shark',
  orca: 'whale',
  dolphin: 'whale',
  human: 'person',
  man: 'person',
  woman: 'person',
  boy: 'person',
  girl: 'person',
  kid: 'person',
  player: 'person',
  hero: 'person',
  villager: 'person',
  princess: 'person',
  king: 'crown',
  witch: 'wizard',
  mage: 'wizard',
  skeleton: 'ghost',
  zombie: 'monster',
  demon: 'monster',
  ogre: 'monster',
  enemy: 'monster',
  goblin: 'monster',
  blob: 'slime',
  jelly: 'slime',
  android: 'robot',
  drone: 'ufo',
  saucer: 'ufo',
  asteroid: 'rock',
  meteor: 'comet',
  boulder: 'rock',
  stone: 'rock',
  money: 'coin',
  diamond: 'gem',
  jewel: 'gem',
  crystal: 'gem',
  ruby: 'gem',
  emerald: 'gem',
  treasure: 'chest',
  box: 'crate',
  present: 'gift',
  dynamite: 'bomb',
  mine: 'bomb',
  fire: 'flame',
  bolt: 'lightning',
  thunder: 'lightning',
  water: 'drop',
  raindrop: 'drop',
  snow: 'snowflake',
  ice: 'snowflake',
  plant: 'flower',
  rose: 'flower',
  sunflower: 'flower',
  bush: 'tree',
  fir: 'pine',
  christmastree: 'pine',
  building: 'house',
  home: 'house',
  tower: 'castle',
  train: 'train',
  lorry: 'truck',
  van: 'truck',
  taxi: 'car',
  racecar: 'car',
  bicycle: 'bike',
  motorbike: 'bike',
  sailboat: 'boat',
  donut: 'cookie',
  doughnut: 'cookie',
  biscuit: 'cookie',
  cupcake: 'cake',
  muffin: 'cake',
  fruit: 'apple',
  strawberry: 'cherry',
  berry: 'cherry',
  orange: 'apple',
  sandwich: 'burger',
  hamburger: 'burger',
  eggs: 'egg',
  toadstool: 'mushroom',
  mail: 'letter',
  envelope: 'letter',
  scroll: 'letter',
  music: 'note',
  lamp: 'lantern',
  torch: 'flame',
  sparkle: 'spark',
  twinkle: 'spark',
  football: 'ball',
  basketball: 'ball',
  marble: 'ball',
  brolly: 'umbrella',
  lilypad: 'lily',
  world: 'planet',
  earth: 'planet',
  trophy: 'crown',
  life: 'heart',
  lives: 'heart',
  love: 'heart',
  cursor: 'hand',
  rubberduck: 'duck',
  kernelpop: 'popcorn',
};

K.controls = ['tap', 'steer', 'stick', 'drag', 'point', 'swipe'];
// Every word a game may use, in one place: the frame hands them over by name, and the check on the
// server (inspect.ts) knows any other word for a mistake.
K.names = (
  'W H PI TAU ctx input camera game rect circle ellipse pie ring line poly path text textWidth sprite shape glow dark hud clear ' +
  'burst trail confetti pop say shake flash freeze sfx note music addScore gameOver win stat rnd rint pick shuffle chance clamp lerp dist angle hit ' +
  'ramp wave ease every after stop tween each remove walk grid mix drift setTimeout setInterval clearTimeout clearInterval performance console'
).split(' ');
// The same words under the names other kits taught people, and models.
K.also = {
  random: 'rnd',
  rand: 'rnd',
  randomRange: 'rnd',
  randFloat: 'rnd',
  randInt: 'rint',
  randomInt: 'rint',
  irnd: 'rint',
  choose: 'pick',
  choice: 'pick',
  sample: 'pick',
  randomChoice: 'pick',
  drawRect: 'rect',
  fillRect: 'rect',
  box: 'rect',
  drawCircle: 'circle',
  fillCircle: 'circle',
  oval: 'ellipse',
  drawLine: 'line',
  polygon: 'poly',
  drawText: 'text',
  print: 'text',
  label: 'text',
  drawSprite: 'sprite',
  image: 'sprite',
  drawImage: 'sprite',
  defineSprite: 'shape',
  defineShape: 'shape',
  cls: 'clear',
  background: 'clear',
  particles: 'burst',
  explode: 'burst',
  emit: 'burst',
  splash: 'burst',
  floatText: 'pop',
  popText: 'pop',
  popup: 'pop',
  showText: 'pop',
  message: 'say',
  announce: 'say',
  banner: 'say',
  toast: 'say',
  screenShake: 'shake',
  hitStop: 'freeze',
  sound: 'sfx',
  playSound: 'sfx',
  playSfx: 'sfx',
  beep: 'sfx',
  tone: 'note',
  playNote: 'note',
  playMusic: 'music',
  endGame: 'gameOver',
  lose: 'gameOver',
  die: 'gameOver',
  victory: 'win',
  winGame: 'win',
  distance: 'dist',
  angleTo: 'angle',
  collide: 'hit',
  collides: 'hit',
  overlap: 'hit',
  overlaps: 'hit',
  touching: 'hit',
  constrain: 'clamp',
  interval: 'every',
  delay: 'after',
  wait: 'after',
  animate: 'tween',
  move: 'walk',
  moveAndCollide: 'walk',
  forEach: 'each',
  makeGrid: 'grid',
  createGrid: 'grid',
  light: 'glow',
  darkness: 'dark',
  oscillate: 'wave',
  gainScore: 'addScore',
};
