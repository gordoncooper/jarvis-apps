// Conversations replayed frame by frame: who speaks when, and what the turn-taking makes of it.
import { describe, expect, test } from "bun:test";
import { createTurns, FRAME_MS } from "../src/page/turns.js";

type Act = { do: string; id?: number; at: number };
type Words = { kind?: string; wait?: number; after?: number };

// Plays speech ("300" is 300 ms of it) and quiet ("-300"), and answers each pause with the next of `heard`.
function play(turns = createTurns(), heard: (Words | null)[] = []) {
  let now = 0;
  const acts: Act[] = [], due: { at: number; id: number; words: Words }[] = [];
  const take = (list: { do: string; id?: number }[]) => {
    for (const act of list) {
      acts.push({ ...act, at: now });
      if (act.do === "pause") { const words = heard.length > 1 ? heard.shift() : heard[0]; if (words) due.push({ at: now + (words.after ?? 128), id: act.id!, words }); }
    }
  };
  const run = (ms: number, frame = {}) => {
    for (let left = Math.abs(ms); left > 0; left -= FRAME_MS) {
      now += FRAME_MS;
      while (due.length && due[0].at <= now) { const { id, words } = due.shift()!; take(turns.words({ id, kind: words.kind ?? "words", wait: words.wait ?? 480 })); }
      take(turns.frame({ p: ms > 0 ? 0.95 : 0.02, ...frame }));
    }
  };
  return { turns, acts, take, run, did: () => acts.map((act) => act.do).join(" "), get now() { return now; } };
}
const started = (heard: (Words | null)[] = [{}]) => {
  const it = play(createTurns(), heard);
  it.run(800); it.run(-1000); it.take(it.turns.sounding()); it.acts.length = 0;
  return it;
};

describe("a turn", () => {
  test("ends at the pause its words ask for, and is asked about before that", () => {
    const it = play(undefined, [{ wait: 480 }]);
    it.run(-500); it.run(1000); const quiet = it.now; it.run(-1000);
    expect(it.did()).toBe("open pause commit");
    expect(it.acts[1].at - quiet).toBe(192);
    expect(it.acts[2].at - quiet).toBeWithin(480, 520);
  });
  test("waits longer for words that aren't finished, and goes on as the same turn", () => {
    const it = play(undefined, [{ wait: 1500 }, { wait: 480 }]);
    it.run(1200); it.run(-900); it.run(700); it.run(-700);
    expect(it.did()).toBe("open pause resume pause commit");
    expect(new Set(it.acts.map((act) => act.id)).size).toBe(1);
  });
  test("goes on after it seemed over, while no answer has been heard", () => {
    const it = play(undefined, [{}, {}]);
    it.run(1200); it.run(-900); it.run(700); it.run(-700);
    expect(it.did()).toBe("open pause commit resume pause commit");
    expect(new Set(it.acts.map((act) => act.id)).size).toBe(1);
  });
  test("ends without its words when they're slow, or never come", () => {
    const it = play(undefined, [null]);
    it.run(800); it.run(-1200);
    expect(it.did()).toBe("open pause commit");
  });
  test("is taken back when its late words turn out to be nothing", () => {
    const it = play(undefined, [{ kind: "nothing", after: 1000 }]);
    it.run(800); it.run(-1600);
    expect(it.did()).toBe("open pause commit drop");
    expect(it.turns.state.floor).toBe("free");
  });
  test("isn't started by a cough, a click or a burst of them", () => {
    const it = play();
    for (const ms of [96, 192, 224, 64, 128]) { it.run(ms); it.run(-250); }
    expect(it.did()).toBe("");
  });
  test("is started by the shortest word people say", () => {
    const it = play(undefined, [{}]);
    it.run(288); it.run(-700);
    expect(it.did()).toBe("open pause commit");
  });
  test("a word with a catch in it is one word", () => {
    const it = play(undefined, [{}]);
    it.run(160); it.run(-96); it.run(160); it.run(-700);
    expect(it.did()).toBe("open pause commit");
  });
  test("ends in a room with a hum, where silence never comes", () => {
    const it = play(undefined, [{}]); it.run(900); it.run(1600, { p: 0.42 });
    expect(it.did()).toBe("open pause commit");
  });
  test("with no words after a long while of speech asks again, but not for a short noise", () => {
    const long = play(undefined, [{ kind: "nothing" }]); long.run(1400); long.run(-700);
    expect(long.did()).toBe("open pause drop again");
    const late = play(undefined, [{ kind: "nothing", after: 900 }]); late.run(1400); late.run(-1500);
    expect(late.did()).toBe("open pause commit drop again");
    const short = play(undefined, [{ kind: "nothing" }]); short.run(400); short.run(-700);
    expect(short.did()).toBe("open pause drop");
  });
});

