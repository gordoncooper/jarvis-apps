// Apps that save and change notes: which app it is, what it may change, and what a person sees of it.
import { afterEach, describe, expect, test } from "bun:test";
import { Database } from "bun:sqlite";
import { mkdirSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { replaced } from "../src/keeper.ts";
import { cluster, embeddings, type Pod } from "./stand-ins.ts";
import { start, type Recall } from "./stage.ts";

const MINE = 0, APPS = 1, HOUSE = 2;
const running: { stop(): unknown }[] = [];
afterEach(async () => { for (const each of running.splice(0)) await each.stop(); });
const also = <T extends { stop(): unknown }>(each: T): T => { running.push(each); return each; };
type Who = { ask: Recall["ask"] };
const note = async (who: Who, text: string, shelf: number, ...labels: string[]): Promise<number> => (await who.ask("/api/note", { text, shelf, labels })).id;
const says = async (who: Who, id: number): Promise<string> => (await who.ask(`/api/doc/${id}`)).text?.map((p: any) => p.text).join("");
const label = (who: Who, on: object, name: string, yes = true) => who.ask("/api/label", { ...on, name, on: yes });
const idIn = (said: string) => Number(/id (\d+)/.exec(said)?.[1]);
const count = async (recall: Recall) => (await recall.ask("/api/state")).docs;

/** Two apps, each at an address of its own, and Recall, which asks a stand-in for the cluster whose those are. */
const PLANNER = "127.0.0.11", COOK = "127.0.0.12", OTHER = "127.0.0.13";
const PODS: Pod[] = [{ ns: "app-planner-home", ip: PLANNER }, { ns: "app-cook", ip: COOK }, { ns: "platform-gateway", ip: OTHER }];
async function home(pods = PODS, env: Record<string, string> = {}) {
  const around = also(cluster(pods, { "planner-home": "planner", cook: "cook" })), recall = also(await start({ RECALL_CLUSTER: around.host, ...env }));
  return { around, recall, planner: recall.from(PLANNER), cook: recall.from(COOK) };
}
const LIST = "# Packing list, Lisbon\n\n- [ ] Passports, and the cards\n- [ ] Two plugs for abroad\n- [ ] Walking shoes";

describe("who calls", () => {
  const AWAY = "Recall can't tell who you are right now. Nothing was saved. Try again in a minute.";
  test("it's the app at the other end of the connection, and no header makes it another", async () => {
    const { recall, planner } = await home(), made = { "x-forwarded-for": PLANNER, forwarded: `for=${PLANNER}`, "x-real-ip": PLANNER, "x-client-ip": PLANNER };
    expect(await recall.from("127.0.0.99", made).tool("save", { text: "Not from the planner." })).toBe(AWAY);
    expect(await recall.from(COOK, made).tool("save", { text: "Soup" })).toContain("| label cook");
    expect(await planner.tool("save", { text: LIST })).toMatch(/^Saved on the shelf My apps: id \d+ \| Packing list, Lisbon \| label planner$/);
    expect(await count(recall)).toBe(2);
  });

  test("an address is the same one where the machine has IPv6 too", async () => {
    const around = also(cluster(PODS, { cook: "cook" })), child = Bun.spawn([process.execPath, "-e", `import { caller } from ${JSON.stringify(join(import.meta.dir, "../src/caller.ts"))}; console.log(JSON.stringify(await Promise.all(["::ffff:${COOK}", "${COOK}"].map((at) => caller(at, "")))));`], { env: { ...process.env, RECALL_CLUSTER: around.host } });
    expect(JSON.parse(await new Response(child.stdout).text())).toEqual([{ app: "cook", folder: "cook" }, { app: "cook", folder: "cook" }]);
  });

  test("whoever calls from outside an app's own namespace is turned away, and so is a node", async () => {
    const { recall, around } = await home([...PODS, { ns: "app-cook", ip: "127.0.0.14", hostNetwork: true }, { ns: "apparatus", ip: "127.0.0.15" }, { ns: "app-", ip: "127.0.0.16" }]);
    for (const at of [OTHER, "127.0.0.15", "127.0.0.16"]) expect([at, await recall.from(at).tool("save", { text: "Hm" })]).toEqual([at, "Recall takes this only from an app of this home, and you aren't one. Nothing was saved."]);
    expect(around.asked).not.toContain("/cluster?refresh=1");
    expect(await recall.from("127.0.0.14").tool("save", { text: "Hm" })).toBe(AWAY);
    expect(await count(recall)).toBe(0);
  });

  test("only the door for it saves and changes: an app that may only read can't", async () => {
    const { recall, planner } = await home(), id = idIn(await planner.tool("save", { text: LIST }));
    for (const door of [recall.apps, recall.house]) for (const [name, args] of [["save", { text: "Hm" }], ["change", { id, new: "Hm" }]] as const) expect((await door.call(name, args)).content[0].text).toStartWith(`ERROR There's no tool called ${name}.`);
    expect([await count(recall), await says(recall, id)]).toEqual([1, LIST]);
  });

  test("a finished pod that had the address before doesn't count, and of two that run nobody can tell", async () => {
    const { recall, around, planner } = await home([{ ns: "app-cook", ip: PLANNER, phase: "Succeeded" }, { ns: "app-cook", ip: PLANNER, phase: "Failed" }, { ns: "app-cook", ip: PLANNER, phase: "Pending" }, ...PODS]);
    expect(await planner.tool("save", { text: LIST })).toContain("| label planner");
    around.pods = [{ ns: "app-cook", ip: PLANNER, phase: "Succeeded" }];
    expect(await planner.tool("save", { text: "Hm" })).toBe(AWAY);
    around.pods = [{ ns: "app-cook", ip: PLANNER }, ...PODS];
    expect(await planner.tool("save", { text: "Hm" })).toBe(AWAY);
    expect(await count(recall)).toBe(1);
  });

  test("it's asked each time, once more for one that has only just started, and when the cluster says nothing, nothing is saved", async () => {
    const { recall, around, planner } = await home([]);
    expect([await planner.tool("save", { text: LIST }), around.asked]).toEqual([AWAY, ["/cluster", "/cluster?refresh=1"]]);
    around.fresh = PODS;
    const id = idIn(await planner.tool("save", { text: LIST }));
    // The address is another app's by now.
    around.pods = [{ ns: "app-cook", ip: PLANNER }];
    expect(await planner.tool("change", { id, new: "- [ ] Hat" })).toContain("doesn't have your label, “cook”");
    around.up = false;
    expect([await planner.call("save", { text: "Soup" }), await planner.tool("change", { id, new: "- [ ] Hat" })]).toEqual([{ content: [{ type: "text", text: AWAY }], isError: true }, AWAY.replace("saved", "changed")]);
    around.stop();
    expect(await planner.tool("save", { text: "Soup" })).toBe(AWAY);
    expect([await count(recall), await says(recall, id), await recall.write.tool("search", { query: "passports" })]).toEqual([1, LIST, expect.stringContaining("Packing list, Lisbon")]);
  });

  test("where the env doesn't let it see the cluster nobody writes, and all else works", async () => {
    const recall = also(await start()), { content, isError } = await recall.write.call("save", { text: "Hm" });
    expect([content[0].text, isError, await count(recall)]).toEqual(["Recall can't tell which app you are, because this home hasn't let it see that. Nothing was saved. Whoever set up Recall finds how in its README.", true, 0]);
    await note(recall, "Bins\n\nTuesday.", HOUSE);
    expect(await recall.write.tool("search", { query: "bins" })).toContain("Tuesday.");
  });
});

describe("what an app may do", () => {
  test("it changes what has its label, where it can read it, and nothing else", async () => {
    const { recall, planner, cook } = await home(), id = idIn(await planner.tool("save", { text: LIST }));
    expect(await planner.tool("change", { id: String(id), old: "- [ ] Walking shoes", new: "- [ ] Two pairs of walking shoes" })).toBe(`Changed: id ${id} | Packing list, Lisbon, on the shelf My apps.`);
    expect(await planner.tool("change", { id: `${id}:0`, new: "- [ ] Sunscreen" })).toStartWith("Changed");
    const now = LIST.replace("Walking", "Two pairs of walking") + "\n- [ ] Sunscreen";
    expect(await says(recall, id)).toBe(now);
    // Another app's note, a person's, a file, the home's own page, a line that's remembered, and one that isn't there.
    const list = await note(recall, "Shopping\n\n- [ ] Milk", HOUSE), file = (await recall.ask("/api/file?shelf=1&name=plan.md", new Blob(["# Plan"]))).id, { about } = await recall.ask("/api/state"), line = (await recall.house.call("remember", { text: "The bins go out on Tuesday." })).structuredContent.id, secret = await note(recall, "Present\n\nA kite.", MINE);
    await recall.settle();
    expect(await cook.tool("change", { id, new: "Hm" })).toBe("Nothing was changed: that note doesn't have your label, “cook”. The person can put it on that note on Recall's page, and then you may change it.");
    await label(recall, { doc: file }, "App:planner-home");
    for (const [at, why] of [[list, "doesn't have your label"], [file, "isn't a note that an app can change"], [about.id, "isn't a note that an app can change"], [line, "isn't a note that an app can change"], [secret, `there's no note ${secret} here.`], [1, "there's no note 1 here."]] as const) expect([at, (await planner.tool("change", { id: at, new: "Hm" })).includes(why)]).toEqual([at, true]);
    // With its label on a note a person gives it the right to, and takes it back by taking it off.
    await label(recall, { doc: list }, "App:planner-home");
    expect([await planner.tool("change", { id: list, new: "- [ ] Eggs" }), await says(recall, list)]).toEqual([`Changed: id ${list} | Shopping, on the shelf The house.`, "Shopping\n\n- [ ] Milk\n- [ ] Eggs"]);
    await label(recall, { doc: list }, "App:planner-home", false);
    expect(await planner.tool("change", { id: list, new: "- [ ] Bread" })).toContain("doesn't have your label");
    // On Mine it isn't there for it, whatever label is on it, in the words for one that never was.
    await label(recall, { doc: secret }, "App:planner-home"); await recall.ask(`/api/doc/${id}`, { shelf: MINE });
    for (const at of [secret, id]) expect((await planner.tool("change", { id: at, new: "Hm" })).replace(String(at), "#")).toBe((await planner.tool("change", { id: 1, new: "Hm" })).replace("1", "#"));
    expect([await says(recall, id), await says(recall, secret), await planner.tool("search", { query: "kite passports" }), await planner.tool("list", { name: "present" })]).toEqual([now, "Present\n\nA kite.", "Nothing here fits. Nowhere in here: “kite”, “passports”.", 'No document has "present" in its name.']);
  }, 20_000);

  test("where the old passage isn't there just once nothing changes, and the answer has the note as it is now", async () => {
    const { recall, planner } = await home(), id = idIn(await planner.tool("save", { text: LIST }));
    // The person ticked it meanwhile.
    await recall.ask(`/api/tick/${id}`, { line: "- [ ] Two plugs for abroad", at: 3, on: true });
    const { content: [{ text }], isError } = await planner.call("change", { id, old: "- [ ] Two plugs", new: "- [ ] Three plugs" });
    expect([isError, text.includes("isn't in the note"), text.includes("- [x] Two plugs for abroad"), text.includes("all of it")]).toEqual([true, true, true, true]);
    expect(await planner.tool("change", { id, old: "- [", new: "* [" })).toContain("is in the note more than once");
    expect(await planner.tool("change", { id, old: "- [x] Two plugs", new: "- [x] Three plugs" })).toStartWith("Changed");
  });

  test("sent again because the first answer never came, it's there once", async () => {
    const { recall, around, planner, cook } = await home(), id = idIn(await planner.tool("save", { text: LIST, labels: ["travel"] }));
    await recall.ask(`/api/tick/${id}`, { line: "- [ ] Walking shoes", at: 4, on: true }); await label(recall, { doc: id }, "App:planner-home", false);
    // As it is by now, and the right that was taken back stays taken back.
    expect(await planner.tool("save", { text: `${LIST}\n` })).toBe(`That note is saved already on the shelf My apps: id ${id} | Packing list, Lisbon | label travel`);
    expect([await count(recall), await planner.tool("change", { id, new: "- [ ] Hat" })]).toEqual([1, expect.stringContaining("doesn't have your label")]);
    // From another app it's another note, and so it is where the first is out of its sight.
    expect(idIn(await cook.tool("save", { text: LIST }))).not.toBe(id);
    await recall.ask(`/api/doc/${id}`, { shelf: MINE });
    const next = idIn(await planner.tool("save", { text: LIST }));
    expect([next === id, await count(recall)]).toEqual([false, 3]);
    for (const _ of [1, 2]) await planner.tool("change", { id: next, new: "- [ ] Sunscreen" });
    expect((await says(recall, next)).match(/Sunscreen/g)).toHaveLength(1);
    // Ten minutes later it's asked for anew.
    await recall.stop(); const db = new Database(join(recall.data, "recall.db")); db.run("UPDATE docs SET added = added - 600000"); db.close();
    const later = also(await start({ RECALL_CLUSTER: around.host }, recall.data)), anew = idIn(await later.from(PLANNER).tool("save", { text: LIST }));
    expect([id, next].includes(anew)).toBe(false);
  });

  test("its label is its own: none it asks for makes it another app's, and one that's left out is said", async () => {
    const { recall, planner, cook } = await home(); await cook.tool("save", { text: "Soup" });
    const said = await planner.tool("save", { text: LIST, labels: ["Travel", "planner", "cook", "Cook", "App:cook", " "] });
    expect(said).toEndWith("| labels planner, app:cook, travel\nWithout “cook”: that's another app's label, which only the person can put on a note, on Recall's page.");
    const id = idIn(said);
    expect((await recall.ask(`/api/doc/${id}`)).labels).toEqual(["App:planner-home", "app:cook", "travel"]);
    expect(await cook.tool("change", { id, new: "Hm" })).toContain("doesn't have your label");
  });

  test("two copies of one app have a label each, named as the env names them", async () => {
    const { recall, around, planner } = await home(); const id = idIn(await planner.tool("save", { text: LIST }));
    around.pods = [...PODS, { ns: "app-planner-work", ip: OTHER }].filter((p) => p.ns !== "platform-gateway"); around.folders = { ...around.folders, "planner-work": "planner" };
    const work = recall.from(OTHER);
    expect(await work.tool("save", { text: "Meeting" })).toEndWith("| label planner-work");
    expect([await work.tool("change", { id, new: "Hm" }), (await recall.ask("/api/state")).apps]).toEqual([expect.stringContaining("doesn't have your label, “planner-work”"), { "App:planner-home": "planner-home", "App:planner-work": "planner-work" }]);
  });

  test("apps stop where Recall is nine tenths full, and people don't", async () => {
    const { recall, planner } = await home(PODS, { RECALL_MAX_PIECES: "20" }), id = idIn(await planner.tool("save", { text: LIST }));
    for (let i = 0; i < 18; i++) await note(recall, `Note ${i}`, MINE);
    const FULL = "Nothing was written: Recall is nearly full, and the room that's left is kept for people. Someone has to remove something first.", long = Array.from({ length: 3 }, (_, i) => `## Day ${i}\n\n${"We walk. ".repeat(60)}`).join("\n\n");
    expect([await planner.tool("save", { text: "One more" }), await planner.tool("change", { id, new: long })]).toEqual([FULL, FULL]);
    // What takes no more room goes on.
    expect(await planner.tool("change", { id, old: "- [ ] Walking shoes", new: "" })).toStartWith("Changed");
    expect([(await note(recall, "A person's", MINE)) > 0, await count(recall), await says(recall, id)]).toEqual([true, 20, LIST.replace("\n- [ ] Walking shoes", "")]);
  });

  test("a mistake is answered with what to do instead, and never with “saved”", async () => {
    const { recall, planner } = await home(), id = idIn(await planner.tool("save", { text: LIST }));
    for (const [name, args, why] of [["save", {}, "`text` has to be the note"], ["save", { text: " \n" }, "`text` has to be the note"], ["save", { text: "x", labels: [5] }, "a list of names"], ["save", { text: "x", shelf: 0 }, "`save` has no `shelf`"], ["change", { id }, "have to be text"], ["change", { id, new: " " }, "what's added"], ["change", { id: "[1]", new: "x" }, "only a place in the results"], ["change", { id, old: LIST, new: "" }, "leave nothing in the note"]] as const) {
      const { content: [{ text }], isError } = await planner.call(name, args);
      expect([name, args, text.includes(why), isError, /\b(?:Saved|Changed)\b/.test(text)]).toEqual([name, args, true, true, false]);
    }
    expect([await count(recall), await says(recall, id)]).toEqual([1, LIST]);
  });

  test("the first sentences are short enough for an app that shows no more", async () => {
    const recall = also(await start()), tools = (await (await fetch(recall.write.at, { method: "POST", body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list" }) })).json() as any).result.tools;
    expect(tools.map((t: any) => t.name)).toEqual(["search", "read", "list", "about", "save", "change"]);
    expect(tools.slice(3).map((t: any) => t.description.split(/(?<=\.) /)[0])).toEqual(["Who lives in this home and what matters here, on one page.", "Save a note in Recall for this person, only when they ask for it.", "Change a note in Recall, or add to it, when this person asks for it."]);
  });
});

test("one passage changes and nothing beside it, and what's added stands on a line of its own", () => {
  for (const [text, old, next, after] of [
    ["- Milk\n- Eggs", "", "- Bread", "- Milk\n- Eggs\n- Bread"], ["- Milk\n- Eggs\n", "", "\n- Bread\n", "- Milk\n- Eggs\n- Bread"], ["Shopping", "", "- Milk", "Shopping\n- Milk"], ["- Milk", "", "For Saturday", "- Milk\n\nFor Saturday"], ["Monday\nTuesday", "", "Wednesday", "Monday\nTuesday\nWednesday"],
    ["- Milk\n- Eggs", "", "- Eggs", "- Milk\n- Eggs"], ["- Brown eggs", "", "eggs", "- Brown eggs\n\neggs"],
    ["- Milk\n- Eggs\n- Bread", "- Eggs", "", "- Milk\n- Bread"], ["- [ ] Milk\n- [x] Eggs\n- [ ] Bread", "Eggs", "", "- [ ] Milk\n- [ ] Bread"], ["- Milk\n- Eggs", "\n- Eggs", "", "- Milk"], ["- Milk\n- Eggs", "- Milk\n", "", "- Eggs"], ["1. Milk\n2. Eggs", "Milk", "", "2. Eggs"],
    ["- Milk\n- Eggs", "- Milk\n", "- Oat milk", "- Oat milk\n- Eggs"], ["The code is 4471, twice.", ", twice", "", "The code is 4471."], ["A\r\nB", "A\r\nB", "C", 0], ["A\nB", "A\r\nB", "C", "C"], ["$1", "$1", "$&$1", "$&$1"],
    ["Milk, milk", "milk", "eggs", "Milk, eggs"], ["Milk, Milk", "Milk", "eggs", 2], ["aaa", "aa", "b", 2], ["Milk", "Eggs", "x", 0], ["", "x", "y", 0],
    // One that's all its line says is meant, and not the same words in a longer one.
    ["- [ ] Milk chocolate\n- [ ] Milk\n- [ ] Oat milk", "- [ ] Milk", "- [x] Milk", "- [ ] Milk chocolate\n- [x] Milk\n- [ ] Oat milk"], ["- [ ] Milk  \n- [ ] Milk chocolate", "Milk", "", "- [ ] Milk chocolate"], ["Milk chocolate\nMilk", "Milk", "Eggs", "Milk chocolate\nEggs"], ["- A\n- B\n- A\n- B, too", "- A\n- B", "- C", "- C\n- A\n- B, too"],
    ["- Milk\n- Eggs\n- Milk", "- Milk", "x", 2], ["- Milk chocolate\n- Milk shake", "Milk", "x", 2], [`- Milk\n${"- Milk, once more\n".repeat(1000)}- Milk`, "- Milk", "x", 2],
  ] as const) expect([text, old, next, replaced(text, old, next)]).toEqual([text, old, next, after]);
});

test("one long line takes no longer than it has to, whatever it's made of", () => {
  const from = performance.now(), n = 1_000_000, k = 200_000;
  for (const [text, old, next] of [[`${" ".repeat(k)}ab`, "b", ""], [`- ${" ".repeat(k)}b`, "b", ""], ["> ".repeat(k), ">", ""], [`- a${" ".repeat(k)}b`, "", "- c"], [`x${"a".repeat(n)}`, "a", "b"], ["a\n".repeat(k), "a\n".repeat(k / 2), "b"]] as const) replaced(text, old, next);
  expect(performance.now() - from).toBeLessThan(2000);
});

describe("what a person sees", () => {
  test("its label beside one of theirs of the same name, which stays theirs, and no name that's typed is an app's", async () => {
    const { recall, planner } = await home(), own = await note(recall, "Own plans", APPS, "planner");
    const id = idIn(await planner.tool("save", { text: LIST }));
    expect([(await recall.ask("/api/state")).apps, (await recall.ask("/api/labels")).labels]).toEqual([{ "App:planner-home": "planner" }, [{ name: "App:planner-home", n: 1 }, { name: "planner", n: 1 }]]);
    expect(await planner.tool("change", { id: own, new: "Hm" })).toContain("doesn't have your label");
    // Typed in any way it's a label of their own.
    for (const name of ["planner", "Planner", "APP:planner-home", "app:planner-home", "constructor"]) await label(recall, { doc: own }, name);
    expect(await planner.tool("read", { id: own })).toContain("| labels app:planner-home, constructor, planner | all of it");
    await label(recall, { doc: own }, "constructor", false);
    expect([(await recall.ask(`/api/doc/${own}`)).labels, await planner.tool("change", { id: own, new: "Hm" })]).toEqual([["app:planner-home", "planner"], expect.stringContaining("doesn't have your label")]);
    expect((await label(recall, { doc: own }, "App:cook")).error).toBe("That label isn't here any more.");
    // For an app the two go by the same name.
    const found = async (more: object) => [...(await planner.tool("list", more)).matchAll(/id (\d+)/g)].map((m) => Number(m[1])).sort();
    expect(await found({ label: "Planner" })).toEqual([own, id].sort());
  });

  test("an app that may change nothing yet has its label there to be put on", async () => {
    const { recall, planner } = await home(), id = await note(recall, "Shopping\n\n- Milk", APPS);
    expect(await planner.tool("change", { id, new: "- Eggs" })).toContain("your label, “planner”");
    expect((await recall.ask("/api/labels")).labels).toEqual([{ name: "App:planner-home", n: 0 }]);
    await label(recall, { doc: id }, "App:planner-home");
    expect(await planner.tool("change", { id, new: "- Eggs" })).toStartWith("Changed");
  });

  test("who wrote each earlier version: the app, also where a person ticked a box in it or brought it back, or a person", async () => {
    const { recall, planner } = await home(), id = idIn(await planner.tool("save", { text: LIST })), past = async () => (await recall.ask(`/api/doc/${id}/versions`)).versions;
    await recall.ask(`/api/tick/${id}`, { line: "- [ ] Walking shoes", at: 4, on: true });
    await planner.tool("change", { id, new: "- [ ] Hat" }); await recall.ask(`/api/note/${id}`, { text: "Packing\n\nAll done." }); await planner.tool("change", { id, new: "Really." });
    expect((await past()).map((v: any) => [v.app, v.text.split("\n").at(-1)])).toEqual([[null, "All done."], ["planner", "- [ ] Hat"], ["planner", "- [x] Walking shoes"]]);
    await recall.ask(`/api/version/${id}`, { version: (await past())[2].id }); await recall.ask(`/api/note/${id}`, { text: "Mine now." });
    expect((await past()).map((v: any) => v.app)).toEqual(["planner", "planner", null, "planner"]);
    // Removed and back, it's the same.
    await recall.ask(`/api/doc/${id}`, undefined, "DELETE"); await recall.ask(`/api/removed/${id}`, {});
    await recall.ask(`/api/version/${id}`, { version: (await past())[0].id }); await recall.ask(`/api/doc/${id}`, undefined, "DELETE"); await Bun.sleep(300); await recall.ask(`/api/removed/${id}`, {});
    await recall.ask(`/api/note/${id}`, { text: "Mine again." });
    expect((await past())[0]).toMatchObject({ app: "planner", text: expect.stringContaining("- [x] Walking shoes") });
  });

  test("signed out, nothing tells that an app saved something they can't read, or how its label is called", async () => {
    const { recall, planner } = await home(), id = idIn(await planner.tool("save", { text: LIST })), bins = await note(recall, "Bins\n\nTuesday.", HOUSE);
    await recall.ask("/api/password", { password: "eucalyptus" });
    const guest = recall.device(), all = async () => JSON.stringify([await guest.ask("/api/state"), await guest.ask("/api/labels"), await guest.ask("/api/things"), await recall.house.call("list"), await recall.house.call("list", { label: "planner" }), await recall.house.call("search", { query: "bins", label: "planner" })]).replaceAll("“planner”", "");
    const no = (await label(guest, { doc: bins }, "App:planner-home")).error;
    expect([/planner/i.test(await all()), no === (await label(guest, { doc: bins }, "App:nobody")).error]).toEqual([false, true]);
    // Once one of its notes is on The house they see it there, and can give it another and take it back.
    await recall.ask(`/api/doc/${id}`, { shelf: HOUSE });
    expect([(await guest.ask("/api/state")).apps, (await guest.ask("/api/labels")).labels]).toEqual([{ "App:planner-home": "planner" }, [{ name: "App:planner-home", n: 1 }]]);
    await label(guest, { doc: bins }, "App:planner-home");
    expect(await planner.tool("change", { id: bins, new: "Glass on Friday." })).toStartWith("Changed");
    expect((await guest.ask("/api/label?all=1&name=App:planner-home", undefined, "DELETE")).error).toBe("Sign in first.");
  });

  test("a label goes with all that has it, and comes back with its notes and files as one", async () => {
    const { recall, planner } = await home(), ids = [idIn(await planner.tool("save", { text: LIST })), idIn(await planner.tool("save", { text: "The wombat", labels: ["zoo"] })), await note(recall, "Secret wombat", MINE, "App:planner-home")], file = (await recall.ask("/api/file?shelf=2&name=wombat.md&label=App:planner-home", new Blob(["# A wombat"]))).id, other = await note(recall, "Another wombat", HOUSE, "zoo");
    await recall.ask("/api/add", { address: "https://example.invalid/wombat", shelf: HOUSE, labels: ["App:planner-home"] });
    await recall.ask(`/api/note/${ids[0]}`, { text: "Packing\n\nDone." }); await recall.settle();
    const things = async () => (await recall.ask("/api/things")).things.map((t: any) => t.id || t.source).sort(), removed = async () => (await recall.ask("/api/removed")).removed.map(({ title, had, kind }: any) => [title, had, kind]);
    const drop = () => recall.ask("/api/label?all=1&name=App:planner-home", undefined, "DELETE"), { id } = await drop();
    expect([await things(), (await recall.ask("/api/labels")).labels, await removed(), (await recall.find("wombat")).results.length]).toEqual([[other], [{ name: "zoo", n: 1 }], [["App:planner-home", 4, null]], 1]);
    await recall.settle();
    expect((await recall.ask(`/api/removed/${id}`, {})).id).toBe(id);
    await recall.settle();
    // A page is added again by its address, like any other that's removed.
    expect([await things(), await removed()]).toEqual([[...ids, file, other].sort(), []]);
    expect([(await recall.ask("/api/labels")).labels, (await recall.ask(`/api/doc/${ids[0]}/versions`)).versions[0].app, await planner.tool("change", { id: ids[1], new: "It digs." })]).toEqual([[{ name: "App:planner-home", n: 4 }, { name: "zoo", n: 2 }], "planner", expect.stringContaining("Changed")]);
    // For good, all of it goes. And what was removed by itself, in the same moment, stands by itself.
    const more = await Promise.all(Array.from({ length: 12 }, (_, i) => note(recall, `Gone ${i}`, HOUSE))), one = (id: number) => recall.ask(`/api/doc/${id}`, undefined, "DELETE"), { id: again } = (await Promise.all([...more.slice(6).map(one), drop(), ...more.slice(0, 6).map(one)]))[6];
    for (const { id, had } of (await recall.ask("/api/removed")).removed) if (!had) await recall.ask(`/api/removed/${id}`, undefined, "DELETE"); else expect(had).toBe(4);
    await one(other);
    expect((await removed()).sort()).toEqual([["Another wombat", 0, "notes"], ["App:planner-home", 4, null]]);
    await recall.ask(`/api/removed/${again}`, undefined, "DELETE");
    expect([await removed(), (await recall.ask(`/api/removed/${ids[0]}`, {})).error !== undefined, (await recall.ask("/api/labels")).labels]).toEqual([[["Another wombat", 0, "notes"]], true, [{ name: "zoo", n: 0 }]]);
    // Its next note has it again.
    expect(await planner.tool("save", { text: "Back" })).toEndWith("| label planner");
  }, 30_000);
});

describe("at all the doors", () => {
  test("a search and a list keep to a label, each answer says which there are, and that a note is all there", async () => {
    const meaning = also(embeddings({ dims: 64 })), { recall, planner } = await home(PODS, { RECALL_EMBEDDINGS: meaning.host });
    await planner.tool("save", { text: LIST, labels: ["travel"] });
    const house = await note(recall, "Lisbon\n\nThe hostel is by the river.", HOUSE, "travel"); await note(recall, "Lisbon, the film", HOUSE); await note(recall, `Lisbon, all of it\n\n${Array.from({ length: 12 }, (_, i) => `## Day ${i}\n\n${"We walk in Lisbon. ".repeat(20)}`).join("\n\n")}`, HOUSE, "travel", "long"); await note(recall, "Lisbon, a secret", MINE, "travel", "divorce");
    await recall.ask("/api/file?shelf=2&name=lisbon.md&label=travel", new Blob(["# Lisbon map"])); await recall.settle(true);
    for (const door of [recall.apps, recall.write]) {
      const said = await door.tool("search", { query: "lisbon", label: "travel", limit: 20 });
      expect([said.includes("film"), said.includes("secret"), new Set([...said.matchAll(/id (\d+):/g)].map((m) => m[1])).size]).toEqual([false, false, 4]);
      expect(said).toMatch(/\| Packing list, Lisbon \| note, written [\d-]+ \| labels planner, travel \| all of it \| has /);
      expect(said).toMatch(/\| Lisbon, all of it \| note, written [\d-]+ \| labels long, travel \| (?!all of it)/);
      expect(said).toMatch(/\| Lisbon map \| file lisbon.md, added [\d-]+ \| label travel \| has /);
      expect(await door.tool("list", { label: "travel" })).toStartWith("4 documents with the label “travel”\n");
      expect(await door.tool("list", { label: "travel", name: "map" })).toMatch(/^1 document with "map" in the name and the label “travel”\n.* \| label travel$/);
      expect(await door.tool("list", { label: "long", name: "map" })).toBe('No document with "map" in the name and the label “long”.');
      expect(await door.tool("read", { id: house })).toMatch(/^Lisbon \| note, written [\d-]+ \| label travel \| all of it\n/);
      // One that stands only on Mine is as unknown as one that never was.
      for (const name of ["divorce", "nobody"]) for (const [tool, args] of [["search", { query: "lisbon" }], ["list", {}]] as const) expect(await door.tool(tool, { ...args, label: name })).toBe(`Nothing here has the label “${name}”. There's “planner”, “long”, “travel”.`);
      expect(await door.tool("about")).toBe("Nobody has written it yet.");
    }
    const { passages } = (await recall.house.call("search", { query: "lisbon river film", label: "travel" })).structuredContent;
    expect(passages[0]).toMatchObject({ title: "Lisbon", whole: true, labels: ["travel"] });
    expect(JSON.stringify(passages)).not.toMatch(/planner|film/);
    expect((await recall.house.call("list", { label: "travel", source: "Notes" })).structuredContent).toMatchObject({ total: 2, docs: [{ labels: ["long", "travel"] }, { id: house, labels: ["travel"] }] });
  }, 30_000);
});

// The real 0.4.0, where this checkout has its tag.
const tagged = Bun.spawnSync(["git", "rev-parse", "--verify", "-q", "refs/tags/recall/v0.4.0"], { cwd: import.meta.dir }).success;
test.if(tagged)("to 0.4.0 and here again: what an app wrote and what may be brought back is as it was, and there all else goes on", async () => {
  const code = join(mkdtempSync(join(tmpdir(), "recall-0.4.0-")), "0.4.0"); mkdirSync(code); Bun.spawnSync(["sh", "-c", `git -C "$(git rev-parse --show-toplevel)" archive refs/tags/recall/v0.4.0:recall/src/src | tar -x -C ${code}`], { cwd: import.meta.dir });
  const first = also(await start({}, undefined, code)), old = await note(first, "Bins\n\nTuesday.", HOUSE, "chores"); await first.ask(`/api/note/${old}`, { text: "Bins\n\nWednesday." }); await first.stop();
  const around = also(cluster(PODS)), env = { RECALL_CLUSTER: around.host }, now = also(await start(env, first.data)), planner = now.from(PLANNER);
  expect([(await now.ask(`/api/doc/${old}`)).labels, (await now.ask(`/api/doc/${old}/versions`)).versions]).toEqual([["chores"], [{ id: expect.any(Number), at: expect.any(Number), text: "Bins\n\nTuesday.", app: null }]]);
  const id = idIn(await planner.tool("save", { text: LIST })); await planner.tool("change", { id, new: "- [ ] Hat" });
  const gone = await note(now, "The wombat", HOUSE, "zoo"); await now.ask("/api/label?all=1&name=zoo", undefined, "DELETE"); await now.settle(); await Bun.sleep(300); await now.stop();
  // There its label is a name like any other, and what was removed with one isn't listed.
  const then = also(await start({}, now.data, code)), list = await then.ask("/api/removed");
  expect([(await then.ask(`/api/doc/${id}`)).labels, list.removed.map((r: any) => r.title), (await then.find("wombat")).results]).toEqual([["App:planner-home"], ["The wombat"], []]);
  await then.ask(`/api/note/${id}`, { text: "Packing\n\nDone." }); await then.ask(`/api/doc/${old}`, undefined, "DELETE"); expect((await then.ask(`/api/removed/${old}`, {})).id).toBe(old); await then.stop();
  const again = also(await start(env, then.data));
  expect((await again.ask(`/api/doc/${id}/versions`)).versions.map((v: any) => v.app)).toEqual(["planner-home", "planner-home"]);
  expect(await again.from(PLANNER).tool("change", { id, new: "Really." })).toStartWith("Changed");
  await again.ask(`/api/removed/${(await again.ask("/api/removed")).removed[0].id}`, {});
  expect([(await again.ask(`/api/doc/${gone}`)).labels, (await again.ask("/api/labels")).labels.map((l: any) => l.name)]).toEqual([["zoo"], ["App:planner-home", "chores", "zoo"]]);
}, 30_000);
