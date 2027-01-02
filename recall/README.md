# recall

One place to find anything you've written, saved or pointed it at. Each thing stands on one of three shelves, named for who may read it: you alone, your own apps too, or everyone at home. A small server of our own on the stock `oven/bun` image: no library fetched, no image built, nothing sent anywhere but to the needs your env provides and the sites you add.

![The house, one of the three shelves of the sample library: About this home, what an app was asked to remember, and a web page, two notes and a PDF, some with a label](picture.webp)

## The three shelves

| Shelf | Who reads it | For |
| --- | --- | --- |
| **Mine** | You | What you keep to yourself |
| **My apps** | You, and the apps that work for you alone | Projects, work, things to look up |
| **The house** | Everyone at home, and the apps that talk to them | Bins, the Wi-Fi, recipes, who's who |

- **You choose the shelf as you save something,** beside Save. It starts as the one you're looking at, or else as Mine. Move puts it on another, with Undo, and whoever has it open sees that at once.
- **Set a password, under Settings.** Until you do, anyone on your network can read all three, and the page says so. With one, a device that's signed in shows all three and stays signed in. Every other one shows The house, where everyone at home can add things and put them right.
- **The house has two pages of its own,** at its top. "About this home" says who lives here and what matters, in at most 1,500 letters, because an app that talks with people has it in mind in every conversation. "Remembered" is what such an app was asked to write down, a line each, with when and the words it heard.

If you forget the password, this takes it away. Then anyone on your network can read everything until you set another, so do that at once:

```sh
kubectl --kubeconfig ~/.kube/jarvis-<env>.yaml -n app-recall exec deploy/recall -- rm /data/password
```

## What it does

- **Shows** what you have, the newest first: everything, or one shelf, one kind or one label of it. The shelves, Add and the search are there wherever you are.
- **Labels** are your own words on anything: type one on what's open, or on what you're adding, thirty files at once too. One that nothing has any more stays until you remove it, and you can remove one with all that has it. Nobody who can't read Mine sees the name of one that stands only there.
- **Lets an app write** where you ask it to. Its notes stand among yours with the app's own label, and the small plug on that says that Recall itself recognised the app: typing a name never makes one. Put that label on a note of your own, and the app may change it; take it off, and it can't any more.
- **Takes in** notes you write there; files you drop in, one by one or a whole folder (text, Markdown, HTML, PDF, Word; anything else is turned away at once, and nothing of it is kept); public GitHub repositories, or one folder of one; web pages by address. It looks at each repository and page again once a day, and one that didn't change costs a single request. A page that suddenly gives much less, such as a sign-in form, keeps the text it had.
- **Finds** as you type. A new text is found by its words at once, and by its meaning soon after, once the env's `embeddings` has read it. Each result shows the passage and where it's from, says what it lacks of what you typed, and opens at the spot.
- **Answers:** ask a question in the same box and it picks the sentences that answer it, word for word, each with what stands over and around it, or says that it isn't in here.
- **Ticks:** `- [ ]` in a note is a box. Tick it where you read it, and whoever has the note open sees it at once.
- **Brings back** what a note said before, its last ten versions, each with who wrote it, and notes and files you removed: with Undo right away, or from Settings. Both are kept for 30 days.
- **Says what it couldn't read:** a scan with no text, a locked PDF, a file cut short because it's huge.

## What an env provides

| Ask | Without it |
| --- | --- |
| `embeddings`: an OpenAI-compatible server with a model named `embeddings` | It finds by words alone, and forgives slips |
| `model`: an OpenAI-compatible server; the model's name is read from it | No answers to questions; everything else works |
| `cluster`: core's feature `cluster-read` | No app can save or change a note |
| `internet` | Notes and files work; repositories and pages can't be added |

```yaml
apps:
  recall:
    version: v0.5.0
    resources:          # more memory than the default, so the env says so too
      cpu: 500m
      memory: 1Gi
    grants:
      - internet
      - provide embeddings localai-voice:api
      - provide model llama-cpp:api
      - provide cluster cluster-read:http      # only where an app saves notes here
```

Where Switchboard runs, make the last one `provide model switchboard:chat`: someone is waiting for the answer, so it goes ahead of background jobs.

Recall asks a new model a few questions it knows the answers to, to learn how it wants to be asked and what it calls near. When the model behind the name changes it notices, and works out the meaning of everything again; words go on finding meanwhile.

## For your other apps

Three doors, each a named port that speaks the Model Context Protocol at any path. An app comes in by the one the env provides for a need of its own. It never says who it is, and can't ask for more.

