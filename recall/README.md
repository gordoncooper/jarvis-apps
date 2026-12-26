# recall

One private place to find anything you've written, saved or pointed it at, for you and for your other apps. A small server of our own on the stock `oven/bun` image: no library fetched, no image built, nothing sent anywhere but to the needs your env provides and the sites you add.

![A search for "boiler pressure" in the sample library: a note, a page of a manual, a web page and a line of code, each with the words marked and where it's from](picture.webp)

## What it does

- **Takes in** notes you write there; files you drop in, one by one or a whole folder (text, Markdown, HTML, PDF, Word); public GitHub repositories, or one folder of one; web pages by address. It looks at each repository and page again once a day, and one that didn't change costs a single request. A page that suddenly gives much less, such as a sign-in form, keeps the text it had.
- **Finds** as you type. A new text is found by its words at once, and by its meaning soon after, once the env's `embeddings` has read it. Each result shows the passage, where it's from and why it's there, and opens at the spot. How well it matches is how much light it gets, so a weak search looks weak.
- **Ask** answers with sentences from the library itself, word for word, each with what stands over and around it, or says that it isn't in here.
- **Says what it couldn't read:** a scan with no text, a locked PDF, a file cut short because it's huge.

## What an env provides

| Ask | Without it |
| --- | --- |
| `embeddings`: an OpenAI-compatible server with a model named `embeddings` | It finds by words alone, and forgives slips |
| `model`: an OpenAI-compatible server; the model's name is read from it | No Ask; everything else works |
| `internet` | Notes and files work; repositories and pages can't be added |

```yaml
apps:
  recall:
    version: v0.1.0
    resources:          # more than the default, so the env says so too
      cpu: "2"
      memory: 1Gi
    grants:
      - internet
      - provide embeddings localai-voice:api
      - provide model llama-cpp:api
```

Where Switchboard runs, make the last one `provide model switchboard:chat`: someone is waiting for the answer, so it goes ahead of background jobs.

Recall asks a new model a few questions it knows the answers to, to learn how it wants to be asked and what it calls near. When the model behind the name changes it notices, and works out the meaning of everything again; words go on finding meanwhile.

## For your other apps

Named port `mcp`: the Model Context Protocol at any path, with three tools that only read, `search`, `read` and `list`. An app reaches it through a need of its own, such as `provide knowledge recall:mcp`.

Each source has a switch under **Sources**. Repositories and pages, which are public anyway, start shared; your notes and files start private. An app is told that there's more it can't see, never what.

## Good to know

- **There's no login.** Whoever can open the page on your network can read and change what's in it.
- **It holds 200,000 pieces** of about 200 words, and says so when it's full. 100,000 fit in the 1Gi it asks for.
- **What it's fed is only text.** A child process with its own memory and time limit reads each file, so a broken one costs itself. Nothing in a text is run or followed. A paragraph that plainly gives orders to an AI is found like any other, but Ask leaves it out, and says so.
- **In Ask the model only picks sentences;** none of its own words are shown. So it can't make anything up, but it can pick one that doesn't answer the question, and it doesn't add up or compare for you.
- **Backups:** `data` holds the database, the files as you dropped them, and an hourly copy of the database, three kept. A database that comes back damaged is set aside, never deleted, for the newest whole copy, and the page says so; notes and files are then private until you share them again. What you remove is out of the copies after three more of them.
- **When its disk is nearly full** it stops taking in, keeps fewer copies, and says so. Finding goes on.
- **Not read:** other office files (save them as PDF), pictures of text, pages that only a script fills, private repositories, PDF and Word files inside a repository.
- On storage that's a network share SQLite's write-ahead log may not work; Recall then runs without it, and a search can wait for a write.

## Developing

`src/src/` ships as it is; `src/src/public/` is the page, and `/?source=sample` shows it with no server behind it. With Bun 1.5.0:

```bash
RECALL_DATA=/tmp/recall bun recall/src/src/server.ts     # http://127.0.0.1:8080
bun test ./recall/src/test/                              # its tests, about a minute
bun recall/src/test/score.ts [host:port of embeddings]   # how well it finds, on the made-up library
bun recall/src/test/hostile-run.ts                       # every broken and hostile file, while someone searches
bun recall/src/test/scale.ts <folder>                    # 100,000 pieces: time and memory; fetches 210 MB into the folder once
sudo bun recall/src/test/full-disk.ts                    # its disk full to the last byte, on a small RAM disk
node recall/src/test/browser.mjs [folder]                # the main flow in a headless browser, with screenshots; needs Playwright
ci/pack recall                                           # then commit deploy/
```

After `npm install` in `recall/src/`: `npm run types` there checks the types, `node recall/src/test/clients.mjs` reads it with the real MCP clients, old and new, and `node recall/src/tools/embeddings.mjs` is a small real embedding model for `score.ts`.

`src/tools/` holds what made the parts that aren't written by hand: `vendor.sh` the PDF reader and the fonts, `tune.ts` the weights in `find.ts`, `picture.mjs` the picture above. `backup-growth.ts` says what each kind of change adds to a backup.

`src/test/library/` and its questions are made up. `questions.json` is what search is tuned on; nobody tunes on `questions-holdout.json`. The PDF reader in `src/src/vendor/pdfjs/` is Mozilla's, unchanged.
