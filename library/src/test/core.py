"""What jarvis itself says of what the Library writes: core's own check of values/apps.yaml judges every entry and every update.

Two kinds of env, each grown by pasting in one entry after another, the way the page's steps say, and each read back by the Library from
core's own render of it, as /cluster would show it:
  made up   apps with random asks, READMEs and examples; then a new release of each, moved to by the page's own steps
  real      every app of a folder like this repository, from each of its makers' examples

  PYTHONPATH=<jarvis> <jarvis>/.venv/bin/python library/src/test/core.py [--seed 7] [--envs 40] [--apps <folder>]

It needs a jarvis checkout with its tools and venv, the internet for charts, and node, so CI doesn't run it.
"""

from __future__ import annotations

import argparse
import json
import random
import shutil
import subprocess
import tempfile
from pathlib import Path

import yaml
from jarvis import features
from jarvis.features.app_hosting import checkout, problems, render, values

HERE = Path(__file__).resolve().parent
REPOSITORY = "https://github.com/someone/apps"
CLUSTER = {"pod_cidr": "10.42.0.0/16", "service_cidr": "10.43.0.0/16", "dns_suffix": "home.lan", "k3s_version": "v1.37.4+k3s1"}
NODES = ["node1", "node2", "node3"]
CHART = {"url": "oci://registry.example/chart", "version": "1.0.0"}
NEEDS = ["model", "db", "cluster", "files"]
PORTS = [("http", 8080, "TCP"), ("api", 443, "TCP"), ("sql", 5432, "TCP"), ("dns", 53, "UDP"), ("chat", 8081, "TCP"), ("jobs", 8082, "TCP")]

problems.warn = lambda *_args: None
library = subprocess.Popen(["node", str(HERE / "core.mjs")], stdin=subprocess.PIPE, stdout=subprocess.PIPE, text=True)


def ask(**question) -> dict:
    library.stdin.write(json.dumps(question) + "\n")
    library.stdin.flush()
    return json.loads(library.stdout.readline())