| Grant, for a need called `knowledge` | Reads | Tools |
| --- | --- | --- |
| `provide knowledge recall:apps`, for an app that works for you alone | My apps and The house | `search`, `read`, `list`, `about` |
| `provide knowledge recall:apps-write`, for one that may write there too | The same | The same, and `save`, `change` |
| `provide knowledge recall:house`, for one that talks to everyone at home | The house | `search`, `read`, `list`, `about`, `remember`, `forget` |

- **Nothing from a shelf above comes out of a door,** nor of the page of someone who isn't signed in: no passage, no count, no hint. At `house` nothing even says that there are other shelves.
- **`save` makes a note on My apps, and `change` changes one that has the app's own label,** one passage at a time. Neither removes a note. To let an app save, give it `recall:apps-write`, and Recall `provide cluster cluster-read:http`: by the address a call comes from, the cluster says which app it is. That shows Recall the names and addresses of all that runs on your cluster.
- **Apps can't write any more once Recall is nine tenths full,** and say so, so there's always room for you.
- **`house` writes to "Told to Jarvis", as the page's "Remembered" is called there, and nowhere else.** `apps` only reads.
- **`search` and `list` can keep to one `label`,** and say which labels a note has.
- **At `house` a search also comes as data:** each passage with its kind, its date and `fit`, from 0 to 1. At 0.5 or more it's a match and less a guess.

## Good to know

- **It holds 200,000 pieces** of about 200 words, and says so when it's full. 100,000 fit in the 1Gi it asks for.
- **What it's fed is only text.** A child process with its own memory and time limit reads each file, so a broken one costs itself. Nothing in a text is run or followed. A paragraph that plainly gives orders to an AI is found like any other, but an answer leaves it out, and says so.
- **For an answer the model only picks sentences;** none of its own words are shown. So it can't make anything up, but it can pick one that doesn't answer the question, and it doesn't add up or compare for you.
- **Backups:** `data` holds the database, the files as you dropped them, and an hourly copy of the database, three kept. A database that comes back damaged is set aside, never deleted, for the newest whole copy, and the page says so. Something may have been moved to Mine since that copy, so both doors, and the page of anyone who isn't signed in, stay shut until you've looked the shelves over and opened them again with one tap. They hold what you removed too, until three copies after it's gone for good.
- **When its disk is nearly full** what was removed and earlier versions go first. Then it stops taking in, keeps fewer copies, and says so. Finding goes on.
- **From 0.2.0** you can go back as you like. What an earlier one doesn't know, such as labels, waits for the next. **From 0.1.0:** what was shared with other apps comes to My apps, and the rest to Mine. The port `mcp` is now `apps`. You can go back: 0.1.0 then shares what stood on My apps and The house, and asks for no password.
- **Not read:** other office files (save them as PDF), pictures, sound and video, scans without text, pages that only a script fills, private repositories, PDF and Word files inside a repository.
- On storage that's a network share SQLite's write-ahead log may not work; Recall then runs without it, and a search can wait for a write.

## Developing

`src/src/` ships as it is; `src/src/public/` is the page, and `/?source=sample` shows it with no server behind it. With Bun 1.5.0:

```bash
RECALL_DATA=/tmp/recall bun recall/src/src/server.ts     # http://127.0.0.1:8080
bun test ./recall/src/test/                              # its tests, about two minutes
bun recall/src/test/score.ts [host:port of embeddings]   # how well it finds, on the made-up library
bun recall/src/test/hostile-run.ts                       # every broken and hostile file, while someone searches
bun recall/src/test/scale.ts <folder>                    # 100,000 pieces: time and memory; fetches 210 MB into the folder once
bun recall/src/test/backup-growth.ts <folder>            # what each kind of change adds to a backup; fetches one archive into the folder once
sudo bun recall/src/test/full-disk.ts                    # its disk full to the last byte, on a small RAM disk
node recall/src/test/browser.mjs [folder]                # the main flow in a headless browser, with screenshots; needs Playwright
ci/pack recall                                           # then commit deploy/
```

After `npm install` in `recall/src/`: `npm run types` there checks the types, `node recall/src/test/clients.mjs` reads it with the real MCP clients, old and new, and `node recall/src/test/embeddings.mjs` is a small real embedding model for `score.ts`.

`src/tools/` holds what made the parts that aren't written by hand: `vendor.sh` the PDF reader and the fonts, `tune.ts` the weights in `find.ts`, `picture.mjs` the picture above.

`src/test/library/` and its questions are made up. `questions.json` is what search is tuned on; nobody tunes on `questions-holdout.json`. The PDF reader in `src/src/vendor/pdfjs/` is Mozilla's, unchanged.
