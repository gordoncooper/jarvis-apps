# hermes-agent

[Hermes Agent](https://github.com/NousResearch/hermes-agent) deployed through the upstream [`jyje/hermes-agent-helm`](https://github.com/jyje/hermes-agent-helm) chart under Pod Security `restricted` (`readOnlyRootFilesystem: true`, non-root uid `10000`, no `risky` grants).

## Behaviour

- **Model:** Declares `needs: [model]` and registers custom OpenAI-compatible provider `model` pointing at `${HERMES_MODEL_BASE_URL}` (populated from `http://${need_model:=model.invalid}/v1` via `extraEnv`, so changing the `model` grant updates the pod without re-seeding `config.yaml`), with `discover_models: true` and `key_env: OPENAI_API_KEY`.
- **Webapp:** Enables the Hermes Webapp on port `9120` via the chart's native `webapp` block (`publicUrl: ${HERMES_WEBAPP_PUBLIC_URL}`, populated from `https://${app_host}` via `extraEnv`, and `/api/health` readiness probe). Reads an optional sealed Secret named `hermes-agent-webapp-secrets` via `extraEnvFrom` (`optional: true`), so the pod starts without one; seal `HERMES_DASHBOARD_BASIC_AUTH_USERNAME`, `HERMES_DASHBOARD_BASIC_AUTH_PASSWORD`, and `HERMES_DASHBOARD_BASIC_AUTH_SECRET` (plus any provider, Skills Hub `GITHUB_TOKEN`, or messenger tokens) into namespace `app-hermes-agent` to sign in. Without that Secret the gateway stays up under s6-overlay while the pod stays not Ready until the Webapp serves `/api/health` on port `9120`. To trust `X-Forwarded-Proto` / `X-Forwarded-For` from the cluster Gateway, set `webapp.trustedProxies` in your env's `values` (Jarvis's `app-web` NetworkPolicy restricts port `9120` to the Gateway pods).
- **Browser:** Configures container-safe flags (`--no-sandbox`, `--disable-dev-shm-usage`) so the image's bundled Chromium works under Pod Security `restricted` using the `256Mi` `/tmp` tmpfs.
- **Storage & graceful shutdown:** Keeps `HERMES_HOME` on the `hermes-agent` PVC (`backup: true`, `subPath: hermes-home`). Sets `S6_KILL_GRACETIME` and `S6_SERVICES_GRACETIME` to `20000` ms inside a `35` s termination grace period so the gateway shuts down cleanly and checkpoints SQLite WAL on restarts, upgrades, and restores.
- **Safe database snapshots:** A `state-snapshot` sidecar runs `hermes backup --quick` hourly, writing WAL-safe SQLite copies (via SQLite's online backup API) into `state-snapshots/` on the same volume and pruning older snapshots beyond the newest 20.
- **Configuration model:** The chart seeds `config.yaml` on the first start only (`bootstrap.overwrite: false`) and runs `config_migrate.py` on subsequent boots. Cluster-wired settings passed via `extraEnv` (`HERMES_MODEL_BASE_URL`, `HERMES_WEBAPP_PUBLIC_URL`) and Secrets update on every rollout; changes under `values.config` apply only to a new volume (edit an existing instance inside Hermes or its PVC `config.yaml` directly). Keep `readOnlyRootFilesystem: true` and upgrade via GitOps rather than in-container `hermes update`.
- **Egress:** Asks for `internet: true`; stays closed unless granted by the env.

## Upgrading

1. Move the upstream chart (`spec.chart.{version,digest}`) and container image (`nousresearch/hermes-agent:vX.Y.Z@sha256:...` in `image.tag`, `extraInitContainers[refresh-deps].image`, and `extraContainers[state-snapshot].image`) together in `app.yaml`, bump `VERSION`, and review both the chart changelog and Hermes's release notes for schema migrations.
2. Merge to `main` (which tags `hermes-agent/v<VERSION>`), then move the env's version pin in `values/apps.yaml` (automated by Renovate in instance repos) and let Flux upgrade `HelmRelease/app-hermes-agent` (`strategy: Recreate` stops the old pod cleanly, `seed-config` backs up and migrates `config.yaml`, and `refresh-deps` refreshes plugin dependency generations).
3. After rollout, run `hermes doctor` inside the `hermes-agent` container to confirm a clean upgrade.

### Manual database rollback from `state-snapshots/`

If a forward SQLite schema migration ever requires rolling back to a previous image version:

1. Revert the app version pin in the env repo and scale `Deployment/hermes-agent` to `0`.
2. Copy the pre-upgrade `.db` files from `/opt/data/state-snapshots/<timestamp>/` back into `/opt/data/`.
3. **Delete the existing `*-wal` and `*-shm` files first** (for example `state.db-wal` and `state.db-shm`) before starting Hermes; leaving an old `-wal` file alongside a restored `.db` causes SQLite to replay stale WAL frames and corrupt the database.
4. Scale `Deployment/hermes-agent` back to `1`.

## Example env entry

```yaml
apps:
  hermes-agent:
    version: v0.2.0
    resources:
      cpu: "3"
      memory: 4Gi
    grants:
      - provide model llama-cpp:api
      - internet
```
