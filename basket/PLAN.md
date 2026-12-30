# Basket

A shared shopping list for everyone in the house. They open it on a phone or the kitchen tablet, add it to the home screen, and use the same public HTTPS address as the other house apps — in the shop on the phone's own internet, not only on home Wi-Fi.

Anyone who can reach the house apps can open it. There is no login, no account, and no extra grant. One list, one web address, one backed-up volume.

## What they can do

- Type an item at the fridge and see it on someone else's phone
- Tick it off; every open page updates without a refresh
- Remove a mistyped line, or clear the bought ones when the trip is done
- Close the page and find the list still there

## What it won't

- Plan meals, scan barcodes, know aisles, or split into more than one list
- Keep a private list per person
- Need an app-store install, a login, internet egress, or the LAN
- Work with no signal (live updates need the phone's internet)
- Invent a tunnel; the env already exposing apps off-LAN is assumed

## Shape

Copy **notes** for the app file (one web entry, one `backup: true` volume, no grants, no named port). Copy **arcade** for the pod (stock `oven/bun`, `ci/pack` bundle, Recreate, probes) and for live events. Copy **recall**'s password file for an atomic JSON write (`*.part`, fsync, rename).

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
| Resources | unpack: 25m CPU / 32Mi; server: 50m CPU / 128Mi. Memory request = limit. No CPU limit (arcade, notes: a limit only where the job stalls without a burst) |
| Listen | container 8080, Service `basket` port 80 |
| Probes | `GET /healthz` → `ok\n` |
| Cache | `BUN_RUNTIME_TRANSPILER_CACHE_PATH=0` |

Files:

```
basket/
  PLAN.md          # this file; last slice takes it out
  app.yaml
  VERSION          # 0.1.0
  catalog.yaml
  README.md        # slice 3
  src/src/server.ts
  src/src/store.ts
  src/src/icon.svg
  src/src/web/index.html
  src/src/web/app.js
  src/src/web/page.css
  src/src/web/manifest.webmanifest   # slice 2
  src/test/store.test.ts
  src/test/server.test.ts
  deploy/basket.yaml
  deploy/bundle/   # ci/pack
  deploy/kustomization.yaml
```

After any change under `src/src/`, run `ci/pack basket` and commit what it writes. After a page change, `ci/look basket`. Before the PR leaves draft: `ci/check --since origin/main`.

### The list on disk

`DATA_DIR/list.json`. Missing file = empty list. Write `list.json.part`, fsync, rename over `list.json`.

```json
{ "items": [Item, ...] }
```

```ts
type Item = { id: string; text: string; bought: boolean; added: number }
```

- `id`: 16 lowercase hex characters (8 random bytes)
- `text`: trimmed, internal whitespace collapsed to one space, 1–80 characters; reject empty
- `bought`: boolean
- `added`: Unix time in milliseconds
- Order: oldest first (new items at the bottom). Bought stay in place, struck through
- At most 200 items; a 201st is refused
- Duplicates allowed (type `2 milk` if you want a count)
- No quantity field, no categories, no editor

### HTTP

JSON in and out. Writes need `Content-Type: application/json`. Only this page, on this address, may change anything (arcade's origin / `sec-fetch-site` check). Errors: `{ "error": "…" }` with a short English sentence.

| | | |
| --- | --- | --- |
| `GET` | `/healthz` | `ok\n` |
| `GET` | `/api/list` | `{ items }` |
| `POST` | `/api/items` | body `{ text }` → **201** the new `Item` |
| `POST` | `/api/items/:id/bought` | body `{ bought }` → the `Item` |
| `DELETE` | `/api/items/:id` | `{ ok: true }` |
| `POST` | `/api/clear` | drops every bought item; `{ items }` of what's left |
| `GET` | `/api/events` | SSE (slice 2) |

Unknown id → 404 `{ "error": "Not on the list." }`. Empty or too-long text → 400. Full list → 400 `{ "error": "The list is full." }`. Cross-site write → 403 `{ "error": "Only Basket's own page can do that." }`.

Static files from `web/` (and `icon.svg`) the way arcade serves `web/`. `GET /` is `index.html`.

### Live (slice 2)

Arcade's ears: `GET /api/events` is `text/event-stream` (`cache-control: no-store`, `x-accel-buffering: no`). On connect and after every change, `event: list` with `{ items }`. Comment ping `: still here\n\n` every `PING_MS` (default 15000; tests set 300). A phone that falls behind is dropped; it opens the stream again. `idleTimeout` 60, `srv.timeout(req, 0)` on the stream.

The page uses `EventSource('/api/events')` and redraws from each `list` event. On error it waits 3s and opens again.

### Page

Phone first, large tap targets, system fonts. Kitchen-tablet readable.

Words on the page:

- Title / `h1`: `Basket`
- Input placeholder: `Milk, eggs, …`
- Submit: `Add`
- Empty: `Nothing on the list.`
- `Clear bought` (disabled while none are bought)
- Each row: a checkbox, the text, a `×` whose `aria-label` is `Remove <text>`
- Bought: struck through, muted

Colours: paper `#f6f1e8`, ink `#1c1917`, leaf `#2f6b4f`, bought `#7a736c`. `theme-color` `#2f6b4f`.

Markup ids: `add` (form), `item` (input), `list` (ul), `empty`, `clear`. A row is `<li data-id>` with a checkbox and the remove button.

PWA (slice 2): `manifest.webmanifest` name and short_name `Basket`, `display: standalone`, `start_url: /`, `background_color: #f6f1e8`, `theme_color: #2f6b4f`, icons `/icon.svg` and a PNG touch icon. Apple meta tags as on arcade's `web/index.html`.

Root README (slice 3) gains a row: `| [basket](basket/) | The house shopping list, on every phone | Nothing |`

## Slices

Each slice is something a person can use. Cards for a slice are written only when that slice starts.

1. **The list.** Open the page, add a line, tick it, remove it, clear the bought ones. The file on the volume still has them after a restart. Another phone sees a change only if it reloads. App file, deploy, store, server, page.
2. **Live, on the home screen.** SSE so every open page updates. Add to home screen (manifest, apple tags, icons).
3. **A house app.** App README, catalog icon if it still needs one, the root README row, take this plan out.

## Copy from

- `notes/app.yaml` — web + backed-up volume, no grants
- `arcade/deploy/arcade.yaml` — bun unpack, Recreate, probes, `DATA_DIR`, cache env
- `arcade/src/src/server.ts` — origin check, SSE ears, static files, `/healthz`
- `arcade/src/test/server.test.ts` — spawn `bun --smol`, fetch
- `arcade/src/src/web/index.html` and `manifest.webmanifest` — phone / home screen
- `recall/src/src/lock.ts` — `*.part`, fsync, rename
