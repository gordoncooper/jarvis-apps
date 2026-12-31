# The 3D models

Each model has a folder here named as its drop-in in `src/drop-ins/`. Its `build.py` makes everything in code: geometry, materials, lights and gauges with their states, anchors, the manifest and the grip's normal map. No meshes or textures come from elsewhere.

They're original designs. Don't add brand names or logos, and don't model a branded product as a replica. Name a model for what it is, such as `minipc-2`, `rack-1u-1` or `switch-16p`.

| Path | Role |
|---|---|
| `minipc-1/`, `switch-8p/`, `switch-8x2g5/` | One model each |
| `dropin_build.py` | What they share: materials, LEDs, Ethernet jack, normal map, glTF post-processing |
| `switch_common.py` | What the two switches share: size, jacks, power LED, light bar, anchors |
| `verify.py` | Compares what was built with what's in `src/drop-ins/`, or installs it there |
| `requirements.txt` | The Python packages that reproduce the shipped models |

## Rebuild

`./atlas/src/tools/pack-jarvis-app.sh --rebuild-models` builds, installs, compresses and packs them all, in Docker. By hand, from this folder, with Python 3.13:

```bash
python3 -m venv /tmp/models && . /tmp/models/bin/activate
pip install -r requirements.txt
for s in */build.py; do python "$s"; done
python verify.py --install  # copies them into src/drop-ins/
```

`python verify.py` alone says "same as shipped" where a rebuild changed nothing since the last install.

## Add one

1. Write `<model-id>/build.py`, after `minipc-1/build.py` or `switch-8p/build.py`, with an `atlas` block in its manifest: `{"kind": "node" | "switch", "ports": ["eth0"], "maxPortSpeed": "2.5g"}`.
2. Pack it with `--rebuild-models`. The script finds it by itself, lists it in the `drop-ins/catalog.json` the page reads, and says when `atlas/deploy/` needs another part.
