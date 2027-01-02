# switchboard

One queue in front of your cluster's language model, so a person chatting never waits behind a background job. `llama-server` has slots but no priority: whoever asks first is answered first. Switchboard stands between it and your apps, answers chats first, and has a background job step aside when a chat finds every slot taken.

Its page also changes the model that every app uses, and holds background work for an evening. With a second model server behind it, chats go on while the first one is away.

![The board: two servers, a chat's cord and two background jobs', and two jobs in line](picture.webp)

## Put it in, and take it out

An app's lane is the port the env provides it. No app changes, and none has to say who it is:

```yaml
apps:
  llama-cpp:
    version: v0.1.3
    # as before
  switchboard:
    version: v0.2.1
    grants:
      - provide model llama-cpp:api
  my-chat:
    grants:
      - provide model switchboard:chat          # goes first
  my-jobs:
    grants:
      - provide model switchboard:background    # gives way to chats
```

Two settings on `llama-cpp`, in its entry's `values`, decide how little a chat notices a background job:

- **`LLAMA_ARG_BATCH: "512"`.** A job that gives way while its prompt is read lets go at the end of a batch, and `llama-server`'s own is 2,048 tokens. On a server reading 500 tokens a second, that kept a chat waiting 2.3 seconds on average and 4.7 at worst; with 512, 0.8 and 1.4. The prompt was read as fast.
- **`LLAMA_ARG_CACHE_RAM`,** high enough. When a job takes a chat's slot, the chat's prompt waits in this memory. If it doesn't fit, the whole conversation is read again; `llama-server` then logs `exceeds cache size limit` or `making room for prompt cache entry`.

Move every app that uses the model. One left on `llama-cpp:api` skips the queue: it takes slots Switchboard thinks are free, chats wait behind it, and the page doesn't show it.

To take it out again, an app's one line goes back to `provide model llama-cpp:api`.

`https://switchboard.apps.<dns suffix>` shows who is on the line, who waits and why. A line is one of a model server's slots. With `provide cluster cluster-read:http` among its grants, and core's `cluster-read` on, it calls each caller by its app's name.

## Change the model

Where `llama-cpp` lists several models, **Change model** picks the one that every app uses. The answers on the line end first, background jobs give way, and then the server loads the new one. That takes a minute or so, and chats and jobs wait for it. Afterwards each conversation is read again from its start, once.

No app has to know. Whatever name a call carries, it goes out under the picked model's, and a lane's `/v1/models` lists that one alone. A thinking level that the model refuses is left out of the call.

If the new one can't be loaded, the old one comes back, and the page says so. A pick lasts until Switchboard restarts. Then it's the first model in the env's list again.

## Add a second model server

```yaml
  llama-cpp-second:       # a copy of llama-cpp, on another machine's card
    app: llama-cpp
    # as llama-cpp, with its own models
  switchboard:
    grants:
      - provide model llama-cpp:api
      - provide second llama-cpp-second:api
  my-sorter:
    grants:
      - provide model switchboard:second        # runs there, and gives way to chats
```

Chats go to it while the main one is off, starting or loading a model. Background jobs wait for the main one. The second has a queue of its own, by the same rules: chats first, then the lane `second`. While it's away, that lane waits. With no second server, `switchboard:second` is the background lane under another name.

## Hold background work

The switch at the top of the page keeps everything but chats off the lines until six in the morning, or until you press it again. A job that's running gives way at once.

## The rules

1. As many calls run at once as the model server has slots (`total_slots` from its `/props`, else one).
2. A free slot goes to the first call in the chat lane, and to the background lane when no chat waits.
3. When a chat finds every slot taken, the newest background job gives way: it is stopped, goes back to the front of its lane, and later runs again from its start.
4. A slot that a chat leaves is kept for the next chat for five seconds, so a chat that calls tools doesn't stop a background job at every step.
5. A caller that hangs up stops its call.

