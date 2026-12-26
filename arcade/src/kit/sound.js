// Sound: every noise and tune is made here, from oscillators and noise. No files.
// K.sound(): { sfx, note, music, tick, wake, hush, level }
K.sound = () => {
  let ac = null,
    out = null,
    noise = null,
    muted = false;
  const now = () => ac.currentTime;
  const hz = (n) => 440 * 2 ** ((n - 69) / 12);

  const wake = () => {
    if (ac) {
      if (ac.state !== 'running') ac.resume().catch(() => {});
      return;
    }
    if (typeof AudioContext === 'undefined') return;
    ac = new AudioContext({ latencyHint: 'interactive' });
    const squash = ac.createDynamicsCompressor();
    squash.threshold.value = -16;
    squash.ratio.value = 5;
    squash.attack.value = 0.004;
    squash.release.value = 0.16;
    out = ac.createGain();
    out.gain.value = muted ? 0 : 0.8;
    out.connect(squash);
    squash.connect(ac.destination);
    noise = ac.createBuffer(1, ac.sampleRate, ac.sampleRate);
    const d = noise.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  };

  // One voice: a wave (or 'noise') sliding from f0 to f1 under a quick envelope.
  const voice = (at, wave, f0, f1, dur, vol, o = {}) => {
    const g = ac.createGain(),
      a = Math.min(o.attack ?? 0.004, dur / 2);
    g.gain.setValueAtTime(0, at);
    g.gain.linearRampToValueAtTime(vol, at + a);
    if (o.hold) g.gain.setValueAtTime(vol, at + a + o.hold);
    g.gain.exponentialRampToValueAtTime(0.0008, at + dur);
    let src;
    if (wave === 'noise') {
      src = ac.createBufferSource();
      src.buffer = noise;
      src.loop = true;
      const f = ac.createBiquadFilter();
      f.type = o.filter || 'lowpass';
      f.Q.value = o.q ?? 1;
      f.frequency.setValueAtTime(f0, at);
      f.frequency.exponentialRampToValueAtTime(Math.max(30, f1), at + dur);
      src.connect(f);
      f.connect(g);
      src.start(at, Math.random() * 0.8);
      src.stop(at + dur + 0.02);
    } else {
      src = ac.createOscillator();
      src.type = wave;
      src.frequency.setValueAtTime(f0, at);
      src.frequency.exponentialRampToValueAtTime(Math.max(20, f1), at + dur * (o.bend ?? 1));
      if (o.vib) {
        const l = ac.createOscillator(),
          lg = ac.createGain();
        l.frequency.value = o.vib[0];
        lg.gain.value = o.vib[1];
        l.connect(lg);
        lg.connect(src.frequency);
        l.start(at);
        l.stop(at + dur);
      }
      if (o.lp) {
        const f = ac.createBiquadFilter();
        f.type = 'lowpass';
        f.frequency.value = o.lp;
        src.connect(f);
        f.connect(g);
      } else src.connect(g);
      src.start(at);
      src.stop(at + dur + 0.02);
    }
    g.connect(o.to || out);
  };

  // name: [wave, from Hz, to Hz, seconds, volume, delay, options] ...
  const FX = {
    jump: [
      ['square', 260, 620, 0.16, 0.13],
      ['triangle', 260, 620, 0.18, 0.2],
    ],
    bounce: [
      ['sine', 190, 420, 0.13, 0.4],
      ['triangle', 380, 760, 0.07, 0.1],
    ],
    land: [
      ['noise', 700, 120, 0.09, 0.3],
      ['sine', 150, 70, 0.1, 0.35],
    ],
    step: [['noise', 1500, 500, 0.035, 0.13]],
    coin: [
      ['square', 988, 988, 0.07, 0.1],
      ['square', 1319, 1319, 0.26, 0.1, 0.07],
    ],
    gem: [
      ['triangle', 1047, 1047, 0.1, 0.2],
      ['triangle', 1319, 1319, 0.1, 0.2, 0.06],
      ['triangle', 1568, 1568, 0.3, 0.2, 0.12],
    ],
    eat: [
      ['noise', 1300, 500, 0.05, 0.3, 0, { filter: 'bandpass', q: 3 }],
      ['noise', 1100, 400, 0.06, 0.3, 0.08, { filter: 'bandpass', q: 3 }],
      ['sine', 300, 520, 0.1, 0.22, 0.1],
    ],
    pop: [
      ['sine', 340, 1000, 0.08, 0.4],
      ['noise', 3000, 900, 0.04, 0.15],
    ],
    hit: [
      ['noise', 2600, 200, 0.14, 0.4],
      ['square', 220, 70, 0.14, 0.16],
    ],
    hurt: [
      ['sawtooth', 420, 90, 0.28, 0.16, 0, { lp: 1800 }],
      ['noise', 1400, 200, 0.16, 0.25],
    ],
    boom: [
      ['noise', 1600, 50, 0.7, 0.75],
      ['sine', 130, 32, 0.55, 0.7],
    ],
    crash: [
      ['noise', 6000, 300, 0.5, 0.4],
      ['noise', 900, 80, 0.35, 0.5],
      ['square', 130, 45, 0.3, 0.14],
    ],
    laser: [
      ['sawtooth', 1500, 180, 0.17, 0.12, 0, { lp: 5000 }],
      ['square', 900, 120, 0.12, 0.06],
    ],
    zap: [
      ['sawtooth', 180, 1300, 0.1, 0.12, 0, { vib: [70, 300] }],
      ['noise', 5000, 1500, 0.1, 0.13, 0, { filter: 'highpass' }],
    ],
    shoot: [
      ['noise', 3400, 350, 0.08, 0.3],
      ['square', 640, 150, 0.09, 0.1],
    ],
    launch: [
      ['noise', 280, 2600, 0.45, 0.3, 0, { filter: 'bandpass', q: 1.5, attack: 0.05 }],
      ['sine', 140, 560, 0.4, 0.25],
    ],
    whoosh: [['noise', 380, 2800, 0.24, 0.3, 0, { filter: 'bandpass', q: 2.2, attack: 0.08 }]],
    splash: [
      ['noise', 2600, 320, 0.34, 0.4, 0, { attack: 0.015 }],
      ['sine', 620, 190, 0.12, 0.16],
      ['sine', 420, 900, 0.1, 0.1, 0.12],
    ],
    drip: [['sine', 520, 1250, 0.08, 0.3]],
    power: [
      ['square', 330, 330, 0.08, 0.1],
      ['square', 440, 440, 0.08, 0.1, 0.07],
      ['square', 554, 554, 0.08, 0.1, 0.14],
      ['square', 740, 740, 0.26, 0.11, 0.21],
    ],
    level: [
      ['triangle', 523, 523, 0.1, 0.24],
      ['triangle', 659, 659, 0.1, 0.24, 0.09],
      ['triangle', 784, 784, 0.1, 0.24, 0.18],
      ['triangle', 1047, 1047, 0.4, 0.26, 0.27],
    ],
    win: [
      ['triangle', 523, 523, 0.14, 0.26],
      ['triangle', 659, 659, 0.14, 0.26, 0.12],
      ['triangle', 784, 784, 0.14, 0.26, 0.24],
      ['triangle', 1047, 1047, 0.7, 0.28, 0.36],
      ['square', 1319, 1319, 0.5, 0.06, 0.36],
      ['square', 1568, 1568, 0.5, 0.05, 0.46],
    ],
    lose: [
      ['triangle', 392, 370, 0.2, 0.28],
      ['triangle', 349, 330, 0.2, 0.28, 0.18],
      ['triangle', 294, 277, 0.2, 0.28, 0.36],
      ['triangle', 233, 160, 0.7, 0.3, 0.54, { vib: [6, 9] }],
    ],
    click: [['square', 1100, 700, 0.025, 0.1]],
    tick: [['square', 1900, 1900, 0.02, 0.07]],
    chime: [
      ['sine', 1568, 1568, 0.9, 0.18],
      ['sine', 2352, 2352, 0.6, 0.08],
      ['sine', 3136, 3136, 0.4, 0.05],
    ],
    bell: [
      ['sine', 880, 880, 1.1, 0.22],
      ['sine', 1310, 1310, 0.8, 0.1],
      ['sine', 2090, 2090, 0.5, 0.07],
      ['noise', 5000, 2000, 0.02, 0.1],
    ],
    thud: [
      ['sine', 170, 45, 0.2, 0.65],
      ['noise', 420, 80, 0.1, 0.28],
    ],
    knock: [
      ['triangle', 420, 240, 0.06, 0.4],
      ['noise', 1800, 600, 0.03, 0.2],
    ],
    crunch: [
      ['noise', 2400, 400, 0.06, 0.4],
      ['noise', 1700, 250, 0.09, 0.4, 0.06],
    ],
    squeak: [
      ['sine', 900, 1700, 0.09, 0.18],
      ['sine', 1500, 1100, 0.08, 0.14, 0.09],
    ],
    alarm: [
      ['square', 740, 740, 0.14, 0.09],
      ['square', 554, 554, 0.14, 0.09, 0.16],
      ['square', 740, 740, 0.14, 0.09, 0.32],
    ],
    engine: [['sawtooth', 70, 110, 0.3, 0.16, 0, { lp: 500 }]],
    magic: [
      ['sine', 700, 1400, 0.3, 0.12, 0, { vib: [14, 60] }],
      ['sine', 1050, 2100, 0.34, 0.09, 0.06, { vib: [11, 80] }],
      ['sine', 1400, 2800, 0.4, 0.06, 0.12],
    ],
  };
  const same = {
    explosion: 'boom',
    explode: 'boom',
    bang: 'boom',
    collect: 'coin',
    pickup: 'coin',
    score: 'coin',
    point: 'coin',
    blip: 'click',
    tap: 'click',
    select: 'click',
    beep: 'tick',
    damage: 'hurt',
    die: 'lose',
    death: 'lose',
    gameover: 'lose',
    victory: 'win',
    success: 'level',
    levelup: 'level',
    powerup: 'power',
    swoosh: 'whoosh',
    swish: 'whoosh',
    fire: 'shoot',
    flap: 'whoosh',
    chomp: 'eat',
    swing: 'whoosh',
    hop: 'jump',
    buzz: 'zap',
    smash: 'crash',
    break: 'crash',
    spell: 'magic',
    ding: 'bell',
    water: 'splash',
    drop: 'drip',
    wrong: 'hurt',
    error: 'hurt',
    match: 'gem',
    rocket: 'launch',
  };

  let last = {};
  const sfx = (name, pitch = 1) => {
    const key = FX[name] ? name : same[String(name).toLowerCase()] || K.near(String(name), Object.keys(FX)) || 'click';
    if (!ac || muted || ac.state !== 'running') return;
    const t = now();
    if (t - (last[key] || 0) < 0.03) return; // a swarm of the same noise in one frame is one noise
    last[key] = t;
    const p = (Number.isFinite(pitch) && pitch > 0 ? Math.min(4, Math.max(0.25, pitch)) : 1) * (1 + (Math.random() - 0.5) * 0.05);
    for (const [w, a, b, d, v, delay = 0, o] of FX[key]) voice(t + delay, w, a * p, b * p, d, v, o);
  };

  const VOICES = {
    pluck: (at, f, d, v) => {
      voice(at, 'triangle', f, f, d, v * 0.5);
      voice(at, 'square', f, f, d * 0.5, v * 0.08);
    },
    bell: (at, f, d, v) => {
      voice(at, 'sine', f, f, d * 1.6, v * 0.4);
      voice(at, 'sine', f * 2.76, f * 2.76, d * 0.7, v * 0.1);
    },
    horn: (at, f, d, v) => voice(at, 'sawtooth', f, f, d, v * 0.24, { lp: f * 4, attack: 0.03, hold: d * 0.5 }),
    voice: (at, f, d, v) => {
      voice(at, 'triangle', f * 0.97, f, d, v * 0.5, { attack: 0.03, hold: d * 0.55, vib: [5.5, f * 0.012] });
      voice(at, 'sine', f * 2, f * 2, d, v * 0.1, { attack: 0.04, hold: d * 0.4 });
    },
    drum: (at, f, d, v) => {
      voice(at, 'sine', f * 1.6, f * 0.7, Math.min(d, 0.25), v * 0.8);
      voice(at, 'noise', 900, 200, 0.06, v * 0.3);
    },
    chip: (at, f, d, v) => voice(at, 'square', f, f, d, v * 0.16, { hold: d * 0.5 }),
  };
  // note(60) is middle C; note('E4') works too.
  const pitchOf = (n) => {
    if (typeof n === 'number') return n;
    const m = /^([A-Ga-g])([#b]?)(-?\d)?$/.exec(String(n).trim());
    return m
      ? { c: 0, d: 2, e: 4, f: 5, g: 7, a: 9, b: 11 }[m[1].toLowerCase()] +
          (m[2] === '#' ? 1 : m[2] === 'b' ? -1 : 0) +
          12 * ((m[3] ?? 4) * 1 + 1)
      : 60;
  };
  const note = (n, secs = 0.3, kind = 'pluck', vol = 1) => {
    if (!ac || muted || ac.state !== 'running') return;
    const p = pitchOf(n);
    if (Number.isFinite(p))
      (VOICES[kind] || VOICES.pluck)(
        now(),
        hz(Math.min(108, Math.max(24, p))),
        Math.min(4, Math.max(0.05, +secs || 0.3)),
        Math.min(1.5, Math.max(0, +vol || 1)) * 0.6,
      );
  };

  // Tunes: a mood sets the scale, the chords and who plays; the game's own seed writes the melody.
  const MOODS = {
    bouncy: {
      bpm: 126,
      scale: [0, 2, 4, 7, 9],
      chords: [0, 9, 5, 7],
      root: 60,
      kick: 'x...x...x...x...',
      snare: '....x.......x..x',
      hat: 'x.x.x.x.x.x.x.x.',
      bass: 'x..x..x.x..x..x.',
      lead: 'pluck',
      rate: 0.55,
    },
    chase: {
      bpm: 152,
      scale: [0, 2, 3, 5, 7, 10],
      chords: [0, 0, 8, 10],
      root: 57,
      kick: 'x..x..x.x..x..x.',
      snare: '....x.......x...',
      hat: 'xxxxxxxxxxxxxxxx',
      bass: 'x.xxx.xxx.xxx.xx',
      lead: 'chip',
      rate: 0.6,
    },
    calm: {
      bpm: 84,
      scale: [0, 2, 4, 7, 9],
      chords: [0, 5, 9, 7],
      root: 60,
      kick: 'x.......x.......',
      snare: '................',
      hat: '....x.......x...',
      bass: 'x.......x.....x.',
      lead: 'bell',
      rate: 0.3,
      pad: 1,
    },
    spooky: {
      bpm: 96,
      scale: [0, 2, 3, 6, 7, 11],
      chords: [0, 1, 0, 8],
      root: 57,
      kick: 'x.........x.....',
      snare: '............x...',
      hat: '..x...x...x...x.',
      bass: 'x.....x...x.....',
      lead: 'bell',
      rate: 0.35,
      pad: 1,
    },
    dreamy: {
      bpm: 100,
      scale: [0, 2, 4, 6, 7, 9, 11],
      chords: [0, 2, 9, 7],
      root: 62,
      kick: 'x.......x.......',
      snare: '........x.......',
      hat: 'x...x...x...x...',
      bass: 'x.....x.x.......',
      lead: 'bell',
      rate: 0.45,
      pad: 1,
    },
    heroic: {
      bpm: 132,
      scale: [0, 2, 4, 5, 7, 9, 11],
      chords: [0, 5, 9, 7],
      root: 60,
      kick: 'x...x...x...x.x.',
      snare: '....x..x....x...',
      hat: 'x.xxx.xxx.xxx.xx',
      bass: 'x.x.x.x.x.x.x.x.',
      lead: 'horn',
      rate: 0.45,
    },
    sneaky: {
      bpm: 108,
      scale: [0, 3, 5, 6, 7, 10],
      chords: [0, 0, 5, 3],
      root: 57,
      kick: 'x.....x.........',
      snare: '....x.......x...',
      hat: '..x...x...x...xx',
      bass: 'x..x..x...x..x..',
      lead: 'pluck',
      rate: 0.35,
    },
    space: {
      bpm: 112,
      scale: [0, 2, 3, 7, 9],
      chords: [0, 8, 3, 10],
      root: 57,
      kick: 'x...x...x...x...',
      snare: '....x.......x...',
      hat: '..x...x...x...x.',
      bass: 'x.x.x.x.x.x.x.x.',
      lead: 'chip',
      rate: 0.4,
      pad: 1,
    },
    party: {
      bpm: 120,
      scale: [0, 2, 3, 5, 7, 10],
      chords: [0, 5, 10, 3],
      root: 58,
      kick: 'x...x...x...x...',
      snare: '....x.......x...',
      hat: '..x...x...x...x.',
      bass: '..x...x...x...xx',
      lead: 'pluck',
      rate: 0.55,
    },
  };
  const alike = {
    happy: 'bouncy',
    fun: 'bouncy',
    silly: 'bouncy',
    fast: 'chase',
    action: 'chase',
    drive: 'chase',
    tense: 'chase',
    battle: 'chase',
    relaxed: 'calm',
    peaceful: 'calm',
    scary: 'spooky',
    dark: 'spooky',
    dream: 'dreamy',
    magical: 'dreamy',
    epic: 'heroic',
    adventure: 'heroic',
    stealth: 'sneaky',
    mystery: 'sneaky',
    scifi: 'space',
    dance: 'party',
    funky: 'party',
    disco: 'party',
    night: 'sneaky',
  };
  let tune = null,
    bus = null,
    next = 0,
    skew = null;

  const compose = (mood, bpm, seed) => {
    const m = MOODS[mood],
      r = K.random(seed),
      n = m.scale.length;
    // One bar of rhythm and steps, answered by a varied second bar: heard often enough to be hummed.
    const bar = () => {
      let at = Math.floor(r() * n);
      return [...Array(16)].map((_, i) => {
        if (r() > m.rate * (i % 4 === 0 ? 1.5 : i % 2 ? 0.45 : 1)) return null;
        at += Math.round((r() - 0.5) * 4);
        at = Math.max(-1, Math.min(n + 2, at));
        return at;
      });
    };
    const a = bar(),
      b = bar(),
      c = a.map((v, i) => (i < 8 ? v : b[i]));
    return { m, mood, bpm: bpm || m.bpm, bars: [a, c, a, b], id: Math.random() };
  };
  const degree = (m, i) => {
    const n = m.scale.length,
      o = Math.floor(i / n);
    return m.scale[i - o * n] + 12 * o;
  };

  const sixteenth = (at, i, heat) => {
    const { m, bars, bpm } = tune,
      s = i % 16,
      bar = Math.floor(i / 16) % 4,
      len = 15 / bpm,
      chord = m.chords[bar],
      to = bus;
    if (m.kick[s] === 'x') voice(at, 'sine', 150, 42, 0.16, 0.5, { to });
    if (m.snare[s] === 'x' && heat > 0.1) {
      voice(at, 'noise', 3200, 900, 0.12, 0.16, { to, filter: 'bandpass', q: 0.7 });
      voice(at, 'triangle', 220, 140, 0.07, 0.12, { to });
    }
    if (m.hat[s] === 'x' && heat > 0.25) voice(at, 'noise', 8000, 7000, 0.035, s % 4 ? 0.04 : 0.06, { to, filter: 'highpass' });
    if (m.bass[s] === 'x') {
      const f = hz(m.root - 24 + chord);
      voice(at, 'triangle', f, f, len * 1.8, 0.34, { to });
      voice(at, 'square', f, f, len * 1.4, 0.06, { to, lp: 700 });
    }
    if (m.pad && s === 0)
      for (const k of [0, 2, 4]) {
        const f = hz(m.root + chord + degree(m, k % m.scale.length) - 12);
        voice(at, 'sawtooth', f, f * 1.003, len * 15, 0.035, { to, lp: 900, attack: 0.3, hold: len * 9 });
      }
    const step = bars[bar][s];
    if (step !== null && (heat > 0.15 || bar % 2 === 0)) {
      const f = hz(m.root + 12 + degree(m, step) + (chord % 12 > 6 ? chord - 12 : chord));
      if (m.lead === 'bell') {
        voice(at, 'sine', f, f, len * 4, 0.1, { to });
        voice(at, 'sine', f * 2, f * 2, len * 2, 0.03, { to });
      } else if (m.lead === 'horn') voice(at, 'sawtooth', f, f, len * 1.9, 0.07, { to, lp: 2200, attack: 0.012, hold: len * 0.7 });
      else if (m.lead === 'chip') voice(at, 'square', f, f, len * 1.5, 0.045, { to });
      else {
        voice(at, 'triangle', f, f, len * 1.6, 0.13, { to });
        voice(at, 'square', f, f, len * 0.6, 0.018, { to });
      }
      if (heat > 0.75 && s % 4 === 0) voice(at, 'triangle', f * 2, f * 2, len, 0.04, { to });
    }
  };
  const cut = () => {
    if (bus) {
      const b = bus;
      b.gain.setTargetAtTime(0, now(), 0.04);
      bus = null;
    }
  };
  const music = (mood, bpm, seed) => {
    if (!mood || /^(off|none|stop|silence)$/i.test(mood)) {
      tune = null;
      if (ac) cut();
      return 0;
    }
    const key = MOODS[mood] ? mood : alike[String(mood).toLowerCase()] || K.near(String(mood), Object.keys(MOODS)) || 'bouncy';
    bpm = Number.isFinite(bpm) ? Math.min(220, Math.max(50, bpm)) : 0;
    if (!tune || tune.mood !== key || (bpm && tune.bpm !== bpm)) {
      tune = compose(key, bpm, seed);
      skew = null;
      if (ac) cut();
    }
    return tune.bpm;
  };
  // Called every frame. The game's own beat is the clock and the tune follows it, so what a game
  // does on the beat is heard on the beat.
  const tick = (beat, heat) => {
    if (!ac || !tune || muted || ac.state !== 'running') return;
    if (!bus) {
      bus = ac.createGain();
      bus.gain.value = 0.5;
      bus.connect(out);
      skew = null;
    }
    const per = 60 / tune.bpm,
      off = now() - beat * per;
    if (skew === null || Math.abs(off - skew) > 0.06) {
      skew = off;
      next = Math.ceil(beat * 4 - 0.01);
    } else skew += (off - skew) * 0.02;
    while (skew + (next * per) / 4 < now() + 0.12) {
      const at = skew + (next * per) / 4;
      if (at > now() - 0.02) sixteenth(Math.max(at, now()), next, heat);
      next++;
    }
  };
  const hush = () => {
    if (ac) cut();
  };
  const level = (m) => {
    muted = !!m;
    if (out) out.gain.setTargetAtTime(muted ? 0 : 0.8, now(), 0.02);
  };
  return { sfx, note, music, tick, wake, hush, level, moods: Object.keys(MOODS), effects: Object.keys(FX) };
};
