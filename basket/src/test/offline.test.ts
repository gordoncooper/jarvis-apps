import { expect, test } from "bun:test";
import {
  LIST_KEY,
  PENDING_KEY,
  applyOp,
  cleanText,
  flush,
  loadList,
  loadPending,
  newId,
  queue,
} from "../src/web/away.js";

function memory(start: Record<string, string> = {}) {
  const m = new Map(Object.entries(start));
  return {
    getItem: (k: string) => (m.has(k) ? m.get(k)! : null),
    setItem: (k: string, v: string) => {
      m.set(k, String(v));
    },
  };
}

test("newId is 16 lowercase hex, and cleanText matches the house", () => {
  expect(newId()).toMatch(/^[0-9a-f]{16}$/);
  expect(newId()).not.toBe(newId());
  expect(cleanText("  Milk  ")).toBe("Milk");
  try {
    cleanText("  ");
    throw new Error("should have refused");
  } catch (e) {
    expect((e as Error).message).toBe("Type something.");
  }
  try {
    cleanText("x".repeat(81));
    throw new Error("should have refused");
  } catch (e) {
    expect((e as Error).message).toBe("That's too long.");
  }
});

test("queue applies locally and appends pending", () => {
  const storage = memory();
  const items = queue(storage, { op: "add", id: "aaaaaaaaaaaaaaaa", text: "Milk", added: 1 });
  expect(items).toEqual([{ id: "aaaaaaaaaaaaaaaa", text: "Milk", bought: false, added: 1 }]);
  expect(loadList(storage)).toEqual(items);
  expect(loadPending(storage)).toEqual([{ op: "add", id: "aaaaaaaaaaaaaaaa", text: "Milk", added: 1 }]);
  expect(JSON.parse(storage.getItem(LIST_KEY)!)).toEqual({ items });
  expect(JSON.parse(storage.getItem(PENDING_KEY)!)).toEqual(loadPending(storage));
  const ticked = queue(storage, { op: "bought", id: "aaaaaaaaaaaaaaaa", bought: true });
  expect(ticked[0].bought).toBe(true);
  expect(loadPending(storage).length).toBe(2);
});

test("flush success replaces the list and clears the ops it sent", async () => {
  const storage = memory();
  queue(storage, { op: "add", id: "aaaaaaaaaaaaaaaa", text: "Milk", added: 1 });
  const server = [{ id: "aaaaaaaaaaaaaaaa", text: "Milk", bought: false, added: 1 }];
  const r = await flush(storage, async (ops) => {
    expect(ops).toEqual([{ op: "add", id: "aaaaaaaaaaaaaaaa", text: "Milk", added: 1 }]);
    return { items: server, dropped: 0 };
  });
  expect(r.status).toBe("ok");
  expect(r.items).toEqual(server);
  expect(loadPending(storage)).toEqual([]);
  expect(loadList(storage)).toEqual(server);
});

test("a change made while flush is on its way is kept", async () => {
  const storage = memory();
  queue(storage, { op: "add", id: "aaaaaaaaaaaaaaaa", text: "Milk", added: 1 });
  let release!: (v?: unknown) => void;
  const held = new Promise((resolve) => {
    release = resolve;
  });
  const postSync = async (ops: unknown) => {
    expect(ops).toEqual([{ op: "add", id: "aaaaaaaaaaaaaaaa", text: "Milk", added: 1 }]);
    await held;
    return {
      items: [{ id: "aaaaaaaaaaaaaaaa", text: "Milk", bought: false, added: 1 }],
      dropped: 0,
    };
  };
  const p = flush(storage, postSync);
  queue(storage, { op: "add", id: "bbbbbbbbbbbbbbbb", text: "Eggs", added: 2 });
  release();
  const r = await p;
  expect(r.status).toBe("ok");
  expect(loadPending(storage)).toEqual([{ op: "add", id: "bbbbbbbbbbbbbbbb", text: "Eggs", added: 2 }]);
  expect(loadList(storage).map((i: { text: string }) => i.text)).toEqual(["Milk", "Eggs"]);
});

test("a dead house keeps pending, and a 400 keeps pending too", async () => {
  const storage = memory();
  queue(storage, { op: "bought", id: "aaaaaaaaaaaaaaaa", bought: true });
  const pending = loadPending(storage);
  const away = await flush(storage, async () => {
    throw new TypeError("Failed to fetch");
  });
  expect(away.status).toBe("away");
  expect(loadPending(storage)).toEqual(pending);
  const err = new Error("Type something.") as Error & { http?: number };
  err.http = 400;
  const bad = await flush(storage, async () => {
    throw err;
  });
  expect(bad.status).toBe("error");
  expect(bad.error).toBe(err);
  expect(loadPending(storage)).toEqual(pending);
});

test("applyOp ticks, removes, and skips a duplicate add", () => {
  const milk = { id: "aaaaaaaaaaaaaaaa", text: "Milk", bought: false, added: 1 };
  expect(applyOp([milk], { op: "bought", id: milk.id, bought: true })[0].bought).toBe(true);
  expect(applyOp([milk], { op: "delete", id: milk.id })).toEqual([]);
  expect(applyOp([milk], { op: "add", id: milk.id, text: "Milk", added: 1 })).toEqual([milk]);
});