Each server has slots of its own. Only what takes a slot waits. `/v1/models`, `/props`, `/health` and the rest go straight through, but for what loads, fetches or deletes a model (`/models/…`): only the page changes the model.

## What a caller notices

- **On `chat`, nothing.** The answer passes through as it comes: tool calls, reasoning, images, errors.
- **On `background`, the answer comes all at once,** when it's whole. Until then a streaming caller gets a comment line every 15 seconds, as `llama-server` sends while it reads a long prompt. A caller that gives up when no token has come for some time needs that time set above its longest wait. Ask with `stream: true`: a job whose tokens are streaming gives way at once, and one that doesn't stream takes up to a second.
- **The model refusing** reaches the caller as the model's own answer. If a caller has had its first comment by then, it comes as an `error` event.
- **A change of model** is a longer wait, on either lane.
- **A server going away before a word of its answer** isn't noticed where there are two: the other one answers the chat, and a background job runs again once its server is back. One server that lists several models loads a crashed one again, and the call then runs again. A call that loses its model twice gets a 502, since it may be what brings it down.
- **Halfway through a chat's answer,** the answer ends there. It's never sent twice.
- **The model off, or still loading, with no second server,** gets the caller a 503 at once. `llama-cpp` with one model takes no calls until it's loaded, so from here the two look the same.
- **The only server taking a call and dropping it,** as when its one model crashes, gets the caller a 502. Asking again may crash it again.
- **A server's machine going dark** leaves no closed connection to notice, so Switchboard looks for it every five seconds. A look without an answer sends new chats to the second server. After three in a row, about 20 seconds, it gives up on the calls it was running there.
- **Switchboard restarting** answers the chats it has first, for up to 30 seconds. Background callers lose their connection and have to ask again, and the page's counts, the pick and the hold start over.

## Limits

- A background job needs a gap as long as itself. On a day of constant chats a long one starts over many times; the page counts them, and the time the model had put into them as "Time lost".
- `llama-server` looks for a closed connection once a second and between batches, so a chat that makes a job give way can wait about that long. A job already streaming its tokens stops at once.
- Calls wait with all they sent. Past 128 MB in all, a new background call gets a 503 and `Retry-After`, and the page counts it. A chat is never turned away.
- While jobs are held, or their server is away, their callers wait all that time. One with a time limit gives up.
- A call counts as one slot, even one that asks for several answers (`n`, or a list of prompts) and takes a slot for each. `llama-server` finishes embeddings and reranking even after their caller has gone, so a chat waits for those.
- An API key set on `llama-server` closes `/props` to Switchboard, which then runs one call at a time.
- No WebSocket (`/v1/realtime`). `X-Conversation-Id` isn't passed on: with it, `llama-server` keeps a call's slot after its connection closes.
- No login, so anyone who can open the page can change the model. It shows each caller's name, its address and the size of what it sent, never what was asked or answered.

## Developing

What's in `src/src/` ships as it is. Open `src/src/page.html?source=sample` for a busy evening with nothing behind it: change its models, one of which can't be loaded, hold its background work, and turn its main server off.

With Bun 1.5.0, the image's version (an older one ends a cut stream as if it were whole):

```bash
bun test --timeout 60000 ./switchboard/src/test/   # what CI runs: the queue, against stand-ins for one server and two
bun switchboard/src/test/page.ts /tmp/shots    # the page in a headless browser; needs Playwright
bun switchboard/src/test/load.ts               # delay, random callers and memory; on a quiet machine
python3 switchboard/src/test/llama.py          # says how: what Switchboard needs of the real llama-server
python3 switchboard/src/tools/picture.py       # makes picture.webp again
ci/pack switchboard                            # then commit deploy/
```

Run `llama.py` when `llama-cpp` moves to a new version: the rules rest on what it checks.

`jost.woff2` is `files/jost-latin-wght-normal.woff2` from npm's `@fontsource-variable/jost` 5.3.1, unchanged.
