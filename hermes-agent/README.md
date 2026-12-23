# hermes-agent

[Hermes Agent](https://github.com/NousResearch/hermes-agent) deployed through the upstream [`jyje/hermes-agent-helm`](https://github.com/jyje/hermes-agent-helm) chart under Pod Security `restricted` (`readOnlyRootFilesystem: true`, non-root uid `10000`, no `risky` grants).

## Behaviour

- **Model:** Declares `needs: [model]` and registers custom OpenAI-compatible provider `model` pointing at `${HERMES_MODEL_BASE_URL}` (populated from `http://${need_model:=model.invalid}/v1` via `extraEnv`, so changing the `model` grant updates the pod without re-seeding `config.yaml`), with `discover_models: true` and `key_env: OPENAI_API_KEY`. Upstream defaults stay untouched for `config.model.default`, plugins, auto-updates, and logins. Because the chart seeds `config.yaml` on the first start only (`bootstrap.overwrite: false`), any `config` overrides in an env's `values` (such as `config.model.default` for a server that selects models by name) apply only before the first start; change them inside Hermes afterwards.
- **Webapp:** Enables the Hermes Webapp on port `9120` behind a Jarvis `web` entry (`public_url: ${HERMES_WEBAPP_PUBLIC_URL}`, populated from `https://${app_host}` via `extraEnv`). Reads an optional sealed Secret named `hermes-agent-webapp-secrets` via `extraEnvFrom` (`optional: true`), so the pod starts without one; seal `HERMES_DASHBOARD_BASIC_AUTH_USERNAME`, `HERMES_DASHBOARD_BASIC_AUTH_PASSWORD`, and `HERMES_DASHBOARD_BASIC_AUTH_SECRET` (plus any provider or messenger tokens) into namespace `app-hermes-agent` to sign in. Without that Secret the gateway stays up (supervised in-container by s6-overlay) while the pod stays not Ready until the Webapp serves `/api/health` on port `9120`.
- **Storage:** Keeps `HERMES_HOME` on the `hermes-agent` PVC (`backup: true`, `subPath: hermes-home`).
- **Safe database snapshots:** A `state-snapshot` sidecar runs `hermes backup --quick` hourly, writing WAL-safe SQLite copies (via SQLite's online backup API) into `state-snapshots/` on the same volume and pruning older snapshots beyond the newest 20. When manually restoring a database file from `state-snapshots/` onto the volume, **delete the existing `*-wal` and `*-shm` files first** (for example `state.db-wal` and `state.db-shm`) before starting Hermes; leaving an old `-wal` file alongside a restored `.db` causes SQLite to replay stale WAL frames and corrupt the database.
- **Egress:** Asks for `internet: true`; stays closed unless granted by the env.

## Example env entry

```yaml
apps:
  hermes-agent:
    version: v0.1.3
    resources:
      cpu: "3"
      memory: 4Gi
    grants:
      - provide model llama-cpp:api
      - internet
```
