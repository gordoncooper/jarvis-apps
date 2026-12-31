#!/usr/bin/env python3
"""Runs LocalAI in Docker as its pod would, and checks what the README promises. By hand, at each move to another LocalAI
release, since most of it rests on how that release behaves.

    python3 localai/src/test/check.py                     # the README's CPU entry: 5 GB to download, 8 GB of memory
    python3 localai/src/test/check.py transcribe speak    # some of its models: 2 GB

Needs Linux, Docker, helm and PyYAML, and leaves only the image behind. A CUDA build needs a card, so only its pin is
checked. `speak` is made of both engines here, as on a card, but Qwen runs on the processor, four times slower than it plays. routes.txt is rewritten with the paths that answer: read what git shows as new there, and close in app.yaml what
no app needs.
"""

import copy
import io
import json
import pathlib
import re
import shutil
import socket
import subprocess
import sys
import tarfile
import tempfile
import threading
import time
import urllib.request
from concurrent.futures import ThreadPoolExecutor

import yaml

APP = next(p for p in pathlib.Path(__file__).resolve().parents if (p / "app.yaml").exists())
CHART = yaml.safe_load((APP / "app.yaml").read_text())["spec"]["chart"]
README = (APP / "README.md").read_text()
IMAGE = "{repository}:{tag}".format(**CHART["values"]["images"]["cpu"])
RELEASE = IMAGE.split(":")[1].split("@")[0]
NAME = "localai-check"
VOLUMES = ("models", "backends", "tmp", "data", "configuration", "voices")
FOLDER = tempfile.TemporaryDirectory(prefix=NAME)  # Gone when the script ends.
TMP = pathlib.Path(FOLDER.name)
WORD = "marmalade"  # In what's said and asked, to look for afterwards.
SENTENCE = f"The {WORD} is on the top shelf, beside the honey."
# As a card has it, and a CPU doesn't unless an env writes it out.
BOTH = {"name": "speak", "failover": {"targets": [{"model": "speak-qwen"}, {"model": "speak-kokoro"}]}}
failed = []


def check(what, good, seen=""):
    print(f"ok      {what}" if good else f"FAILED  {what}\n        {seen}", flush=True)
    good or failed.append(what)


def run(*command):
    return subprocess.run([str(c) for c in command], capture_output=True)


def fetch(url):
    with urllib.request.urlopen(url, timeout=120) as answer:
        return answer.read()


def render(values):
    """The pod, from the app's values with an entry's over them. LocalAI's config goes to a file. The app's clips come from
    this folder, since their tag is made only once this version is merged."""
    for name, content in (("app", CHART["values"]), ("env", values | {"clips": {"from": "file:///clips"}})):
        (TMP / name).write_text(yaml.safe_dump(content))
    chart = ("helm", "template", "localai", CHART["url"], "--version", CHART["version"])
    done = run(*chart, "-f", TMP / "app", "-f", TMP / "env")
    objects = {o["kind"]: o for o in yaml.safe_load_all(done.stdout) if o} or sys.exit(done.stderr.decode())
    (TMP / "models").mkdir(exist_ok=True)
    (TMP / "models/models.yaml").write_text(objects["ConfigMap"]["data"]["models.yaml"])
    return objects["Deployment"]["spec"]["template"]["spec"]


def container(pod, kind, *options):
    """One container of the pod, as its user, with its limits, settings and mounts."""
    spec, user, limits = pod[kind][0], pod["securityContext"], pod[kind][0]["resources"]["limits"]
    options += (f"--user={user['runAsUser']}:{user['runAsGroup']}", *([f"--cpus={limits['cpu']}"] if "cpu" in limits else ()))
    options += (f"--memory={limits['memory'].removesuffix('i')}", *(f"-e={e['name']}={e['value']}" for e in spec["env"]))
    options += (f"-v={APP}/src/voices:/clips:ro",)
    for mount in spec["volumeMounts"]:
        source = f"{NAME}-{mount['subPath']}" if "subPath" in mount else TMP / mount["name"]
        options += (f"-v={source}:{mount['mountPath']}" + (":ro" if mount.get("readOnly") else ""),)
    command = [*spec.get("command", []), *spec.get("args", [])]
    options += (f"--entrypoint={command[0]}",) if command else ()
    return run("docker", "run", "--read-only", "--cap-drop=ALL", "--security-opt=no-new-privileges", *options, spec["image"], *command[1:])


