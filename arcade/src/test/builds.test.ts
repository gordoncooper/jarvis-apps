// Builds (src/server/jobs.ts, model.ts): from an order to a game, against a stand-in model, with this
// test playing the browser that tries each file out.
import { afterEach, beforeEach, describe, expect, spyOn, test } from "bun:test";
import { once } from "node:events";
import { mkdtempSync, rmSync } from "node:fs";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { live, openJobs, type Jobs } from "../src/server/jobs.ts";
import { openModel, tooLong } from "../src/server/model.ts";
import { house } from "../src/server/prompt.ts";
import { openStore, type Job, type Store } from "../src/server/store.ts";
import { standIn } from "./standin.ts";

const ME = "a".repeat(24),
  OTHER = "b".repeat(24),
  WAITS = { away: 40, first: 120, lease: 200, whole: 60_000 };
type Mind = ReturnType<typeof standIn>;
let dir = "",
  ends: (() => void)[] = [];
let quiet: ReturnType<typeof spyOn>;
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "arcade-"));
  quiet = spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => {
  for (const e of ends.splice(0).reverse()) e();
  quiet.mockRestore();
  rmSync(dir, { recursive: true, force: true });
});

function arcade(mind: Mind | string, waits: Partial<typeof WAITS> = {}) {
  const told: [string, any][] = [],
    store: Store = openStore(dir),
    model = openModel(typeof mind === "string" ? mind : mind.url);
  const jobs: Jobs = openJobs(
    store,
    model,
    (t, d) => {
      told.push([t, structuredClone(d)]);
    },
    { ...WAITS, ...waits },
  );
  let up = true;
  const close = () => {
    if (up) {
      up = false;
      jobs.close();
      store.close();
    }
  };
  ends.push(close);
  const order = (request: string, more: Partial<Job> & { broke?: any } = {}) =>
    jobs.add({ kind: "new", request, parent: null, maker: "Mia", device: ME, ...more } as any) as Job;
  const until = async (ok: () => unknown, ms = 4000) => {
    const t = Date.now();
    while (!ok()) {
      if (Date.now() - t > ms) throw new Error("waited too long");
      await Bun.sleep(5);
    }
  };
  /** Play the browser: take the file, and say what the robot would. */
  const tries = async (
    j: Job,
    verdict: (code: string) => string | null = (c) => (/goat\.speed|rocks\[0\]\.x -= 1/.test(c) ? "TypeError: it broke" : null),
  ) => {
    while (live(jobs.get(j.id)!)) {
      const now = jobs.get(j.id)!;
      if (now.state === "trying") {
        const lease = jobs.claim(now, ME);
        if (lease) {
          const why = verdict(now.code!);
          jobs.report(now, { lease, ok: !why, problems: why ? [{ kind: "crash", message: why, line: 19, at: 2 }] : [] });
        }
      }
      await Bun.sleep(5);
    }
    return jobs.get(j.id)!;
  };
  return { store, model, jobs, told, order, until, tries, close };
}
const mind = (o: Parameters<typeof standIn>[1] = {}) => {
  const m = standIn(0, o);
  ends.push(m.stop);
  return m;
};
/** An answer that filled all it was given, and still had more to say. */
const TOO_LONG = { text: "```js\ngame({ title: 'Long' })\n" + "let a = 1\n".repeat(3700) + "if (", end: "length" };
const last = (m: Mind, n = -1) => m.asked.at(n).messages.at(-1).content as string;

test("an order becomes a game: planned, written, tried, on the shelf", async () => {
  const m = mind(),
    a = arcade(m),
    j = await a.tries(a.order("a goat that jumps between moons"));
  expect(j).toMatchObject({ state: "ready", mends: 0, trouble: [] });
  expect(a.store.game(j.game!)).toMatchObject({
    title: "Goat on the Moons",
    maker: "Mia",
    controls: "tap",
    view: "tall",
    parent: null,
    house: false,
  });
  expect(m.asked.length).toBe(2);
  expect(m.asked[0].model).toBe("stand-in-35b");
  expect(m.asked[0].response_format.type).toBe("json_schema");
  expect(last(m)).toContain("a goat that jumps between moons");
  const heard = a.told
    .filter(([t]) => t === "text")
    .map(([, d]) => d.add)
    .join("");
  expect(heard).toContain("function update(dt)"); // what the page draws from as it comes
  const states = a.told.filter(([t]) => t === "job").map(([, d]) => d.state);
  expect([...new Set(states)]).toEqual(["queued", "thinking", "writing", "trying", "ready"]);
});

