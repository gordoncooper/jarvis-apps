import { closeSync, fsyncSync, mkdirSync, openSync, readFileSync, renameSync, rmSync, writeSync } from "node:fs";
import { join } from "node:path";

export type Item = { id: string; text: string; bought: boolean; added: number };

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

export function openStore(dir: string): {
  list(): Item[];
  add(text: string, id?: string, added?: number): Item;
  setBought(id: string, bought: boolean): Item | null;
  remove(id: string): boolean;
  clearBought(): Item[];
} {
  mkdirSync(dir, { recursive: true });
  const file = join(dir, "list.json");
  const part = `${file}.part`;

  let items: Item[] = [];

  try {
    const raw = readFileSync(file, "utf8");
    try {
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === "object" && Array.isArray(parsed.items)) {
        items = parsed.items.filter(validItem).slice(0, 200);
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
    const body = JSON.stringify({ items });
    try {
      const fd = openSync(part, "w", 0o600);
      try { writeSync(fd, body); fsyncSync(fd); } finally { closeSync(fd); }
      renameSync(part, file);
    } catch (error) {
      rmSync(part, { force: true });
      throw error;
    }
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

      const ts = typeof added === "number" && Number.isFinite(added) ? added : Date.now();

      const normalised = (typeof text === "string" ? text : "")
        .replace(/[\p{Cc}\u200b\u200e\u200f\u2028-\u202e\u2066-\u2069\ufeff]+/gu, " ")
        .replace(/\s+/g, " ")
        .trim();

      if (!normalised) {
        throw new Rejected(400, "Type something.");
      }

      if (normalised.length > 80) {
        throw new Rejected(400, "That's too long.");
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
      save();
      return true;
    },

    clearBought(): Item[] {
      items = items.filter((i) => !i.bought);
      save();
      return [...items];
    },
  };
}