def downloads(pod, network="bridge"):
    return container(pod, "initContainers", "--rm", f"--network={network}")


def shell(script, user=10001):
    volumes = [f"-v={NAME}-{v}:/{v}" for v in VOLUMES]
    return run("docker", "run", "--rm", f"--user={user}", "--entrypoint=sh", *volumes, IMAGE, "-c", script).stdout.decode()


def call(path, *options, body=None):
    """Status and answer, asked from inside the server's container, and which model of a failover gave it."""
    options += ("-H", "content-type: application/json", "-d", json.dumps(body)) if body is not None else ()
    done = run("docker", "exec", NAME, "curl", "-s", "-w", "%{stderr}%{http_code} %header{x-localai-served-model}", *options, f"localhost:8080{path}")
    status, _, served = done.stderr.decode().partition(" ")
    return int(status) if status.isdigit() else 0, done.stdout, served


def pins():
    """Docker goes by the digest alone, so nothing else would notice one that isn't its tag's."""
    for repository, pin in [(i["repository"].removeprefix("quay.io/"), i["tag"]) for i in CHART["values"]["images"].values()] + [
        ("go-skynet/local-ai-backends", pin) for builds in CHART["values"]["backends"].values() for pin in builds.values()
    ]:
        tag, digest = pin.split("@")
        found = json.loads(fetch(f"https://quay.io/api/v1/repository/{repository}/tag/?onlyActiveTags=true&specificTag={tag}"))
        now = [t["manifest_digest"] for t in found["tags"]]
        check(f"{tag} is of {RELEASE}, at its digest", tag.startswith(RELEASE) and now == [digest], f"on quay.io: {now}")
    check("the README names the release", f"[LocalAI](https://localai.io) {RELEASE[1:]} " in README)


def say(text, *options, model="speak", **more):
    return call("/v1/audio/speech", *options, body={"model": model, "input": text, "stream": True, "params": {"max_new_tokens": "120"}, **more})


def hear():
    heard = call("/v1/audio/transcriptions", "-F", "model=transcribe", "-F", "file=@/tmp/said.wav")
    return " ".join(re.findall(r"[a-z]+", json.loads(heard[1])["text"].lower())) if heard[0] == 200 else heard


def speech(models):
    texts = SENTENCE, "Good morning."
    alone = [len(say(text, model="speak-kokoro")[1]) for text in texts]
    with ThreadPoolExecutor(2) as both:
        mixed = [sizes for _ in range(8) if (sizes := [len(a) for _, a, _ in both.map(lambda text: say(text, model="speak-kokoro"), texts)]) != alone]
    check("Kokoro: sound, also when streamed requests overlap", min(alone) > 40_000 and not mixed, (alone, mixed))
    silent, refused = say("Hello.", model="speak-kokoro", voice="alloy"), say("Hello.", model="speak-kokoro", voice="alloy", stream=False)
    check("Kokoro: an unknown voice is silence when streamed, else an error", len(silent[1]) == 44 and refused[0] >= 400, (silent, refused))
    seconds = (len(say(SENTENCE, model="speak-qwen", params={"max_new_tokens": "25"})[1]) - 44) / 48_000
    check("Qwen: 12.5 steps for a second of sound, and it stops at a caller's limit", 1.8 <= seconds <= 2.1, seconds)

    listed = {each["model"]: each["voices"] for each in json.loads(call("/v1/audio/voices")[1])["data"]}
    check("the list has both engines, and the env's own voice", listed.keys() == {"speak-qwen", "speak-kokoro"} and "/voices/anna.wav" in str(listed), listed)
    if "transcribe" in models:
        for model, voices in listed.items():
            for voice in voices:
                # Qwen adds or repeats a word now and then, so it may try twice.
                for _ in range(2):
                    say(SENTENCE, "-o", "/tmp/said.wav", model=model, voice=voice["name"], **{k: v for k, v in voice.items() if k == "language"})
                    if (heard := hear()) == (want := " ".join(re.findall(r"[a-z]+", SENTENCE.lower()))):
                        break
                check(f"{model} as {voice['name']}: transcribe hears what it said", heard == want, heard)
    failover()


