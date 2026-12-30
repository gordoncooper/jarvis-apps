import { closeSync, fsyncSync, mkdirSync, openSync, readFileSync, renameSync, rmSync, writeSync } from "node:fs";
import { join } from "node:path";

export type Item = { id: string; text: string; bought: boolean; added: number };

export type Op =
  | { op: "add"; id: string; text: string; added: number }
  | { op: "bought"; id: string; bought: boolean }
  | { op: "delete"; id: string };

export class Rejected extends Error {
  readonly status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

const ID_RE = /^[0-9a-f]{16}$/;

function newId(): string {
  return Buffer.from(crypto.getRandomValues(new Uint8Array(8))).toString("hex");
}

function validItem(v: unknown): v is Item {
  if (!v || typeof v !== "object") return false;
  const item = v as Record<string, unknown>;
  return (
    typeof item.id === "string" && ID_RE.test(item.id) &&
    typeof item.text === "string" && item.text.length >= 1 && item.text.length <= 80 &&
    typeof item.bought === "boolean" &&
    typeof item.added === "number" && Number.isFinite(item.added)
  );
}

function normaliseText(text: unknown): string {
  return (typeof text === "string" ? text : "")
    .replace(/[\p{Cc}\u200b\u200e\u200f\u2028-\u202e\u2066-\u2069\ufeff]+/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function stamp(added: unknown): number {
  return typeof added === "number" && Number.isFinite(added) ? added : Date.now();
}

export function openStore(dir: string): {
  list(): Item[];
  add(text: string, id?: string, added?: number): Item;
  setBought(id: string, bought: boolean): Item | null;
  remove(id: string): boolean;
  clearBought(): Item[];
  sync(ops: Op[]): { items: Item[]; dropped: number };
} {
  mkdirSync(dir, { recursive: true });
  const file = join(dir, "list.json");
  const part = `${file}.part`;

  let items: Item[] = [];
  let gone: string[] = [];

  try {
    const raw = readFileSync(file, "utf8");
    try {
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === "object" && Array.isArray(parsed.items)) {
        items = parsed.items.filter(validItem).slice(0, 200);
        gone = Array.isArray(parsed.gone)
          ? parsed.gone.filter((g): g is string => typeof g === "string" && ID_RE.test(g))
          : [];
      } else {
        renameSync(file, `${file}.bad-${Date.now()}`);
      }
    } catch {
      renameSync(file, `${file}.bad-${Date.now()}`);
    }
  } catch {
    // File doesn't exist — start empty
  }

  function save(): void {
    const body = JSON.stringify({ items, gone });
    try {
      const fd = openSync(part, "w", 0o600);
      try { writeSync(fd, body); fsyncSync(fd); } finally { closeSync(fd); }
      renameSync(part, file);
    } catch (error) {
      rmSync(part, { force: true });
      throw error;
    }
  }

  function markGone(id: string): void {
    if (!gone.includes(id)) gone.push(id);
  }

  return {
    list(): Item[] {
      return [...items];
    },

    add(text: string, id?: string, added?: number): Item {
      if (id !== undefined && !ID_RE.test(id)) {
        throw new Rejected(400, "Not an id.");
      }

      if (id !== undefined) {
        const existing = items.find((i) => i.id === id);
        if (existing) return existing;
      }

      const ts = stamp(added);

      const normalised = normaliseText(text);

      if (!normalised) {
        throw new Rejected(400, "Type something.");
      }

      if (normalised.length > 80) {
        throw new Rejected(400, "That's too long.");
      }

      // The house removed this id; a retried add does not bring it back.
      if (id !== undefined && gone.includes(id)) {
        return { id, text: normalised, bought: false, added: ts };
      }

      if (items.length >= 200) {
        throw new Rejected(400, "The list is full.");
      }

      const item: Item = {
        id: id ?? newId(),
        text: normalised,
        bought: false,
        added: ts,
      };
      items.push(item);
      save();
      return item;
    },

    setBought(id: string, bought: boolean): Item | null {
      const item = items.find((i) => i.id === id);
      if (!item) return null;
      item.bought = bought;
      save();
      return item;
    },

    remove(id: string): boolean {
      const idx = items.findIndex((i) => i.id === id);
      if (idx === -1) return false;
      items.splice(idx, 1);
      markGone(id);
      save();
      return true;
    },

    clearBought(): Item[] {
      const dropped = items.filter((i) => i.bought);
      items = items.filter((i) => !i.bought);
      for (const item of dropped) markGone(item.id);
      save();
      return [...items];
    },

    sync(ops: Op[]): { items: Item[]; dropped: number } {
      const original = items;
      const savedGone = [...gone];
      let dropped = 0;

      // Work on copies, so a refused batch leaves what `add` handed out untouched.
      items = original.map((item) => ({ ...item }));

      try {
        for (const op of ops) {
          if (!op || typeof op !== "object" || !("op" in op)) {
            throw new Rejected(400, "That isn't a change.");
          }
          if (op.op === "add") {
            if (typeof op.id !== "string" || !ID_RE.test(op.id)) {
              throw new Rejected(400, "Not an id.");
            }
            const normalised = normaliseText(op.text);
            if (!normalised) {
              throw new Rejected(400, "Type something.");
            }
            if (normalised.length > 80) {
              throw new Rejected(400, "That's too long.");
            }
            if (items.some((i) => i.id === op.id)) continue;
            if (gone.includes(op.id)) continue;
            if (items.length >= 200) {
              dropped += 1;
              continue;
            }
            items.push({ id: op.id, text: normalised, bought: false, added: stamp(op.added) });
          } else if (op.op === "bought") {
            if (typeof op.bought !== "boolean") {
              throw new Rejected(400, "Say whether it's bought.");
            }
            if (typeof op.id !== "string" || !ID_RE.test(op.id)) continue;
            const idx = items.findIndex((i) => i.id === op.id);
            if (idx === -1) continue;
            items[idx] = { ...items[idx], bought: op.bought };
          } else if (op.op === "delete") {
            if (typeof op.id !== "string" || !ID_RE.test(op.id)) continue;
            const idx = items.findIndex((i) => i.id === op.id);
            if (idx === -1) continue;
            items.splice(idx, 1);
            markGone(op.id);
          } else {
            throw new Rejected(400, "That isn't a change.");
          }
        }
      } catch (error) {
        items = original;
        gone = savedGone;
        throw error;
      }

      save();
      return { items: [...items], dropped };
    },
  };
}