test("a crash goes back with its line, and a small mend is laid over the file", async () => {
  const m = mind(),
    a = arcade(m),
    j = await a.tries(a.order("a broken goat"));
  expect(j).toMatchObject({ state: "ready", mends: 1 });
  expect(last(m)).toContain("> 19:   goat.speed.y += 900 * dt // broken");
  expect(last(m)).toContain("TypeError: it broke (line 19, after 2 seconds of play)");
  expect(a.store.source(j.game!)!.code).toContain("goat.vy += 900 * dt");
});

test("three mends, then it says what went wrong", async () => {
  const m = mind(),
    a = arcade(m),
    j = await a.tries(a.order("a hopeless goat"));
  expect(j.state).toBe("failed");
  expect(j.mends).toBe(3);
  expect(j.trouble.length).toBe(4);
  expect(j.trouble.at(-1).problems[0].message).toBe("TypeError: it broke");
  expect(m.asked.length).toBe(5);
  expect(a.store.games().length).toBe(0);
});

test("what the check finds goes back without troubling a browser", async () => {
  const m = mind({
    trick: (n) =>
      n === 2
        ? {
            text: "```js\ngame({ title: 'X' })\nfunction update(dt) { jump() }\nfunction draw() { goatt.x = 1; addScore(1); gameOver() }\n```",
          }
        : undefined,
  });
  const a = arcade(m),
    j = a.order("a goat");
  await a.until(() => m.asked.length === 3);
  expect(last(m)).toContain('"goatt" is not defined anywhere');
  expect((await a.tries(j)).state).toBe("ready");
});

test("an answer that ran out of room is asked for again, shorter, with the plan", async () => {
  const m = mind({ trick: (n) => (n === 2 ? TOO_LONG : undefined) }),
    a = arcade(m),
    j = await a.tries(a.order("a long goat"));
  expect(j).toMatchObject({ state: "ready", mends: 1 });
  expect(last(m)).toContain("in under 180 lines");
  expect(last(m)).toContain("The plan:");
});

test("a change makes a new game that knows where it came from", async () => {
  const m = mind(),
    a = arcade(m),
    first = await a.tries(a.order("a goat")),
    second = await a.tries(a.order("make the moons melt", { kind: "change", parent: first.game }));
  expect(a.store.game(second.game!)).toMatchObject({ parent: first.game, title: "Goat on the Moons 2" });
  expect(a.store.game(first.game!)!.title).toBe("Goat on the Moons");
  expect(last(m, -2)).toContain("const goat =");
  expect(last(m)).toContain("Here is the game to change:");
});

describe("a change goes on as ordered when the game it changes is taken down", () => {
  const CHANGE = { kind: "change", device: OTHER } as const;
  const finish = async (m: Mind, a: ReturnType<typeof arcade>, first: Job, id: string) => {
    const j = await a.tries(a.jobs.get(id)!);
    expect(j).toMatchObject({ state: "ready", mends: 0, trouble: [] });
    expect(a.store.games().map((g) => [g.id, g.parent])).toEqual([[j.game!, first.game]]);
    expect(last(m)).toContain("Here is the game to change:");
    expect(last(m)).toContain("const goat =");
  };
  test("while it waits in line, and the arcade starts again before its turn", async () => {
    let loading = false;
    const m = mind({ loading: () => loading }),
      a = arcade(m),
      first = await a.tries(a.order("a goat"));
    loading = true;
    const j = a.order("make the moons melt", { ...CHANGE, parent: first.game });
    expect(a.store.takeDown(first.game!, ME)).toBe(true);
    a.close();
    loading = false;
    await finish(m, arcade(m), first, j.id);
  });
  test("while it's being built", async () => {
    const m = mind({ pace: 1 }),
      a = arcade(m),
      first = await a.tries(a.order("a goat")),
      j = a.order("make the moons melt", { ...CHANGE, parent: first.game });
    await a.until(() => a.jobs.get(j.id)!.state === "thinking");
    expect(a.store.takeDown(first.game!, ME)).toBe(true);
    await finish(m, a, first, j.id);
  });
  test("and when it was ordered in 0.1.0, which kept no copy of the game", async () => {
    const m = mind(),
      a = arcade(m),
      first = await a.tries(a.order("a goat")),
      { original, ...old } = {
        ...first,
        ...CHANGE,
        id: "old",
        state: "queued",
        parent: first.game,
        plan: null,
        code: null,
        game: null,
      } as Job;
    a.store.saveJob(old);
    a.close();
    const b = arcade(m);
    expect(b.store.takeDown(first.game!, ME)).toBe(true);
    await finish(m, b, first, "old");
  });
});

