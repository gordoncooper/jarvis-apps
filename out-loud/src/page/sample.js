// A whole conversation with no server and no microphone, at ?source=sample. Someone's recorded side of it goes through
// the real ear and the real turn-taking; only the server's part is played from a script (sample.json), at the pace a
// real one has.

const WAIT = ms => new Promise(resolve => setTimeout(resolve, ms));

export async function createSample({ audio, onMessage }) {
  const script = await (await fetch('sample.json')).json(), sounds = {};
  const load = async name => { sounds[name] = await audio.decodeAudioData(await (await fetch(`sound/sample/${name}.mp3`)).arrayBuffer()); };
  const turns = [...script.turns, script.typed];
  await Promise.all(turns.flatMap(turn => [turn.say && turn.clip, ...(turn.answer ?? []).map((_, n) => `${turn.clip}-${n}`)]).filter(Boolean).map(load));

  const person = audio.createGain();              // where their voice comes out: the ear, and the room
  const pcm = name => Int16Array.from(sounds[name].getChannelData(0), x => x * 32767);
  let at = 0, saying = null, answering = 0, playing = 0, talk = null;

  function speak(turn) {
    saying = turn;
    const sound = audio.createBufferSource(); sound.buffer = sounds[turn.clip]; sound.connect(person); sound.start();
  }
  async function answer(id, turn) {
    const mine = ++answering, gone = () => mine !== answering;
    await WAIT(turn.tool ? 180 : 260); if (gone()) return;
    if (turn.tool) { onMessage({ t: 'line', id, name: 'look' }); await WAIT(500); }
    for (const [n, text] of turn.answer.entries()) {
      await WAIT(n ? 120 : 200); if (gone()) return;
      const name = `${turn.clip}-${n}`;
      onMessage({ t: 'piece', id, n, text, rate: sounds[name].sampleRate, pcm: talk.silent ? null : pcm(name) });
    }
    if (turn.kind === 'bye') onMessage({ t: 'line', id, name: 'anytime', bye: true });
    onMessage({ t: 'end', id });
  }

  const does = {
    async pause({ id }) {
      const turn = saying;
      await WAIT(140);
      if (!turn || turn !== saying) return;
      onMessage({ t: 'heard', id, text: turn.heard, kind: turn.kind === 'nod' ? 'nod' : 'words', wait: turn.answer ? 480 : 1500, ms: 140 });
      if (turn.answer) void answer(id, turn);
    },
    resume() { answering++; }, stop() { answering++; }, drop() {},
    say({ id }) { void answer(id, script.typed); },
  };
  return {
    person,
    start(it) { talk = it; onMessage({ t: 'needs', needs: { model: 'ok', voice: 'ok', cluster: true } }); },
    message(message) { does[message.t]?.(message); },
    sound() {},
    // Their next line, when its moment comes: after an answer, or in the middle of one.
    async play() {
      const mine = ++playing;
      for (at = 0; at < script.turns.length; at++) {
        const turn = script.turns[at];
        while (mine === playing && !(turn.into ? (talk.said?.parts[turn.into]?.done > 0) : !talk.said && (talk.now.floor === 'free' || (at && !script.turns[at - 1].answer)))) await WAIT(40);
        await WAIT(turn.after);
        if (mine !== playing) return;
        speak(turn);
        await WAIT(sounds[turn.clip].duration * 1000);
        if (turn.answer) while (mine === playing && saying === turn && talk.now.floor === 'free') await WAIT(40);
      }
    },
    rest() { playing++; },
  };
}
