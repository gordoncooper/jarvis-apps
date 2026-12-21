# atlas

3D k3s network and cluster visualizer (**Jarvis Atlas**) running on `nginxinc/nginx-unprivileged` under Pod Security `restricted` (`readOnlyRootFilesystem: true`, non-root, no `risky` grants, no `internet` egress, no Kubernetes API rights).

## Behaviour

- **Web:** Serves the prebuilt Atlas UI at `https://atlas.apps.<dns suffix>` with self-hosted fonts and meshopt-compressed 3D models (`app.tar.gz` + `models.tar.gz` unpacked into an `emptyDir` at startup).
- **Cluster data:** Declares `needs: [cluster]` and reverse-proxies `/api/*` (`GET /api/cluster`, `GET /api/stats`) to `${need_cluster}`, provided by Jarvis core's opt-in `cluster-read` feature (`provide cluster cluster-read:http`). All rate calculations, 5-minute history, alerts, and optional physical layout (`/lab.json`) run client-side in the browser. Opening `/?source=sample` runs on built-in sample data even without a backend.
- **Stateless:** Declares `volumes: []` and needs no backups or secrets.

## Example env entry

Enable `cluster-read` under `features` in `values/switches.yaml`, then add `atlas` to `values/apps.yaml`:

```yaml
apps:
  atlas:
    version: v0.1.0
    grants:
      - provide cluster cluster-read:http
```
