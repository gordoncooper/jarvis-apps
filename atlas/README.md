# atlas

**Jarvis Atlas** draws your k3s cluster as one 3D world: its machines, the apps on them, what passes between them, and what needs attention.

![Atlas on its sample cluster: the machines below, the apps on their decks, and what passes between them up to the internet](picture.webp)

## Behaviour

- **Web:** Serves the prebuilt Atlas UI at `https://atlas.apps.<dns suffix>` with self-hosted fonts and meshopt-compressed 3D models (`app.tar.gz` + `models.tar.gz`, including `drop-ins/catalog.json` for extensible drop-in hardware models such as `minipc-1`, `switch-8x2g5`, `switch-8p`, and future contributor models like `minipc-2`).
- **What needs attention:** The status at the top opens it; Floor and Network mark it where it is. Symptoms are folded into their cause, so a pod that fails its probe is one line with the hostnames and Services it takes down and the `kubectl` command to run first. An app whose grants and app file differ is there too: a grant its file does not ask for, or a need, a GPU or a `risky` item it asks for and does not have. So is silence: Flux Kustomizations nobody has checked for three of their own intervals. What someone paused is not a problem; Health lists it. Nor is what is over: a Warning event whose object is gone, finished or Ready since, or that has not come again for half an hour, and restarts that stopped more than an hour ago (a pod's card keeps the count and when the last one was).
- **What each lens lists:** On Network, the lines under a lens's description are what it can list, with counts: DNS has its zones, ports and hostnames, Exposure its published ports. A line opens that list beside the world; so does the lens's number key, pressed again.
- **If this goes offline:** A node, app, Service or pod that is fine says in one line what would stop without it. Open it for the names: what stops, which apps lose something they need, and what another copy carries on, lit up in the world. It does not guess whether an app copes, or whether something would start again elsewhere. What it does know is where a volume can be used: what keeps its data on a volume tied to that machine can start nowhere else.
- **What it says about a cluster:** Every name, path and finding is read from the cluster's own objects: owners, endpoints, routes, addresses, policies, webhook targets, and what Jarvis apps declare. Nothing explains how a product behaves, and nothing is found by a product's name except k3s's own `coredns` ConfigMap (the DNS zones), so it holds for whatever a cluster runs. Where no object says something, Atlas says nothing. What something is for, it says itself: an object's `kubernetes.io/description` stands under its name, and an app's Service speaks for the app.
- **Storage:** Each PersistentVolumeClaim stands on its namespace's deck as a drum. The Storage lens draws it to the pods that use it and to the machine its volume is tied to, and lists what is tied to one machine, what is not, claims no pod uses and volumes no claim holds. A traced path ends at its volumes. The lens is there when the feed has claims or volumes, which Jarvis core's `cluster-read` serves in newer releases; with an older feed Atlas looks as it did.
- **Workloads:** With Deployments, StatefulSets, DaemonSets and CronJobs in the feed, a pod is matched to its own by who owns it, one with fewer pods than it asks for is a problem, and one scaled to 0 or suspended is not: Health lists it. A CronJob's failed run is over once a later one succeeded.
- **A feed that stops:** After three of `cluster-read`'s own intervals with nothing new, Atlas stops saying Live and All clear and says how old its last snapshot is.
- **Traffic:** What the machines' own network ports send and receive, added up. Kubernetes cannot see a switch or a router, so a cable no machine is on has no reading, and the router's card says at most how much of it could have crossed there.
- **What uses the most:** On the Floor, each pod grows with the CPU, memory or traffic it uses, colored by layer, and each machine's biggest user is named.
- **GPUs:** Each GPU shows as a small graphics card on its machine: violet with turning fans in use, green and still when free.
- **Themes:** The badge at the top left lists the looks the interface can take and remembers the choice: **Default**, a dark console; **Faceplate**, a light instrument panel with the world as its screen; **Basalt**, warm and dark, a few slabs over a world that fills the window; **Graphite**, neutral, with the machines as a table beside their timeline; **Slate**, blue gray, with an icon rail and one panel at the right; and **After Dark**, neon signs, light boxes and lamp boards on steel posts. A theme changes the panels around the world and the backdrop behind it, never what stands in the world, its data or what you can do.
- **Timeline:** The last fifteen minutes of every machine. Drag across it to replay; its title collapses it.
- **Cluster data:** Declares `needs: [cluster]` and reverse-proxies `/api/*` (`GET /api/cluster`, `GET /api/stats`, `GET /api/stats/history`) to `${need_cluster}`, provided by Jarvis core's opt-in `cluster-read` feature (`provide cluster cluster-read:http`). All rate calculations, the timeline's history, alerts, and port readings run client-side in the browser. Opening `/?source=sample` runs on built-in sample data even without a backend.
- **Works out of the box (all 3 elevations, zero layout config):** Without a physical layout, `/lab.json` returns `404` and Atlas dynamically synthesizes a logical **Hardware** shelf directly from Kubernetes `Node`s and DRA `ResourceSlice` GPUs (with one stand-in switch, named as inferred, whose ports show what the machine on each sends and receives), alongside the **Floor** and **Network** elevations. Nodes render as `minipc-1` by default, or use any registered model named by an optional `atlas.jarvis.io/model` Node label.
- **Optional physical layout override (`lab.json`):** If an env wants exact physical rack/port cabling instead of the inferred shelf, seal an optional Secret named `atlas-lab` (key `lab.json`, schema `jarvis.lab/1`) in `secrets/app-atlas/atlas-lab.sops.yaml` with `jarvis secrets encrypt --folder app-atlas`. Mounted read-only at `/lab-config` (`optional: true`), it serves at `/lab.json` and overrides the inferred layout without rebuilding `atlas`. `src/src/data/sample-lab.js` is a whole one. With a mistake in it Atlas keeps the inferred shelf, and the browser's console says what's wrong.
- **What it runs as:** `nginxinc/nginx-unprivileged` under Pod Security `restricted` (`readOnlyRootFilesystem: true`, non-root, no `risky` grants, no `internet` egress, no Kubernetes API rights).
- **Stateless:** Declares `volumes: []` and needs no backups.

## Example env entry

Enable `cluster-read` under `features` in `values/switches.yaml`, then add `atlas` to `values/apps.yaml`:

```yaml
apps:
  atlas:
    version: v0.9.0
    grants:
      - provide cluster cluster-read:http
```

## Developing

[src/tools/README.md](src/tools/README.md) has the hard rules, how to see a change and how to ship it. [Themes](src/src/themes/README.md) and [3D models](src/tools/models/README.md) have their own.
