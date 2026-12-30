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

## Shape

Copy **notes** for the app file (one web entry, one `backup: true` volume, no grants, no named port). Copy **arcade** for the pod (stock `oven/bun`, `ci/pack` bundle, Recreate, probes) and for live events. Copy **recall**'s password file for an atomic JSON write (`*.part`, fsync, rename).

This file lives at `basket/src/PLAN.md` while the app has a `src/` (`ci/pack --check` allows only listed names beside `src/`). The last slice takes it out.

| | |
| --- | --- |
| Folder / `metadata.name` | `basket` |
| App file | `apiVersion: hosting.jarvis.io/v1` (same as notes) |
| Version | `0.1.0` |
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
  VERSION                 # 0.1.0
  catalog.yaml            # last slice
  README.md               # last slice
  icon.svg                # last slice (library also accepts src/src/icon.svg)
  src/PLAN.md             # this file; last slice takes it out
  src/src/server.ts
  src/src/store.ts
  src/src/icon.svg
  src/src/web/index.html
  src/src/web/app.js
  src/src/web/page.css
  src/src/web/manifest.webmanifest   # slice 2
  src/src/web/sw.js                  # slice 2
  src/test/store.test.ts
  src/test/server.test.ts
  src/test/page.test.ts              # slice 1 page
  src/test/offline.test.ts           # slice 2
  deploy/basket.yaml
  deploy/bundle/          # ci/pack
  deploy/kustomization.yaml
```

After any change under `src/src/`, run `ci/pack basket` and commit what it writes. After a page change, `ci/look basket`. Before the PR leaves draft: `ci/check --since origin/main`.

### The list on disk

`DATA_DIR/list.json`. Missing file = empty list. `openStore` creates the directory. Write `list.json.part`, fsync, rename over `list.json` (recall `src/src/lock.ts`). One in-memory copy; each change writes through.

Unreadable JSON, or a file whose value is not `{ items: array }`: rename to `list.json.bad-<Date.now()>` and start empty. Malformed entries in a good file are dropped.

```ts
type Item = { id: string; text: string; bought: boolean; added: number }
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
| `POST` | `/api/sync` | slice 2 |
| `GET` | `/api/events` | SSE (slice 3) |

Unknown or odd id → 404 `{ "error": "Not on the list." }`. `bought` not a boolean → 400 `{ "error": "Say whether it's bought." }`. Cross-site write → 403 `{ "error": "Only Basket's own page can do that." }`. Missing JSON content type on POST → 415 `{ "error": "Send JSON." }`. Bad JSON → 400 `{ "error": "That isn't JSON." }`. JSON answers carry `cache-control: no-store` and `x-content-type-options: nosniff`.

`PORT` default 8080. `DATA_DIR` default `/data/basket`. Static files from `web/` the way arcade serves `web/`. `GET /` is `index.html`. `GET /icon.svg` is `src/src/icon.svg`.

### Away (slice 2)

The shop has no path to the house. After the page has been opened at home once:

- A service worker `web/sw.js` caches `/`, `/app.js`, `/page.css`, `/icon.svg`, `/manifest.webmanifest` under cache name `basket`. `/api/` is never served from cache. Other GETs: cache, then network (network updates the cache)
- The page registers `navigator.serviceWorker.register("/sw.js")`
- `localStorage` key `basket.list` holds `{ items }`. Key `basket.pending` holds `Op[]`

```ts
type Op =
  | { op: "add"; id: string; text: string; added: number }
  | { op: "bought"; id: string; bought: boolean }
  | { op: "delete"; id: string };
```

No `clear` op: **Clear bought** queues a `delete` for each locally bought id.

Every action applies locally first, appends to pending, then `flush`: `POST /api/sync` `{ ops }` → `{ items, dropped }`. Success replaces the local list and clears pending. A network error keeps pending and shows `#away`: `Away. Changes wait until you're home.` Hidden when a flush or `GET /api/list` succeeds. Retry flush on load, on `online`, and when the page becomes visible.