class Env:
    """An env's folder and what runs in it. spec_of(entry name) is its app file's spec at the release it's listed at."""

    def __init__(self, root: Path, cards: dict[str, str], lan: bool, spec_of, place) -> None:
        self.folder, self.apps, self.cards = root / "envs/home", root / "apps", cards
        self.spec_of, self.place = spec_of, place
        self.settings = {"repository": REPOSITORY, **({"lan_cidrs": ["192.168.1.0/24"]} if lan else {})}
        self.data: dict = {}
        for name in ("values", "inventory"):
            (self.folder / name).mkdir(parents=True)
        self.apps.mkdir()
        (self.folder / "values/switches.yaml").write_text("features: [app-hosting, cluster-read, gpu]\n")
        hosts = {node: {"node_roles": ["gpu"] if node in cards else ["workers"]} for node in NODES}
        (self.folder / "inventory/hosts.yml").write_text(yaml.safe_dump({"all": {"hosts": hosts}}))
        checkout.apps_repo_root = lambda *_args, **_more: self.apps

    def judge(self, text: str | None = None) -> list[str]:
        """Core's errors for the file as it is now, or with an entry's own text pasted under its last."""
        old = yaml.safe_dump({**self.settings, "apps": self.data}, sort_keys=False) if self.data else yaml.safe_dump(self.settings) + "apps:\n"
        (self.folder / "values/apps.yaml").write_text(old + (text or ""))
        errors = features.settings(self.folder, "app-hosting")[1]
        self.data, more = values.load_values(self.folder)
        for name in self.data:
            self.place(self, name)
        return errors + more + problems.apps_problems(self.folder, CLUSTER)

    def items(self) -> list[dict]:
        """The env as /cluster shows it: core's render of it, and what a cluster adds."""
        found = [each for each in features.objects("cluster-read") if each["kind"] == "Service"]
        specs = {name: self.spec_of(self, name) for name in self.data}
        if specs:
            resolver = render.providers(self.folder, self.data, specs, CLUSTER)
            commits = {name: "ab" * 20 for name in self.data}
            for path, body in render.render("home", self.data, CLUSTER, self.settings, specs, {}, resolver, commits).items():
                if not path.endswith("kustomization.yaml"):
                    found += [each for each in yaml.safe_load_all(body) if each and each["kind"] != "ConfigMap"]
        free = list(self.cards)
        for name, spec in specs.items():
            space = {"namespace": f"app-{name}"}
            found.append({"kind": "App", "metadata": {**space, "name": name}, "spec": spec})
            found.append({"kind": "Namespace", "metadata": {"name": f"app-{name}", "annotations": values.grant_annotations(self.data, name, "home.lan")}})
            for web in (spec.get("network") or {}).get("web", []):
                host = f"{name}{'-' + web['name'] if web.get('name') else ''}.apps.home.lan"
                found.append({"kind": "HTTPRoute", "metadata": {**space, "name": "app-web"}, "spec": {"hostnames": [host]}})
            if "gpu" in spec and free:
                _, named = values.gpu_grant(self.grants(name))
                free.sort(key=lambda node, named=named: node != named)
                result = {"driver": "gpu.nvidia.com", "pool": free.pop(0), "device": "gpu-0"}
                found.append({"kind": "ResourceClaim", "metadata": {**space, "name": "gpu"}, "status": {"allocation": {"devices": {"results": [result]}}}})
        for node, memory in self.cards.items():
            device = {"name": "gpu-0", "attributes": {"type": {"string": "gpu"}}, "capacity": {"memory": {"value": memory}}}
            found.append({"kind": "ResourceSlice", "metadata": {"name": node}, "spec": {"driver": "gpu.nvidia.com", "nodeName": node, "pool": {"name": node}, "devices": [device]}})
        found += [{"kind": "Node", "metadata": {"name": node}, "spec": {"podCIDR": f"10.42.{number}.0/24"}} for number, node in enumerate(NODES)]
        return [*found, {"kind": "Service", "metadata": {"namespace": "default", "name": "kubernetes"}, "spec": {"clusterIP": "10.43.0.1"}}]

    def grants(self, name: str) -> list[str]:
        return list(values.grants_for(self.data, name))

    def check_reading(self, read: list[dict]) -> None:
        """What the Library reads of each app is what the env's own file says."""
        for app, name in zip(read, self.data, strict=True):
            got, grants = app["granted"], self.grants(name)
            seen = [grant for grant in ("internet", "gpu") if got[grant]] + got["risky"]
            seen += [f"lan-port {port['name']} {port['number']}" for port in got["ports"]] + [f"provide {need['need']} {need['from']}" for need in got["needs"]]
            said = ["gpu" if grant.startswith("gpu") else grant for grant in grants if grant != "lan-all"]
            assert (app["name"], app["folder"], sorted(seen)) == (name, values.folder(self.data, name), sorted(said)), (app, grants)


def passes(env: Env, errors: list[str], what: str) -> None:
    if errors:
        raise SystemExit(f"{what}\n{yaml.safe_dump({'apps': env.data})}\n" + "\n".join(errors))


