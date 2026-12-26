# paperless

Every bill, manual and warranty scanned once, then found by any word in it: [Paperless-ngx](https://docs.paperless-ngx.com), unchanged from upstream.

- **It reaches the apps you grant it and nothing else,** never the internet. So nothing typed into its settings, a paid service's address and key included, can send your documents out or cost you anything.
- **It can use your own model** to suggest a title, a sender and tags, and to answer "when does the dishwasher warranty end?". Without one, scanning, reading, search and its own suggestions work as ever.

## Turn it on

`<env>` is your env's name, and the commands run in your instance repository. If this is your env's first hosted app, do steps 1 and 2 of Jarvis's [Add a hosted app](https://github.com/gordoncooper/jarvis/blob/main/docs/add-a-hosted-app.md#turn-it-on-in-an-env) first: it turns app hosting on and starts `values/apps.yaml`.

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
  PAPERLESS_OCR_LANGUAGE: eng
  PAPERLESS_TIME_ZONE: Europe/Paris
```

```bash
jarvis encrypt --env <env> --folder app-paperless --name paperless-credentials <file>
```

| Key | What it is |
| --- | --- |
| `PAPERLESS_SECRET_KEY` | Signs sessions and the queue. Make it with `openssl rand -hex 32`. If it changes, everyone signs in again and uploads still waiting are dropped |
| `PAPERLESS_ADMIN_USER`, `PAPERLESS_ADMIN_PASSWORD` | The first login, made on the first start. After that they do nothing: change the password in Paperless |
| `PAPERLESS_OCR_LANGUAGE` | Optional. What your paper is written in: `eng`, `deu`, `fra`, `ita` or `spa`, or several, as in `deu+eng`. Other languages would have to be installed as root, so they aren't possible here |
| `PAPERLESS_TIME_ZONE`, and any other [Paperless setting](https://docs.paperless-ngx.com/configuration/) but those under `env` in `deploy/paperless.yaml` | Optional. Put each value in quotes: Kubernetes refuses a Secret with a bare `true` or `5` in it |

**2. List the app** in `envs/<env>/values/apps.yaml`:

```yaml
  paperless:
    version: v0.1.0
    resources: {cpu: 2300m, memory: 3328Mi}
```

**3.** `jarvis secrets --env <env>` makes its backup credential. Then `jarvis render --env <env>`, `jarvis validate`, commit and push.

It's at `https://paperless.apps.<dns suffix>`, about a minute after its pod starts. Your devices reach it as they do [any name of your env](https://github.com/gordoncooper/jarvis/blob/main/docs/quickstart.md#7-reach-it).

### Give it a model

Add either or both under the app's `grants`, naming apps your env lists:

```yaml
    grants:
      - provide model llama-cpp:api
      - provide embeddings localai-voice:api
```

Where Switchboard runs, make the first one `provide model switchboard:background`, so that what it asks gives way to anyone chatting.

| Grant | What it's for | Without it |
| --- | --- | --- |
| `provide model` | Suggestions, from an app with an OpenAI-compatible API whose model can call tools | AI is off, and **Suggest** uses what Paperless has learned from your own filing |
| `provide embeddings` | Questions about your documents, and suggestions that draw on similar ones. Needs `model` too, and a server that calls its embedding model `embeddings` | No answers to questions |

- **Suggestions:** open a document and press **Suggest**. For every new document, add a workflow with the trigger "Document Added" and the action "Apply AI Suggestions". It fills empty fields from the tags and senders you already have, unless you tell it to make new ones or to overwrite.
- **Questions:** the speech bubble at the top. Documents from before the grant are read in the following night, or at once with `python3 manage.py document_llmindex update` in the `paperless` container.
- **A model server that checks names** needs the model's name under Configuration → AI Settings → LLM Model. Leave the endpoints and keys there empty: what you type wins over the grants.
- **After the model behind `embeddings` changes,** answers come from the wrong documents or fail, and Paperless doesn't notice. Run `python3 manage.py document_llmindex rebuild` in the `paperless` container.
- **A server on your LAN** can be granted too, but Paperless isn't told its address. Type that under LLM Endpoint, as `http://<address>:<port>/v1`, and switch AI on there.

### Hear about a new document

With [ntfy](../ntfy/README.md) on, add `provide notify ntfy:http` to the grants. Then add a workflow with the trigger "Document Added" and the action "Webhook":

| Field | Value |
| --- | --- |
| Webhook url | `http://ntfy.app-ntfy.svc.cluster.local/home` |
| Webhook body | `{{ doc_title }} is in` |
| Webhook headers | `Title`: `Paperless` |

## Use it

- **Getting paper in:** the Upload button, or drop files anywhere on the page. A phone app puts Paperless in the phone's share sheet; [upstream lists some](https://github.com/paperless-ngx/paperless-ngx/wiki/Related-Projects). It takes PDFs, pictures and plain text. Word and other office files need two more servers, which this app doesn't ship.
- **Another person:** add them under Users & Groups. A document is its owner's alone until it's shared; Settings → Permissions shares new ones by default.
- **A forgotten password:**

  ```bash
  kubectl --kubeconfig ~/.kube/jarvis-<env>.yaml -n app-paperless exec -it deployment/paperless -c paperless -- python3 manage.py changepassword <name>
  ```

- **Changing the Secret:** sealing replaces all of it, so open it, change it, and seal it again with `--force`:

  ```bash
  umask 077
  SOPS_AGE_KEY_FILE=<age_key_file> "$(mise -C ~/.cache/jarvis/core/<tag>-<commit> which sops)" -d envs/<env>/secrets/app-paperless/paperless-credentials.sops.yaml > <file>
  ```

  Push it, and once it's applied, restart Paperless:

  ```bash
  kubectl --kubeconfig ~/.kube/jarvis-<env>.yaml -n app-paperless rollout restart deployment/paperless
  ```

## Its data

`data` holds the documents, the database and its hourly copies, and is backed up. `work` holds uploads that wait to be read, and isn't.

**A restart loses nothing but a very long scan.** Paperless first finishes the documents it is reading, for up to five minutes, and the rest wait. One that needs longer has to be uploaded again. After a power cut, the waiting ones are read within about an hour. The one or two it was reading may have to be uploaded again, and so may any from the last minute.

**A backup can catch the database half written.** So `db-copy`, beside Paperless, makes a safe copy every hour, checked by SQLite, and keeps three. Each time Paperless starts, `db-check` looks at the database. It mends a broken index, starts from the newest copy when more than that is broken, and says so in its log. What it replaced stays as `db.sqlite3.broken-<time>`, until you delete it.

**While no copy can be made,** the pod isn't Ready and `jarvis verify` warns, though the page stays up. `db-copy`'s log says why: `data` is full, or the database broke while Paperless ran. If it broke, restart Paperless within the hour (the second command below), and `db-check` does the rest. It leaves a copy alone that is over two hours older than the database, since going back would lose more than that. To use the newest copy anyway:

```bash
kubectl --kubeconfig ~/.kube/jarvis-<env>.yaml -n app-paperless exec deployment/paperless -c db-copy -- touch /usr/src/paperless/data/db-copies/use-newest
kubectl --kubeconfig ~/.kube/jarvis-<env>.yaml -n app-paperless rollout restart deployment/paperless
```

Whatever came after the copy is then missing, but its files aren't: step 3 below lists them.

### Restore a backup

A restore deletes everything added since that backup, the files included, so download what you want to keep first.

1. `jarvis restore --env <env> --namespace app-paperless --as-of <time, such as 2026-12-24T18:00:00+01:00>`. On a cluster that was rebuilt, leave out `--as-of` ([more](https://github.com/gordoncooper/jarvis/blob/main/docs/backups.md#restore-one-namespace)). If it ends in "stopped partway", Paperless was still finishing a document: run the same command again.
2. See whether `db-check` stepped in, before anything restarts:

   ```bash
   kubectl --kubeconfig ~/.kube/jarvis-<env>.yaml -n app-paperless logs deployment/paperless -c db-check
   ```

3. Make the search index again, since a backup can catch that half written too, and check the documents. The second command is for an env that grants `embeddings`, and makes the AI's index again:

   ```bash
   kubectl --kubeconfig ~/.kube/jarvis-<env>.yaml -n app-paperless exec deployment/paperless -c paperless -- python3 manage.py document_index reindex
   kubectl --kubeconfig ~/.kube/jarvis-<env>.yaml -n app-paperless exec deployment/paperless -c paperless -- sh -c 'rm -f ../data/llm_index/llmindex.db*; python3 manage.py document_llmindex update'
   kubectl --kubeconfig ~/.kube/jarvis-<env>.yaml -n app-paperless exec deployment/paperless -c paperless -- python3 manage.py document_sanity_checker
   ```

   If `db-check` stepped in, documents may be missing: all that came after the copy, where it went back to one. Their files are still there, and the last command lists each as an "Orphaned file". Fetch those under `originals/` and upload them again.

### Go back a version

A newer Paperless changes the database, and an older one may not read it. So take [a backup](https://github.com/gordoncooper/jarvis/blob/main/docs/backups.md#back-up-a-volume-now) before you upgrade. To go back:

1. Wait until nothing is being read, and upload nothing until the last step is done. Download what you added since that backup: the restore deletes it.
2. Set the old `version`, render, commit, push, and run `jarvis up --env <env>`. The old version has to be in place first, or the new one changes the restored database again.
3. `jarvis restore --env <env> --namespace app-paperless --as-of <time before the upgrade>`, then steps 2 and 3 of "Restore a backup".

## Limits

- **It reads two documents at a time,** and AI work from workflows and `embeddings` takes its turn among them. While a model server hangs, each new document with the "Apply AI Suggestions" workflow holds up one of the two for half an hour, so a pile of uploads can wait for hours. Nothing is lost.
- **A scan gets half an hour,** some 300 pages, and is then given up. Split a longer one.
- **A download of many documents is put together in memory.** Keep one under about 1 GB, or Paperless restarts.
- **Leave `resources` as they are.** More makes nothing faster, and the exact fit keeps a second pod from starting on the same database while the first is still stopping.
- **`data` can't be on a network share,** if your env uses its own storage class: SQLite's write-ahead log doesn't work there.
