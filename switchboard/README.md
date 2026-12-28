# switchboard

One queue in front of your cluster's language model, so a person chatting never waits behind a background job. `llama-server` has slots but no priority: whoever asks first is answered first. Switchboard stands between it and your apps, answers chats first, and has a background job step aside when a chat finds every slot taken.

![The board: two lines in use, a chat's cord and a background job's, and two jobs in line](picture.webp)

## Put it in, and take it out

An app's lane is the port the env provides it. No app changes, and none has to say who it is:

```yaml
apps:
  llama-cpp:
    version: v0.1.1
    # as before
  switchboard:
    version: v0.1.0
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

`https://switchboard.apps.<dns suffix>` shows who is on the line, who waits and why. A line is one of the model server's slots. The background plate also shows **time gave way**: how long each background job had been running before a chat interrupted it, summed across all interruptions. This is the total time the model spent on work that was lost.

## The rules

1. As many calls run at once as the model server has slots (`total_slots` from its `/props`, else one).
2. A free slot goes to the first call in the chat lane, and to the background lane when no chat waits.
3. When a chat finds every slot taken, the newest background job gives way: it is stopped, goes back to the front of its lane, and later runs again from its start.
4. A slot that a chat leaves is kept for the next chat for five seconds, so a chat that calls tools doesn't stop a background job at every step.
5. A caller that hangs up stops its call.

Only what takes a slot waits. `/v1/models`, `/props`, `/health` and the rest go straight through.

## What a caller notices

- **On `chat`, nothing.** The answer passes through as it comes: tool calls, reasoning, images, errors.
- **On `background`, the answer comes all at once,** when it's whole. Until then a streaming caller gets a comment line every 15 seconds, as `llama-server` sends while it reads a long prompt. A caller that gives up when no token has come for some time needs that time set above its longest wait. Ask with `stream: true`: a job whose tokens are streaming gives way at once, and one that doesn't stream takes up to a second.
- **The model refusing** reaches the caller as the model's own answer. If a background caller has had its first comment by then, it comes as an `error` event.
- **The model off, or still loading,** gets the caller a 503 at once. `llama-cpp` takes no calls until its model is loaded, so from here the two look the same, and a first start that downloads a model can take a while.
- **The model taking a call and dropping it,** as when it crashes, gets the caller a 502. Asking again may crash it again.
- **The model's machine going dark** leaves no closed connection to notice, so Switchboard looks for it every five seconds, and after three misses in a row, about 20 seconds, stops the calls it was running.
- **Switchboard restarting** answers the chats it has first, for up to 30 seconds. Background callers lose their connection and have to ask again, and the page's counts start over.

## Limits

- A background job needs a gap as long as itself. On a day of constant chats a long one starts over many times; the page counts them and shows the total time lost to those restarts.
- `llama-server` looks for a closed connection once a second and between batches, so a chat that makes a job give way can wait about that long. A job already streaming its tokens stops at once.
- Calls wait with all they sent. Past 128 MB in all, a new background call gets a 503 and `Retry-After`, and the page counts it. A chat is never turned away.
- A call counts as one slot, even one that asks for several answers (`n`, or a list of prompts) and takes a slot for each. `llama-server` finishes embeddings and reranking even after their caller has gone, so a chat waits for those.
- The model has to come from an app on the cluster. A `provide` line that names an address on the LAN gives an app no `${need_model}` to read.
- An API key set on `llama-server` closes `/props` to Switchboard, which then runs one call at a time.
- No WebSocket (`/v1/realtime`). `X-Conversation-Id` isn't passed on: with it, `llama-server` keeps a call's slot after its connection closes.
- No login. The page shows each caller's name for itself, its address and the size of what it sent, never what was asked or answered.

## Developing

What's in `src/src/` ships as it is. Open `src/src/page.html?source=sample` for a busy day with nothing behind it.

With Bun 1.5.0, the image's version (an older one ends a cut stream as if it were whole):

```bash
bun test ./switchboard/src/test/               # what CI runs: the queue, against a stand-in model
bun switchboard/src/test/page.ts /tmp/shots    # the page in a headless browser; needs Playwright
bun switchboard/src/test/load.ts               # delay, random callers and memory; on a quiet machine
python3 switchboard/src/test/llama.py          # says how: what Switchboard needs of the real llama-server
python3 switchboard/src/tools/picture.py       # makes picture.webp again
ci/pack switchboard                            # then commit deploy/
```

Run `llama.py` when `llama-cpp` moves to a new version: the rules rest on what it checks.

`jost.woff2` is `files/jost-latin-wght-normal.woff2` from npm's `@fontsource-variable/jost` 5.3.1, unchanged.
