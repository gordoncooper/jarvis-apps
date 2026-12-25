# localai

[LocalAI](https://localai.io) 5.3.1: one server for speech to text, text to speech, embeddings, pictures and small chat models, behind an OpenAI-compatible API. It runs on an NVIDIA card or on a CPU, through a generic chart ([app-template](https://bjw-s-labs.github.io/helm-charts/docs/app-template/)), and an env's `values` pick its models.

## Pick what it runs

`models` is a list of LocalAI [model configs](https://localai.io/docs/models/). Paste one of the three entries below, or write your own.

- **On a card or not.** A copy whose container asks for `nvidia.com/gpu: 1` gets LocalAI's CUDA 13 build, which needs NVIDIA's driver 580 or later. Without that line it gets the CPU build. Nothing else changes.
- **Its backends** come from the models' `backend:` lines. `app.yaml` pins `llama-cpp`, `parakeet-cpp`, `kokoros` and `stablediffusion-ggml`. For another, add its pin under `backends` in `values`, as a tag of `quay.io/go-skynet/local-ai-backends` with its digest.
- **Its files** are each model's `download_files`, with an https address and a sha256.
- **Names.** Name a model for what it does, and an app that calls it needs no change when you put another behind it:

| Name | Call | Notes |
| --- | --- | --- |
| `transcribe` | `POST /v1/audio/transcriptions` | Any file ffmpeg reads, up to 100 MB. No streaming |
| `speak` | `POST /v1/audio/speech` | WAV, 24 kHz mono by default, or `mp3`, `opus`, `flac`. The whole text is spoken before the first byte, so send a sentence at a time |
| `embeddings` | `POST /v1/embeddings` | |
| `picture` | `POST /v1/images/generations` | `response_format: b64_json`. An address it returns works for an hour |
| `chat` | `POST /v1/chat/completions` | |

Every entry needs `gpu` among its grants, with or without a card, because the app's file asks for one. On a CPU it opens nothing.

### Speech on an 8 GB card

Transcription and embeddings on the card, speech on the CPU.

```yaml
  localai-voice:
    app: localai
    version: v0.1.0
    resources: {cpu: "4", memory: 8Gi}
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
                  memory: 8Gi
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
          context_size: 2048
          parameters:
            model: qwen3-embedding-0.6b/Qwen3-Embedding-0.6B-Q8_0.gguf
          download_files:
            - filename: qwen3-embedding-0.6b/Qwen3-Embedding-0.6B-Q8_0.gguf
              uri: https://huggingface.co/Qwen/Qwen3-Embedding-0.6B-GGUF/resolve/370f27d7550e0def9b39c1f16d3fbaa13aa67728/Qwen3-Embedding-0.6B-Q8_0.gguf
              sha256: 06507c7b42688469c4e7298b0a1e16deff06caf291cf0a5b278c308249c3e439
```

### Pictures on an 8 GB card

```yaml
  localai-studio:
    app: localai
    version: v0.1.0
    resources: {cpu: "4", memory: 12Gi}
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
                  memory: 12Gi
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

```yaml
  localai:
    version: v0.1.0
    resources: {cpu: "2", memory: 8Gi}
    grants:
      - gpu
      - internet
    values:
      controllers:
        localai:
          containers:
            localai:
              resources:
                limits:
                  cpu: "2"
                  memory: 8Gi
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
          context_size: 2048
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

The API has no key and no web address. An app reaches it once the env grants it, in that app's entry: `provide <need> localai:api`, or `localai-voice:api` for that copy.

## How it starts

1. The container `downloads` brings each backend and model file into the volume `cache`, and checks it against its pin. What's there already is only checked, so a restart downloads nothing, and the `internet` grant can go once the app has started. A file that isn't the one pinned stops the pod.
2. LocalAI loads every model, then opens its port. One that can't load stops the pod.

When it doesn't get Ready, the reason is the last line of one of the two:

```bash
kubectl -n app-localai logs deploy/localai -c downloads
kubectl -n app-localai logs deploy/localai
```

Its web page, settings, galleries, add-ons, chats and knowledge base are off. The volume isn't backed up, and nothing said, written or drawn stays: answers go to a folder that is emptied after an hour and goes with the pod.

## Move to another LocalAI release

The images and backends in `app.yaml` belong to one release and move together. For each `tag` under `images` and `backends`, take the new release's digest.
