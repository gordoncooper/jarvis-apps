# out-loud

Talk to Jarvis from a phone, or from a tablet on the wall. It answers in a voice, and you can talk over it. Everything runs on the env's own machines: the app keeps nothing that's said and logs none of it, and its page can only talk to its own server. What the servers behind it keep is theirs: LocalAI writes each spoken answer to its log, and keeps the sound for an hour.

![The figure in each state](figure.jpg)

*Asleep, your turn, hearing you; thinking, speaking, something's wrong. Only its own words fly.*

## Using it

- **One tap starts it,** and asks for the microphone. Phones need that tap for sound, so a wall tablet needs one after each reload. The screen then stays on (on an iPhone or iPad from iOS 16.4, and as a Home Screen app from 18.4).
- **Talk as you would to a person.** A short pause ends your turn, a longer one is allowed in the middle of a sentence. Go on before it has answered and it's still the same turn.
- **Talk over it** and it goes quiet at once. "Stop" or "never mind" ends it there; "mm-hm" lets it go on; a cough doesn't count.
- **After a quiet minute it sleeps.** Then only its name wakes it ("Jarvis, what time is it?"), or a tap, so it stays out of a room's conversation. "Thanks, that's all" sends it to sleep. To hear its name it still sends what's said in the room to `voice`, and drops the words; **Hold to talk** sends nothing until it's held.
- **Hold it to talk** instead, with a finger or the space bar. That's how it works on a device whose microphone hears its own speaker, which it finds out as it says hello.
- **Without speaking or hearing:** type instead, and read along. **Read back** shows everything said since the page opened.
- **`?source=sample`** plays a whole conversation, sound included, with no model or voice server.

## What it needs

| Need | What answers it | Without it |
| --- | --- | --- |
| `model` | An OpenAI-compatible chat server, such as [llama-cpp](../llama-cpp/). The model is the one its `/v1/models` lists | It says it can't think |
| `voice` | An OpenAI-compatible speech server with a model named `transcribe` and one named `speak`, which returns WAV | You type, it writes |
| `cluster` | Core's `cluster-read` | It can't say how the machines are doing |

```yaml
apps:
  out-loud:
    version: v0.1.0
    grants:
      - provide model llama-cpp:api         # or switchboard:chat, so it never waits behind a background job
      - provide voice localai-voice:api
      - provide cluster cluster-read:http
```

A browser gives a page its microphone only on a certificate it trusts, so each device needs the env's CA. There is no login: whoever reaches the page can talk to it, and ask about the machines.

It speaks English. The fixed lines ("Let me look", "My voice is out") are recordings in Kokoro's `af_heart`, so it can say that its voice server is missing; a `speak` model with another voice will sound different from them.

## How quick it is

`?timings` shows, for the last few turns, how long it was from your last word to its first, and where that went. The aim is one second. A turn costs 0.2 s of silence before your words are fetched, then `voice` writing them down, the model's first clause, and `voice` speaking it. The last is usually the longest: a voice sends nothing until the whole piece is spoken, so the first piece is a clause, and the pieces after it are only as long as the voice is quick.

Your words are sent before it's certain you've finished, and the model may be asked too. If you go on, that request is dropped.

## Developing

`src/` is what ships; after a change, run `ci/pack out-loud` from the repository's root. It has no build step and no packages.

- `src/page/turns.js` decides whose turn it is, and nothing else does. `src/page/figure.js` is the figure.
- `src/server/tools.ts` lists everything Jarvis can do besides talk. A new ability is one entry there.

```sh
bun test out-loud/test                                          # turns, whole conversations in made-up time, words, the server
NODE_PATH=$(npm root -g) node out-loud/test/e2e/run.mjs         # whole conversations in a browser, needs playwright
NODE_PATH=$(npm root -g) node out-loud/test/e2e/figure.mjs      # redraws figure.jpg, and times it
PORT=9000 bun out-loud/test/standin.ts                          # plays all three needs
MODEL=localhost:9000 VOICE=localhost:9000 CLUSTER=localhost:9000 bun out-loud/src/server.ts     # http://localhost:8080
```

Shipped from elsewhere: [Silero VAD](https://github.com/snakers4/silero-vad)'s weights (MIT, `src/page/vad.LICENSE.txt`; `tools/vad-weights.py`), recordings made with [Kokoro-82M](https://huggingface.co/hexgrad/Kokoro-82M) (Apache-2.0; `tools/clips.py`), and the typeface [Atkinson Hyperlegible Next](https://github.com/googlefonts/atkinson-hyperlegible-next) (OFL, `src/page/font/LICENSE.txt`).
