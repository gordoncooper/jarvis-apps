# model-check

Minimal caller app that proves another hosted app can reach a model server's OpenAI-compatible API through a `model` need.

- No `web` entry, no GPU, no volumes, no `risky` grants.
- Reads `${need_model}` (with default `model.invalid`), calls `GET /v1/models` and one short `POST /v1/chat/completions`, logs both responses, and becomes Ready once both succeed.

## Example env entry

```yaml
apps:
  model-check:
    version: v0.1.1
    grants:
      - provide model llama-cpp:api
```

With the `switchboard` app in front of the model, the line is `provide model switchboard:background`: nobody sits waiting for this call, and it gives way to anyone chatting.