test("a game that broke in someone's hands is mended into a new one", async () => {
  const m = mind(),
    a = arcade(m),
    first = await a.tries(a.order("a goat")),
    n = m.asked.length;
  const j = await a.tries(
    a.order("Mend it", { kind: "mend", parent: first.game, broke: { kind: "crash", message: "TypeError: late", line: 12 } }),
  );
  expect(j.state).toBe("ready");
  expect(m.asked.length).toBe(n + 1);
  expect(last(m)).toContain("TypeError: late (line 12)");
  expect(a.store.game(j.game!)!.parent).toBe(first.game);
});

describe("a model that holds less than it says", () => {
  const asksGame = (b: any) => /Write the whole game now/.test(b.messages.at(-1).content),
    shown = (b: any) => b.messages.at(-1).content.split("Here is a finished game").length - 1,
    long = (b: any) => b.messages.reduce((n: number, x: any) => n + x.content.length, 0) / 2.67;
  for (const late of [false, true])
    test(`refuses what's too long, and is asked again without the example games, at no cost${late ? ", when it says so late too" : ""}`, async () => {
      const m = mind({ room: 6000, late }),
        a = arcade(m),
        j = await a.tries(a.order("a goat"));
      expect(j).toMatchObject({ state: "ready", mends: 0, trouble: [], falls: 0 });
      const games = m.asked.filter(asksGame);
      expect(games.map(shown)).toEqual([1, 0]);
      expect(long(games[1]) + games[1].max_tokens).toBeLessThan(6000); // and the answer has room as well
    });
  test("stops in the middle for want of room, and is asked again in the same way", async () => {
    const big = "```js\n" + house.find((h) => h.id === "night-post")!.code + "```",
      m = mind({ room: 8192, trick: (_, b) => (asksGame(b) ? { text: big } : undefined) }),
      a = arcade(m),
      j = await a.tries(a.order("a goat"));
    expect(j).toMatchObject({ state: "ready", mends: 0, trouble: [] });
    expect(m.asked.filter(asksGame).map(shown)).toEqual([1, 0]);
  });
  test("but an answer that used all it was given is only too long", async () => {
    const m = mind({ trick: (n) => (n === 2 ? TOO_LONG : undefined) }),
      a = arcade(m),
      j = await a.tries(a.order("a goat"));
    expect(j).toMatchObject({ state: "ready", mends: 1 });
    expect(j.trouble[0].problems[0].kind).toBe("cut");
  });
  test("and one that thought its room away isn't taken for a small one", async () => {
    const said = (delta: object, end: string | null = null) => `data: ${JSON.stringify({ choices: [{ delta, finish_reason: end }] })}\n\n`,
      s = Bun.serve({
        port: 0,
        fetch: (req) =>
          req.url.endsWith("/v1/models")
            ? Response.json({ data: [{ id: "thinker" }] })
            : req.method === "POST"
              ? new Response(said({ reasoning_content: "hmm ".repeat(3000) }) + said({ content: "game(" }, "length") + "data: [DONE]\n\n", {
                  headers: { "content-type": "text/event-stream" },
                })
              : new Response("", { status: 404 }),
      });
    ends.push(() => s.stop(true));
    const got = await openModel(`http://localhost:${s.port}`).ask({ messages: [{ role: "user", content: "a goat" }], max: 4000, heat: 0 });
    expect(got).toMatchObject({ text: "game(", cut: true, used: 12_005 });
  });
});

