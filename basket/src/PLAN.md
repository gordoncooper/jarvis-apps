# Basket

A shared shopping list for everyone in the house. They open it on a phone or the kitchen tablet, and add it to the home screen.

House apps stay on the house network. Basket has no login, so it is never opened beyond that. In the shop the phone has no connection to it. The page and the last list have to be on the phone already, and catch up when the phone is home.

Anyone who can reach the house apps can open it. There is no account and no extra grant. One list, one web address, one backed-up volume.

## What they can do

- Type an item at the fridge
- Take the phone to the shop, still see the list, tick things off and add to it, with no house connection
- Come home and have those changes meet everyone else's
- At home, see every open page update without a refresh
- Remove a mistyped line, or clear the bought ones when the trip is done
- Close the page and find the list still there

## What it won't

- Be reachable from outside the house (no login, no tunnel, no public internet)
- Plan meals, scan barcodes, know aisles, or split into more than one list
- Keep a private list per person
- Need an app-store install, a login, internet egress, or the LAN
- Work on a phone that has never opened Basket at home (the page and list have to be fetched once on the house network)
- Keep the page for later on a phone that does not trust the address's certificate (say that in the app README, last slice)

## Shape

Copy **notes** for the app file (one web entry, one `backup: true` volume, no grants, no named port). Copy **arcade** for the pod (stock `oven/bun`, `ci/pack` bundle, Recreate, probes) and for live events. Copy **recall**'s password file for an atomic JSON write (`*.part`, fsync, rename).

This file lives at `basket/src/PLAN.md` while the app has a `src/` (`ci/pack --check` allows only listed names beside `src/`). The last slice takes it out.

| | |
| --- | --- |
| Folder / `metadata.name` | `basket` |
| App file | `apiVersion: hosting.jarvis.io/v1` (same as notes) |
| Version | `0.2.0` (slice 1 shipped `0.1.0`) |
| Address | `https://basket.apps.<dns suffix>` |
| Catalog | title `Basket`; tagline `The house shopping list, on every phone.`; category `Every day` |
| Grants | none |
| Volume | PVC `data`, 1Gi, `ReadWriteOnce`, `backup: true`; env `DATA_DIR=/data/basket` |
| Image | `docker.io/oven/bun:1.5.0-slim@sha256:87bb0c95059d336a4f0eeb75385e4035a6027e7323ac0d91587c2fa83e44123d` (same pin as arcade) |
| Command | `bun --smol /app/server.ts` |
| User | 1000 / 1000, `fsGroup` 1000 |
| Resources | unpack: 25m CPU / 32Mi; server: 50m CPU / 128Mi. Memory request = limit. No CPU limit |
| Listen | container 8080, Service `basket` port 80 |
| Probes | `GET /healthz` → `ok\n` |
| Cache | `BUN_RUNTIME_TRANSPILER_CACHE_PATH=0` |

Files:

```
basket/
  app.yaml
  VERSION                 # 0.2.0
  catalog.yaml            # last slice
  README.md               # last slice
  icon.svg                # last slice (library also accepts src/src/icon.svg)
  src/PLAN.md             # this file; last slice takes it out
  src/src/server.ts
  src/src/store.ts
  src/src/icon.svg
  src/src/web/index.html
  src/src/web/app.js
  src/src/web/away.js               # slice 2: waiting changes on the phone
  src/src/web/page.css
  src/src/web/manifest.webmanifest  # slice 2
  src/src/web/sw.js                 # slice 2
  src/src/web/icon.png              # slice 2, 180×180 touch icon
  src/test/store.test.ts
  src/test/server.test.ts
  src/test/page.test.ts             # slice 1 page
  src/test/offline.test.ts          # slice 2: runs away.js
  deploy/basket.yaml
  deploy/bundle/          # ci/pack
  deploy/kustomization.yaml
```

After any change under `src/src/`, run `ci/pack basket` and commit what it writes. After a page change, `ci/look basket`. Before the PR leaves draft: `ci/check --since origin/main`.

### The list on disk

`DATA_DIR/list.json` is `{ items, gone }`. Missing file = empty list. Missing `gone` is `[]`. `openStore` creates the directory. Write `list.json.part`, fsync, rename over `list.json` (recall `src/src/lock.ts`). One in-memory copy; each change writes through. `GET /api/list` still returns `{ items }` only; `gone` stays on disk.