def made_up(dice: random.Random, name: str, others: list[str]) -> tuple[dict, str]:
    """An app file's spec and a README, both by chance."""

    def maybe(chance: float, value):
        return value if dice.random() < chance else None

    def some(found: list, most: int) -> list:
        return dice.sample(found, dice.randint(1, most))

    network = {
        "web": maybe(0.6, [{"service": "web", "port": 80}, *([{"name": dice.choice(["admin", "2"]), "service": "web", "port": 81}] if dice.random() < 0.3 else [])]),
        "ports": maybe(0.5, [{"name": port, "service": f"s-{port}", "port": number, "protocol": kind} for port, number, kind in some(PORTS, 3)]),
        "needs": maybe(0.5, some(NEEDS, 3)),
        "egress": maybe(0.5, dict.fromkeys(some(["internet", "lan"], 2), True)),
    }
    spec = {
        "network": {key: value for key, value in network.items() if value} or None,
        "risky": maybe(0.3, dict.fromkeys(some(["privileged", "root", "hostNetwork", "hostPath"], 2), True)),
        "gpu": maybe(0.3, dice.choice([{}, {"memory": "8G"}, {"memory": "16G"}, {"memory": "24G"}])),
        "resources": maybe(0.4, dice.choice([{"cpu": "3", "memory": "4Gi"}, {"memory": "1Gi"}, {"cpu": "1.5"}, {"cpu": "200m", "memory": "128Mi"}])),
        "chart": maybe(0.4, CHART),
    }
    spec = {**{key: value for key, value in spec.items() if value is not None}, "volumes": maybe(0.5, [{"name": "data", "backup": dice.random() < 0.5}]) or []}
    lines = [f"provide {need} {dice.choice(others)}:{dice.choice(PORTS)[0]}" for need in network["needs"] or [] for _ in range(dice.randint(0, 2))]
    lines += [f"lan-port {port['name']} {dice.choice([8080, 443, 53, 22, port['port']])}" for port in network["ports"] or [] if dice.random() < 0.4]
    example = {
        **(maybe(0.5, {"resources": dice.choice([{"cpu": "4", "memory": "1Gi"}, {"cpu": "100m", "memory": "8Gi"}])}) or {}),
        "grants": [*(["gpu 12G <node>"] if "gpu" in spec else []), *lines],
        "values": {"model": dice.choice(["small", "<owner>/<model>"])},
    }
    key = dice.choice([name, f"{name}-big"])
    block = yaml.safe_dump({"apps": {key: {**({} if key == name else {"app": name}), "version": "v0.1.0", **example}}})
    return spec, f"# {name}\n\n{'. '.join(f'`{line}`' for line in lines)}\n\n```yaml\n{block}```\n" if dice.random() < 0.7 else f"# {name}\n"


def services(name: str, spec: dict) -> list[dict]:
    ports = (spec.get("network") or {}).get("ports") or []
    return [{"apiVersion": "v1", "kind": "Service", "metadata": {"name": port["service"], "namespace": f"app-{name}"},
             "spec": {"selector": {"app": name}, "ports": [{"port": port["port"], "protocol": port["protocol"]}]}} for port in ports]  # fmt: skip


def follow(env: Env, name: str, told: dict, version: str) -> None:
    """The page's steps for a new release, to the letter."""
    entry = env.data[name]
    grants = [grant for grant in env.grants(name) if not any(grant == gone or grant.startswith(f"{gone} ") for gone in told["drop"])] + told["add"]
    if told["floor"]:
        grants = [" ".join(told["floor"] if word[:-1].isdigit() and word.endswith("G") else word for word in grant.split(" ")) if grant.startswith("gpu") else grant for grant in grants]
    entry.update({"version": version, "grants": grants or None})
    if told["plain"]:
        entry.pop("values", None)
    if told["size"]:
        had = entry.get("resources") or {}
        entry["resources"] = {key: max(had.get(key, "0"), told["size"][key], key=values.quantity) for key in ("cpu", "memory")}
    for other in told["others"]:
        env.data[other["app"]]["grants"] = [grant for grant in env.grants(other["app"]) if grant != other["grant"]] or None