test("a model with too little room for any game is said to be that, at once", async () => {
  const m = mind({ room: 2000 }),
    a = arcade(m),
    j = a.order("a goat");
  await a.until(() => a.jobs.get(j.id)!.state === "failed");
  expect(m.asked.length).toBe(2);
  expect(a.jobs.get(j.id)!).toMatchObject({ mends: 0, plan: null });
  expect(a.jobs.get(j.id)!.trouble).toMatchObject([
    { problems: [{ kind: "room", message: expect.stringContaining("holds 2000 tokens") }] },
  ]);
});

test("what servers say of a request that's too long", () => {
  const says = (words: string) => [tooLong(words)?.room, tooLong(words)?.asked];
  expect(says("request (10194 tokens) exceeds the available context size (8192 tokens), try increasing it")).toEqual([8192, 10194]);
  expect(
    says('{"error":{"code":400,"message":"the request exceeds the available context size","n_prompt_tokens":9001,"n_ctx":4096}}'),
  ).toEqual([4096, 9001]);
  expect(
    says(
      "This model's maximum context length is 8192 tokens. However, you requested 10194 tokens (3194 in the messages, 7000 in the completion).",
    ),
  ).toEqual([8192, 10194]);
  expect(tooLong("the slot was taken")).toBeNull();
  expect(tooLong("you requested 5 goats")).toBeNull();
});

test("a repair whose answer is cut off starts over from the game that broke, not from the stump", async () => {
  const m = mind({ trick: (n) => (n === 3 ? { text: "```js\ngame({ title: 'X' })\nfunction update(", end: "length" } : undefined) }),
    a = arcade(m),
    first = await a.tries(a.order("a goat")),
    j = await a.tries(
      a.order("Mend it", { kind: "mend", parent: first.game, broke: { kind: "crash", message: "TypeError: late", line: 12 } }),
    );
  expect(j.state).toBe("ready");
  expect(last(m)).toContain("const goat =");
  expect(last(m)).toContain("TypeError: late (line 12)");
});

test("one is made at a time, the others know their place, and a mend goes before a new one", async () => {
  const m = mind({ pace: 1 }),
    a = arcade(m),
    one = a.order("a broken goat"),
    two = a.order("a second goat"),
    three = a.order("a third goat");
  expect([one, two, three].map((j) => a.jobs.show(j).place)).toEqual([1, 2, 3]);
  await a.until(() => a.jobs.get(one.id)!.state === "trying");
  await a.until(() => a.jobs.get(two.id)!.state === "writing");
  expect(a.jobs.show(a.jobs.get(three.id)!).place).toBe(2);
  const lease = a.jobs.claim(a.jobs.get(one.id)!, ME)!;
  a.jobs.report(a.jobs.get(one.id)!, { lease, ok: false, problems: [{ kind: "crash", message: "TypeError: it broke", line: 19 }] });
  expect([one, two, three].map((j) => a.jobs.show(a.jobs.get(j.id)!).place)).toEqual([2, 1, 3]);
  await Promise.all([one, two, three].map((j) => a.tries(j)));
  expect(m.most()).toBe(1);
});

test("a mend goes before an order that has waited longer", async () => {
  const m = mind({ pace: 1 }),
    a = arcade(m),
    one = a.order("a goat"),
    two = a.order("a second goat");
  await a.until(() => a.jobs.get(one.id)!.state === "trying" && a.jobs.get(two.id)!.state === "writing");
  const three = a.order("a third goat");
  a.jobs.get(one.id)!.made = Date.now() + 1000; // the youngest of the three
  const lease = a.jobs.claim(a.jobs.get(one.id)!, ME)!;
  a.jobs.report(a.jobs.get(one.id)!, { lease, ok: false, problems: [{ kind: "crash", message: "TypeError: it broke", line: 19 }] });
  expect([one, two, three].map((j) => a.jobs.show(a.jobs.get(j.id)!).place)).toEqual([2, 1, 3]);
});

