#!/usr/bin/env python3
"""Run an app's pod in Docker from its own deploy/, held to what the manifests say, before a cluster has it. Linux only.

  up    <app> <state> [--secret FILE] [--need NAME=IP:PORT] [--image FROM=TO] [--internet]
        start it, and wait until every container is ready. The pod answers at the address it prints
  stop  <app> <state>    stop it as a kubelet does, with its grace period
  rm    <app> <state>    remove it. Its volumes stay in <state>/pvc, so the next up is a restart

It holds each container to its user, capabilities, read-only root, memory without swap and the CPU limit it sets, if any, starts
init containers and sidecars in order, and gives the pod no way out of its network unless --internet says so. --secret takes the manifest you
would seal, --need stands in for a grant, and --image swaps a repository's image for one you have.

Not here: admission (the app check has it), quotas, liveness probes, lifecycle hooks, and apps that ship a chart.
"""

import argparse
import base64
import json
import os
import re
import shutil
import subprocess
import sys
import time
import urllib.request
from pathlib import Path

import yaml

NETWORK = "podrun"
# Holds the pod's network, as a cluster's pause container does. Any image with sleep in it would do.
PAUSE = "ghcr.io/valkey-io/valkey:9.2.2-alpine@sha256:63acba13b60aa26caba528dd1db935fc635607daf043cd49f76162187059784c"
# What core's LimitRange gives a container that sets no memory limit. It sets none for CPU.
MEMORY = "128Mi"


def run(*command, check=True, **options):
    done = subprocess.run(command, capture_output=True, text=True, **options)
    if check and done.returncode:
        sys.exit(f"{' '.join(command[:4])} ...: {done.stderr.strip() or done.stdout.strip()}")
    return done.stdout.strip()


def amount(quantity):
    number, unit = re.fullmatch(r"([\d.]+)(\D*)", str(quantity)).groups()
    return float(number) * {"": 1, "m": 0.001, "k": 1e3, "M": 1e6, "G": 1e9, "Ki": 2**10, "Mi": 2**20, "Gi": 2**30}[unit]


def host(app):
    return f"{app.name}.apps.podrun.internal"


def marked(document, where):
    return (document["metadata"].get(where) or {}).get("kustomize.toolkit.fluxcd.io/substitute")


def manifests(app, needs):
    """The app's objects as Flux applies them."""
    deploy = app / "deploy"
    if not deploy.is_dir():
        sys.exit(f"{deploy}: not there; an app that ships a chart can't be run this way")
    if (deploy / "kustomization.yaml").exists():
        text = run("kustomize", "build", str(deploy))
    else:
        text = "\n---\n".join(each.read_text() for each in sorted(deploy.glob("*.yaml")))
    objects = [each for each in yaml.safe_load_all(text) if each]
    as_they_are = [each for each in objects if "disabled" in (marked(each, "labels"), marked(each, "annotations"))]
    variables = {"app_host": host(app), **{f"need_{name}": address for name, address in needs.items()}}
    text = yaml.safe_dump_all([each for each in objects if each not in as_they_are])
    text = run("flux", "envsubst", "--strict", input=text, env={**os.environ, **variables})
    return [*as_they_are, *yaml.safe_load_all(text)]


def contents(document):
    """A ConfigMap's or Secret's keys and what each holds, as bytes."""
    encoded = {**(document.get("binaryData") or {}), **((document.get("data") or {}) if document["kind"] == "Secret" else {})}
    plain = {**((document.get("data") or {}) if document["kind"] == "ConfigMap" else {}), **(document.get("stringData") or {})}
    return {**{key: base64.b64decode(value) for key, value in encoded.items()}, **{key: value.encode() for key, value in plain.items()}}