Unreadable JSON, or a file whose value is not `{ items: array }`: rename to `list.json.bad-<Date.now()>` and start empty. Malformed entries in a good file are dropped. Malformed `gone` entries (not a 16-hex id) are dropped; a non-array `gone` is `[]`.

```ts
type Item = { id: string; text: string; bought: boolean; added: number }

type Op =
  | { op: "add"; id: string; text: string; added: number }
  | { op: "bought"; id: string; bought: boolean }
  | { op: "delete"; id: string };
```

```ts
export class Rejected extends Error {
  readonly status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

export function openStore(dir: string): {
  list(): Item[];
  add(text: string, id?: string, added?: number): Item;
  setBought(id: string, bought: boolean): Item | null;
  remove(id: string): boolean;
  clearBought(): Item[];
  sync(ops: Op[]): { items: Item[]; dropped: number };
};
```

- `id`: 16 lowercase hex characters (8 random bytes via `crypto.getRandomValues`). `add` may take one; if it already exists, return that item unchanged (idempotent, for slice 2). A given id that is not `/^[0-9a-f]{16}$/` → `Rejected(400, "Not an id.")`
- `text`: strip control and bidi marks the way arcade's `words` does (`[\p{Cc}\u200b\u200e\u200f\u2028-\u202e\u2066-\u2069\ufeff]` → space), collapse internal whitespace to one space, trim. Empty → `Rejected(400, "Type something.")`. Longer than 80 → `Rejected(400, "That's too long.")`. Non-string text is treated as empty
- `bought`: boolean
- `added`: Unix time in milliseconds. `add` uses `Date.now()` unless a finite number is given
- Order: oldest first (new items at the bottom). Bought stay in place, struck through
- At most 200 items; a 201st new id is `Rejected(400, "The list is full.")`
- Duplicates allowed (type `2 milk` if you want a count)
- No quantity field, no categories, no editor
- `setBought` / `remove` on an unknown id: `null` / `false`, no throw
- `clearBought`: drops every item whose `bought` is true; returns what's left
- `gone`: ids that have been removed (`remove` and `clearBought` append them). An `add` of an id in `gone` does not put it back (the phone retried an add that the house already took, then someone removed). `sync` skips that add; it is not `dropped`
- `sync(ops)`: apply in order in memory, **one save at the end**. If any op is `Rejected` (empty text, bad id, `bought` not a boolean, unknown `op`), throw and **do not save**. Unknown ids on bought/delete are skipped. An add of an id already on the list is skipped (idempotent). An add that would be the 201st distinct id is skipped and counted in `dropped`. Returns `{ items, dropped }`

### HTTP

JSON in and out. POST (and slice 2's sync) need `Content-Type: application/json`. DELETE has no body. Only this page, on this address, may change anything (arcade's origin / `sec-fetch-site` check). Errors: `{ "error": "…" }` with the `Rejected` message, or the sentences below.

| | | |
| --- | --- | --- |
| `GET` | `/healthz` | `ok\n` |
| `GET` | `/api/list` | `{ items }` |
| `POST` | `/api/items` | body `{ text }` → **201** the new `Item` (server makes the id) |
| `POST` | `/api/items/:id/bought` | body `{ bought }` (boolean) → the `Item` |
| `DELETE` | `/api/items/:id` | `{ ok: true }` |
| `POST` | `/api/clear` | drops every bought item; `{ items }` of what's left |
| `POST` | `/api/sync` | body `{ ops }` → `{ items, dropped }` (slice 2) |
| `GET` | `/api/events` | SSE (slice 3) |

Unknown or odd id → 404 `{ "error": "Not on the list." }`. `bought` not a boolean → 400 `{ "error": "Say whether it's bought." }`. Cross-site write → 403 `{ "error": "Only Basket's own page can do that." }`. Missing JSON content type on POST → 415 `{ "error": "Send JSON." }`. Bad JSON → 400 `{ "error": "That isn't JSON." }`. `ops` missing or not an array → 400 `{ "error": "Send a list of changes." }`. More than 200 ops → 400 `{ "error": "The list is full." }`. Unknown `op` → 400 `{ "error": "That isn't a change." }`. JSON answers carry `cache-control: no-store` and `x-content-type-options: nosniff`.

