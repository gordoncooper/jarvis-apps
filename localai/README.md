# localai

One [LocalAI](https://localai.io) 5.3.1 server that your other apps call for speech, pictures, embeddings and small chat models, in OpenAI's API. It runs on an NVIDIA card or on a CPU. The env's `values` pick its models.

## Turn it on

Add one of these entries to `apps:` in `envs/<env>/values/apps.yaml`, then render and push as for [any app](https://github.com/gordoncooper/jarvis/blob/main/docs/add-a-hosted-app.md). The first start downloads the server and its models: about 4 GB on a CPU, 8 GB for speech on a card, 10 GB for pictures.

On a card, the env needs the feature `gpu`, and `<node>` is the card's node, by its name in the inventory. A copy takes a whole card, so speech and pictures need one each. On a CPU, a copy needs the grant `gpu` too, because the app's file asks for a card, but it never takes one.

### Speech on a card

A card of 8 GB is enough. Parakeet v3 (by NVIDIA, CC BY 4.0) and Qwen3-Embedding 0.6B on the card, Kokoro on the CPU.

```yaml
apps:
  localai-voice:
    app: localai
    version: v0.1.2
    resources: {cpu: "1", memory: 8Gi}
    grants:
      - gpu 8G <node>
      - internet
    values:
      controllers:
        localai:
          containers:
            localai:
              resources:
                limits:
                  cpu: "4"
                  nvidia.com/gpu: 1
      models:
        - name: transcribe
          backend: parakeet-cpp
          known_usecases: [transcript]
          parameters:
            model: parakeet/tdt-0.6b-v3-f16.gguf
          options: ["vad_model:parakeet/silero-vad-f16.gguf"]
          download_files:
            - filename: parakeet/tdt-0.6b-v3-f16.gguf
              uri: https://huggingface.co/mudler/parakeet-cpp-gguf/resolve/07a08a3a405d20c5434b9a1442f6e6cf571f57ad/tdt-0.6b-v3-f16.gguf
              sha256: 8ba47343e1e919895aca90e099150a01ed203ee0942d8ed31e27295efc5abb22
            - filename: parakeet/silero-vad-f16.gguf
              uri: https://huggingface.co/mudler/parakeet-cpp-gguf/resolve/07a08a3a405d20c5434b9a1442f6e6cf571f57ad/silero-vad-f16.gguf
              sha256: 8160489282352accc0e95925c2f6bf3d76fb8f7bccdce5c7e46808cb15e8443c
        - name: speak
          backend: kokoros
          known_usecases: [tts]
          parameters:
            model: kokoro/kokoro-v1.0.onnx
            voice: af_heart
          options: ["lang_code:en-us"]
          download_files:
            - filename: kokoro/kokoro-v1.0.onnx
              uri: https://github.com/thewh1teagle/kokoro-onnx/releases/download/model-files-v1.0/kokoro-v1.0.onnx
              sha256: 7d5df8ecf7d4b1878015a32686053fd0eebe2bc377234608764cc0ef3636a6c5
            - filename: kokoro/voices-v1.0.bin
              uri: https://github.com/thewh1teagle/kokoro-onnx/releases/download/model-files-v1.0/voices-v1.0.bin
              sha256: bca610b8308e8d99f32e6fe4197e7ec01679264efed0cac9140fe9c29f1fbf7d
        - name: embeddings
          backend: llama-cpp
          known_usecases: [embeddings]
          embeddings: true
          context_size: 4096
          parameters:
            model: qwen3-embedding-0.6b/Qwen3-Embedding-0.6B-Q8_0.gguf
          download_files:
            - filename: qwen3-embedding-0.6b/Qwen3-Embedding-0.6B-Q8_0.gguf
              uri: https://huggingface.co/Qwen/Qwen3-Embedding-0.6B-GGUF/resolve/370f27d7550e0def9b39c1f16d3fbaa13aa67728/Qwen3-Embedding-0.6B-Q8_0.gguf
              sha256: 06507c7b42688469c4e7298b0a1e16deff06caf291cf0a5b278c308249c3e439
```

### Pictures on a card

A card of 8 GB is enough. FLUX.2 klein 4B (Apache 2.0), in four steps. It keeps in the pod's memory what the card isn't using. A picture larger than 512×512 is finished in tiles, so that a large one fits the card too. Upstream warns that tiles can leave faint seams.

```yaml
apps:
  localai-studio:
    app: localai
    version: v0.1.2
    resources: {cpu: "1", memory: 10Gi}
    grants:
      - gpu 8G <node>
      - internet
    values:
      controllers:
        localai:
          containers:
            localai:
              resources:
                limits:
                  cpu: "4"
                  memory: 10Gi
                  nvidia.com/gpu: 1
      models:
        - name: picture
          backend: stablediffusion-ggml
          known_usecases: [image]
          parameters:
            model: flux.2-klein-4b/flux-2-klein-4b-Q4_0.gguf
          step: 4
          cfg_scale: 1
          options:
            - diffusion_model
            - vae_path:flux.2-klein-4b/flux2-vae.safetensors
            - llm_path:flux.2-klein-4b/Qwen3-4B-Q4_K_M.gguf
            - sampler:euler
            - offload_params_to_cpu:true
            - vae_tiling:true
            - vae_tile_size:512
          download_files:
            - filename: flux.2-klein-4b/flux-2-klein-4b-Q4_0.gguf
              uri: https://huggingface.co/leejet/FLUX.2-klein-4B-GGUF/resolve/3b1f5a9dc3abb32238b053aeb3d823c30afdacbd/flux-2-klein-4b-Q4_0.gguf
              sha256: d1023499ef3f2f82ff7c50e6778495195c1b6cc34835741778868428111f9ff4
            - filename: flux.2-klein-4b/flux2-vae.safetensors
              uri: https://huggingface.co/Comfy-Org/Flux-2-Klein-4B/resolve/5b3abca5c0dc1ecd4eaf3340868d09063fc1c965/split_files/vae/flux2-vae.safetensors
              sha256: 868fe7b343cc8f3a19dbcfcafbc3d5f888802be3f89bd81b65b3621a066ce8f3
            - filename: flux.2-klein-4b/Qwen3-4B-Q4_K_M.gguf
              uri: https://huggingface.co/unsloth/Qwen3-4B-GGUF/resolve/22c9fc8a8c7700b76a1789366280a6a5a1ad1120/Qwen3-4B-Q4_K_M.gguf
              sha256: f6f851777709861056efcdad3af01da38b31223a3ba26e61a4f8bf3a2195813a
```

### A small one on a CPU

Qwen3.5 2B to chat with, and the speech and embeddings above.

```yaml
apps:
  localai:
    version: v0.1.2
    resources: {cpu: "1", memory: 8Gi}
    grants:
      - gpu
      - internet
    values:
      models:
        - name: chat
          backend: llama-cpp
          known_usecases: [chat]
          context_size: 8192
          reasoning_effort: none
          parameters:
            model: qwen3.5-2b/Qwen3.5-2B-Q4_K_M.gguf
          options:
            - use_jinja:true
            - cache_ram:1024
          template:
            use_tokenizer_template: true
          function:
            grammar:
              disable: true
          download_files:
            - filename: qwen3.5-2b/Qwen3.5-2B-Q4_K_M.gguf
              uri: https://huggingface.co/unsloth/Qwen3.5-2B-GGUF/resolve/f6d5376be1edb4d416d56da11e5397a961aca8ae/Qwen3.5-2B-Q4_K_M.gguf
              sha256: aaf42c8b7c3cab2bf3d69c355048d4a0ee9973d48f16c731c0520ee914699223
        - name: embeddings
          backend: llama-cpp
          known_usecases: [embeddings]
          embeddings: true
          context_size: 4096
          parameters:
            model: qwen3-embedding-0.6b/Qwen3-Embedding-0.6B-Q8_0.gguf
          download_files:
            - filename: qwen3-embedding-0.6b/Qwen3-Embedding-0.6B-Q8_0.gguf
              uri: https://huggingface.co/Qwen/Qwen3-Embedding-0.6B-GGUF/resolve/370f27d7550e0def9b39c1f16d3fbaa13aa67728/Qwen3-Embedding-0.6B-Q8_0.gguf
              sha256: 06507c7b42688469c4e7298b0a1e16deff06caf291cf0a5b278c308249c3e439
        - name: transcribe
          backend: parakeet-cpp
          known_usecases: [transcript]
          parameters:
            model: parakeet/tdt-0.6b-v3-q8_0.gguf
          options: ["vad_model:parakeet/silero-vad-f16.gguf"]
          download_files:
            - filename: parakeet/tdt-0.6b-v3-q8_0.gguf
              uri: https://huggingface.co/mudler/parakeet-cpp-gguf/resolve/07a08a3a405d20c5434b9a1442f6e6cf571f57ad/tdt-0.6b-v3-q8_0.gguf
              sha256: 4d69a4a6683f4f2d952bad794c1357ca6eb628027695b4699c5a9ad4cd07d757
            - filename: parakeet/silero-vad-f16.gguf
              uri: https://huggingface.co/mudler/parakeet-cpp-gguf/resolve/07a08a3a405d20c5434b9a1442f6e6cf571f57ad/silero-vad-f16.gguf
              sha256: 8160489282352accc0e95925c2f6bf3d76fb8f7bccdce5c7e46808cb15e8443c
        - name: speak
          backend: kokoros
          known_usecases: [tts]
          parameters:
            model: kokoro/kokoro-v1.0.onnx
            voice: af_heart
          options: ["lang_code:en-us"]
          download_files:
            - filename: kokoro/kokoro-v1.0.onnx
              uri: https://github.com/thewh1teagle/kokoro-onnx/releases/download/model-files-v1.0/kokoro-v1.0.onnx
              sha256: 7d5df8ecf7d4b1878015a32686053fd0eebe2bc377234608764cc0ef3636a6c5
            - filename: kokoro/voices-v1.0.bin
              uri: https://github.com/thewh1teagle/kokoro-onnx/releases/download/model-files-v1.0/voices-v1.0.bin
              sha256: bca610b8308e8d99f32e6fe4197e7ec01679264efed0cac9140fe9c29f1fbf7d
```

## Let an app call it

In that app's entry, grant one of the `needs` its file names: `provide <need> localai:api`, or `localai-voice:api` for the copy of that name. Jarvis passes the app the address, `localai.app-localai.svc.cluster.local:8080`, or `localai.app-localai-voice…` for that copy. The API starts at `/v1` and has no key. The app asks for a model by its name here:

| `model` | Call | Good to know |
| --- | --- | --- |
| `transcribe` | `POST /v1/audio/transcriptions` | Any sound file ffmpeg reads, up to 100 MB. Not with `stream: true` |
| `speak` | `POST /v1/audio/speech` | See below |
| `embeddings` | `POST /v1/embeddings` | Texts of up to 4,095 tokens, 1,024 numbers back. One text over the limit fails the whole call |
| `picture` | `POST /v1/images/generations` | Ask for `response_format: b64_json` |
| `chat` | `POST /v1/chat/completions` | `/v1/models` lists all of a copy's models in no fixed order. For an app that takes the first, run `chat` in a copy of its own |

For `speak`:

- **Send `stream: true`.** Without it, requests that overlap can share a file, and one with nothing to say empties another's answer. A streamed answer is always WAV, with no length in its header.
- **Leave `voice` out,** or name one of Kokoro's, such as `af_heart`. Any other, such as OpenAI's `alloy`, is silence with `stream: true`, and an error without it.
- **Send a sentence at a time,** never an empty text. No sound comes until all of it is spoken, streamed or not.
- **Write decimals and prices out in words.** Every full stop ends a sentence, the one in 21.5 too.

Keep these names when you put another model behind one, and no app that calls it needs a change. Paperless is the exception: after another model goes behind `embeddings`, run `python3 manage.py document_llmindex rebuild` in its `paperless` container, because it can't notice by itself.

## Change its models

`models` is a list of LocalAI's own [model configs](https://localai.io/docs/models/model-configuration/). Each needs a `backend`, and each file under `download_files` an https address and its sha256, which Hugging Face shows on the file's page. Give files a folder of their own, or LocalAI lists the loose ones as models. An archive isn't unpacked.

- **A bigger model** needs more memory in two places: the entry's `resources`, and `limits.memory` under the container's `resources`, where the entries for a card set `nvidia.com/gpu`.
- **A chat model** also keeps up to 8 GiB of past prompts in memory, unless its `cache_ram` says less.
- **What no model names is deleted,** backends too, once the new files are in. The volume isn't backed up.

The app pins the backends `llama-cpp`, `parakeet-cpp`, `kokoros` and `stablediffusion-ggml`. Another needs its own pin beside `models`, from [upstream's tags](https://quay.io/repository/go-skynet/local-ai-backends?tab=tags) for the same release. Without `cuda13`, it runs on the CPU even beside a card. Move such a pin whenever you move `version`: nothing warns when it stays behind.

```yaml
      backends:
        whisper:
          cpu: v5.3.1-cpu-whisper@sha256:<digest>
          cuda13: v5.3.1-gpu-nvidia-cuda-13-whisper@sha256:<digest>
```

## When it isn't Ready

A pod that stays `Pending` waits for its card, or for memory. Otherwise one of its containers says why, and starts again until it's fixed. For a copy, the namespace is `app-<copy>` and the rest is the same.

```bash
kubectl --kubeconfig ~/.kube/jarvis-<env>.yaml -n app-localai logs deploy/localai -c downloads   # a file or backend it can't get, or that isn't the one pinned
kubectl --kubeconfig ~/.kube/jarvis-<env>.yaml -n app-localai logs deploy/localai --previous     # a model that can't load
```

Ready means every model is loaded, with one exception: `picture` reads its files when it draws, so one that's too big for its card fails there. The caller only hears "inference failed"; the reason is at the end of this:

```bash
kubectl --kubeconfig ~/.kube/jarvis-<env>.yaml -n app-localai-studio exec deploy/localai -- curl -s localhost:8080/api/backend-logs/picture
```

## What it keeps to itself

- **After the first start it downloads nothing** until you change a model or move `version`, so you can take the grant `internet` away between those. A volume made again on another node needs it too.
- **Only the API answers.** LocalAI's web page, settings, galleries, add-ons, chats and knowledge base are off, and its models are read-only, which it warns about in its log.
- **Let in only apps you trust.** One can stop a model, or have this server send requests for it.
- **It keeps some of what passes through, for a while:**
  - For about an hour, a file of each answer in sound or pictures (not of speech with `stream: true`), and each `/v1/responses` exchange.
  - Until the pod is replaced, the prompt of a picture or of `/v1/completions`, in a log. Also a recording it was reading when it crashed, and a picture whose caller hung up.

  Any app you let in could fetch the answers and the log.

## How fast it is on a CPU

The small entry, on two cores with other work going on, measured from another pod:

| What | Time |
| --- | --- |
| A five-second clip to text | 1.7 s |
| A sentence of 6 words, or 12, to its first sound | 1.1 s, or 2.5 s |
| `chat`, a short question | first word after 0.6 s, then 14 words a second |
| `chat`, a prompt of 1,500 tokens | first word after 20 s |
| `embeddings`, a question, or 200 words | 0.1 s, or 1.3 s |
| A restart, until Ready | 33 s |

It uses 2.9 GiB of memory at rest, and up to 4.8 GiB after a long session.
