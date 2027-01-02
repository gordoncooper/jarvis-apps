# game-night

A game master for the people in the room. The story is on the TV, each player's phone is in their hand, and nobody has to read any rules.

You're a broke travelling theatre company, famous for one play. The goat has eaten the script, the founder went out for a lemon and never came back, and every town you stop in has a job for you that isn't acting. The TV is a toy theatre: paper scenery, candles along the front, a narrator. Your phone is the back of the scenery, where only you can look.

![The TV: a paper street at dusk, a goat, and a carpenter measuring the dragon slayer for a stretcher](picture.webp)

## An evening

1. Open the page on the TV and point a phone at the code. No app, no account.
2. Everybody takes a part. There are six, so one to six can play, and three to five is best.
3. Somebody picks one of three stories, how dark it may get, and who tells it. **Family** is for everybody on the sofa, **Shivers** and **Midnight** aren't.
4. When the light is on you, your phone shows what you can do. Pick something, or make something up.

| | |
| --- | --- |
| **The Dragon of Little Sorrow** | A village has sent for heroes. It has got you. |
| **The House Is Full Tonight** | A shut theatre, one night's work, very good money. The audience has been waiting. |
| **The Duchess Has a Cold** | Somebody has to be the Duchess at dinner, or there'll be a war by the cheese. |

**How long it takes:** 40 to 50 minutes of story and dice as a rule, measured on scripted players who choose in twelve seconds and never chat. A real sofa argues, laughs and fetches things, so count on an hour or a bit more. It doesn't pad itself out to fill an evening.

**Stop whenever you like.** Every tap is saved. Open the page weeks later, on the same TV or another, and it says where you were and carries on. People may come late, leave, or lose their phone; the part keeps, and can be picked up on another phone two minutes after the old one goes quiet.

## Example env entry

```yaml
apps:
  game-night:
    version: v0.2.2
    grants:
      - provide model llama-cpp:api
      - provide voice localai:api
      - provide studio localai:api
```

Where Switchboard runs, make the first one `provide model switchboard:chat`: people are waiting for the answer.

| Need | What answers it | Without it |
| --- | --- | --- |
| `model` | An OpenAI-compatible chat server. It takes the first model `/v1/models` lists that isn't called `transcribe`, `speak`, `embeddings` or `picture`, and stays with it | Your own ideas still work, told in lines written for them |
| `voice` | An OpenAI-compatible speech server with a model named `speak` that returns WAV, best if it sends it while it speaks. One that's twice as quick as it plays says every line. A slower one leaves some of them to be read. If it lists voices at `/v1/audio/voices`, whoever picks the story can hear them and choose who tells it. That choice is for the whole house. Until then, and when that voice fails, it's the server's own | The narrator's words are on the screen, which they are anyway |
| `studio` | An OpenAI-compatible image server with a model named `picture` | Every scene is cut from paper by the page itself |

It works with none of the three. It asks for no internet.

## The story is code; the model only tells

The adventures are written, and the code holds everything that has to be right: names, things, hearts, who's dead, what's secret, what a roll means. The model is asked for what only this table could have: what comes of somebody's own idea, how they go about it, one odd extra choice, and what each of you is remembered for.

| | |
| --- | --- |
| Requests | One at a time, 8 to 20 in an evening |
| Prompts | Usually 500 to 800 tokens, 1,000 at the most, and answers up to 260 (330 for the last) |
| What it's told | Only what the players know. No secret, no twist, and nobody the story hasn't brought in yet, so it can't give one away. For its one odd choice it's shown the next scene too, and told to keep that out of its telling |
| What it answers | JSON to a schema, read a sentence at a time. A sentence that brings in a stranger, or somebody before their time, hands something out, kills somebody, swears at the family table or talks about the rules is left out. That's done by lists of words, so it catches most of them and not all. Whatever gets through is only words: the code still holds who's alive and who has what |
| When it's slow | The narrator reads what has come so far, and shadow puppets fill the gap |
| When it's down, or talks nonsense | The written lines are used. An idea waits 20 seconds for it at the most, all told. After two slow answers running it's left alone for two minutes, and for longer if it's slow again |