class Pod:
    def __init__(self, app, state, objects, secrets, images):
        self.host, self.state, self.images = host(app), state, images
        self.workload = next((each for each in objects if each["kind"] in ("Deployment", "StatefulSet")), None)
        if not self.workload:
            sys.exit(f"{app}: no Deployment or StatefulSet in deploy/")
        self.spec = self.workload["spec"]["template"]["spec"]
        self.user = self.spec.get("securityContext") or {}
        self.name = f"podrun-{state.name}"
        self.held = {(each["kind"], each["metadata"]["name"]): contents(each) for each in [*objects, *secrets] if each["kind"] in ("ConfigMap", "Secret")}
        self.services = [each for each in objects if each["kind"] == "Service"]
        inits = self.spec.get("initContainers") or []
        self.sidecars = [each for each in inits if each.get("restartPolicy") == "Always"]
        self.inits, self.containers = inits, self.spec["containers"]

    def docker_name(self, container):
        return f"{self.name}-{container['name']}"

    def look_up(self, kind, name, optional=False):
        if (kind, name) not in self.held and not optional:
            sys.exit(f"{kind} {name} isn't there, so a cluster's pod would wait for it" + (": give its manifest with --secret" if kind == "Secret" else ""))
        return self.held.get((kind, name), {})

    def files(self, source):
        """The files a configMap, secret or projected volume puts in its folder."""
        if "projected" in source:
            return {path: data for each in source["projected"]["sources"] for path, data in self.files(each).items()}
        kind = {"configMap": "ConfigMap", "secret": "Secret"}.get(next(iter(set(source) - {"name"})))
        if not kind:
            sys.exit(f"podrun.py doesn't know this volume: {source}")
        volume = source["configMap" if kind == "ConfigMap" else "secret"]
        held = self.look_up(kind, volume.get("name") or volume.get("secretName"), volume.get("optional"))
        return {item["path"]: held[item["key"]] for item in volume["items"]} if "items" in volume else held

    def make_volumes(self):
        """Where each volume is on this machine, or the name of a Docker volume for one that is in memory."""
        self.volumes = {}
        for volume in self.spec.get("volumes") or []:
            name = volume["name"]
            if "persistentVolumeClaim" in volume:
                place = self.state / "pvc" / volume["persistentVolumeClaim"]["claimName"]
            elif (volume.get("emptyDir") or {}).get("medium") == "Memory":
                self.volumes[name] = f"{self.name}-{name}"
                size = int(amount(volume["emptyDir"].get("sizeLimit", "64Mi")))
                options = ["type=tmpfs", "device=tmpfs", f"o=size={size},mode=1777,nosuid,nodev"]
                run("docker", "volume", "create", *(part for each in options for part in ("--opt", each)), self.volumes[name])
                continue
            else:
                place = self.state / "pod" / name
            self.open_folder(place)
            self.volumes[name] = place
            if "persistentVolumeClaim" not in volume and "emptyDir" not in volume:
                for path, data in self.files(volume).items():
                    (place / path).parent.mkdir(parents=True, exist_ok=True)
                    (place / path).write_bytes(data)
                    (place / path).chmod(0o755)

    @staticmethod
    def open_folder(place):
        if not place.exists():
            place.mkdir(parents=True)
            place.chmod(0o777)  # what fsGroup does on a cluster

    def environment(self, container):
        values = {}
        if self.spec.get("enableServiceLinks", True):
            for service in self.services:
                prefix, port = service["metadata"]["name"].upper().replace("-", "_"), service["spec"]["ports"][0]["port"]
                values |= {f"{prefix}_SERVICE_HOST": "10.43.0.99", f"{prefix}_SERVICE_PORT": f"{port}", f"{prefix}_PORT": f"tcp://10.43.0.99:{port}"}
        for source in container.get("envFrom") or []:
            kind, reference = ("ConfigMap", source["configMapRef"]) if "configMapRef" in source else ("Secret", source["secretRef"])
            held = self.look_up(kind, reference["name"], reference.get("optional"))
            values |= {source.get("prefix", "") + key: value.decode() for key, value in held.items()}
        for each in container.get("env") or []:
            source = each.get("valueFrom") or {}
            if not source:
                values[each["name"]] = re.sub(r"\$\((\w+)\)", lambda found: values.get(found[1], found[0]), str(each.get("value", "")))
            elif "fieldRef" in source:
                fields = {"metadata.name": self.name, "metadata.namespace": f"app-{self.workload['metadata']['name']}", "status.podIP": self.address}
                values[each["name"]] = fields.get(source["fieldRef"]["fieldPath"], "podrun")
            else:
                kind, reference = ("Secret", source["secretKeyRef"]) if "secretKeyRef" in source else ("ConfigMap", source["configMapKeyRef"])
                held = self.look_up(kind, reference["name"], reference.get("optional"))
                if reference["key"] in held:
                    values[each["name"]] = held[reference["key"]].decode()
                elif not reference.get("optional"):
                    sys.exit(f"{kind} {reference['name']} has no {reference['key']}, so a cluster's pod would wait for it")
        return values

    def mounts(self, container):
        for mount in sorted(container.get("volumeMounts") or [], key=lambda each: each["mountPath"].count("/")):
            place = self.volumes[mount["name"]]
            if isinstance(place, str):
                yield from ("-v", f"{place}:{mount['mountPath']}:nocopy" + (",ro" if mount.get("readOnly") else ""))
                continue
            if "subPath" in mount:
                place = place / mount["subPath"]
                self.open_folder(place)
            yield from ("-v", f"{place}:{mount['mountPath']}" + (":ro" if mount.get("readOnly") else ""))

    def start(self, container, stays):
        security = {**self.user, **(container.get("securityContext") or {})}
        limits = (container.get("resources") or {}).get("limits") or {}
        memory = str(int(amount(limits.get("memory", MEMORY))))
        command = ["docker", "run", "--name", self.docker_name(container), "--network", f"container:{self.name}"]
        command += ["--memory", memory, "--memory-swap", memory]
        if "cpu" in limits:
            command += ["--cpus", str(amount(limits["cpu"]))]
        if "runAsUser" in security:
            command += ["--user", f"{security['runAsUser']}:{security.get('runAsGroup', 0)}"]
        if security.get("readOnlyRootFilesystem"):
            command += ["--read-only"]
        if security.get("allowPrivilegeEscalation") is False:
            command += ["--security-opt", "no-new-privileges"]
        capabilities = security.get("capabilities") or {}
        command += [f"--cap-{verb}={each}" for verb in ("drop", "add") for each in capabilities.get(verb) or []]
        for name, value in self.environment(container).items():
            command += ["-e", f"{name}={value}"]
        command += self.mounts(container)
        if stays:
            command += ["-d", "--restart", "always"]
        if "workingDir" in container:
            command += ["--workdir", container["workingDir"]]
        entry, arguments = container.get("command") or [], container.get("args") or []
        if entry:
            command += ["--entrypoint", entry[0]]
        repository = re.split(r"[@:](?!.*/)", container["image"])[0]
        subprocess.run(["docker", "rm", "-f", self.docker_name(container)], capture_output=True)
        done = subprocess.run([*command, self.images.get(repository, container["image"]), *entry[1:], *arguments], stdout=subprocess.DEVNULL if stays else None)
        if done.returncode:
            sys.exit(f"{container['name']}: exit {done.returncode}")

    def wait(self, container, probe):
        """Wait for a probe to pass, as long as it allows itself."""
        wanted = container.get(probe)
        if not wanted:
            return
        began, budget = time.time(), max(60, wanted.get("periodSeconds", 10) * wanted.get("failureThreshold", 3))
        name = self.docker_name(container)
        while not self.passes(container, wanted):
            keeps_stopping = int(run("docker", "inspect", "-f", "{{.RestartCount}}", name)) > 2
            if keeps_stopping or time.time() - began > budget:
                sys.exit(f"{container['name']} {'keeps stopping' if keeps_stopping else f'never passed its {probe}'}: read docker logs {name}")
            time.sleep(1)
        print(f"{container['name']}: {probe} passes after {time.time() - began:.0f} s", flush=True)

    def passes(self, container, probe):
        if "exec" in probe:
            return not subprocess.run(["docker", "exec", self.docker_name(container), *probe["exec"]["command"]], capture_output=True).returncode
        if "httpGet" not in probe:
            sys.exit(f"podrun.py doesn't know this probe: {probe}")
        get = probe["httpGet"]
        port = next((each["containerPort"] for each in container.get("ports") or [] if each.get("name") == get["port"]), get["port"])
        headers = {each["name"]: each["value"] for each in get.get("httpHeaders") or []}
        request = urllib.request.Request(f"http://{self.address}:{port}{get.get('path', '/')}", headers=headers)
        try:
            return urllib.request.build_opener(urllib.request.ProxyHandler({})).open(request, timeout=probe.get("timeoutSeconds", 1)).status < 400
        except OSError:
            return False

    def up(self, internet):
        if not internet and NETWORK not in run("docker", "network", "ls", "--format", "{{.Name}}").split():
            run("docker", "network", "create", "--internal", NETWORK)
        self.rm()
        self.make_volumes()
        # Docker empties a volume in memory once no container has it, so the one that holds the network holds those too.
        kept = [part for each in self.volumes.values() if isinstance(each, str) for part in ("-v", f"{each}:/{each}")]
        run("docker", "run", "-d", "--name", self.name, "--network", "bridge" if internet else NETWORK, *kept, "--entrypoint", "sleep", PAUSE, "infinity")
        networks = json.loads(run("docker", "inspect", self.name))[0]["NetworkSettings"]["Networks"]
        self.address = next(iter(networks.values()))["IPAddress"]
        for container in self.inits:
            self.start(container, container in self.sidecars)
            if container in self.sidecars:
                self.wait(container, "startupProbe")
        for container in self.containers:
            self.start(container, True)
        for container in self.containers:
            self.wait(container, "startupProbe")
        for container in [*self.sidecars, *self.containers]:
            self.wait(container, "readinessProbe")
        print(f"ready at {self.address}, by the name {self.host}")

    def stop(self):
        """The containers together, then the sidecars, last one first, in what is left of the grace period."""
        grace, began = self.spec.get("terminationGracePeriodSeconds", 30), time.time()
        for group in (self.containers, *([each] for each in reversed(self.sidecars))):
            left = str(max(1, int(grace - (time.time() - began))))
            for each in [subprocess.Popen(["docker", "stop", "-t", left, self.docker_name(container)], stdout=subprocess.DEVNULL) for container in group]:
                each.wait()
        for container in [*self.containers, *self.sidecars]:
            print(
                self.docker_name(container),
                run("docker", "inspect", "-f", "exit {{.State.ExitCode}}, out of memory {{.State.OOMKilled}}, restarts {{.RestartCount}}", self.docker_name(container), check=False),
            )
        print(f"stopped in {time.time() - began:.0f} s of {grace}")

    def rm(self):
        for name in [self.name, *(self.docker_name(each) for each in [*self.inits, *self.containers])]:
            subprocess.run(["docker", "rm", "-f", "-v", name], capture_output=True)
        for volume in self.spec.get("volumes") or []:
            subprocess.run(["docker", "volume", "rm", "-f", f"{self.name}-{volume['name']}"], capture_output=True)
        shutil.rmtree(self.state / "pod", ignore_errors=True)


def main():
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("do", choices=["up", "stop", "rm"])
    parser.add_argument("app", type=lambda path: Path(path).resolve())
    parser.add_argument("state", type=lambda path: Path(path).resolve())
    parser.add_argument("--secret", action="append", default=[], metavar="FILE")
    parser.add_argument("--need", action="append", default=[], metavar="NAME=IP:PORT")
    parser.add_argument("--image", action="append", default=[], metavar="FROM=TO")
    parser.add_argument("--internet", action="store_true")
    given = parser.parse_args()
    secrets = [each for file in given.secret for each in yaml.safe_load_all(Path(file).read_text()) if each]
    objects = manifests(given.app, dict(each.split("=", 1) for each in given.need))
    pod = Pod(given.app, given.state, objects, secrets, dict(each.split("=", 1) for each in given.image))
    pod.up(given.internet) if given.do == "up" else getattr(pod, given.do)()


if __name__ == "__main__":
    main()