test("every telling of a build is newer than the last, so a page can drop what comes late", () => {
  const a = arcade("http://model.invalid"),
    j = a.order("a goat"),
    stamps = [a.jobs.show(j), a.jobs.show(j), a.jobs.all()[0], a.jobs.show(j)].map((s) => s.stamp);
  expect(stamps).toEqual([...new Set(stamps)].sort((x, y) => x - y));
});

test("a server that can't hold a plan to its shape is asked without one", async () => {
  const m = mind({ trick: (_, b) => (b.response_format ? 400 : undefined) }),
    a = arcade(m),
    j = await a.tries(a.order("a goat"));
  expect(j).toMatchObject({ state: "ready", mends: 0 });
  expect(m.asked.map((b) => !!b.response_format)).toEqual([true, false, false]);
});

test("a held line counts as alive for as long as it says so, and one that goes quiet is let go", async () => {
  const m = mind({ hold: 1200 }), // a comment every half second
    ask = { messages: [{ role: "user" as const, content: "a goat" }], max: 100, heat: 0 };
  expect((await openModel(m.url, undefined, 800).ask(ask)).text).toContain("function update");
  await expect(openModel(m.url, undefined, 200).ask(ask)).rejects.toThrow("went silent");
});

test("a model that never stops is stopped", async () => {
  const m = mind({ trick: () => ({ text: "```js\n" + "x = 1\n".repeat(60_000) }) }),
    got = await openModel(m.url).ask({ messages: [{ role: "user", content: "a goat" }], max: 100, heat: 0 });
  expect(got.cut).toBe(true);
  expect(got.text.length).toBeLessThan(300_000);
});

test("a held answer is the same game, and silence isn't mistaken for the end", async () => {
  const m = mind({ hold: 600 }),
    a = arcade(m),
    j = await a.tries(a.order("a goat"));
  expect(j).toMatchObject({ state: "ready", mends: 0 });
});

test("no model: the order waits without seeming to start, and goes on when one turns up", async () => {
  let loading = true;
  const m = mind({ loading: () => loading }),
    a = arcade(m),
    j = a.order("a goat");
  const later = a.order("another goat");
  await a.until(() => a.jobs.show(a.jobs.get(j.id)!).note === "away");
  expect(a.jobs.show(a.jobs.get(later.id)!).note).toBe("away"); // everyone in line is told the same
  expect(a.told.some(([, d]) => d.state === "thinking")).toBe(false);
  expect(m.asked.length).toBe(0);
  loading = false;
  expect((await a.tries(j)).state).toBe("ready");
  expect((await a.tries(later)).state).toBe("ready");
  expect(a.told.filter(([t, d]) => t === "job" && d.id === later.id).at(-1)![1].note).toBeNull();
}, 15_000);

for (const how of ["cut", "error", 503] as const)
  test(`an answer that ends in "${how}" is asked for again, and costs no mend`, async () => {
    const m = mind({ trick: (n) => (n === 2 ? how : undefined) }),
      a = arcade(m),
      j = await a.tries(a.order("a goat"));
    expect(j).toMatchObject({ state: "ready", mends: 0 });
    expect(m.asked.length).toBe(3);
  });

/** A model server that any request with `word` in it brings down before a word of an answer: the line goes dead, or a queue
 *  in front answers in its place, with a status of its own. */
const crashesOn = async (m: Mind, word: string, instead?: number) => {
  let sent = 0;
  const s = createServer(async (req, res) => {
    let body = "";
    for await (const c of req) body += c;
    if (body.includes(word)) {
      sent++;
      if (!instead) return req.socket.destroy();
      res.writeHead(instead, { "content-type": "application/json" });
      return res.end(JSON.stringify({ error: { code: instead, message: "The model server closed the connection." } }));
    }
    const r = await fetch(m.url + req.url, {
      method: req.method,
      body: body || undefined,
      headers: { "content-type": "application/json" },
    });
    res.writeHead(r.status, { "content-type": r.headers.get("content-type") ?? "" });
    res.end(Buffer.from(await r.arrayBuffer()));
  }).listen(0);
  await once(s, "listening");
  ends.push(() => s.close());
  return { url: `http://localhost:${(s.address() as AddressInfo).port}`, sent: () => sent };
};

