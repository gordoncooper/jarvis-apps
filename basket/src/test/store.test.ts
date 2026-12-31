import { afterEach, expect, test } from "bun:test";
import { mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { openStore, Rejected } from "../src/store.ts";

const dirs: string[] = [];
const dir = () => {
  const d = mkdtempSync(join(tmpdir(), "basket-"));
  dirs.push(d);
  return d;
};
afterEach(() => {
  for (const d of dirs) rmSync(d, { recursive: true, force: true });
  dirs.length = 0;
});

test("a missing file is an empty list, and adding writes list.json", () => {
  const d = dir();
  const store = openStore(d);
  expect(store.list()).toEqual([]);
  const item = store.add("  Milk  ");
  expect(item).toMatchObject({ text: "Milk", bought: false });
  expect(item.id).toMatch(/^[0-9a-f]{16}$/);
  expect(typeof item.added).toBe("number");
  expect(JSON.parse(readFileSync(join(d, "list.json"), "utf8")).items).toEqual([item]);
});

test("text is trimmed, spaces collapsed, empty or too long refused", () => {
  const store = openStore(dir());
  expect(store.add("two   words").text).toBe("two words");
  try {
    store.add("  ");
    throw new Error("should have refused");
  } catch (e) {
    expect(e).toBeInstanceOf(Rejected);
    expect((e as Error).message).toBe("Type something.");
    expect((e as Rejected).status).toBe(400);
  }
  try {
    store.add("x".repeat(81));
    throw new Error("should have refused");
  } catch (e) {
    expect((e as Error).message).toBe("That's too long.");
  }
  expect(store.add("x".repeat(80)).text.length).toBe(80);
});

test("new items go at the bottom, duplicates are allowed, bought stay in place", () => {
  const store = openStore(dir());
  const a = store.add("a");
  const b = store.add("a");
  expect(a.id).not.toBe(b.id);
  store.setBought(a.id, true);
  store.add("c");
  expect(store.list().map((i) => i.text)).toEqual(["a", "a", "c"]);
  expect(store.list()[0].bought).toBe(true);
});

test("tick, untick, remove, and clear bought", () => {
  const store = openStore(dir());
  const a = store.add("a");
  const b = store.add("b");
  expect(store.setBought(a.id, true)?.bought).toBe(true);
  expect(store.setBought("nope", true)).toBe(null);
  expect(store.remove(b.id)).toBe(true);
  expect(store.remove(b.id)).toBe(false);
  store.add("c");
  expect(store.clearBought().map((i) => i.text)).toEqual(["c"]);
});

test("the 201st item is refused, and a restart sees the file", () => {
  const d = dir();
  const store = openStore(d);
  for (let i = 0; i < 200; i++) store.add(`n${i}`);
  try {
    store.add("one more");
    throw new Error("should have refused");
  } catch (e) {
    expect((e as Error).message).toBe("The list is full.");
  }
  expect(openStore(d).list().length).toBe(200);
});

test("an unreadable file is put aside and the list starts empty", () => {
  const d = dir();
  writeFileSync(join(d, "list.json"), "{");
  const store = openStore(d);
  expect(store.list()).toEqual([]);
  expect(readdirSync(d).filter((n) => n.startsWith("list.json.bad-")).length).toBe(1);
  store.add("ok");
  expect(JSON.parse(readFileSync(join(d, "list.json"), "utf8")).items[0].text).toBe("ok");
});

test("a given id is kept, and adding it again is the same item", () => {
  const store = openStore(dir());
  const item = store.add("Milk", "abcdabcdabcdabcd", 1);
  expect(item).toEqual({ id: "abcdabcdabcdabcd", text: "Milk", bought: false, added: 1 });
  expect(store.add("ignored", "abcdabcdabcdabcd", 9)).toEqual(item);
  try {
    store.add("x", "nope");
    throw new Error("should have refused");
  } catch (e) {
    expect((e as Error).message).toBe("Not an id.");
  }
});