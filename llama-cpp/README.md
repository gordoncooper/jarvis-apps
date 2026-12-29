# llama-cpp

Serves language models from your own graphics card to your other apps, in OpenAI's API. It runs [llama.cpp](https://github.com/ggml-org/llama.cpp)'s own image, and the env's `values` list the models.

## Turn it on

Add one of these entries to `apps:` in `envs/<env>/values/apps.yaml`, then render and push as for [any app](https://github.com/gordoncooper/jarvis/blob/main/docs/add-a-hosted-app.md). The env needs the feature `gpu` and a card of 8 GB or more: `gpu 16G` asks for a larger one. Another app reaches it with `provide <need> llama-cpp:api`.

### One model

```yaml
apps:
  llama-cpp:
    version: v0.2.0
    resources: {cpu: "1", memory: 12Gi}
    grants:
      - gpu 8G
      - internet
    values:
      models:
        - name: Qwen3-4B
          files:
            - path: qwen3-4b/Qwen3-4B-Q4_K_M.gguf
              url: https://huggingface.co/unsloth/Qwen3-4B-GGUF/resolve/22c9fc8a8c7700b76a1789366280a6a5a1ad1120/Qwen3-4B-Q4_K_M.gguf
              sha256: f6f851777709861056efcdad3af01da38b31223a3ba26e61a4f8bf3a2195813a
          settings:
            ctx-size: 32768
```

- **`files`** are downloaded once, each to its `path`. The first is the model, and the parts of a split one follow it. One with `mmproj` in its name lets it see pictures. Any other is for a setting, which names it by its `path`. A file's page on Hugging Face shows its SHA256. Write the commit into its address, since what's behind `main` changes.
- **`settings`** are [llama-server's arguments](https://github.com/ggml-org/llama.cpp/blob/v1.2.0/tools/server/README.md) without the dashes, and a switch is `true` or `false`. They win over `LLAMA_ARG_…` in the server's `env`, which holds for every model.

### Two, and a swap between them

```yaml
apps:
  llama-cpp:
    version: v0.2.0
    resources: {cpu: "1", memory: 12Gi}
    grants:
      - gpu 8G
      - internet
    values:
      models:
        - name: Qwen3-4B
          files:
            - path: qwen3-4b/Qwen3-4B-Q4_K_M.gguf
              url: https://huggingface.co/unsloth/Qwen3-4B-GGUF/resolve/22c9fc8a8c7700b76a1789366280a6a5a1ad1120/Qwen3-4B-Q4_K_M.gguf
              sha256: f6f851777709861056efcdad3af01da38b31223a3ba26e61a4f8bf3a2195813a
          settings:
            ctx-size: 32768
        - name: Qwen3.5-2B
          files:
            - path: qwen3.5-2b/Qwen3.5-2B-Q4_K_M.gguf
              url: https://huggingface.co/unsloth/Qwen3.5-2B-GGUF/resolve/f6d5376be1edb4d416d56da11e5397a961aca8ae/Qwen3.5-2B-Q4_K_M.gguf
              sha256: aaf42c8b7c3cab2bf3d69c355048d4a0ee9973d48f16c731c0520ee914699223
          settings:
            ctx-size: 65536
```

The card holds one of them at a time, the first to begin with. A call swaps them by naming the other in `model`. Alone, a model answers to any name, but in a longer list a call has to use a name from it. For an app that can't, add its name as the setting `alias`.

**A swap costs** the time it takes to read the other model from the disk, and everyone waits for it. An answer that's being written is finished first. The server also forgets the conversations it has read, so each is read again from its start.

## Change the list

A change restarts the server. It waits for the first model's files and fetches the others while it answers, and lists each once it's here. So add a new model below the first, and move it up when it has come. A file that no model lists is deleted.

If something is wrong with the first model, its hash or a setting, the pod stops. Any other model is left out until it's right. Either way the pod's log says why.

## Choose the batch

The server reads a long prompt in batches of 512 tokens. Larger ones can read it much faster, most of all when part of the model doesn't fit on the card. Set `batch-size` and `ubatch-size` to 512, 1024 and 2048 in turn, both the same, and send one long prompt to each. Its answer's `timings` hold `prompt_per_second` and `predicted_per_second`.

Take the size that reads fastest, if it writes within 5% of what 512 does, and if one batch takes under 6 seconds to read: its tokens divided by `prompt_per_second`. That's how long a chat may wait behind a background job.

## Without a list

`LLAMA_ARG_HF_REPO: <owner>/<repo>:<quant>` in the server's `env` (`values.controllers.llama-cpp.containers.llama.env`) runs one model from Hugging Face, as it did before 0.2.0. It takes the newest files at each start, so a restart can change the model. When you move to a list, a file with the same SHA256 isn't downloaded again.
