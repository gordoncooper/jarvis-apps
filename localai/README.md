# localai

One [LocalAI](https://localai.io) 5.3.1 server that your other apps call for speech, pictures, embeddings and a small chat model, in OpenAI's API. It runs on an NVIDIA card or on a CPU. The env's entry names its models.

## Turn it on

Add one of these entries to `apps:` in `envs/<env>/values/apps.yaml`, then render and push as for [any app](https://github.com/gordoncooper/jarvis/blob/main/docs/add-a-hosted-app.md).

**On a card of 8 GB,** four models. It downloads 17 GB at its first start. The env needs the feature `gpu`, and `<node>` is the card's node, by its name in the inventory.

```yaml
apps:
  localai:
    version: v0.2.0
    resources: {cpu: "1", memory: 16Gi}
    grants:
      - gpu 8G <node>
      - internet
    values:
      controllers:
        localai:
          containers:
            localai:
              resources:
                limits: {cpu: "4", memory: 16Gi, nvidia.com/gpu: 1}
      models: [transcribe, speak, embeddings, picture]
```

These four fill the card, and nothing else fits beside them: not `chat`, no larger voice, no second engine on the card. A copy takes a whole card, so what doesn't fit goes on another.

**On a CPU,** after a download of 4 GB. The grant `gpu` is there because the app's file asks for a card; this copy never takes one.

```yaml
apps:
  localai:
    version: v0.2.0
    grants: [gpu, internet]
    values:
      models: [chat, embeddings, transcribe, speak]
```

| Name | On a card | On a CPU |
| --- | --- | --- |
| `transcribe` | Parakeet v3 (by NVIDIA, CC BY 4.0) | The same, smaller |
| `speak` | Qwen3-TTS 0.6B, with Kokoro on the CPU to stand in for it | Kokoro alone, because Qwen speaks slower than it plays there |
| `embeddings` | Qwen3-Embedding 0.6B | The same |
| `picture` | FLUX.2 klein 4B. Upstream warns that a picture over 512×512 can have faint seams | Not tried |
| `chat` | Qwen3.5 2B | The same |

All but Parakeet are Apache 2.0. A later version of this app may bring better ones under the same names.

## Let an app call it

In that app's entry, grant one of the `needs` its file names: `provide <need> localai:api`. Jarvis passes the app the address, `localai.app-localai.svc.cluster.local:8080`. The API starts at `/v1` and has no key. The app asks for a model by its name:

| `model` | Call | Good to know |
| --- | --- | --- |
| `transcribe` | `POST /v1/audio/transcriptions` | Any sound file ffmpeg reads, up to 100 MB. Not with `stream: true` |
| `speak` | `POST /v1/audio/speech` | See below |
| `embeddings` | `POST /v1/embeddings` | Texts of up to 4,095 tokens, 1,024 numbers back. One text over the limit fails the whole call |
| `picture` | `POST /v1/images/generations` | Ask for `response_format: b64_json` |
| `picture` | `POST /v1/images/edits` | Changes a picture you send: a form with `image`, `prompt`, `size` and `response_format` |
| `chat` | `POST /v1/chat/completions` | See the last line of this part |

```bash
curl http://localai.app-localai.svc.cluster.local:8080/v1/audio/speech -o said.wav -H 'content-type: application/json' \
  -d '{"model": "speak", "input": "The kettle has just boiled.", "stream": true, "params": {"max_new_tokens": "70"}}'
```

For `speak`:

- **Name no `voice`.** One that Qwen doesn't have gives a 200 without sound, and Kokoro then answers everyone for a minute. For a certain voice, ask its engine (below).
- **Take a WAV without sound as a failure,** and ask again.
- **Send `stream: true`.** Qwen's sound then comes while it speaks, Kokoro's once all of it is spoken. Without it, requests that overlap can share a file. The answer is WAV, with no length in its header.
- **Send a limit,** or a sentence that misses its end goes on for up to 164 seconds. Everyone else waits, and hanging up doesn't stop it. A second of sound is 12.5 of `max_new_tokens`, so twice what a sentence needs is about 20 and 9 for each word. Leave the temperature alone: a lower one makes this happen.
- **Send a sentence at a time,** never an empty text, with decimals and prices in words. To Kokoro every full stop ends a sentence, the one in 21.5 too.

`/v1/models` lists all of a copy's models in no fixed order, on a card also `speak-qwen` and `speak-kokoro`. An app that takes the first chat model it finds there may take one of those two: Bench, Jarvis out loud, Recall and Town do until their next versions. Give such an app a copy that has `chat` alone.

## Choose a voice

`GET /v1/audio/voices` lists each engine's voices. To have one of them, ask for the `model` it's listed under, with its `name` as `voice`, and its `language` if it has one. If that fails, ask `speak`, which nearly always answers.

| Engine | Voices |
| --- | --- |
| `speak-qwen` | Wren, June, Silas, Edmund and Uncle Fu, as `/voices/wren.wav` and so on |
| `speak-kokoro`, or `speak` on a CPU | Those of [Kokoro's](https://huggingface.co/hexgrad/Kokoro-82M/blob/main/VOICES.md) that we like best, and Silas and Edmund as blends. It speaks its others too, unlisted. British ones need the language `en`: `en-gb` gives silence |

**To change who `speak` is,** name one for each engine under `values`. These are the defaults:

```yaml
      voices: {qwen: wren, kokoro: af_heart}
```

No voice here is a real person's. Wren and June were made from a description, Silas and Edmund from Kokoro's voices, and Uncle Fu is one of Qwen's own ([how](src/tools/voices.py)).

## Add a voice of your own

Qwen speaks like the clip it's given, accent included. Record someone who has said yes, for 10 to 15 seconds in a quiet room, talking as the voice should sound. Such a clip is a secret of the env's: keep it out of every repository, unless it's sealed.

```bash
ffmpeg -i recording.m4a -t 15 -ac 1 -ar 24000 anna.wav
(umask 077; kubectl create secret generic localai-voices -n app-localai --from-file=anna.wav --dry-run=client -o yaml > voices.yaml)
jarvis secrets encrypt --env <env> --folder app-localai --name localai-voices voices.yaml && rm voices.yaml
```

Then name it, and render and push:

```yaml
      voices: {qwen: anna, own: [anna]}
```

`own` lists it, and `qwen` makes it the voice of `speak`. A Secret holds 20 seconds in all, so two voices get 10 each. After a new recording under the same name, restart the pod.

## Models of your own

- **Change a line of one:** `- {name: embeddings, context_size: 8192}` in `models` takes the rest from the app. A list, such as `options`, is replaced whole. On a card, `speak` is three models: change `speak-qwen` or `speak-kokoro` by naming it beside `speak`.
- **Bring another:** with a `backend`, an entry of `models` is one of LocalAI's own [model configs](https://localai.io/docs/models/model-configuration/). Each file under `download_files` needs an https address and its sha256, which Hugging Face shows on the file's page. Give files a folder of their own, or LocalAI lists the loose ones as models. An archive isn't unpacked.
- **Keep the names,** and no app needs a change. Paperless is the exception: after another model goes behind `embeddings`, run `python3 manage.py document_llmindex rebuild` in its `paperless` container.
- **A bigger model** needs more memory in two places: the entry's `resources`, and `limits.memory` under the container's `resources`. One that chats also keeps up to 8 GiB of past prompts, unless its option `cache_ram` says less.
- **What no model names is deleted,** backends too, once the new files are in. The volume isn't backed up.

A backend the app doesn't pin needs its own pin beside `models`, from [upstream's tags](https://quay.io/repository/go-skynet/local-ai-backends?tab=tags) for the same release. Without `cuda13`, it runs on the CPU even beside a card. Move it whenever you move `version`: nothing warns when it stays behind.

```yaml
      backends:
        whisper:
          cpu: v5.3.1-cpu-whisper@sha256:<digest>
          cuda13: v5.3.1-gpu-nvidia-cuda-13-whisper@sha256:<digest>
```

## When it isn't Ready

A pod that stays `Pending` waits for its card, or for memory. Otherwise one of these says why, and it starts again until it's fixed:

```bash
export KUBECONFIG=~/.kube/jarvis-<env>.yaml
kubectl -n app-localai logs deploy/localai -c downloads    # a file or a clip it can't get, or that isn't the one pinned
kubectl -n app-localai logs deploy/localai --previous      # a model that can't load
kubectl -n app-localai describe pod | tail                 # a voice that's silent
```

Ready means every model is loaded and each engine has spoken. `picture` alone reads its files when it draws, so one that's too big for its card fails there. The caller only hears "inference failed"; the reason is at the end of this:

```bash
kubectl -n app-localai exec deploy/localai -- curl -s localhost:8080/api/backend-logs/picture
```

## What it keeps to itself

- **After the first start it downloads nothing** until you change a model or move `version`, so you can take the grant `internet` away between those. A volume made again on another node needs it too.
- **Only the API answers.** LocalAI's web page, settings, galleries, add-ons, chats and knowledge base are off, and its models are read-only, which it warns about in its log.
- **Let in only apps you trust.** One can stop a model, have this server send requests for it, or speak in any voice here.
- **It keeps some of what passes through, for a while,** and any app you let in could fetch it. For about an hour: a file of each answer in sound or pictures (not of speech with `stream: true`), and each `/v1/responses` exchange. Until the pod is replaced: the prompt of a picture or of `/v1/completions`, in a log, a recording it was reading when it crashed, and a picture whose caller hung up.

## How fast

| What | On an 8 GB card | On two cores of a CPU |
| --- | --- | --- |
| A five-second clip to text | under 0.1 s | 1.7 s |
| `speak`, 6 words or 16, to its first sound | 0.3 s for both, 0.4 s while a picture is drawn | 1.1 s, 3.5 s |
| Kokoro in its place | 0.7 s, 1.9 s | |
| `picture`, 1024×1024 | 16 s, or 23 s while it speaks. Changing one takes 28 s | |
| `embeddings`, a question, or 200 words | | 0.1 s, or 1.3 s |
| `chat`, a short question | | First word after 0.6 s, then 14 words a second |
| `chat`, a prompt of 1,500 tokens | | First word after 20 s |

The CPU entry uses 2.9 GiB of memory at rest, and up to 4.8 GiB after a long session.