for (const [how, status] of [
  ["hangs up", undefined],
  ["has the queue in front say 503", 503],
  ["has the queue in front say 502", 502],
] as const)
  test(`an order that brings the model down is given up after four tries, and holds nobody up meanwhile: it ${how}`, async () => {
    const m = await crashesOn(mind(), "cursed", status),
      a = arcade(m.url, { away: 150 }),
      bad = a.order("a cursed goat"),
      good = a.order("a goat");
    await a.until(() => a.jobs.get(good.id)!.state === "trying");
    expect(m.sent()).toBe(1); // the next in line didn't wait for it
    expect(a.jobs.show(a.jobs.get(bad.id)!).note).toBe("dropped");
    await a.until(() => a.jobs.get(bad.id)!.state === "failed");
    expect(m.sent()).toBe(4);
    expect(a.jobs.get(bad.id)!.trouble.at(-1).problems[0]).toMatchObject({ kind: "model" });
    await Bun.sleep(100);
    expect(m.sent()).toBe(4);
  });

test("starting the arcade again doesn't start that count again", async () => {
  const m = await crashesOn(mind(), "cursed"),
    a = arcade(m.url),
    bad = a.order("a cursed goat");
  await a.until(() => m.sent() === 2);
  await Bun.sleep(5);
  a.close();
  const b = arcade(m.url);
  await b.until(() => b.jobs.get(bad.id)!.state === "failed");
  expect(m.sent()).toBe(4);
});

test("a server that says 'not now' costs an order nothing, however often", async () => {
  let busy = 0;
  const m = mind({ trick: () => (busy++ < 7 ? (busy % 2 ? 429 : { status: 503, headers: { "retry-after": "30" } }) : undefined) }), // as a queue does when it's full
    a = arcade(m),
    j = await a.tries(a.order("a goat"));
  expect(j).toMatchObject({ state: "ready", mends: 0, trouble: [] });
});

test("a server that lists its model while it's still loading isn't asked until it's well", async () => {
  let loading: "listed" | false = false;
  const m = mind({ loading: () => loading }),
    a = arcade(m);
  expect(await a.model.look()).toBe("stand-in-35b"); // well a moment ago
  loading = "listed";
  const j = a.order("a goat");
  await a.until(() => a.jobs.show(a.jobs.get(j.id)!).note === "away");
  await Bun.sleep(150);
  expect(m.asked.length).toBe(0);
  loading = false;
  expect(await a.tries(j)).toMatchObject({ state: "ready", trouble: [] });
}, 15_000);

for (const [how, junk] of [
  ["spent on thinking", { text: "", end: "length" }],
  ["not one", { text: "Sure! Two penguins, an egg, and a storm. Shall I begin?" }],
] as const) {
  const isPlan = (b: any) => /plan (it|the new game)\./.test(b.messages.at(-1).content);
  test(`a plan ${how} is asked for once more, with room and without a schema`, async () => {
    let plans = 0;
    const m = mind({ trick: (_, b) => (isPlan(b) && !plans++ ? junk : undefined) }),
      a = arcade(m),
      j = await a.tries(a.order("two penguins carry an egg"));
    expect(j.state).toBe("ready");
    expect(j.plan.title).toBe("two penguins carry an");
    expect(m.asked.map((b) => [!!b.response_format, b.max_tokens])).toEqual([
      [true, 1500],
      [false, 6000],
      [false, 14_000],
    ]);
  });
  test(`and when it's ${how} again, the game is written from the request, with nothing made up`, async () => {
    const m = mind({ trick: (n, b) => (isPlan(b) ? junk : n === 3 ? TOO_LONG : undefined) }),
      a = arcade(m),
      j = await a.tries(a.order("two penguins carry an egg, both players share one stick"));
    expect(j).toMatchObject({ state: "ready", plan: null, mends: 1 });
    expect(m.asked.length).toBe(4); // two plans, two games: the second game didn't ask for a plan again
    for (const b of m.asked.slice(2)) {
      expect(b.messages.at(-1).content).toContain("both players share one stick");
      expect(b.messages.at(-1).content).not.toContain("The plan:");
    }
    expect(a.store.game(j.game!)!.title).toBe("Goat on the Moons"); // from the file itself
  });
}