def failover():
    def served(who, seconds=0):
        """Whether `speak` is `who`, now or within some seconds."""
        until = time.time() + seconds
        while (answer := say("Good morning."))[2] != who or len(answer[1]) < 40_000:
            if time.time() > until:
                return False
            time.sleep(5)
        return True

    def stands_in(what):
        check(f"speak: {what}, Kokoro stands in", served("speak-kokoro"))
        check("speak: Qwen comes back", served("speak-qwen", 120))

    check("speak: Qwen answers", served("speak-qwen"))
    silent = say("Hello.", voice="af_heart")
    check("speak: a voice Qwen doesn't have is a 200 without sound", silent[0] == 200 and len(silent[1]) < 1000, silent)
    stands_in("after a voice Qwen doesn't have")
    shell("mv /voices/wren.wav /voices/gone")
    gone = served("speak-kokoro")
    shell("mv /voices/gone /voices/wren.wav")
    check("speak: with its clip gone, Kokoro stands in", gone)
    check("speak: Qwen comes back", served("speak-qwen", 120))
    with ThreadPoolExecutor(1) as other:
        cut = other.submit(say, " ".join([SENTENCE] * 3), params={"max_new_tokens": "400"})
        time.sleep(8)
        run("docker", "exec", NAME, "pkill", "-9", "-f", "/backends/qwen3-tts-cpp/")
        cut = cut.result()
    check("speak: with Qwen killed in the middle, the sentence stops", cut[2] == "speak-qwen" and len(cut[1]) < 400_000, (cut[2], len(cut[1])))
    stands_in("after Qwen was killed")


def answers(models):
    listed = {m["id"] for m in json.loads(call("/v1/models")[1])["data"]}
    check("it lists the entry's models, and both engines", listed == models | ({"speak-qwen", "speak-kokoro"} if "speak" in models else set()), listed)
    if "speak" in models:
        speech(models)
    if "embeddings" in models:
        few, many = (call("/v1/embeddings", body={"model": "embeddings", "input": WORD + " 7" * n}) for n in (9, 5000))
        numbers = len(json.loads(few[1])["data"][0]["embedding"]) if few[0] == 200 else few
        check("embeddings: 1,024 numbers, and an error past 4,095 tokens", numbers == 1024 and many[0] >= 400, (numbers, many[0]))
    if "chat" in models:
        question = {"role": "user", "content": f"What is {WORD} made of?"}
        code, answer = call("/v1/chat/completions", body={"model": "chat", "max_tokens": 40, "messages": [question]})
        check("chat: answers", code == 200 and json.loads(answer)["choices"][0]["message"]["content"], answer)
    logs = [run("docker", "logs", NAME), *(call(f"/api/backend-logs/{model}") for model in models)]
    files = run("docker", "exec", NAME, "grep", "-rl", WORD, "/data", "/configuration", "/tmp").stdout
    check("none of it is in a log or a file", WORD not in str(logs).lower() and not files, files or "a log")


def routes():
    """Asks for every path in the release's source, and lists those that LocalAI doesn't answer as unknown or turned off."""
    known = set()
    source = fetch(f"https://github.com/mudler/LocalAI/archive/refs/tags/{RELEASE}.tar.gz")
    with tarfile.open(fileobj=io.BytesIO(source)) as archive:
        for member in archive:
            if re.search(r"/core/http/.*(?<!_test)\.go$", member.name):
                text = archive.extractfile(member).read().decode()
                paths, groups = (set(re.findall(pattern, text)) for pattern in (r'"(/[\w.:*/-]*)"', r'\.Group\("(/[^"]*)"'))
                known |= {re.sub(r":\w+|\*", "x", path) for path in paths | {g + p for g in groups for p in paths}}
    asked = [f"localhost:8080{path}" for path in sorted(known)]
    done = run("docker", "exec", NAME, "curl", "-s", "-m", "5", "--path-as-is", "-w", "\n@%{http_code}@\n", *asked)
    answered = re.split(rb"\n@(\d+)@\n", done.stdout)[:-1]
    found = [f"{status.decode()} {path}" for path, answer, status in zip(sorted(known), answered[::2], answered[1::2])
             if b"Resource not found" not in answer and b"turned off" not in answer]
    listing = pathlib.Path(__file__).with_name("routes.txt")
    new = set(found) - set(listing.read_text().splitlines() if listing.exists() else [])
    listing.write_text("\n".join(found) + "\n")
    check(f"no route is newly open, of {len(known)}", found and not new, sorted(new))