describe("talking over Jarvis", () => {
  test("it goes quiet within a tenth of a second, holds, and stops once it's sure", () => {
    const it = started([{}]);
    it.run(1500);
    expect(it.did()).toBe("duck hold open stop");
    const at = Object.fromEntries(it.acts.map((act) => [act.do, act.at])), began = it.now - 1504;
    expect(at.duck - began).toBeLessThanOrEqual(96);
    expect(at.hold - began).toBeLessThanOrEqual(256);
    expect(at.stop - began).toBeLessThanOrEqual(1000);
  });
  test("a cough only makes it dip", () => {
    const it = started(); it.run(160); it.run(-400);
    expect(it.did()).toBe("duck unduck");
  });
  test("a longer cough makes it wait, then go on", () => {
    const it = started([{ kind: "nothing" }]); it.run(400); it.run(-700);
    expect(it.did()).toBe("duck hold open pause drop carryOn");
    expect(it.turns.state.floor).toBe("sounding");
  });
  test("a nod lets it go on", () => {
    const it = started([{ kind: "nod" }]); it.run(480); it.run(-700);
    expect(it.did()).toBe("duck hold open pause drop carryOn");
  });
  test("a short word that isn't a nod stops it, and is answered", () => {
    const it = started([{ kind: "words" }]); it.run(480); it.run(-900);
    expect(it.did()).toBe("duck hold open pause stop commit");
  });
  test("\"stop\" stops it and isn't answered", () => {
    const it = started([{ kind: "hush" }]); it.run(480); it.run(-900);
    expect(it.did()).toBe("duck hold open pause drop stop");
    expect(it.turns.state).toMatchObject({ floor: "free", turn: null });
  });
  test("with no words to go by, it waits for them, and goes on when none come", () => {
    const it = started([null]); it.run(480); it.run(-5000);
    expect(it.did()).toBe("duck hold open pause");
    it.run(-1500); expect(it.did()).toBe("duck hold open pause drop carryOn");
  });
  test("a long laugh stops it, and isn't answered", () => {
    const it = started([{ kind: "nod" }]); it.run(1400); it.run(-700);
    expect(it.did()).toBe("duck hold open stop pause drop"); expect(it.turns.state.floor).toBe("free");
  });
  test("over an answer that hasn't been heard for seconds, the answer waits for them and isn't lost to a nod", () => {
    const it = play(undefined, [{}, { kind: "nod" }]);
    it.run(800); it.run(-3400); it.acts.length = 0; it.run(400); it.run(-700);
    expect(it.did()).toBe("hold open pause drop carryOn");
    expect(it.turns.state.floor).toBe("asked");
  });
  test("two people at once is one turn", () => {
    const it = started([{ wait: 480 }]);
    for (let i = 0; i < 6; i++) { it.run(500); it.run(-160); }
    it.run(-700);
    expect(it.did()).toBe("duck hold open stop pause commit");
  });
});

describe("a device that hears itself", () => {
  test("its own voice never counts as someone's, and it says so once", () => {
    const it = started(); it.run(2000, { echo: true });
    expect(it.did()).toBe("leak");
  });
  test("a hold that turns out to be its own voice is let go", () => {
    const it = started(); it.run(288); it.run(64, { echo: true });
    expect(it.did()).toBe("duck hold open drop carryOn");
  });
});