test("an order has so much of the model's time and no more, whatever the line says to stay open", async () => {
  const m = mind({ trick: (_, b) => (/endless/.test(b.messages.at(-1).content) ? "hum" : undefined) }),
    a = arcade(m, { whole: 700 }),
    bad = a.order("an endless goat"),
    good = a.order("a goat");
  await a.until(() => a.jobs.get(bad.id)!.state === "failed");
  expect(m.asked.filter((b) => /endless/.test(b.messages.at(-1).content)).length).toBe(1);
  expect(a.jobs.get(bad.id)!.trouble.at(-1).problems[0].message).toContain("too long");
  expect((await a.tries(good)).state).toBe("ready");
});

test("closing the arcade loses nothing: a new one picks every order up where it was", async () => {
  const m = mind({ pace: 3 }),
    a = arcade(m),
    one = a.order("a goat"),
    two = a.order("another goat");
  await a.until(() => a.jobs.get(one.id)!.state === "writing");
  a.close();
  const b = arcade(mind());
  expect(b.jobs.all().map((j) => [j.state, !!j.plan])).toEqual([
    ["queued", true],
    ["queued", false],
  ]);
  expect((await b.tries(b.jobs.get(one.id)!)).state).toBe("ready");
  expect((await b.tries(b.jobs.get(two.id)!)).state).toBe("ready");
});

test("stopping one lets go of the model at once", async () => {
  const m = mind({ pace: 5 }),
    a = arcade(m),
    one = a.order("a goat"),
    two = a.order("another");
  await a.until(() => a.jobs.get(one.id)!.state === "writing");
  a.jobs.stop(a.jobs.get(one.id)!);
  expect(a.jobs.get(one.id)!.state).toBe("stopped");
  await a.until(() => a.jobs.get(two.id)!.state !== "queued");
  expect(a.jobs.get(one.id)!.state).toBe("stopped");
});

test("the maker's device is asked to try first, then anyone's, and three that never come back count as a hang", async () => {
  const m = mind(),
    a = arcade(m),
    j = a.order("a goat");
  await a.until(() => a.jobs.get(j.id)!.state === "trying");
  const now = () => a.jobs.get(j.id)!;
  expect(a.jobs.claim(now(), OTHER)).toBeNull();
  const mine = a.jobs.claim(now(), ME)!;
  expect(a.jobs.claim(now(), ME)).toBeNull();
  expect(a.jobs.report(now(), { lease: "wrong", ok: true, problems: [] })).toBe(false);
  await Bun.sleep(150);
  expect(a.jobs.alive(now(), mine)).toBe(true);
  await Bun.sleep(100);
  expect(a.jobs.claim(now(), OTHER)).toBeNull(); // still at it
  for (let i = 0; i < 2; i++) {
    await Bun.sleep(210);
    expect(a.jobs.claim(now(), OTHER)).toBeString();
  }
  await Bun.sleep(210);
  expect(a.jobs.claim(now(), OTHER)).toBeNull();
  expect(now().trouble[0].problems[0].kind).toBe("stuck");
  expect(a.jobs.report(now(), { lease: mine, ok: true, problems: [] })).toBe(false);
});

test("the line has an end", () => {
  const a = arcade("http://model.invalid");
  for (let i = 0; i < 4; i++) expect(a.order(`goat ${i}`)).toBeObject();
  expect(a.order("one more")).toBe("yours" as any); // four at once is one device's share
  for (let d = 0; d < 2; d++) for (let i = 0; i < 4; i++) a.order("x", { device: `${d}`.repeat(24) });
  expect(a.order("x", { device: OTHER })).toBe("full" as any);
});

test("others don't see the id that lets a device stop its builds", () => {
  const a = arcade("http://model.invalid");
  a.order("a goat");
  expect(JSON.stringify([a.told, a.jobs.all()])).not.toContain(ME);
});

test("a server with many models is asked for the one that talks", async () => {
  const m = mind({ names: ["transcribe", "speak", "embeddings", "picture", "kestrel-30b"] }),
    model = openModel(m.url);
  expect(await model.look()).toBe("kestrel-30b");
  expect(model.room).toBe(32768);
});