`PORT` default 8080. `DATA_DIR` default `/data/basket`. Static files from `web/` the way arcade serves `web/`. `GET /` is `index.html`. `GET /icon.svg` is `src/src/icon.svg`.

### Away (slice 2)

The shop has no path to the house. After the page has been opened at home once:

- A service worker `web/sw.js` caches `/`, `/app.js`, `/away.js`, `/page.css`, `/icon.svg`, `/icon.png`, `/manifest.webmanifest` under cache name `basket`. `/api/` is never served from cache. Other GETs: cache, then network (network updates the cache)
- The page registers `navigator.serviceWorker.register("/sw.js")` except on `/?source=sample`
- `localStorage` key `basket.list` holds `{ items }`. Key `basket.pending` holds `Op[]`

Waiting changes live in `web/away.js`, a module with no DOM. `offline.test.ts` imports it and **runs** it (a fake `storage` and a fake `postSync`). Tests must not look for words in the source. The page is the only caller.

```ts
export const LIST_KEY = "basket.list";
export const PENDING_KEY = "basket.pending";

export function newId(): string;            // 16 lowercase hex
export function cleanText(text: unknown): string; // throws Error("Type something.") / Error("That's too long.")
export function loadList(storage): Item[];
export function loadPending(storage): Op[];
export function applyOp(items: Item[], op: Op): Item[];
export function queue(storage, op: Op): Item[];
export async function flush(storage, postSync: (ops: Op[]) => Promise<{ items: Item[]; dropped: number }>): Promise<{
  status: "ok" | "away" | "empty" | "busy" | "error";
  items?: Item[];
  dropped?: number;
  error?: Error;
}>;
```

No `clear` op: **Clear bought** queues a `delete` for each locally bought id.

Every action applies locally first (`queue`), so a ticked box stays ticked with no house connection, then `flush`. `flush` snapshots `pending`, calls `postSync(sent)`, and on success:

1. Drops only those sent ops. Ops appended while the request was on its way stay.
2. Sets the local list to the server's `items`, then `applyOp` of each remaining pending op on top, so the person still sees the change they made during the wait.
3. Does not clear pending that arrived during the wait.

A thrown error from `postSync` with an `http` property (the house answered 4xx/5xx) is `{ status: "error" }` and keeps pending. Any other throw (no house connection) is `{ status: "away" }` and keeps pending. `{ status: "busy" }` (a flush is already on its way) draws the local list and does **not** change `#away` — at home it stays hidden; in the shop it stays shown. `#notice` is not set to `Failed to fetch`. `#away` is shown instead: `Away. Changes wait until you're home.` `#away` is `position: sticky; top: 0; z-index: 1` so it stays on a long list. Hidden when a flush or `GET /api/list` succeeds. Catch-up retries on load, on `online`, and when the page becomes visible — not a timer or a poll. Sitting on an open tab after the house comes back does not catch up by itself. After an `ok` flush, if pending is still not empty, flush again.

`queue` refuses a 201st pending op, or a local add that would be a 201st item, with `Error("The list is full.")` and does not change storage.

`POST /api/sync` calls `store.sync(ops)`. `dropped > 0` → still 200; the page shows `The list is full.`

Add-to-home-screen in this slice: `manifest.webmanifest` name and short_name `Basket`, `display: standalone`, `start_url: /`, `background_color: #f6f1e8`, `theme_color: #2f6b4f`, icons `/icon.svg` (`sizes: any`) and `/icon.png` (`sizes: 180x180`). Apple meta tags as on arcade's `web/index.html`.

### Live (slice 3)

Arcade's ears: `GET /api/events` is `text/event-stream` (`cache-control: no-store`, `x-accel-buffering: no`). On connect and after every change, `event: list` with `{ items }`. Comment ping `: still here\n\n` every `PING_MS` (default 15000; tests set 300). A phone that falls behind is dropped; it opens the stream again. `idleTimeout` 60, `srv.timeout(req, 0)` on the stream.

The page uses `EventSource('/api/events')` and redraws from each `list` event. On error it waits 3s and opens again. Away, the stream fails; the pending queue is what matters.

### Page

Phone first, large tap targets (min-height 44px), system fonts (`ui-sans-serif, system-ui, sans-serif`). Kitchen-tablet readable.

Words on the page:

