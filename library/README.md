# library

The shelf where you find, open and add the apps on your cluster. Each app is a cover: first the ones your cluster runs, with how they are and a button to open them, then the ones your apps repository has besides.

## What it shows

- **What runs here:** each app's state, copies grouped, its addresses, and what its app file asks for beside what your env gave it. When one is unwell it says why in a sentence, then in the cluster's own words, with the command to look further.
- **What you could add:** what each app is for and what it would be allowed to do. You answer each ask, and it writes the entry for `values/apps.yaml` from your answers: one of its maker's examples to start from, a copy's name, the card that's free, the app that can fill a need, a LAN number nobody holds. Then the steps that follow, from core's guide.
- **A newer release:** what to change in the entry before core takes it, and what the release would like besides.
- It writes nothing anywhere. You paste the entry yourself.

## Where it reads

| What | From |
| --- | --- |
| The cluster | `needs: [cluster]`, which core's feature `cluster-read` provides. nginx passes on `/cluster` and nothing else |
| The apps repository | Your browser asks GitHub: one API call for its files, then each app's `app.yaml`, `README.md`, `catalog.yaml` and icon at the release its `VERSION` names. With no `VERSION`, or one not tagged yet, one more call finds the newest tag |

It works for any public repository on GitHub that `values/apps.yaml` names. GitHub answers one address 60 API calls an hour without a login, so the browser keeps what it read for ten minutes, and shows it for whatever doesn't come after that. A page nobody touches asks once an hour. An app whose folder hasn't changed since isn't asked for again, so most readings are that one call. The app itself asks for no internet.

## How an app looks on the shelf

An app says so in its own folder, every file optional:

- `catalog.yaml`: `title`, `tagline` (what it's for, in a sentence for someone who has never heard of it), `category`, and `extras`, the needs it works without (`extras: [voice]`).
- `icon.svg`, square, on a white plate. An app whose page has one at `src/src/icon.svg` needs no second.
- `picture.webp`, wide, for the app's page.

Without them, the title comes from the folder's name, the tagline from the README's first sentence, the category from what the app asks for, and the cover is a print cut from its name, the same one each time. `src/cards.yaml` here holds words for apps in this repository that came before `catalog.yaml`.

The README's words count as the maker's:

- `provide model llm:api` says who fills a need: a copy of that very name, or any copy of the app by it. Where an app stands in front of another and passes things on, as Switchboard does for a model server, name your way into it as well, spelled like the grant (`provide model switchboard:chat`): the page then prefers that where it runs. Without such a line it fills in nothing and shows both.
- `lan-port mqtt 1883` puts that port on the network to begin with; without such a line it starts off it.
- A YAML block that starts with `apps:` and holds an entry for the app, by its folder or with `app: <folder>`, is an example to start from: its name, `resources`, a card's size and, for a chart, `values`. Leave a part for the reader as `<owner>`.

## Example env entry

Turn on `cluster-read` under `features` in `values/switches.yaml`, then:

```yaml
apps:
  library:
    version: v0.1.0
    grants:
      - provide cluster cluster-read:http
```

## Limits

- `cluster-read` hands an app the whole cluster's topology (names, addresses, events, policies), and this one passes it to any browser that can open the page: grant it where the people on your network may see that. There is no login. Up to core v0.14.0 that includes what a manifest sets, such as environment and chart values; later releases leave those out.
- It shows the cluster as `cluster-read` last read it: every minute, or every five up to core v0.14.0. **Look again** asks for a fresh one, and a page left open reads again by itself.
- The size an env caps an app at isn't shown yet.
- It knows a card from NVIDIA's driver only, as core's `gpu` feature does.

## Developing

`src/src/` is the page as it ships: plain modules, no build. Serve it with anything and open `/?source=sample` for a made-up cluster and repository; `&show=silent`, `limit`, `missing` or `dark` shows what happens when a side doesn't answer.

```bash
python3 -m http.server -d library/src/src 8000     # http://127.0.0.1:8000/?source=sample
bun test ./library/src/test/                       # what CI runs
node library/src/test/browser.mjs /tmp/shots       # the main flow in a headless browser; needs Playwright
ci/pack library                                    # then commit deploy/
```

`src/test/core.py` has a jarvis checkout judge the entries and updates the page writes, for made-up apps and for all of these; its first lines say how to run it. After a change to what an entry holds, run it too.

What ships but isn't ours is js-yaml and the typefaces Besley, Libre Franklin and Courier Prime, each beside its license: `src/tools/vendor.sh` fetches them. `src/tools/covers.mjs` found the number that starts the covers' dice. `src/cards.yaml` ships nowhere: the page reads it from this repository.
