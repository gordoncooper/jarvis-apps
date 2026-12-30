// Waiting changes on this phone, and catching up when the house is back.
// No DOM. The page is the only caller.

export const LIST_KEY = "basket.list";
export const PENDING_KEY = "basket.pending";

export function newId() {
  const bytes = new Uint8Array(8);
  crypto.getRandomValues(bytes);
  return [...bytes].map((b) => b.toString(16).padStart(2, "0")).join("");
}

export function cleanText(text) {
  const normalised = (typeof text === "string" ? text : "")
    .replace(/[\p{Cc}\u200b\u200e\u200f\u2028-\u202e\u2066-\u2069\ufeff]+/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
  if (!normalised) throw new Error("Type something.");
  if (normalised.length > 80) throw new Error("That's too long.");
  return normalised;
}

export function loadList(storage) {
  try {
    const v = JSON.parse(storage.getItem(LIST_KEY) || "");
    if (v && Array.isArray(v.items)) return v.items;
  } catch {}
  return [];
}

export function loadPending(storage) {
  try {
    const v = JSON.parse(storage.getItem(PENDING_KEY) || "");
    if (Array.isArray(v)) return v;
  } catch {}
  return [];
}

function saveList(storage, items) {
  storage.setItem(LIST_KEY, JSON.stringify({ items }));
}

function savePending(storage, ops) {
  storage.setItem(PENDING_KEY, JSON.stringify(ops));
}

export function applyOp(items, op) {
  const next = items.map((it) => ({ ...it }));
  if (op.op === "add") {
    if (next.some((it) => it.id === op.id)) return next;
    if (next.length >= 200) return next;
    next.push({ id: op.id, text: op.text, bought: false, added: op.added });
    return next;
  }
  if (op.op === "bought") {
    const it = next.find((i) => i.id === op.id);
    if (it) it.bought = op.bought;
    return next;
  }
  if (op.op === "delete") return next.filter((it) => it.id !== op.id);
  return next;
}

export function queue(storage, op) {
  const pending = loadPending(storage);
  if (pending.length >= 200) throw new Error("The list is full.");
  const items = loadList(storage);
  if (op.op === "add" && !items.some((it) => it.id === op.id) && items.length >= 200) {
    throw new Error("The list is full.");
  }
  const next = applyOp(items, op);
  saveList(storage, next);
  pending.push(op);
  savePending(storage, pending);
  return next;
}

let flushing = false;

export async function flush(storage, postSync) {
  if (flushing) return { status: "busy" };
  const sent = loadPending(storage);
  if (sent.length === 0) return { status: "empty" };
  flushing = true;
  try {
    const result = await postSync(sent);
    const rest = loadPending(storage).slice(sent.length);
    savePending(storage, rest);
    let items = result.items;
    for (const op of rest) items = applyOp(items, op);
    saveList(storage, items);
    return { status: "ok", items, dropped: result.dropped ?? 0 };
  } catch (err) {
    if (err && typeof err.http === "number") return { status: "error", error: err };
    return { status: "away", error: err };
  } finally {
    flushing = false;
  }
}