def server(pod, models):
    """The server has no way out but a proxy that only writes down what's asked of it."""
    run("docker", "network", "create", "--internal", NAME)
    gateway = json.loads(run("docker", "network", "inspect", NAME).stdout)[0]["IPAM"]["Config"][0]["Gateway"]
    proxy, asked = socket.create_server(("", 0)), []

    def listen():
        while True:
            with proxy.accept()[0] as connection:
                asked.append(connection.recv(300).split(b"\r\n")[0])

    threading.Thread(target=listen, daemon=True).start()
    address, start = f"http://{gateway}:{proxy.getsockname()[1]}", time.time()
    container(pod, "containers", "-d", f"--name={NAME}", f"--network={NAME}", f"-e=HTTP_PROXY={address}", f"-e=HTTPS_PROXY={address}")
    startup = pod["containers"][0]["startupProbe"]["exec"]["command"]
    while (probe := run("docker", "exec", NAME, *startup)).returncode:
        if run("docker", "inspect", "-f", "{{.State.Running}}", NAME).stdout != b"true\n" or time.time() - start > 900:
            return check("Ready without the internet", False, probe.stdout.decode() + run("docker", "logs", "--tail=30", NAME).stderr.decode())
        time.sleep(1)
    check(f"Ready without the internet, in {time.time() - start:.0f} s", True)
    answers(models)
    time.sleep(max(0, start + 90 - time.time()))
    called = list(asked)
    call("/", "-x", address)
    check("it asks nothing of the outside in 90 s", asked and not called, called or "Docker can't reach the proxy here")
    routes()


def cache(pod, values):
    """What `downloads` does with the volume of a copy that ran before."""
    again = downloads(pod, "none")
    check("downloads: a second start needs no internet", again.returncode == 0, again.stderr)
    pin, uri, file = pod["initContainers"][0]["env"][1]["value"].split("\n")[-1].split()
    shell(f"mkdir /models/old /backends/old; touch /models/old/a /backends/old/a; cd /models; head -c 9000000 {file} > {file}.partial; rm {file}")
    leftover = "find /models/old /backends/old -type f; find /models -name '*.partial'"
    cut = downloads(pod, "none")
    check("downloads: without a file it stops, and deletes nothing", cut.returncode and len(shell(leftover).split()) == 3, cut.stderr)
    good, left = downloads(pod), shell(leftover)
    check("downloads: it finishes the file, and what no model names goes", good.returncode == 0 and not left, (good.stderr, left))
    pod["initContainers"][0]["env"][1]["value"] = f"{'0' * 64} {uri} {file}"
    bad = downloads(pod)
    check("downloads: a file that isn't the one pinned stops it", bad.returncode and b"is not the file pinned" in bad.stderr, bad.stderr)
    (TMP / "own/anna.wav").unlink()
    without = downloads(render(values), "none")
    check("downloads: a voice that isn't in the env's Secret stops it", without.returncode and b"has no anna.wav" in without.stderr, without.stderr)


def main():
    pins()
    blocks = [yaml.safe_load(block) for block in re.findall(r"(?s)```yaml\n(.*?)```", README)]
    entries = [entry["values"] for block in blocks for entry in block.get("apps", {}).values()]
    for number, values in enumerate(entries, 1):
        check(f"the README's entry {number} renders", render(values))
    values = next(values for values in entries if "controllers" not in values)
    models = [m for m in values["models"] if m in (sys.argv[1:] or [m])]
    values = values | {"models": [BOTH if m == "speak" else m for m in models], "voices": {"own": ["anna"]}}
    pod = render(values)
    (TMP / "own").mkdir()
    shutil.copy(APP / "src/voices/june.wav", TMP / "own/anna.wav")
    TMP.chmod(0o755)
    try:
        shell("chown 10001:10001 " + " ".join(f"/{v}" for v in VOLUMES), user=0)
        first = downloads(pod)
        check("downloads: a first start", first.returncode == 0, first.stderr)
        if first.returncode == 0:
            server(pod, set(models))
            cache(pod, values)
    finally:
        run("docker", "rm", "-f", NAME)
        run("docker", "network", "rm", NAME)
        run("docker", "volume", "rm", *(f"{NAME}-{v}" for v in VOLUMES))
    sys.exit(f"{len(failed)} failed" if failed else 0)


main()