describe("holding", () => {
  const held = () => { const it = play(createTurns(), [{}]); it.take(it.turns.listen("hold")); return it; };
  test("nothing counts until it's held; letting go ends the turn at once", () => {
    const it = held(); it.run(2000);
    expect(it.did()).toBe("");
    it.take(it.turns.press()); it.run(900); it.run(-600); it.run(300); it.take(it.turns.release()); const up = it.now; it.run(-400);
    expect(it.did()).toBe("open pause commit");
    expect(it.acts.at(-1)!.at - up).toBe(160);
  });
  test("held without a word is nothing", () => {
    const it = held(); it.take(it.turns.press()); it.run(-500); it.take(it.turns.release()); it.run(-300);
    expect(it.did()).toBe("open drop");
  });
  test("held while others talk, it's a turn of its own; held on after a pause, it's the same one", () => {
    const it = play(createTurns(), [{ kind: "nothing" }]); it.take(it.turns.sleep(true)); it.run(900); it.take(it.turns.press());
    expect(it.did()).toBe("open wake drop open"); expect(it.turns.state.turn).toMatchObject({ held: true, asleep: false });
    const on = play(createTurns(), [{ wait: 1500 }]); on.run(900); on.run(-400); on.take(on.turns.press()); on.run(500); on.take(on.turns.release()); on.run(-300);
    expect(on.did()).toBe("open pause resume pause commit");
  });
  test("it cuts Jarvis off at once", () => {
    const it = started(); it.take(it.turns.press());
    expect(it.did()).toBe("stop open");
  });
});

describe("asleep", () => {
  const asleep = (heard: Words[]) => { const it = play(createTurns(), heard); it.take(it.turns.sleep(true)); return it; };
  test("talk that isn't for it comes to nothing", () => {
    const it = asleep([{ kind: "nothing" }]); for (let i = 0; i < 4; i++) { it.run(1500); it.run(-700); }
    expect(new Set(it.acts.map((act) => act.do))).toEqual(new Set(["open", "pause", "drop"]));
    expect(it.turns.state.asleep).toBe(true);
  });
  test("its name wakes it, and what came with it is answered", () => {
    const it = asleep([{}]); it.run(1500); it.run(-700);
    expect(it.did()).toBe("open pause wake commit");
  });
  test("no words, no waking", () => {
    const it = play(createTurns(), [null]); it.take(it.turns.sleep(true)); it.run(1500); it.run(-7000);
    expect(it.did()).toBe("open pause drop");
  });
});

test("typing is a turn that's over at once, and stops an answer", () => {
  const it = started(); it.take(it.turns.typed());
  expect(it.did()).toBe("stop say");
  const over = play(createTurns(), [{}]); over.run(600); over.take(over.turns.typed());
  expect(over.did()).toBe("open drop say");
});

// Whatever happens, in any order: it never gets stuck, and each thing it starts it also ends.
test("an hour of anything leaves nothing hanging", () => {
  let seed = 7;
  const random = () => (seed = (seed * 48271) % 2147483647) / 2147483647, pick = <T>(list: T[]) => list[Math.floor(random() * list.length)];
  for (let round = 0; round < 40; round++) {
    const turns = createTurns(), it = play(turns, Array.from({ length: 400 }, () => pick([null, {}, { wait: 1500 }, { kind: "nod" }, { kind: "hush" }, { kind: "nothing" }, { after: 1200 }, { after: 3000, kind: "nothing" }])));
    for (let i = 0; i < 300; i++) {
      it.run(pick([96, 160, 300, 700, 2000]), random() < 0.05 ? { echo: true } : {});
      const event = random();
      if (event < 0.04) it.take(turns.press()); else if (event < 0.08) it.take(turns.release()); else if (event < 0.1) it.take(turns.typed()); else if (event < 0.12) it.take(turns.hush());
      else if (event < 0.13) it.take(turns.sleep(random() < 0.5)); else if (event < 0.4 && turns.state.floor === "asked") it.take(turns.sounding()); else if (event < 0.6 && turns.state.floor === "sounding") it.take(turns.silent());
      it.run(-pick([96, 300, 600, 1600]));
    }
    it.take(turns.release()); it.run(-8000);
    if (turns.state.floor !== "free") it.take(turns.silent());
    expect(turns.state.turn).toBeNull();
    const ends = new Map<number, string>();
    for (const act of it.acts) if (act.id) { if (act.do === "commit" || act.do === "drop" || act.do === "say") ends.set(act.id, act.do); else if (act.do !== "pause") ends.delete(act.id); }
    for (const id of new Set(it.acts.filter((act) => act.do === "open").map((act) => act.id!))) expect(ends.has(id)).toBe(true);
    // Whatever it held, it let go of or stopped.
    let holding = false;
    for (const act of it.acts) { if (act.do === "hold") holding = true; if (act.do === "carryOn" || act.do === "stop") holding = false; }
    expect(holding).toBe(false);
  }
});
