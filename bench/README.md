# bench

Is this language model better than the one you run, on your cards and your tasks? Press one button and come back: Bench asks both models the same 113 everyday questions, marks the answers with code, times them, and says which to run and why in a sentence, with the values to paste for [llama-cpp](../llama-cpp/).

![The verdict: a spirit level lying across two stacks of blocks, one block for every ten right answers in 100](picture.webp)

*Its sample, with made-up models.*

## What it does

- **Marks answers with code.** Seven kinds of job: using tools, pulling out facts, following instructions, finding things in long documents, sums and logic, JSON, and reading pictures where the model can see. The questions were written for Bench. Nothing a model writes is ever run.
- **Says how sure it is.** The bubble on the level is the range the true gap may be in. If it touches the two lines the verdict is "too close to call", and nothing on the page ranks what it can't separate.
- **Times what you'd feel.** Seconds to the first word and words a second after it, for a new question and for a follow-up, with one line, a page and ten pages pasted in. You can play both at their real pace.
- **Lets you judge blind.** Sixteen requests with no right answer, two answers each, and no names until you've been through them all. Your picks are counted apart from the marks.
- **Takes your own tasks,** up to 40. Paste a prompt and what a right answer holds, and try the check on an answer you type. Only what's new is asked.
- **Is polite.** One question at a time. It waits while someone else is using the server, stops at once, and carries on from the next question, after a new pod too. A server that gives no answer three times in a row is asked something it answered before; if that fails too, the run stops rather than count it against the model.
- **Keeps every run,** so a model you put on the server today compares with last week's.

## Example env entry

One model server is enough. Measure the model you run, put another one in `llama-cpp`'s values, and measure again: every run is kept, and the two are compared.

```yaml
apps:
  bench:
    version: v0.1.4
    grants:
      - provide baseline llama-cpp:api
```

Where Switchboard runs, make it `provide baseline switchboard:background`. A run takes half an hour or more, and straight to the server every chat waits behind the question being asked. In the background lane chats go first, and a question that was stopped for one is asked again. The times are then the server's own, which the page says.

**A newcomer beside it,** on a server of its own, is a second line. Straight to that server is right, since nobody else waits for it. It can be:

- **a second `llama-cpp`,** `provide candidate llama-cpp-two:api`: an entry of that name with `app: llama-cpp`, its own grants and its own `values`. It needs a card of its own, and that card's memory decides which models fit.
- **a small model in LocalAI,** `provide candidate localai-chat:api`: as `chat`, on a smaller card or a CPU. LocalAI gives only that name, whatever is behind it, so each start is a new run and nothing is added to a kept one. Bench skips its models for other work: `transcribe`, `speak`, `embeddings` and `picture`.

Bench asks for no GPU of its own. `/?source=sample` shows the whole page with made-up models and no server.

## How it decides

- **Right answers first.** Each question counts once, as one model's share of right answers less the other's, however often it was asked: asking again isn't news about other questions. The range is Student's t over those numbers with one made-up win for each side (Bonett and Price), so two models that agree nearly everywhere don't come out as exactly equal. It is set at 97.5%, and a lead has to be more than 1 in 100 at its lowest.
- **What that's worth,** on made-up models whose true gap is known (`bun src/tools/calibrate.ts`, 20,000 trials a line):

  | True gap | Winner called, asked once | Three times | Range held the truth | A second run said the opposite |
  | --- | --- | --- | --- | --- |
  | none | 1% | 1% | 98% | never |
  | 5 in 100 | 7% | 12% | 98% | never |
  | 11 in 100 | 37% | 71% | 98% | never |
  | 17 in 100 | 82% | 99% | 98% | never |

  Looking after each of three goes calls a false winner 2% of the time.
- **Speed only breaks a tie,** and not against a model that may well be better: one that's ahead, and perhaps by more than 10 in 100. Then it's yours to weigh: "Run Kestrel if you can wait, Heron if you can't." With the better model the slower one, Bench still advises the quicker this often:

  | True gap | Asked once | Three times |
  | --- | --- | --- |
  | 5 in 100 | 21% | 16% |
  | 11 in 100 | 2% | 0.4% |
  | 17 in 100 | 0.1% | never |
- **A difference in speed** counts when a person would notice it: a tenth, and 0.15 seconds. Two made-up models as quick as each other get a wrong call anywhere on the page 0.6% of the time, and under 3% when they think for a different time at each go. A new chat opens with words no server has seen, and one the server says it knew already is thrown away. A sample that waited behind someone else is taken again.
- **Kinds of job** have 13 to 18 questions each, so only a big gap shows; the page says so.

## Limits

- Asking two models everything three times is about 700 questions: an hour or so on a home card, more for a model that thinks. An answer may take 8,192 tokens, thinking included.
- A model is asked with its server's own settings, so a run measures the model as you run it: its quant, its context and its sampling. Change one and it counts as another model. A context within a tenth of the last one doesn't: a server that fits it to the card's free memory never gets quite the same. Whether it thinks, for how long, and a helper model that drafts for it aren't things a server reports: after changing one of those, tick "from scratch".
- Some models' own templates refuse part of what Bench sends. Gemma 2's takes no earlier tool call, so it gets the five questions that hold one wrong, and the page says its server refused them.
- The questions are in English, about a British sort of home life.
- There is no login: anyone who can open the page can start and stop runs, and read your own tasks.
- Any OpenAI-compatible server works. One that gives only a name can't be told apart from another model behind the same name, so leave it alone until a run is done. Without llama.cpp's timings Bench can't tell a queue from a slow card, and has no values to paste.

## Data

SQLite on the volume `data` (`backup: true`), a megabyte or two a run, and an hourly copy in `copies/`, keeping three. If the database can't be read after a restore, the newest good copy takes its place.

## Developing

`src/src/` is what ships: Bun runs the TypeScript as it is, and builds the page in memory at the start. It has no packages; the ones in `src/package.json` are for checking it. Paths below are from `bench/src/`.

```bash
cd bench/src
bun test                                    # checks, statistics, and the worker against stand-ins
npm install && npx tsc                      # the types
node test/browser.mjs /tmp/shots            # the main flow in a headless browser; needs Playwright
node test/axe.mjs                           # accessibility, in each state of the sample; needs Playwright
bun test/standin.ts '{"port": 9001}' &      # a stand-in for llama-server, with a skill and a speed you choose
BENCH_DATA=/tmp/bench BENCH_BASELINE=127.0.0.1:9001 bun src/server.ts
../../ci/pack bench                         # then commit deploy/
```

What made the rest: `tools/pictures/` the images in the questions, `tools/textures.py` the page's three textures, `tools/fonts.sh` its fonts, `tools/picture.mjs` the picture above, and `tools/calibrate.ts` the numbers under How it decides.

**To add a question,** read `tools/writing-questions.md`, then write it in `src/tasks/<kind>.ts` with a check from `src/shared/checks.ts`, and in `test/answers/<kind>.ts` the answers that try to fool it: right ones that look odd, and wrong ones that look right. A question whose words change is a new question. A check that changes marks the old answers again.
