// Labels: on what, for whom, beside the kinds, the shelves and the search, and never a name from a shelf that's out of sight.
import { afterEach, expect, test } from "bun:test";
import { embeddings } from "./stand-ins.ts";
import { start, web, type Recall } from "./stage.ts";

const MINE = 0, APPS = 1, HOUSE = 2;
const running: { stop(): unknown }[] = [];
afterEach(async () => { for (const each of running.splice(0)) await each.stop(); });
const also = <T extends { stop(): unknown }>(each: T): T => { running.push(each); return each; };
type Who = { ask: Recall["ask"] };
const note = async (who: Who, text: string, shelf: number, ...labels: string[]): Promise<number> => (await who.ask("/api/note", { text, shelf, labels })).id;
const names = async (who: Who, more = ""): Promise<string> => (await who.ask(`/api/labels${more}`)).labels.map((l: any) => `${l.name} ${l.n}`).join();
const listed = async (who: Who, more: string): Promise<(string | number)[]> => (await who.ask(`/api/things?${more}`)).things.map((t: any) => t.title);

test("anything can have one, and it works along with the kinds, the shelves and the search", async () => {
  const stand = also(web()), meaning = also(embeddings({ dims: 64, groups: [["warm", "boiler"]] })), recall = also(await start({ RECALL_TEST_HOSTS: stand.host, RECALL_TEST_GITHUB: stand.url, RECALL_EMBEDDINGS: meaning.host }));
  const pressure = await note(recall, "Pressure\n\nThe boiler wants 1.3 bar.", HOUSE), marek = await note(recall, "Marek\n\nHe mends any boiler.", MINE, "  Heating ", "people");
  await note(recall, "Old one\n\nThe boiler before was louder.", HOUSE);
  const label = (on: object, name: string, yes = true) => recall.ask("/api/label", { ...on, name, on: yes });
  await label({ doc: pressure }, "heating");
  await recall.ask(`/api/file?shelf=${APPS}&name=manual.md&label=heating&label=manuals`, new Blob(["# Manual\n\nThe boiler, page by page."]));
  const repo = (await recall.ask("/api/add", { address: "example/tidepool", shelf: APPS, labels: ["computers"] })).id, page = (await recall.ask("/api/add", { address: `${stand.url}/howto-bleed-radiators.html`, shelf: HOUSE })).id;
  await recall.settle(true);
  // A page is one thing with its text, whichever of the two is asked.
  await label({ doc: (await recall.ask(`/api/docs?source=${page}`)).docs[0].id }, "heating");
  expect([await names(recall), await names(recall, "?shelf=2"), await names(recall, "?kind=files"), await names(recall, "?shelf=1&kind=repo")]).toEqual(["computers 1,heating 4,manuals 1,people 1", "heating 2", "heating 1,manuals 1", "computers 1"]);
  expect([(await listed(recall, "label=heating")).length, await listed(recall, "label=heating&shelf=0"), await listed(recall, "label=heating&kind=files"), await listed(recall, "label=computers&kind=repo&shelf=1"), await listed(recall, "label=computers&kind=notes")]).toEqual([4, ["Marek"], ["Manual"], ["example/tidepool"], []]);
  expect((await recall.ask("/api/things?label=heating&kind=files")).kinds).toEqual({ notes: 2, files: 1, page: 1 });
  // Found by its words and by its meaning, and in a whole repository too.
  const found = async (q: string, more: string) => (await recall.find(q, more)).results.map((r: any) => r.title).sort();
  expect([await found("boiler", "&label=heating&kind=notes"), await found("warm", "&label=heating&kind=notes"), await found("boiler", "&label=manuals"), await found("boiler", "&label=nobody"), (await found("backup restore", "&label=computers")).length > 1]).toEqual([["Marek", "Pressure"], ["Marek", "Pressure"], ["Manual"], [], true]);
  expect((await recall.find("boiler", "&label=heating")).kinds.notes).toBe(2);
  // Added once more with another label, it has both.
  await recall.ask("/api/add", { address: "example/tidepool", shelf: APPS, labels: ["code"] });
  expect((await recall.ask("/api/state")).sources.find((s: any) => s.id === repo).labels).toEqual(["code", "computers"]);
  await label({ source: repo }, "code", false);
  // Taken off, it goes from that one alone, and what was there stays in its order.
  await label({ doc: marek }, "Heating", false);
  expect([(await recall.ask(`/api/doc/${marek}`)).labels, (await recall.ask(`/api/doc/${pressure}`)).labels]).toEqual([["people"], ["heating"]]);
  expect((await recall.ask("/api/state")).sources.find((s: any) => s.id === repo).labels).toEqual(["computers"]);
}, 60_000);

