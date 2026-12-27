# llama-cpp

OpenAI-compatible model server backed by the official `ghcr.io/ggml-org/llama.cpp` CUDA image, run through `bjw-s app-template` under Pod Security `restricted` (`readOnlyRootFilesystem: true`, non-root, no `risky` grants).

## Behaviour

- **Default (no model configured):** `llama-server` starts in router mode with an empty `/models` cache and downloads nothing. Sizing defaults tied to the pod's 12Gi memory limit and single GPU (`LLAMA_ARG_LOAD_MODE=none`, `LLAMA_ARG_FIT=on`, `LLAMA_ARG_N_PARALLEL=1`, `LLAMA_ARG_JINJA=true`, `LLAMA_ARG_CACHE_RAM=2048`, `LLAMA_ARG_BATCH=512`) are set in `env` and can be overridden in an env's `values`.
- **Configured by an env:** set `LLAMA_ARG_HF_REPO`, `LLAMA_ARG_CTX_SIZE`, and any other `LLAMA_ARG_*` overrides under `values` in `envs/<env>/values/apps.yaml`. With `LLAMA_ARG_HF_REPO` set, `llama-server` runs in single-model mode serving that one model alone on its GPU, caching the downloaded GGUF in the `models` PVC (`backup: false`).
- **Network:** no `web` entry (not exposed on the LAN by default). Callers reach port `8080` through a `provide <need> llama-cpp:api` grant in the env's `values/apps.yaml`.

## Example env entry

```yaml
apps:
  llama-cpp:
    version: v0.1.2
    grants:
      - gpu
      - internet
    values:
      controllers:
        llama-cpp:
          containers:
            llama:
              env:
                # A small model to start with, 2.5 GB. Any GGUF on Hugging Face goes here, as <owner>/<repo>:<quant>.
                LLAMA_ARG_HF_REPO: unsloth/Qwen3-4B-GGUF:Q4_K_M
                LLAMA_ARG_CTX_SIZE: "32768"
```
