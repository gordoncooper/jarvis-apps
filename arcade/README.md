# arcade

Say what a game should be, and play it a few minutes later. Your cluster's own language model writes it, a robot tries it before you do, and what breaks is sent back and mended. Change any game and get a new one beside it. Scores go up on the wall by name.

![The arcade](shots/shelf.webp)

| | | |
| --- | --- | --- |
| ![Biscuit building a game while its code comes in](shots/making.webp) | ![Night Post on a big screen](shots/play.webp) | <img src="shots/phone.webp" alt="Rattlepan on a phone" width="200"> |

Six games made by hand ship with it, so there's something to play from the first minute, with or without a model: swing a bat up through the night, set off popcorn, fling a comet round planets, sing with frogs, climb out of the sea, keep a candle alive among moths. `/?source=sample` shows the arcade with made-up games, scores and a pretend build.

## Example env entry

```yaml
apps:
  arcade:
    version: v0.1.0
    grants:
      - provide model llama-cpp:api
```

With the `switchboard` app in front of the model, the line is `provide model switchboard:background`: a game is a job nobody sits waiting for, and gives way to anyone chatting.

It asks for no internet and has no login. Anyone who can open the page can make games and leave scores under any name.

## How a game gets made

1. **It waits its turn.** One game is made at a time, and the line survives a restart. Closing the page loses nothing.
2. **It's planned:** a title, the controls, who's in it, how it ends. This takes the model a few seconds, and the page starts painting the cabinet from it.
3. **It's written,** as one short JavaScript file on the house kit. If the model streams, you watch it arrive. If the answer is held until it's whole, as in Switchboard's background lane, the page says how long it has been and how long recent games took, and never guesses.
4. **It's checked and tried.** The server reads the code without running it, finds slips such as a word that means nothing or a game that can't end, and puts a guard in every loop. Then a browser with the arcade open plays it hidden, minutes of play in a few seconds, with random input. The maker's own device is asked first; if it's gone, any other will do.
5. **What fails goes back to the model,** with the line and the reason, up to three times. After that the page says what went wrong. An order the model server drops four times in a row is given up, since its words may be what brings the server down, and one that has had three hours of the model's time is too.

What the model is told is `src/kit/kit.md`, one or two of the shipped games, and the rules in `src/server/prompt.ts`. It needs room for about 16,000 tokens, and is better at 32,000.

## Why a game can't do harm

No game's code runs on the cluster: the server only reads it. In the browser there are two walls, and `test/walls.ts` tries each by itself.

- **The frame.** A game's page is served with an origin of its own and a policy that allows no request, image, form, frame, worker or window, and one script, named by its hash. The arcade's page may frame nothing but games, so a game that sends itself elsewhere is stopped before a byte leaves.
- **The lock.** No policy covers everything: WebRTC sends packets whatever it says, in Chrome at least. So before the game's first line runs, the kit removes the browser from under it. What's left is the JavaScript language and the kit.

Two things are left. A game can send its page a score, and the page believes any number: someone who wants to cheat at the family arcade can. And a game written to hang will hang its own frame. In Chrome the arcade's page carries on and you leave as usual; in a browser that runs both together, close the tab. One that takes all the memory can bring the tab down.

## What it keeps

One SQLite file on the volume `data`, with a safe copy beside it each hour, keeping three. If the file is missing, empty or damaged when the arcade starts, it goes on from the newest sound copy, and keeps a damaged one aside. To start over on purpose, empty the whole volume. A game keeps the kit it was made with, whatever later versions do.

## Developing

`src/` ships as it is, and Bun runs `server.ts` as it is.

- `src/kit/`: what a game stands on. `kit.md` is what the model reads, `lock.js` the inner wall.
- `src/games/`: the six, each with its recording. They're also the examples the model is shown, so keep them plain.
- `src/server/`: the check, the prompts, the builds, the records.
- `src/web/`: the page. `frame.js` is its side of the wall.

```bash
bun test ./arcade/test/                                    # the kit, the check, the builds, the records, the server
node arcade/test/browser.mjs /tmp/shots                    # making, playing, changing and scoring, as two people; needs Playwright
bun arcade/test/walls.ts firefox --headless                # 93 ways out of a game's frame, in any browser you name
node arcade/tools/try.mjs arcade/src/games/night-post.js   # one game: the check, then the robot; --shots <dir> for pictures
bun arcade/test/standin.ts 9090 &                          # a stand-in for the model
MODEL_URL=http://localhost:9090 DATA_DIR=/tmp/arcade bun arcade/src/server.ts
```

Then `python3 ci/pack arcade`, and commit what it writes.

Acorn, which reads the games, is MIT. Chicle, Jost and Shrikhand are under the SIL Open Font License. Their texts are beside them.