test("it stays when nothing has it any more, until somebody removes it, and one that's on something can't be", async () => {
  const recall = also(await start()), id = await note(recall, "Bins\n\nTuesday.", HOUSE, "chores");
  const gone = async (name: string) => (await recall.ask(`/api/label?name=${name}`, undefined, "DELETE"))?.error;
  expect(await gone("chores")).toContain("is on something again");
  await recall.ask("/api/label", { doc: id, name: "chores", on: false });
  expect([await names(recall), await gone("chores"), await names(recall)]).toEqual(["chores 0", undefined, ""]);
  for (const [what, name] of [[{ doc: id }, " "], [{ doc: 1 }, "x"], [{}, "x"], [{ doc: (await recall.ask("/api/state")).about.id }, "x"], [{ source: (await recall.source("notes", HOUSE)).id }, "x"]] as const) expect((await recall.ask("/api/label", { ...what, name, on: true })).error).toBeDefined();
});

test("two people at one note: neither takes the other's label off", async () => {
  const recall = also(await start()), id = await note(recall, "Bins\n\nTuesday.", HOUSE, "chores");
  await Promise.all([["garden", true], ["chores", false], ["house", true]].map(([name, on]) => recall.ask("/api/label", { doc: id, name, on })));
  expect((await recall.ask(`/api/doc/${id}`)).labels).toEqual(["garden", "house"]);
});

test("while Mine is shut nobody learns the name of a label that stands only there, in no list, no count and no answer", async () => {
  const recall = also(await start());
  const secret = await note(recall, "Lawyer\n\nAbout the flat.", MINE, "divorce", "house"), bins = await note(recall, "Bins\n\nTuesday.", HOUSE, "house");
  await note(recall, "Plan\n\nWe go.", APPS, "work");
  await recall.ask("/api/password", { password: "eucalyptus" });
  const guest = recall.device(), all = async () => JSON.stringify([await guest.ask("/api/labels"), await guest.ask("/api/state"), await guest.ask("/api/things"), await guest.ask("/api/things?label=divorce"), await guest.ask(`/api/doc/${bins}`), (await guest.find("flat", "&label=divorce")).results, await guest.ask("/api/removed")]);
  expect([await names(guest), /divorce|work/.test(await all())]).toEqual(["house 1", false]);
  // Nor by trying: what's out of sight answers as if it weren't there, and a name that's taken there can be made here.
  const same = async (body: object) => (await guest.ask("/api/label", body)).error;
  expect(await same({ doc: secret, name: "x", on: true })).toBe(await same({ doc: 1, name: "x", on: true }));
  expect((await guest.ask("/api/label?name=divorce", undefined, "DELETE")).error).toBe("Sign in first.");
  await guest.ask("/api/label", { doc: bins, name: "divorce", on: true });
  expect(await names(guest)).toBe("divorce 1,house 1");
  // One that nothing has may have stood on Mine, so only whoever sees every shelf has it in a list.
  await guest.ask("/api/label", { doc: bins, name: "divorce", on: false });
  await recall.ask("/api/label", { doc: secret, name: "divorce", on: false });
  expect([await names(guest), await names(recall)]).toEqual(["house 1", "divorce 0,house 2,work 1"]);
  // And a thing that's moved up takes them out of sight.
  await recall.ask(`/api/doc/${bins}`, { shelf: MINE });
  expect([await names(guest), await names(recall)]).toEqual(["", "divorce 0,house 2,work 1"]);
});

test("whoever has the page open hears of a label, but not of one that isn't theirs to see", async () => {
  const recall = also(await start()), pay = await note(recall, "Pay\n\n4,120.", MINE), bins = await note(recall, "Bins\n\nTuesday.", HOUSE);
  await recall.ask("/api/password", { password: "eucalyptus" });
  const guest = recall.device(); await Bun.sleep(1500);
  const { version } = await guest.ask("/api/state"), from = Date.now(), heard = guest.ask(`/api/state?since=${version}`).then(() => Date.now() - from);
  await recall.ask("/api/label", { doc: pay, name: "money", on: true }); await Bun.sleep(1200);
  await recall.ask("/api/label", { doc: bins, name: "chores", on: true });
  const took = await heard;
  expect([took > 1100, took < 2000]).toEqual([true, true]);
}, 30_000);

test("the same file dropped on a shelf that has it gets the label there, and one that's moved onto its own like brings its labels", async () => {
  const recall = also(await start()), put = async (shelf: number, label: string) => recall.ask(`/api/file?shelf=${shelf}&name=manual.md&label=${label}`, new Blob(["# Manual\n\nThe boiler."]));
  const house = (await put(HOUSE, "a")).id, again = await put(HOUSE, "b"), mine = (await put(MINE, "c")).id;
  await recall.settle();
  expect([again.had, again.id]).toEqual([true, house]);
  expect((await recall.ask(`/api/doc/${mine}`, { shelf: HOUSE })).id).toBe(house);
  expect((await recall.ask(`/api/doc/${house}`)).labels).toEqual(["a", "b", "c"]);
  expect((await recall.ask("/api/removed")).removed).toEqual([]);
});
