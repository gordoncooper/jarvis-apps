# town

Little Neap: a small harbour town in 3D, drawn as a living print, whose sixteen people get on with their lives whether or not you're watching. They work, eat, gossip, fall out and make it up, and each morning **The Morning Tide** says what came of yesterday. What it prints happened.

![Little Neap by day](picture.webp)

## What you can do

- **Look** down on it, or come as close as two people talking. Tap a roof to lift it.
- **Follow someone:** what they're doing, what's on their mind, what they've heard and from whom, their diary, whom they can't stand.
- **Talk to them.** You're a visitor. They stop, answer from what they know, and may take what you say to heart.
- **Drop something in:** a whale, a purse of coins, an unsigned note. It really happens, and they make of it what they will.
- **Read the paper,** and every past issue. **How we know** under a story shows the facts it stands on, and how word of them reached the editor.
- **Come back after days away** and be told what you missed.

With `/?source=sample` the whole town runs in the page itself, with no server and no model.

## Example env entry

```yaml
apps:
  town:
    version: v0.1.3
    grants:
      - provide model llama-cpp:api
```

Where Switchboard runs, grant these two instead:

```yaml
      - provide model switchboard:background
      - provide talk switchboard:chat
```

`model` is for the town's own thoughts, which can wait. `talk` is for what a visitor says to someone, which shouldn't. Without `talk`, that goes to `model` too.

It works without any grant: everyone then speaks in lines written for them, and the editor writes the paper from templates. It asks for no internet and needs no login, so anyone on the LAN can look, talk and drop things in.

## The town is code; the model only thinks

Clock, weather, hunger, work, money, walking and gossip are a simulation. The model is asked at moments that matter: what two people say, what someone does about a hurt, a diary, the paper. It's given facts and a short list of things that can come of it, as a JSON schema, and its answer is checked against what the town knows. An answer that's late or broken is dropped, and the town uses its own. What people say to each other is theirs: only what the simulation carried out is recorded, and only that is printed.

A story the model writes rests on facts it names. It's dropped if it has a person, place, weekday or number those facts don't, a quotation, or a grave word (died, stolen, burned, married) they don't use. The editor's last line may name none of these. That catches invention, not meaning: a story could still put its facts together wrongly, which is what **How we know** is for.

| | |
| --- | --- |
| Requests | One at a time, about 36 a town day |
| Prompts | About 1,300 tokens at most, and answers up to 900 |
| Pace, watched | A town day takes about two hours; About has a slower and a faster one |
| Pace, unwatched | About eight hours, so three papers a day and little use of the model |
| When the model is slow | The clock slows to match. After 75 seconds the town decides for itself |
| When it's down | The town goes on alone, and tries again after 30 seconds, then less often, up to ten minutes |
| Talking to someone | They answer within 25 seconds, from the model or in a line written for them |

To see how a model does, look at `/api/about`, or at the line in the log each noon in the town: for talks, choices, diaries and stories, how many of its answers were kept, how many were dropped, and why the last one was. More than about one in five dropped of any kind means the model isn't up to it, or a check is too strict.

## What it keeps

One SQLite file on the volume `data`, with a safe copy beside it each hour in `copies/`, keeping three. If the file is missing, empty or damaged at a start, the town goes on from the newest whole copy, and says so in its log. A new town starts only where there's neither: to begin again, empty the volume, copies too. Records that a later version wrote stop it at the start, with nothing touched. Papers, a line of history a day and the facts that mattered are kept for good; talk goes after 10 days, trifles after 40, diaries after 60. A simulated year of 360 days comes to about 5 MB.

## Developing

`src/src/` ships as it is. The pod's init container unpacks it and has the same Bun bundle the page, so no built file is committed. three.js is npm's own file, unchanged, in `src/src/web/vendor/`.

- `src/src/town/`: the simulation, with no server or browser in it. `town.ts` is a minute; `days.ts` what each person does next; `talks.ts` who stops for whom and what comes of it; `turns.ts` weather, mishaps, secrets, festivals; `think.ts` what the model is asked and how it's checked; `claims.ts` what a sentence claims; `press.ts` the paper and diaries; `cast.ts`, `voices/`, `incidents.ts`, `reveals.ts` and `pressroom.ts` the writing.
- `src/src/server/` and `server.ts`: records, the model, and the page's live line.
- `src/src/web/`: the page. `scene/contract.ts` is what the 3D town must do; `scene/print/` does it.
- `src/tools/`: `writing.md` and `drawing.md`, on how the town is written and drawn, to read before adding to either; `vendor.ts`, which copies three.js and the fonts from npm.

```bash
cd town/src && npm ci && npm run types
bun test ./test/                        # the simulation, the checks, the server
bun --smol test/proof.ts                # thirty town days: time, size, and the same twice
node test/browser.mjs /tmp/shots        # the main flow in a headless browser; needs Playwright. --picture remakes picture.webp
node test/spots.mjs /tmp/spots          # someone at every outdoor spot, to see that nothing hides them
bun test/model-server.ts 9090 &         # a stand-in for the model
bun src/build.ts dist && MODEL_URL=http://127.0.0.1:9090 WWW=dist bun src/server.ts
bun test/llama.ts <address>             # every kind of question, put to a real llama-server; it says how to build one
```

Then `ci/pack town` from the repository's root, and commit what it writes.

Three.js is MIT; Bevan, League Gothic and Vollkorn are under the SIL Open Font License. Their texts are beside them, and served at `/LICENSES.txt`.
