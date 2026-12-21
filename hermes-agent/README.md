# hermes-agent

[Hermes Agent](https://github.com/NousResearch/hermes-agent) deployed through the upstream [`jyje/hermes-agent-helm`](https://github.com/jyje/hermes-agent-helm) chart under Pod Security `restricted` (`readOnlyRootFilesystem: true`, non-root uid `10000`, no `risky` grants).

## Behaviour

- **Model:** Declares `needs: [model]` and registers custom OpenAI-compatible provider `model` at `http://${need_model:=model.invalid}/v1` (`discover_models: true`, `key_env: OPENAI_API_KEY`). Upstream defaults stay untouched for `config.model.default`, plugins, auto-updates, and logins; an env can override `config.model` or `config.providers` in its `values`.
- **Webapp:** Enables the Hermes Webapp on port `9120` behind a Jarvis `web` entry (`https://${app_host}`). Reads an optional sealed Secret named `hermes-agent-webapp-secrets` via `extraEnvFrom` (`optional: true`), so the pod starts without one; seal `HERMES_DASHBOARD_BASIC_AUTH_USERNAME`, `HERMES_DASHBOARD_BASIC_AUTH_PASSWORD`, and `HERMES_DASHBOARD_BASIC_AUTH_SECRET` (plus any provider or messenger tokens) into namespace `app-hermes-agent` to sign in.
- **Storage:** Keeps `HERMES_HOME` on the `hermes-agent` PVC (`backup: true`, `subPath: hermes-home`).
- **Egress:** Asks for `internet: true`; stays closed unless granted by the env.

## Example env entry

```yaml
apps:
  hermes-agent:
    version: v0.1.0
    resources:
      cpu: "3"
      memory: 4Gi
    grants:
      - provide model llama-cpp:api
      - internet
```
