# localai

One [LocalAI](https://localai.io) 5.3.1 server that your other apps call for speech, pictures, embeddings and a small chat model, in OpenAI's API. It runs on an NVIDIA card or on a CPU, and the env's entry names its models.

## Turn it on

Add one of these entries to `apps:` in `envs/<env>/values/apps.yaml`, then render and push as for [any app](https://github.com/gordoncooper/jarvis/blob/main/docs/add-a-hosted-app.md).

**Everything on one 8 GB card.** The first start downloads 17 GB. The env needs the feature `gpu`, and `<node>` is the card's node, by its name in the inventory.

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

That fills the card. `chat`, a larger voice or a second voice on the card doesn't fit beside it, and a copy takes a whole card, so those go on another.

**On a CPU.** The first start downloads 4 GB. The grant `gpu` is there because the app's file asks for a card; this copy never takes one.

```yaml
apps:
  localai:
    version: v0.2.0
    resources: {cpu: "1", memory: 8Gi}
    grants: [gpu, internet]
    values:
      models: [chat, embeddings, transcribe, speak]
```

What stands behind a name can get better with a version of this app, and your entry stays as it is.

## Let an app call it

In that app's entry, grant one of the `needs` its file names: `provide <need> localai:api`. Jarvis passes the app the address, `localai.app-localai.svc.cluster.local:8080`. The API starts at `/v1` and has no key. The app asks for a model by its name:

| `model` | Call | Good to know |
| --- | --- | --- |
| `transcribe` | `POST /v1/audio/transcriptions` | Parakeet v3 (by NVIDIA, CC BY 4.0). Any sound file ffmpeg reads, up to 100 MB. Not with `stream: true` |
| `speak` | `POST /v1/audio/speech` | On a card Qwen3-TTS 0.6B, and Kokoro on the CPU when that fails. On a CPU Kokoro alone, since Qwen speaks slower than it plays there |
| `embeddings` | `POST /v1/embeddings` | Qwen3-Embedding 0.6B. Texts of up to 4,095 tokens, 1,024 numbers back. One text over the limit fails the whole call |
| `picture` | `POST /v1/images/generations` | FLUX.2 klein 4B, for a card. Ask for `response_format: b64_json`. Over 512×512 there can be faint seams |
| `picture` | `POST /v1/images/edits` | Changes a picture you send: a form with `image`, `prompt`, `size` and `response_format` |
| `chat` | `POST /v1/chat/completions` | Qwen3.5 2B |

All but Parakeet are Apache 2.0. For `speak`:

```json
{"model": "speak", "input": "The kettle has just boiled.", "stream": true, "params": {"max_new_tokens": "70"}}
```

- **Name no `voice`.** One that Qwen doesn't have gives a 200 without sound, and Kokoro then answers everyone for a minute. Hermes names one until its next version, so on a card give it one of Qwen's: `config.tts.openai: {model: speak-qwen, voice: /voices/june.wav}` in its entry.
- **Take a WAV without sound as a failure.** A streamed one never says how long it is.
- **Send `stream: true`.** Qwen's sound comes while it speaks, Kokoro's when all of it is spoken. Without it, requests that overlap can share a file.
- **Send a limit.** Qwen can miss the end of a sentence and go on, for up to 164 seconds. Everyone else waits, and hanging up doesn't stop it. A second of sound takes 12.5 of `max_new_tokens`; 20, and 9 for each word, is about twice what's needed. Leave the temperature as it is, too: the one time this was seen, it had been lowered to 0.3.
- **Send a sentence at a time,** never an empty text, with decimals and prices in words. To Kokoro every full stop ends a sentence, the one in 21.5 too.

**On a card, `/v1/models` lists `speak-qwen` and `speak-kokoro` too,** in no fixed order. Bench, Jarvis out loud, Recall and Town take the first chat model they find there, and until their next versions that can be one of these two. Give them another model server for `chat`.

## Choose a voice

`GET /v1/audio/voices` lists them. Ask for the `model` a voice is listed under, with its `name` as `voice`, and its `language` if it has one. When that fails, `speak` still answers.

- **Qwen** has Wren, June, Silas, Edmund and Uncle Fu, as `/voices/wren.wav` and so on. None is a real person: two were made from a description, two from Kokoro's voices, and Uncle Fu is one of Qwen's own ([how](src/tools/voices.py)).
- **Kokoro** lists nine of [its voices](https://huggingface.co/hexgrad/Kokoro-82M/blob/main/VOICES.md), with Silas and Edmund as blends, and speaks the others too. The British ones need the language `en`: `en-gb` gives silence.

Who `speak` is, on each engine, is one line under `values`. As it comes:

```yaml
      voices: {qwen: wren, kokoro: af_heart}
```

## Add a voice of your own

Qwen speaks like the clip it's given. Record somebody who has said yes, for 10 to 15 seconds in a quiet room, talking the way the voice should. The clip is a secret of your env's, so it goes into no repository but sealed:

```bash
ffmpeg -i recording.m4a -t 15 -ac 1 -ar 24000 anna.wav
(umask 077; kubectl create secret generic localai-voices -n app-localai --from-file=anna.wav --dry-run=client -o yaml > voices.yaml)
jarvis secrets encrypt --env <env> --folder app-localai --name localai-voices voices.yaml && rm voices.yaml
```

Then name it. `own` puts it on the list, and `qwen` makes it the voice of `speak`:

```yaml
      voices: {qwen: anna, own: [anna]}
```

The Secret holds 20 seconds in all, so two voices get 10 each. Restart the pod after you change a recording.

## Bring your own models

- **Change a line of one of these** by naming it in a map: `- {name: embeddings, context_size: 8192}`. A list in it, such as `options`, is replaced whole. On a card, name `speak-qwen` or `speak-kokoro` beside `speak`.
- **Write one out** with its `backend`, as LocalAI's own [model config](https://localai.io/docs/models/model-configuration/). Each file under `download_files` needs an https address, its sha256, and a folder of its own, or LocalAI lists it as a model. An archive isn't unpacked.
- **Keep the name,** and no app needs a change. Paperless is the exception: after another model goes behind `embeddings`, run `python3 manage.py document_llmindex rebuild` in its `paperless` container.
- **A bigger one** needs more memory in the entry's `resources` and in the container's `limits`. One that chats also keeps up to 8 GiB of past prompts, unless its option `cache_ram` says less.
- **What no model names is deleted,** once the new files are in. The volume isn't backed up.

A backend that the app doesn't pin needs its pin from [upstream's tags](https://quay.io/repository/go-skynet/local-ai-backends?tab=tags), of the same release. Without `cuda13` it runs on the CPU even beside a card. Move it whenever you move `version`: nothing warns when it stays behind.

```yaml
      backends:
        whisper:
          cpu: v5.3.1-cpu-whisper@sha256:<digest>
          cuda13: v5.3.1-gpu-nvidia-cuda-13-whisper@sha256:<digest>
```

## When it isn't Ready

A pod that stays `Pending` waits for its card, or for memory. Otherwise one of these says why:

```bash
export KUBECONFIG=~/.kube/jarvis-<env>.yaml
kubectl -n app-localai logs deploy/localai -c downloads    # a file it can't get, or that isn't the one pinned
kubectl -n app-localai logs deploy/localai --previous      # a model that can't load
kubectl -n app-localai describe pod | tail                 # a voice that makes no sound
```

Only `picture` can still fail once it's Ready, because it reads its files when it draws. The caller hears "inference failed", and the reason is at the end of this:

```bash
kubectl -n app-localai exec deploy/localai -- curl -s localhost:8080/api/backend-logs/picture
```

## What it keeps to itself

- **After the first start it downloads nothing** until you change a model or move `version`, so you can take the grant `internet` away between those. A volume made again on another node needs it too.
- **Only the API answers.** LocalAI's web page, settings, galleries, add-ons, chats and knowledge base are off, and its models are read-only, which it warns about in its log.
- **Let in only apps you trust.** One can stop a model, have this server send requests for it, or speak in any voice here. It could also fetch what's kept for a while: for an hour, each answer in sound or pictures (not of speech with `stream: true`) and each `/v1/responses` exchange; until the pod is replaced, the prompts of pictures and of `/v1/completions`, a recording it was reading when it crashed, and a picture whose caller hung up.

## How fast

| | On an 8 GB card | On two cores of a CPU |
| --- | --- | --- |
| Five seconds of speech to text | Under 0.1 s | 1.7 s |
| `speak`, 6 words or 16, to its first sound | 0.3 s, or 0.4 s while it draws. From Kokoro 0.7 s and 1.9 s | 1.1 s, 3.5 s |
| `picture` at 1024×1024 | 16 s, or 23 s while it speaks. To change one, 28 s | |
| `embeddings`, a question or 200 words | | 0.1 s, 1.3 s |
| `chat`, a short question | | First word after 0.6 s, then 14 words a second |
| `chat`, a prompt of 1,500 tokens | | First word after 20 s |

The CPU entry uses 2.9 GiB of memory at rest, and up to 4.8 GiB after a long session.
