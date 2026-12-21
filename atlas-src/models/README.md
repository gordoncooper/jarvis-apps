# The 3D models: source and rebuild

Each model has its own folder `models/<model-id>/build.py` matching its drop-in id in `src/drop-ins/<model-id>/`.
Everything is generated in code: geometry, materials, LED and gauge parts with their states, presets, health
overlays, anchors, manifest, and the procedural stipple normal map. There are no external meshes or textures.

They are original designs. Do not add brand names or logos, and do not model a branded product as a replica.

| Path | Role |
|---|---|
| `minipc-1/build.py` | Builds `minipc-1` (`model.glb` + `manifest.json`) |
| `switch-8p/build.py` | Builds `switch-8p` (`model.glb` + `manifest.json`) |
| `switch-8x2g5/build.py` | Builds `switch-8x2g5` (`model.glb` + `manifest.json`) |
| `dropin_build.py` | Shared helpers: materials, LEDs, Ethernet jack, normal map, glTF post-processing |
| `switch_common.py` | Shared base for desktop switches (size, jacks, power LED, light bar, anchors) |
| `verify.py` | Auto-discovers every `models/*/build.py`, verifies against `src/drop-ins/`, and installs |
| `requirements.txt` | Pinned Python packages that reproduce the shipped models |

## Rebuild

From this folder, with Python 3.10 or newer (3.13 verified):

```bash
python3 -m venv .venv && . .venv/bin/activate
pip install -r requirements.txt
for s in */build.py; do python "$s"; done
python verify.py            # "same as shipped" for all models
python verify.py --install  # copies built model.glb + manifest.json into src/drop-ins/
```

Generated `models/*/model.glb` and `models/*/manifest.json` files are ignored by git.

## Adding a new model (e.g. `minipc-2`)

1. Create `models/<model-id>/build.py` (modeled on `minipc-1/build.py` or `switch-8p/build.py`) with an `atlas` block in its manifest (`{"kind": "node" | "switch", "ports": ["eth0"], "maxPortSpeed": "2.5g"}`).
2. Run `../tools/pack-jarvis-app.sh --rebuild-models` — it auto-discovers `models/<model-id>/build.py`, installs into `src/drop-ins/<model-id>/`, compresses with `gltfpack`, updates `drop-ins/catalog.json`, and repacks `deploy/bundle/`.
