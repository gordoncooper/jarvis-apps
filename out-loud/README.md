# out-loud

Talk to Jarvis from a phone, or from a tablet on the wall. It answers in a voice, and you can talk over it. With a library beside it, it knows your home, and remembers what you tell it. Everything runs on the env's own machines: the app keeps nothing that's said but what you ask it to remember, logs none of it, and its page can only talk to its own server. What the servers behind it keep is up to them.

![The figure in each state](picture.webp)

*Asleep, your turn, hearing you; thinking, speaking, something's wrong. Only its own words fly.*

## Using it

- **One tap starts it,** and asks for the microphone. Phones need that tap for sound, so a wall tablet needs one after each reload. The screen then stays on (on an iPhone or iPad from iOS 16.4, and as a Home Screen app from 18.4).
- **Talk as you would to a person.** A short pause ends your turn, a longer one is allowed in the middle of a sentence, and a longer one still if you choose so. Go on before it has answered and it's still the same turn, however much you have to explain.
- **Talk over it** and it goes quiet at once, and then does what your words say. "Stop" or "never mind" ends it there. "Mm-hm" or "okay, that makes sense" lets it go on, and so does a word to someone else, once it knows that's what it was. Anything else is your turn. Where it couldn't make out a word, or wasn't sure that it was meant, it stays quiet for two seconds: say it again. A cough doesn't count.
- **With a television on, or others talking,** ask as you would in a quiet room. It can't tell their voices from yours, but the model can often tell what's meant for it. Once some of the talk wasn't, it stops waiting for quiet: it answers a few seconds after your question, over whoever is still talking, and only "stop", its name or another question interrupts that. The first question under a television that never pauses can take twenty seconds. Typed or held, a question is answered at once.
- **Ask it about your home:** when the bins go out, what the boiler's F22 means, who has the spare key. It knows what's in the library it's given, but for the code in there, which it only looks at for what you type. Where an answer rests on a note, the page shows which. If it isn't written down, it says that it doesn't know. The library's page about this home it has in mind in every conversation.
- **Tell it things:** "Jarvis, remember that the bins go out on Wednesday." It says back what it wrote down, with the date for "tomorrow". News about the same thing takes the old line's place, and it says that too. Right after, "No, on Thursday" puts it right and "Forget that" takes it back. "What have I told you?" goes through the latest, and "Jarvis, forget what I said about the drill" takes one away. Everything it was told stands in the library, where it can be put right by hand.
- **Nothing is written down by accident.** Say it any way you like, in one breath or two — there is no fixed phrase to learn — as long as you're speaking to Jarvis: with its name, held or typed, or right after it answered someone who did that, with nobody else about. Said into an answer without its name, it asks first whether to write it down. A television or people talking to each other can't write anything. Go on, or say "never mind", before you've heard a word of its answer, and what it wrote is undone.
- **Ask it about the machines, and about itself:** "How are the machines?", "What's the library for?", "What are you running on?" It finds out which servers it was given, where they run and what those lean on. "Why is your voice out?" has an answer even while the model is what's out. What an app is for, each app says itself; one that doesn't is known by its name.
- **After a quiet it sleeps,** as long as you choose, or sooner once it hears that people are talking to each other. Then only its name wakes it ("Jarvis, what time is it?"), or a tap, so it stays out of a room's conversation. "Thanks, that's all" sends it to sleep. To hear its name it still sends what's said in the room to `voice`, and drops the words; **Hold to talk** sends nothing until it's held.
- **On a wall, in a room with a family or a television, choose By name.** The button that says **Listening** changes it. Then it answers only when you say "Jarvis" or tap it, and for a few seconds after each answer, or as long as you choose if it asked you something, when a follow-up needs no name (and somebody else's remark may get an answer too). While it speaks, only "stop" and its name interrupt it, and the page says so to whoever tries without. **Listening** suits a phone in your hand: in a full room it takes much of what people say to each other for its own, often more than half.
- **Hold it to talk** instead, with a finger on the figure or the button, or with the space bar. That's how it works on a device whose microphone hears its own speaker, which it finds out as it says hello.
- **Settings** are for the device you're at, hold at once, and are remembered there: whether it waits longer when you pause, for whoever thinks while they talk (as long as it has heard nobody else); after how long a quiet it sleeps; and how long it listens after a question of its own. Its voice too: hear each one the speech server offers, and tap the one you like. "The usual voice" is the server's. The sound goes off and on there as well.
- **Without speaking or hearing:** type instead, and read along. **Read back** shows everything said since the page opened.
- **On two devices in one room,** both answer you, and neither answers the other.
- **After an update,** a page that was left open says so once it's asleep. Tap it to load the new one.
- **`?source=sample`** plays a whole conversation, sound included, with no model or voice server.

## What it needs

| Need | What answers it | Without it |
| --- | --- | --- |
| `model` | An OpenAI-compatible chat server, such as [llama-cpp](../llama-cpp/). The model is the one its `/v1/models` lists, and has to answer without thinking first when it's asked to | It says it can't think |
| `voice` | An OpenAI-compatible speech server with a model named `transcribe` and one named `speak`, which returns WAV, best while it still speaks. The voices to choose from are those it lists at `/v1/audio/voices`, by model | You type, it writes |
| `cluster` | Core's `cluster-read` | It can't say how the machines are doing, or what it runs on itself |
| `knowledge` | An MCP server with the tools `about`, `search`, `list`, `read`, `remember` and `forget`, such as [recall](../recall/)'s port `house`. Jarvis calls it what it calls itself | It knows nothing about your home, and can't be told anything |

For `cluster`, list `cluster-read` under `features` in `values/switches.yaml`. Then, in `values/apps.yaml`:

```yaml
apps:
  out-loud:
    version: v0.6.0
    grants:
      - provide model llama-cpp:api         # switchboard:chat where that runs: someone is waiting for the answer
      - provide voice localai-voice:api     # the copy of localai that its README sets up for speech
      - provide cluster cluster-read:http
      - provide knowledge recall:house      # The house alone: what stands on the shelves above never reaches it
```

Each is an app in the cluster. A model or voice server on the LAN can be granted too, but the grant gives this app no address to find it at.

The figure needs WebGL 2, which browsers have had for years. Without it the page still works, but only its words show. On a device with no graphics chip the figure is a picture for each state, and each takes the processor about half a second.

A browser gives a page its microphone only on a certificate it trusts, so each device needs the env's CA. There is no login: whoever reaches the page can talk to it, ask about the machines and the home, and have it remember or forget a line. So nothing belongs in its library that everyone at home, and their visitors, may not hear said aloud.

It speaks English, and a browser's region decides which: times, dates, numbers and units are said and written down the American way for the United States, Canada and the Philippines, and the British way for everybody else. Its fixed lines ("Let me look", "My voice is out") sound like its answers: the page has them spoken while nobody waits, once a week, and keeps them. Until it has them it plays the recordings that came with it, so it can say that its voice server is missing.

A chosen voice that fails is answered by the server's own for half a minute. When an engine breaks off in the middle of a sentence, the rest of it is asked for again, and whichever engine the server has left says it. Each request says how much sound it's worth at most, in `params.max_new_tokens`, 12.5 to a second, for an engine that would miss the end of a sentence.

Whether a model can tell what's meant for Jarvis decides how **Listening** works in a full room. To find out, this asks the one you granted sixty-four sentences, each on its own and right after an answer, and says which it got wrong:

```sh
kubectl --kubeconfig ~/.kube/jarvis-<env>.yaml -n app-out-loud exec -i deploy/out-loud -- bun run - < out-loud/src/test/judge.ts
```

After a change to what the model reads, `compare.ts` asks it far more, before and after: everyday talk, notes by voice, a made-up home, Jarvis itself, and short words into an answer. It keeps every answer, and says what's good enough.

## How quick it is

`?timings` shows, for the last few turns, how long it was from your last word to its first, and where that went. The aim is one second. A turn costs 0.2 s of silence before your words are fetched, then `voice` writing them down, the model's first few words, and `voice` speaking them. The last is usually the longest. A voice that streams is heard as soon as what's there will last until more comes, and gets whole phrases to speak. One that sends nothing until a piece is spoken gets a short piece first, and then pieces as long as it is quick. One that speaks slower than it plays pauses between words, never in the middle of one.

Your words are sent before it's certain you've finished, and the model may be asked too. If you go on, that request is dropped, and after three of those it waits until you're done.

## Developing

`src/src/` is what ships; after a change, run `ci/pack out-loud` from the repository's root. It has no build step and no packages.

- `src/src/page/turns.js` decides whose turn it is, and nothing else does.
- `src/src/page/figure.js` moves the figure, `paper.js` draws it, and `stage.js` finds how finely the device can show it. `src/test/look.html` is the figure alone, and opens from the disk: every state, a made-up voice, and what a frame costs. After a change to it, `node src/tools/look.mjs` writes that page anew.
- `src/src/server/voice.ts` asks the speech server and decides when its sound can be played, `sound.ts` finds the words in it, and `src/src/page/mouth.js` plays it.
- `src/src/server/tools.ts` lists everything Jarvis can do besides talk. A new ability is one entry there.
- `src/src/server/cluster.ts` puts what `cluster` shows into words, and `itself.ts` finds Jarvis in it, with who answers its needs. What it finds stands in a tool's answer, and never in the prompt.
- `src/src/server/house.ts` asks the library. `src/src/server/told.ts` decides who is speaking to Jarvis and handles dates and note lookups, and `src/src/server/desk.ts` writes and forgets lines.

```sh
bun test ./out-loud/src/test                                    # turns, whole conversations in made-up time, words, the server
NODE_PATH=$(npm root -g) node out-loud/src/test/e2e/run.mjs     # whole conversations in a browser, needs playwright
NODE_PATH=$(npm root -g) node out-loud/src/test/e2e/times.mjs   # how long the first word takes
NODE_PATH=$(npm root -g) node out-loud/src/tools/figure.mjs     # redraws picture.webp, and times it
KUBECONFIG=~/.kube/jarvis-<env>.yaml bun out-loud/src/test/compare.ts # asks the real model and speech server, in the running pod
PORT=9000 bun out-loud/src/test/standin.ts                      # plays the first three needs
bun out-loud/src/test/library.ts                                # plays the fourth, with a made-up home in it, and says where
MODEL=localhost:9000 VOICE=localhost:9000 CLUSTER=localhost:9000 bun out-loud/src/src/server.ts # http://localhost:8080
```

Shipped from elsewhere: [Silero VAD](https://github.com/snakers4/silero-vad)'s weights (MIT, `src/src/page/vad.LICENSE.txt`; `src/tools/vad-weights.py`), recordings made with [Qwen3-TTS](https://huggingface.co/Qwen/Qwen3-TTS-12Hz-0.6B-Base) and [Kokoro-82M](https://huggingface.co/hexgrad/Kokoro-82M) (both Apache-2.0; `src/tools/clips.py`), and the typeface [Atkinson Hyperlegible Next](https://github.com/googlefonts/atkinson-hyperlegible-next) (OFL, `src/src/page/font/LICENSE.txt`; the file `latin-wght-normal` of npm's `@fontsource-variable/atkinson-hyperlegible-next` 5.3.1, unchanged). `src/tools/icon.mjs` draws `icon.png` from `icon.svg`.