## What it keeps

One SQLite file on the volume `data`: the 200 companies played last, with the names people gave, what they made up, how their stories ended, and the evening they're in the middle of. Beside them, who tells the stories. **Forget this company**, on the Table page of whoever picks the story, deletes one before an evening begins: at once from that file, and within three hours from the copies. The env's own backups keep it for as long as they keep anything. A clean copy is made beside it each hour, keeping three. If the file is damaged, empty or gone at the start, the newest good copy takes its place, and a damaged one is put aside rather than deleted. If there are copies and none can be put back, because the disk is full, say, the app stops and says so in its log, rather than start again with nothing. Pictures the studio painted are kept too, so a second evening has them from the start.

## Limits

- **No login.** Anybody on the LAN who opens the page can join a table by its four letters.
- **Phones warn about the certificate** the first time, because an env signs its own addresses. Tap past it, or install the env's `ca.crt` on the phone and it stops. An iPhone that doesn't trust it won't open a WebSocket even then, so a page whose socket has failed twice plays over ordinary requests. The TV says so under its code.
- **The TV needs a browser from the last few years:** Samsung's sets from 2019, LG's from 2020, or a laptop on the cable. The page has been tried in Chromium 68, 80 and 85, which is about what those have inside, and never on a real set.
- **A TV wants one click before it makes a sound.** That's the browser's rule. It says so in a corner until then.
- **English only.**

`/?source=sample` plays a whole evening by itself, on a TV alone; `/phone?source=sample` puts one of its phones in your hand.

## Developing

What it's made from is in `src/`, and what ships is `src/src/`, every file as it is: no build step and no packages. After a change there, run `ci/pack game-night` from the repository's root and commit what it writes. The paths below start at `game-night/src/`.

- `src/adventures/`: the three stories, one file each. `src/game/types.ts` says what an adventure is.
- `src/game/`: the rules and the evening, with no I/O. `views.ts` is the only way anything reaches a screen, and lists what each may see.
- `src/story/`: what the model is asked, and what of its answer may be heard.
- `src/io/`: tables, saved games, and the three servers behind it. `src/server.ts` puts it together.
- `src/web/table/` is the TV, in the JavaScript an old set can read. `src/web/phone/` is the phone. Both open their line to the server with `src/web/kit/line.js`: a WebSocket, or ordinary requests where the browser refuses one. What comes down it is the same. `src/web/scenes/` holds the 26 scenes, and `src/web/kit/` the paper they're cut from.
- [`tools/writing.md`](src/tools/writing.md): how to write a story. `tools/fonts.py` cuts the fonts again.

```sh
cd game-night/src && npm install && npm run types
bun test ./test/                                # rules, secrets, whole evenings, three told aloud, and one over real sockets
bun test/check.ts dragon                        # an adventure, held to its format
bun test/standin.ts &                           # plays the model, the voice and the studio, well or badly (MODE=nonsense, slow, hang, stall, endless, off)
MODEL=localhost:9090 VOICE=localhost:9090 STUDIO=localhost:9090 DEV=1 bun src/server.ts
node test/browser.mjs /tmp/shots house          # a TV and four phones, in real browsers; needs Playwright. SKIP=0 tells every line
node test/scenes.mjs /tmp/shots house           # its scenes, drawn as the TV hangs them
node test/phones.mjs /tmp/shots                 # every sort of phone screen, with awkward names, on three sizes
node test/old-browsers.mjs /tmp/shots           # the TV's page in Chromium 68, 80 and 85, from npm
bun test/numbers.ts                             # how long evenings are, how they end, what the storyteller is asked
```

The typefaces are [Besley](https://github.com/indestructible-type/Besley) and [Libre Caslon Condensed](https://github.com/ertekinno/libre-caslon-condensed), cut to the three weights the pages use, under the SIL Open Font License ([`OFL.txt`](src/src/web/fonts/OFL.txt)).
