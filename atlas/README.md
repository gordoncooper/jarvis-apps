# atlas

3D k3s network and cluster visualizer (**Jarvis Atlas**) running on `nginxinc/nginx-unprivileged` under Pod Security `restricted` (`readOnlyRootFilesystem: true`, non-root, no `risky` grants, no `internet` egress, no Kubernetes API rights).

## Behaviour

- **Web:** Serves the prebuilt Atlas UI at `https://atlas.apps.<dns suffix>` with self-hosted fonts and meshopt-compressed 3D models (`app.tar.gz` + `models.tar.gz`, including `drop-ins/catalog.json` for extensible drop-in hardware models such as `minipc-1`, `switch-8x2g5`, `switch-8p`, and future contributor models like `minipc-2`).
- **Cluster data:** Declares `needs: [cluster]` and reverse-proxies `/api/*` (`GET /api/cluster`, `GET /api/stats`) to `${need_cluster}`, provided by Jarvis core's opt-in `cluster-read` feature (`provide cluster cluster-read:http`). All rate calculations, 5-minute history, alerts, and switch estimates run client-side in the browser. Opening `/?source=sample` runs on built-in sample data even without a backend.
- **Works out of the box (no hardware layout required):** Without a physical layout, `/lab.json` returns `404` and Atlas renders all cluster nodes on the Floor and Network elevations automatically.
- **Optional physical layout (`lab.json`):** Any env can enable the Hardware elevation by sealing an optional Secret named `atlas-lab` (key `lab.json`, schema `jarvis.lab/1`) in `secrets/app-atlas/atlas-lab.sops.yaml` with `jarvis encrypt --folder app-atlas`. Mounted read-only at `/lab-config` (`optional: true`), it serves at `/lab.json` and updates automatically without rebuilding `atlas`.
- **Stateless:** Declares `volumes: []` and needs no backups.

## Example env entry

Enable `cluster-read` under `features` in `values/switches.yaml`, then add `atlas` to `values/apps.yaml`:

```yaml
apps:
  atlas:
    version: v0.1.0
    grants:
      - provide cluster cluster-read:http
```