`POST /api/sync`: max 200 ops. Apply in order, one save at the end. `add` is `store.add(text, id, added)` (idempotent on id). Unknown ids on bought/delete are skipped. An add that would be the 201st distinct id is skipped and counted in `dropped`. Other `Rejected` (empty text, bad id) → 400 and no save. `dropped > 0` → still 200; the page shows `The list is full.`

Add-to-home-screen in this slice: `manifest.webmanifest` name and short_name `Basket`, `display: standalone`, `start_url: /`, `background_color: #f6f1e8`, `theme_color: #2f6b4f`, icons `/icon.svg` and a PNG touch icon. Apple meta tags as on arcade's `web/index.html`.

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
- `#away` (hidden until slice 2): `Away. Changes wait until you're home.`
- `#notice` `role="status"`: error sentences from the server; cleared on the next success
- `noscript`: `Basket needs JavaScript.`

Colours: paper `#f6f1e8`, ink `#1c1917`, leaf `#2f6b4f`, bought `#7a736c`. `theme-color` `#2f6b4f`. A ticked box is leaf (`accent-color: var(--leaf)` on `#list input[type="checkbox"]`), not the browser's blue. `#list li` and `#list label` use `align-items: flex-start`, so a wrapping line stays under the first line and the checkbox and `×` stay at the top of the row. The checkbox has `flex-shrink: 0`. `#item` has `min-width: 0` so **Add** stays on a 360-wide phone. `#list label` has `min-width: 0`, and `#list label span` has `min-width: 0; overflow-wrap: anywhere`, so a long word wraps instead of pushing `×` off the screen. `#list li > button` is `padding: 0; display: flex; align-items: flex-start; justify-content: center`, so the `×` sits even with the checkbox and the first line.

`ci/look basket` opens `/?source=sample` (desk 1280×900, phone 360×780). In `app.js`, that query draws three stand-in rows in the page (Milk; Eggs, bought; `The olive oil from the place by the station`) so a look sees a checkbox, a struck-through line, a wrapping line, a `×`, and Clear bought enabled. Sample does not write `list.json`. Clicks still go to the real server.

Markup ids: `add` (form), `item` (input, `maxlength="80"`, `autocomplete="off"`, `aria-label="Item"`), `list` (ul), `empty`, `clear`, `notice`, `away`. A row is `<li data-id>` with a `<label>` wrapping the checkbox and a `<span>` of the text (set `textContent`, never `innerHTML` of user text), plus the remove button. Bought rows have class `bought`. After a successful add: clear the input and focus it. The submit handler keeps `adding` so two taps on Add while the first is in flight add the item once; adding the same words again on purpose still makes two rows.

Root README (last slice) gains a row: `| [basket](basket/) | The house shopping list, on every phone | Nothing |`

## Slices

Each slice is something a person can use. Cards for a slice are written only when that slice starts.

1. **The list, at home.** Open the page, add a line, tick it, remove it, clear the bought ones. The file on the volume still has them after a restart. Another phone sees a change only if it reloads. App file, deploy, store, server, page.
2. **In the shop.** Service worker so the page and last list load with no house connection. Tick, add, remove, clear while away; catch up at home. Add to home screen.
3. **Live at home.** SSE so every open page on the house network updates without a refresh.
4. **A house app.** App README, catalog, root README row, take this plan out.

## Copy from

- `notes/app.yaml` — web + backed-up volume, no grants, no named port
- `arcade/deploy/arcade.yaml` — bun unpack, Recreate, probes, `DATA_DIR`, cache env
- `arcade/src/src/server.ts` — origin check, static files, `/healthz`
- `arcade/src/test/server.test.ts` — spawn `bun --smol`, fetch
- `arcade/src/src/web/index.html` and `manifest.webmanifest` — phone / home screen
- `arcade/src/src/server/inspect.ts` `words` — strip control and bidi marks
- `recall/src/src/lock.ts` — `*.part`, fsync, rename