- Title / `h1`: `Basket`
- Input placeholder: `Milk, eggs, …` (unicode ellipsis)
- Submit: `Add`
- Empty: `Nothing on the list.`
- `Clear bought` (disabled while none are bought)
- Each row: a checkbox, the text, a `×` whose `aria-label` is `Remove <text>`
- Bought: struck through, muted
- `#away`: `Away. Changes wait until you're home.` Hidden until a catch-up fails. A busy catch-up (`flush` already on its way) does not show it and does not hide it. Sticky at the top of the viewport so a long list does not hide it
- `#notice` `role="status"`: `Type something.`, `That's too long.`, `The list is full.`, and other `Rejected` sentences; **not** `Failed to fetch`. Cleared on the next success
- `noscript`: `Basket needs JavaScript.`

Colours: paper `#f6f1e8`, ink `#1c1917`, leaf `#2f6b4f`, bought `#7a736c`. `theme-color` `#2f6b4f`. A ticked box is leaf (`accent-color: var(--leaf)` on `#list input[type="checkbox"]`), not the browser's blue. `#list li` and `#list label` use `align-items: flex-start`, so a wrapping line stays under the first line and the checkbox and `×` stay at the top of the row. The checkbox has `flex-shrink: 0`. `#item` has `min-width: 0` so **Add** stays on a 360-wide phone. `#list label` has `min-width: 0`, and `#list label span` has `min-width: 0; overflow-wrap: anywhere`, so a long word wraps instead of pushing `×` off the screen. `#list li > button` is `padding: 0; display: flex; align-items: flex-start; justify-content: center`, so the `×` sits even with the checkbox and the first line. `#away` is `position: sticky; top: 0; z-index: 1` (and `display: none` while `[hidden]`).

`ci/look basket` opens `/?source=sample` (desk 1280×900, phone 360×780). In `app.js`, that query draws three stand-in rows in the page (Milk; Eggs, bought; `The olive oil from the place by the station`) so a look sees a checkbox, a struck-through line, a wrapping line, a `×`, and Clear bought enabled. Sample does not write `list.json` and does not write `localStorage`. Clicks still go to the real server. Sample does not register the service worker.

Markup ids: `add` (form), `item` (input, `maxlength="80"`, `autocomplete="off"`, `aria-label="Item"`), `list` (ul), `empty`, `clear`, `notice`, `away`. A row is `<li data-id>` with a `<label>` wrapping the checkbox and a `<span>` of the text (set `textContent`, never `innerHTML` of user text), plus the remove button. Bought rows have class `bought`. After a successful add: clear the input and focus it. The submit handler keeps `adding` so two taps on Add while the first is in flight add the item once; adding the same words again on purpose still makes two rows.

On load (not sample): draw `loadList(localStorage)` at once if it has rows, then catch up (`flush` if pending, else `GET /api/list`). `online` and becoming visible retry that catch-up; there is no timer. Every add, tick, remove, and clear goes through `queue` then catch up — one path at home and in the shop.

Root README (last slice) gains a row: `| [basket](basket/) | The house shopping list, on every phone | Nothing |`

## Slices

Each slice is something a person can use. Cards for a slice are written only when that slice starts.

1. **The list, at home.** Open the page, add a line, tick it, remove it, clear the bought ones. The file on the volume still has them after a restart. Another phone sees a change only if it reloads. App file, deploy, store, server, page. Shipped as `0.1.0`.
2. **In the shop.** Service worker so the page and last list load with no house connection. Tick, add, remove, clear while away; catch up at home without losing a change that was still on its way, and without bringing back an item the house already removed. Add to home screen. `0.2.0`.
3. **Live at home.** SSE so every open page on the house network updates without a refresh.
4. **A house app.** App README (including: a phone keeps the page for later only if it trusts the address's certificate), catalog, root README row, take this plan out.

## Copy from

- `notes/app.yaml` — web + backed-up volume, no grants, no named port
- `arcade/deploy/arcade.yaml` — bun unpack, Recreate, probes, `DATA_DIR`, cache env
- `arcade/src/src/server.ts` — origin check, static files, `/healthz`
- `arcade/src/test/server.test.ts` — spawn `bun --smol`, fetch
- `arcade/src/src/web/index.html` and `manifest.webmanifest` — phone / home screen
- `arcade/src/src/server/inspect.ts` `words` — strip control and bidi marks
- `recall/src/src/lock.ts` — `*.part`, fsync, rename