def made_up_env(dice: random.Random, root: Path, count: dict[str, int]) -> None:
    names = dice.sample(["atlas", "atlas-lab", "notes", "llm", "on", "chess", "db", "chat", "queue", "tv", "123", "photo-frame"], 8)
    # Each app at two releases: what it asks for now, and what it might next.
    releases = {version: {name: made_up(dice, name, [*[each for each in names if each != name], "cluster-read"]) for name in names} for version in ("v0.1.0", "v0.2.0")}
    shelves = {version: [{"name": name, "version": version, "spec": spec, "readme": readme} for name, (spec, readme) in apps.items()] for version, apps in releases.items()}

    def spec_of(env: Env, name: str) -> dict:
        return releases[env.data[name]["version"]][values.folder(env.data, name)][0]

    def place(env: Env, name: str) -> None:
        (env.apps / name).mkdir(exist_ok=True)
        app = {"apiVersion": "hosting.jarvis.io/v1alpha1", "kind": "App", "metadata": {"name": values.folder(env.data, name)}, "spec": spec_of(env, name)}
        (env.apps / name / "app.yaml").write_text(yaml.safe_dump(app))

    cards = {node: dice.choice(["8188Mi", "16311Mi", "24564Mi"]) for node in dice.sample(NODES, dice.randint(0, 3))}
    env = Env(root, cards, dice.random() < 0.5, spec_of, place)
    # The apps have no objects to build: what's judged is the env's entries.
    problems.check_folder = lambda *_args, **_more: []
    render.app_file.objects = lambda folder, *_args, **_more: services(folder.name, spec_of(env, folder.name))
    for _ in range(8):
        name = dice.choice(names)
        starts = ask(items=env.items(), shelf=shelves["v0.1.0"], add=name)["starts"]
        said = ask(items=env.items(), shelf=shelves["v0.1.0"], add=name, **({"start": dice.choice([*starts, ""])} if dice.random() < 0.5 else {}))
        env.check_reading(said["apps"])
        passes(env, env.judge(said["text"]), f"added {said['key']}:\n{said['text']}")
        count["entries"] += 1
        count["with values"] += "values:" in said["text"]
    for name in dice.sample(list(env.data), len(env.data)):
        told = ask(items=env.items(), shelf=shelves["v0.2.0"], update=name)
        if told["clash"]:
            count["updates told of a clash"] += 1
            continue
        follow(env, name, told, "v0.2.0")
        passes(env, env.judge(), f"moved {name}: {json.dumps(told)}")
        for grant in (grant for row in told["may"] for grant in row["grants"]):
            assert values.asks(spec_of(env, name), grant), (name, grant)
        count["updates"] += 1
        count["updates off a chart"] += told["plain"]


def real_env(root: Path, apps: Path) -> None:
    def text(name: str, file: str) -> str:
        return (apps / name / file).read_text() if (apps / name / file).exists() else ""

    folders = sorted(path.parent.name for path in apps.glob("*/app.yaml"))
    shelf = [{"name": name, "version": f"v{text(name, 'VERSION').strip()}", "spec": yaml.safe_load(text(name, "app.yaml"))["spec"], "readme": text(name, "README.md"),
              "extras": (yaml.safe_load(text(name, "catalog.yaml")) or {}).get("extras", [])} for name in folders]  # fmt: skip
    specs = {each["name"]: each["spec"] for each in shelf}

    def place(env: Env, name: str) -> None:
        if not (env.apps / name).exists():
            shutil.copytree(apps / values.folder(env.data, name), env.apps / name)

    env = Env(root, {"node1": "8188Mi", "node2": "16311Mi", "node3": "8188Mi"}, False, lambda env, name: specs[values.folder(env.data, name)], place)
    asks = {name: spec.get("network") or {} for name, spec in specs.items()}
    # What serves others first, so the rest have something to choose from.
    for name in sorted(folders, key=lambda name: (bool(asks[name].get("needs")), not asks[name].get("ports"), name)):
        said = ask(items=env.items(), shelf=shelf, add=name)
        for start in said["starts"] or [None]:
            said = ask(items=env.items(), shelf=shelf, add=name, **({} if start is None else {"start": start}))
            errors = env.judge(said["text"])
            print(f"\n# {said['says']}\n{said['text']}", end="")
            passes(env, errors, said["key"])


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--seed", type=int, default=7)
    parser.add_argument("--envs", type=int, default=40)
    parser.add_argument("--apps", type=Path, default=HERE.parents[2])
    options = parser.parse_args()
    with tempfile.TemporaryDirectory() as root:
        real_env(Path(root), options.apps.resolve())
    dice = random.Random(options.seed)
    count = dict.fromkeys(["entries", "with values", "updates", "updates off a chart", "updates told of a clash"], 0)
    for _ in range(options.envs):
        with tempfile.TemporaryDirectory() as root:
            made_up_env(dice, Path(root), count)
    print(f"\ncore takes them all: {', '.join(f'{number} {what}' for what, number in count.items())}")


if __name__ == "__main__":
    main()
