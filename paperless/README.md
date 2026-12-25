# paperless

Every bill, manual and warranty scanned once, then found by any word in it: [Paperless-ngx](https://docs.paperless-ngx.com), upstream's image as it is, with Valkey beside it for its queue. Both run non-root with a read-only root filesystem, and it asks for no risky grant.

- **Your documents stay on your cluster.** It asks for no internet, so nothing it holds can leave, and nothing it does can cost you anything. That holds even when someone types a paid service's address or key into its settings.
- **It can use your own model,** to suggest a title, a sender and tags, and to answer "when does the dishwasher warranty end?". Without one, scanning, reading, search and its own suggestions work as ever.

## Turn it on

`<env>` is your env's name, and the commands run in your instance repository.

**1. Seal its Secret.** The pod waits until it's there. Write this outside the repository with mode `0600`, seal it, then delete it:

```yaml
apiVersion: v1
kind: Secret
metadata:
  name: paperless-credentials
  namespace: app-paperless
stringData:
  PAPERLESS_SECRET_KEY: '<the key>'
  PAPERLESS_ADMIN_USER: '<your name>'
  PAPERLESS_ADMIN_PASSWORD: '<your password>'
```

```bash
jarvis encrypt --env <env> --folder app-paperless --name paperless-credentials <file>
```

| Key | What it is |
| --- | --- |
| `PAPERLESS_SECRET_KEY` | Signs sessions and the queue. Make it with `openssl rand -hex 32`. If it changes, everyone signs in again and uploads still waiting are dropped |
| `PAPERLESS_ADMIN_USER`, `PAPERLESS_ADMIN_PASSWORD` | The first login, made on the first start. After that they do nothing: change the password in Paperless |
| Any other [Paperless setting](https://docs.paperless-ngx.com/configuration/) | Optional, such as `PAPERLESS_TIME_ZONE: Europe/Paris`. One that `deploy/paperless.yaml` sets can't be changed here |

**2. List the app** in `envs/<env>/values/apps.yaml`:

```yaml
apps:
  paperless:
    version: v0.1.0
    resources: {cpu: 2300m, memory: 2304Mi}
    grants:
      - provide model llama-cpp:api     # or switchboard:background, so it waits behind your chats
```

| Grant | What it's for | Without it |
| --- | --- | --- |
| `provide model <app>:<port>` | AI suggestions, from any OpenAI-compatible server whose model can call tools | AI is off. The **Suggest** button uses what Paperless has learned from your own filing |
| `provide embeddings <app>:<port>` | Questions about your documents, and suggestions that draw on similar ones, from any server with `/v1/embeddings`. It needs `model` too, and one choice in Paperless ([below](#questions-about-your-documents)) | No answers to questions |

**3.** `jarvis secrets --env <env>` makes its backup credential. Then `jarvis render --env <env>`, commit and push.

It's at `https://paperless.apps.<dns suffix>`, about a minute after its pod starts.

## Getting paper in

- **In the browser:** the Upload button, or drop files anywhere on the page.
- **From a phone:** a Paperless app puts it in the phone's share sheet. Sign in with the same address, name and password. The phone has to trust your env's certificate authority, `envs/<env>/ca.crt`.
- **Languages:** it reads English until you say otherwise under Configuration → OCR Settings → Language: `deu`, or `deu+eng` for both. The image reads `eng`, `deu`, `fra`, `ita` and `spa`. Others would have to be installed as root when it starts, so they aren't possible here.

It takes PDFs, pictures and plain text. Word and other office files need two more servers that this app doesn't ship.

## Suggestions and questions

Open a document and press **Suggest**. To have it done to every new document, add a workflow in Paperless with the action "Apply AI suggestions".

If your model server holds more than one model, name the one to use under Configuration → AI Settings → LLM Model.

### Questions about your documents

Once `embeddings` is granted, go to Configuration → AI Settings, set **LLM Embedding Backend** to `openai-like` and **LLM Embedding Model** to the model's name on that server, and save. Paperless reads through what it has, and then the speech bubble at the top answers questions.

Leave the endpoint and key fields empty. The addresses come from the grants, and one typed here would win over them.

## Its data

| Volume | Holds | Backed up |
| --- | --- | --- |
| `data` | The documents, the database and its hourly copies | Yes |
| `work` | Uploads that wait to be read, and the queue that names them | No |

**A restart or an upgrade loses nothing.** Paperless first finishes the document it is reading, if that takes less than five minutes, and the rest wait in `work`. After a power cut the waiting ones are read within about an hour, and the one it was reading has to be uploaded again.

**A backup copies files while Paperless writes,** so the database in it can be broken. So `db-copy`, beside Paperless, makes a safe copy every hour in `data/db-copies/` and keeps three, each one checked by SQLite. When Paperless starts on a database that fails that check, `db-check` puts the newest copy in its place, keeps the broken one as `db.sqlite3.broken`, and says so:

```bash
kubectl --kubeconfig ~/.kube/jarvis-<env>.yaml -n app-paperless logs deployment/paperless -c db-check
```

It prints nothing when the database was sound. If it did step in, this lists the files of any document added after that copy, to upload again from `media/documents/originals/`:

```bash
kubectl --kubeconfig ~/.kube/jarvis-<env>.yaml -n app-paperless exec deployment/paperless -c paperless -- python3 manage.py document_sanity_checker
```

If your env uses its own storage class, `data` can't be on a network share: SQLite's write-ahead log doesn't work there.

## Upgrading

Move the image in `deploy/paperless.yaml`, version and digest together, in all three places, read [the release notes](https://docs.paperless-ngx.com/changelog/), and bump `VERSION`. Paperless moves its database to the new version itself, and rebuilds its search index when it has to, so a start can take longer.

To go back, set the old version in the env and restore the data from before: `jarvis restore --env <env> --namespace app-paperless --as-of <time before the upgrade>`. An older Paperless can't read a newer one's database.
