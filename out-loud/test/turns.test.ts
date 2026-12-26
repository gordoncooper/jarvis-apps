// Conversations replayed frame by frame: who speaks when, and what the turn-taking makes of it.
import { describe, expect, test } from "bun:test";
import { createTurns, FRAME_MS } from "../src/page/turns.js";

type Act = { do: string; id?: number; at: number };
type Words = { kind?: string; wait?: number; after?: number; asks?: boolean; called?: boolean };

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
      while (due.length && due[0].at <= now) { const { id, words } = due.shift()!; take(turns.words({ id, kind: words.kind ?? "words", wait: words.wait ?? 480, asks: words.asks, called: words.called })); }
      take(turns.frame({ p: ms > 0 ? 0.95 : 0.02, ...frame }));
    }
  };
  return { turns, acts, take, run, did: () => acts.map((act) => act.do).join(" "), get now() { return now; } };
}
const started = (heard: (Words | null)[] = [{}]) => {
  const it = play(createTurns(), [{}, ...heard]);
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
  test("goes on after it seemed over: while its words are being found it's the same turn, and then they join it", () => {
    const unheard = play(undefined, [null, {}]); unheard.run(1200); unheard.run(-1000); unheard.run(700); unheard.run(-700);
    expect(unheard.did()).toBe("open pause commit resume pause commit"); expect(new Set(unheard.acts.map((act) => act.id)).size).toBe(1);
    const it = play(undefined, [{}, {}]); it.run(1200); it.run(-900); it.run(700); it.run(-700);
    expect(it.did()).toBe("open pause commit hold open pause cut commit"); expect(it.turns.state.floor).toBe("asked");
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
  test("it goes quiet within a tenth of a second, and waits for as long as they talk", () => {
    const it = started([{}]), began = it.now; it.run(2500);
    expect(it.did()).toBe("duck hold open");
    const at = Object.fromEntries(it.acts.map((act) => [act.do, act.at]));
    expect(at.duck - began).toBeLessThanOrEqual(96);
    expect(at.hold - began).toBeLessThanOrEqual(256);
  });
  test("sound with no pause and no words in it is given a few seconds, and then talked over", () => {
    const it = started([{}]), began = it.now; it.run(9000); expect(it.did()).toStartWith("duck hold open peek peek carryOn"); expect(it.acts.find((act) => act.do === "carryOn")!.at - began).toBeLessThan(7500);
    it.take(it.turns.words({ id: it.turns.state.turn!.id, kind: "words", stops: true, sofar: true })); expect(it.did()).toEndWith("drop stop");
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
    expect(it.did()).toBe("duck hold open pause cut commit");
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
  test("a long laugh, or a nod that takes a second and more, lets it go on too", () => {
    const it = started([{ kind: "nod" }]); it.run(1400); it.run(-700);
    expect(it.did()).toBe("duck hold open pause drop carryOn"); expect(it.turns.state.floor).toBe("sounding");
  });
  test("words that come slowly are waited for, when there was more than a cough", () => {
    const it = started([{ after: 9000 }]); it.run(1400); it.run(-9500); expect(it.did()).toBe("duck hold open pause cut commit");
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
    expect(it.did()).toBe("duck hold open peek pause cut commit");
  });
});

describe("others in the room", () => {
  // Twice that wasn't for Jarvis, over the same answer.
  const others = (it: ReturnType<typeof play>) => { it.take(it.turns.pass(it.turns.state.turn!.id)); it.run(-300); it.run(1200); it.run(-300); it.take(it.turns.pass(it.turns.state.turn!.id)); };
  const tv = (it: ReturnType<typeof play>, sentences: number, gap = 350) => { for (let i = 0; i < sentences; i++) { it.run(2200); it.run(-gap); } };
  test("what wasn't for Jarvis gives the answer back, which then goes on whatever they say", () => {
    const it = started([{}]); it.run(1200); it.run(-300); others(it); expect(it.did()).toBe("duck hold open pause cut takeUp duck hold open pause cut takeUp"); expect(it.turns.state.floor).toBe("sounding");
    it.acts.length = 0; tv(it, 4, 600); expect(new Set(it.did().split(" "))).toEqual(new Set(["open", "pause", "drop"]));
  });
  test("but \"stop\" still stops it, and so does its name", () => {
    for (const [words, did] of [[{ kind: "hush" }, "open pause drop stop"], [{ called: true }, "open pause cut commit"]] as const) {
      const it = started([{}, {}, words]); it.run(1200); it.run(-300); others(it); it.run(-300); it.acts.length = 0; it.run(600); it.run(-700); expect(it.did()).toBe(did);
    }
  });
  test("\"stop\" stops it even when a television goes on right after", () => {
    const it = started([{ after: 5000 }]); it.run(500); it.run(-250); it.run(100); it.take(it.turns.words({ id: it.turns.state.turn!.id, kind: "hush", sofar: true })); expect(it.did()).toContain("stop"); expect(it.turns.state.floor).toBe("free");
  });
  test("over an answer that goes on, each sentence of theirs ends by itself, so a \"stop\" isn't lost in it", () => {
    const it = started([{}, {}, { after: 9000 }]); it.run(1200); it.run(-300); others(it); it.acts.length = 0;
    it.run(1500); it.run(-250); it.run(400); it.take(it.turns.words({ id: it.turns.state.turn!.id, kind: "words", sofar: true })); expect(it.did()).toBe("open pause resume drop open"); expect(it.turns.state.floor).toBe("sounding");
  });
  test("a question is waited on for seconds, not until they're quiet; what isn't one, for longer", () => {
    for (const [asks, least, most] of [[true, 11_500, 16_000], [false, 29_000, 34_000]] as const) {
      const it = play(undefined, [{ asks }]); tv(it, 16); const end = it.acts.find((act) => act.do === "commit") as any; expect(end.sofar).toBe(true); expect([asks, end.at > least && end.at < most]).toEqual([asks, true]);
    }
  });
  test("nor can they put off an answer by talking into every silence", () => {
    const it = play(undefined, [{ asks: true }, {}]); it.run(1000); it.run(-700); let asked = 0; tv(it, 20, 700); for (const act of it.acts) if (act.do === "cut") asked++; expect(asked).toBeLessThanOrEqual(8); expect(it.turns.state.floor).toBe("asked");
  });
  test("a typed question is only waiting for its answer", () => {
    const it = play(undefined, [{}]); it.run(1000); it.take(it.turns.typed()); it.acts.length = 0; tv(it, 1); it.take(it.turns.sounding()); tv(it, 3); expect(it.did()).not.toMatch(/hold|cut|duck/);
  });
  test("not even by talk that starts as the answer does", () => {
    const it = play(undefined, [{}]); it.take(it.turns.typed()); it.run(-600); it.take(it.turns.sounding()); it.run(-200); it.run(700); it.run(-300); expect(it.did()).not.toMatch(/hold|cut/);
    it.run(-900); it.run(700); expect(it.did()).toContain("hold");
  });
  test("one remark that isn't for Jarvis makes it wary, two put it to sleep", () => {
    const it = play(undefined, [{}]); for (const next of ["linger", "sleep"]) { it.run(1000); it.run(-700); it.acts.length = 0; it.take(it.turns.pass(it.turns.state.turn?.id ?? it.acts.length + (next === "linger" ? 1 : 2))); expect(it.did()).toBe(next); }
  });
});

describe("a device that hears itself", () => {
  test("its own voice never counts as someone's, and it says so once", () => {
    const it = started(); it.run(2000, { echo: true });
    expect(it.did()).toBe("leak");
  });
  test("another voice that's like its own now and then isn't its own", () => {
    const it = started([{ kind: "nod" }]); for (let i = 0; i < 40; i++) { it.run(300); it.run(64, { echo: true }); it.run(-300); } expect(it.did()).not.toContain("leak");
    const real = started(); for (let i = 0; i < 12; i++) { real.run(64); real.run(200, { echo: true }); real.run(-100); } expect(real.did()).toContain("leak");
  });
  test("a hold that turns out to be its own voice is let go", () => {
    const it = started(); it.run(288); it.run(128, { echo: true });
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
      else if (event < 0.13) it.take(turns.sleep(random() < 0.5)); else if (event < 0.16) { const id = turns.state.turn?.id; if (id) { it.acts.push({ do: "drop", id, at: it.now }); it.take(turns.pass(id)); } } else if (event < 0.4 && turns.state.floor === "asked") it.take(turns.sounding()); else if (event < 0.6 && turns.state.floor === "sounding") it.take(turns.silent());
      it.run(-pick([96, 300, 600, 1600]));
    }
    it.take(turns.release()); it.run(-8000);
    if (turns.state.floor !== "free") it.take(turns.silent());
    it.run(-22_000); expect(turns.state.turn).toBeNull();
    const ends = new Map<number, string>();
    for (const act of it.acts) if (act.id) { if (act.do === "commit" || act.do === "drop" || act.do === "say") ends.set(act.id, act.do); else if (act.do !== "pause") ends.delete(act.id); }
    for (const id of new Set(it.acts.filter((act) => act.do === "open").map((act) => act.id!))) expect(ends.has(id)).toBe(true);
    // Whatever it held, it let go of or stopped.
    let holding = false;
    for (const act of it.acts) { if (act.do === "hold") holding = true; if (["carryOn", "stop", "cut", "takeUp"].includes(act.do)) holding = false; }
    expect(holding).toBe(false);
  }
});
