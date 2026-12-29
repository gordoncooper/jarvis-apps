#!/usr/bin/env python3
# /// script
# dependencies = ["gguf", "numpy", "PyYAML"]
# ///
"""Runs this app's pod in Docker, from its rendered chart and under its limits, and checks what the README promises and
what app.yaml's script needs of llama.cpp. By hand, when the app or its llama.cpp changes.

    uv run llama-cpp/src/test/check.py

Needs Linux, Docker, and helm. The models are tiny and random, made here and served from here, so nothing is downloaded
but the images, and no card is needed. What only a card shows isn't checked.
"""

import http.client
import http.server
import json
import os
import re
import shutil
import subprocess
import sys
import tempfile
import threading
import time
from hashlib import sha256
from pathlib import Path

import gguf
import numpy as np
import yaml

APP = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(APP.parent / "ci"))
import podrun  # noqa: E402

CHART = yaml.safe_load((APP / "app.yaml").read_text())["spec"]["chart"]
STATE = Path(tempfile.mkdtemp(prefix="llama-cpp-check-"))
VOLUME = STATE / "pvc" / "models"
failed = []


def check(what, good, seen=""):
    print(f"ok      {what}" if good else f"FAILED  {what}\n        {seen}", flush=True)
    good or failed.append(what)


# ── Models, and a server for their files


def make_model(seed, width=128, layers=4):
    """A random model that knows single bytes."""
    path = STATE / "made.gguf"
    out, random = gguf.GGUFWriter(path, "llama"), np.random.default_rng(seed)
    tokens = [b"<unk>", b"<s>", b"</s>", *(f"<0x{byte:02X}>".encode() for byte in range(256))]
    kinds = [gguf.TokenType.UNKNOWN, *[gguf.TokenType.CONTROL] * 2, *[gguf.TokenType.BYTE] * 256]
    out.add_tokenizer_model("llama"), out.add_token_list(tokens), out.add_token_types(kinds)
    out.add_token_scores([0.0] * len(tokens)), out.add_bos_token_id(1), out.add_eos_token_id(2)
    out.add_chat_template("{% for m in messages %}{{ m.content }}\n{% endfor %}")
    out.add_block_count(layers), out.add_context_length(65536), out.add_embedding_length(width), out.add_vocab_size(len(tokens))
    out.add_feed_forward_length(4 * width), out.add_head_count(4), out.add_head_count_kv(4), out.add_layer_norm_rms_eps(1e-5)

    def weights(name, *shape):
        out.add_tensor(f"{name}.weight", random.standard_normal(shape, dtype=np.float32) * 0.02 if len(shape) > 1 else np.ones(shape, np.float32))

    weights("token_embd", len(tokens), width), weights("output", len(tokens), width), weights("output_norm", width)
    for layer in range(layers):
        for name in ("attn_q", "attn_k", "attn_v", "attn_output"):
            weights(f"blk.{layer}.{name}", width, width)
        for name, shape in (("ffn_gate", (4 * width, width)), ("ffn_up", (4 * width, width)), ("ffn_down", (width, 4 * width)), ("attn_norm", (width,)), ("ffn_norm", (width,))):
            weights(f"blk.{layer}.{name}", *shape)
    out.write_header_to_file(), out.write_kv_data_to_file(), out.write_tensors_to_file(), out.close()
    return path.read_bytes()


class Files(http.server.BaseHTTPRequestHandler):
    """Serves `held`, with ranges. `cut` ends one download after so many bytes, and `gate` holds one there."""

    held, cut, gate, asked, ranges = {}, {}, {}, [], True

    def do_HEAD(self):
        self.send_response(200 if self.path in self.held else 404)
        self.send_header("Content-Length", str(len(self.held.get(self.path, b""))))
        self.end_headers()

    def do_GET(self):
        data, start = self.held.get(self.path), int((re.findall(r"\d+", self.headers.get("Range", "") if self.ranges else "") or ["0"])[0])
        self.asked.append((self.path, start))
        if data is None or start >= len(data):
            self.send_response(404 if data is None else 416)
            self.send_header("Content-Length", "0")
            return self.end_headers()
        self.send_response(206 if start else 200)
        self.send_header("Content-Length", str(len(data) - start))
        if start:
            self.send_header("Content-Range", f"bytes {start}-{len(data) - 1}/{len(data)}")
        self.end_headers()
        stop = self.cut.pop(self.path, None)
        half = stop or start + (len(data) - start) // 2
        self.wfile.write(data[start:half])
        if stop:
            return self.connection.close()
        if self.path in self.gate:
            self.wfile.flush()
            self.gate[self.path].wait()
        self.wfile.write(data[half:])

    def log_message(self, *_):
        pass


def put(name, data):
    """A file in the volume, as the pod's own user would leave it."""
    path = VOLUME / name
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_bytes(data)
    podrun.run("chown", "-R", "1000:1000", VOLUME)
    return path


def serve(name, data):
    """An entry for `data`, under this name in the list, the server and the volume."""
    Files.held[f"/{name}"] = data
    return {"path": name, "url": f"http://{GATEWAY}:{PORT}/{name}", "sha256": sha256(data).hexdigest()}


# ── The pod


def render(values):
    """The app's objects with an entry's values over its own, or Helm's complaint."""
    for name, content in (("app", CHART["values"]), ("env", values)):
        (STATE / name).write_text(yaml.safe_dump(content))
    command = ("helm", "template", "llama-cpp", CHART["url"], "--version", CHART["version"], "-f", STATE / "app", "-f", STATE / "env")
    done = subprocess.run(command, capture_output=True, text=True)
    return [each for each in yaml.safe_load_all(done.stdout) if each] if not done.returncode else done.stderr


def pod(*models, env=None):
    # One thread: llama.cpp's threads wait for each other in a loop, which a busy machine makes endless.
    llama = {"env": {"LLAMA_ARG_THREADS": "1", **(env or {})}, "resources": {"limits": {"cpu": str(os.cpu_count()), "memory": "2Gi"}}}
    objects = render({"models": list(models), "controllers": {"llama-cpp": {"containers": {"llama": llama}}}})
    return podrun.Pod(APP, STATE, objects, [], {}) if isinstance(objects, list) else sys.exit(objects)


def fetch(pod):
    """The init container alone: how it ended, and what it said."""
    pod.address = "none"
    pod.rm(), pod.make_volumes()
    podrun.run("docker", "run", "-d", "--name", pod.name, "--network", podrun.NETWORK, "--entrypoint", "sleep", podrun.PAUSE, "infinity")
    try:
        pod.start(pod.inits[0], False)
        good = True
    except SystemExit:
        good = False
    return good, said(pod, "fetch")


def said(pod, container="llama"):
    done = subprocess.run(["docker", "logs", f"{pod.name}-{container}"], capture_output=True, text=True)
    return done.stdout + done.stderr


def call(pod, path, timeout=300, **body):
    connection = http.client.HTTPConnection(pod.address, 8080, timeout=timeout)
    connection.request("POST" if body else "GET", path, json.dumps(body) if body else None)
    answer = connection.getresponse()
    return answer.status, json.loads(answer.read())


def ask(pod, model, tokens=4):
    return call(pod, "/v1/chat/completions", model=model, max_tokens=tokens, ignore_eos=True, messages=[{"role": "user", "content": "hi"}])


def listed(pod):
    return {each["id"]: each["status"]["value"] for each in call(pod, "/v1/models")[1]["data"]}


def until(what, seconds=60):
    end = time.time() + seconds
    while not (found := what()) and time.time() < end:
        time.sleep(0.05)
    return found


def files():
    return sorted(str(path.relative_to(VOLUME)) for path in VOLUME.rglob("*") if not path.is_dir())


# ── What's checked


def entries():
    """What an entry can say, as far as Helm reads it."""
    readme = (APP / "README.md").read_text()
    for block in re.findall(r"(?s)```yaml\n(.*?)```", readme):
        entry = yaml.safe_load(block)["apps"]["llama-cpp"]
        check(f"the README's entry renders: {', '.join(m['name'] for m in entry['values'].get('models', [])) or 'no list'}", isinstance(render(entry["values"]), list))
    main = render({})[-1]["spec"]["template"]["spec"]["containers"][0]
    check("with no list, the server is the image's own command", "command" not in main and "args" not in main, main)
    good = {"path": "a.gguf", "url": "https://example.org/a.gguf", "sha256": "0" * 64}
    for env in {"LLAMA_ARG_HF_REPO": "x"}, [{"name": "LLAMA_ARG_ALIAS", "value": "x"}]:
        said = render({"models": [{"name": "a", "files": [good]}], "controllers": {"llama-cpp": {"containers": {"llama": {"env": env}}}}})
        check("refused: a model in env beside the list", isinstance(said, str) and " names a model beside the list" in said, said)
    for what, wrong in (
        ("model a: a.gguf needs its sha256", [{"name": "a", "files": [{**good, "sha256": None}]}]),
        ("model a: a.gguf has no url", [{"name": "a", "files": [{**good, "url": None}]}]),
        ("model a has no files", [{"name": "a"}]),
        ("two models are named a", [{"name": "a", "files": [good]}] * 2),
        ("a.gguf is listed twice, with two different sha256", [{"name": "a", "files": [good]}, {"name": "b", "files": [{**good, "sha256": "1" * 64}]}]),
        ('model 1 is named "a:b"', [{"name": "a:b", "files": [good]}]),
        ("model a: llama.cpp can't read chat-template", [{"name": "a", "files": [good], "settings": {"chat-template": "x # y"}}]),
    ):
        said = render({"models": wrong})
        check(f"refused: {what}", isinstance(said, str) and what in said, said)


def hugging_face(a):
    """Plays Hugging Face, with the repository some/one, and gives the server's env that names it."""
    commit, held, file = "1" * 40, Files.held["/a/a.gguf"], "x-Q4_0.gguf"
    Files.held |= {
        "/api/models/some/one/refs": json.dumps({"branches": [{"name": "main", "targetCommit": commit}]}).encode(),
        f"/api/models/some/one/tree/{commit}?recursive=true": json.dumps([{"type": "file", "path": file, "size": len(held), "lfs": {"oid": a["sha256"]}}]).encode(),
        f"/some/one/resolve/{commit}/{file}": held,
    }
    return {"HF_ENDPOINT": f"http://{GATEWAY}:{PORT}/", "LLAMA_ARG_HF_REPO": "some/one:Q4_0"}


def none(a):
    """No list: llama.cpp reads the server's env, and downloads by itself."""
    running = pod(env=HUGGING_FACE)
    running.up(False)
    check("without a list, LLAMA_ARG_HF_REPO runs its model", [m["id"] for m in call(running, "/v1/models")[1]["data"]] == ["some/one:Q4_0"] and ask(running, "x")[0] == 200)
    put("notes", b"x"), running.up(False)
    check("and nothing in the volume is deleted", "notes" in files() and len(files()) > 3, files())
    Files.asked.clear()
    check("the same file in a list is taken from there", fetch(pod({"name": "a", "files": [a]}))[0] and not Files.asked and files() == ["a/a.gguf", "a/a.gguf.sha256"], (Files.asked, files()))
    shutil.rmtree(VOLUME)


def one(a):
    """A list of one: the server runs it directly."""
    model = {"name": "a", "files": [a], "settings": {"ctx-size": 4096, "no_warmup": True, "context-shift": False, "flash-attn": True, "alias": "old"}}
    Files.cut["/a/a.gguf"] = 100_000
    cut = fetch(pod(model))
    check("a download cut short stops the pod, and says of which file", not cut[0] and "a/a.gguf: not downloaded" in cut[1], cut)
    put("stray/deep/file", b"x"), (VOLUME / "stray/link").symlink_to("nowhere")
    Files.asked.clear()
    running = pod(model)
    running.up(False)
    check("it goes on where it stopped", Files.asked == [("/a/a.gguf", 100_000)], Files.asked)
    check("what no model lists is gone", files() == ["a/a.gguf", "a/a.gguf.sha256"], files())
    status, props = call(running, "/props")
    process = podrun.run("docker", "exec", f"{running.name}-llama", "sh", "-c", "tr '\\0' ' ' < /proc/1/cmdline")
    check("the server itself runs it, with its settings", process == "/app/llama-server --alias a --no-context-shift --ctx-size 4096 --flash-attn true --model a/a.gguf --no-warmup", process)
    check("they win over the app's", props["default_generation_settings"]["n_ctx"] == 4096, props)
    check("it's listed by its name, and answers to any", [m["id"] for m in call(running, "/v1/models")[1]["data"]] == ["a"] and ask(running, "whatever")[0] == 200)

    # A byte changes behind the hash's back: a start that hashed the file would find it.
    file, was = VOLUME / "a/a.gguf", (VOLUME / "a/a.gguf").stat().st_mtime_ns
    data = bytearray(file.read_bytes())
    data[-1] ^= 1
    file.write_bytes(data), os.utime(file, ns=(was, was))
    Files.asked.clear()
    running.up(False)
    check("a restart downloads and hashes nothing again", not Files.asked and file.read_bytes() == data, Files.asked)
    os.utime(file)
    check("a file that was touched is hashed again, and replaced if it's wrong", fetch(pod(model))[0] and file.read_bytes() == Files.held["/a/a.gguf"])
    began = time.time()
    running.up(False), running.stop()
    check("it stops within its grace period", time.time() - began < 25)


def wrong(a, b):
    """A file that isn't the one pinned."""
    shutil.rmtree(VOLUME, ignore_errors=True)
    typo = {"name": "a", "files": [{**a, "sha256": b["sha256"]}]}
    Files.asked.clear()
    for start in ("first", "second"):
        good, text = fetch(pod(typo))
        line = f"a/a.gguf: {a['url']} has sha256 {a['sha256']}, and {b['sha256']} is pinned"
        check(f"a wrong hash stops the pod at its {start} start, and says which file", not good and line in text, text)
    check("it's downloaded once", len(Files.asked) == 1 and files() == ["a/a.gguf.wrong"], (Files.asked, files()))
    check("the right hash starts it", fetch(pod({"name": "a", "files": [a]}))[0] and files() == ["a/a.gguf", "a/a.gguf.sha256"], files())
    good, text = fetch(pod({"name": "a", "files": [a], "settings": {"ctxsize": 1}}))
    check("so does a wrong setting, in llama.cpp's own words", not good and text.strip() == "[a] error: invalid argument: --ctxsize", text)
    running = pod({"name": "a", "files": [a], "settings": {"ctx-size": "big"}})
    check("a wrong value, or what only the card can judge, is the server's to say", fetch(running)[0] and fetch(pod({"name": "a", "files": [a], "settings": {"device": "CUDA0"}}))[0])
    for more in ([], [{"name": "b", "files": [a]}]):
        running = pod({"name": "a", "files": [a], "settings": {"ctx-size": "big"}}, *more)
        stops = False
        try:
            running.up(False)
        except SystemExit:
            stops = True
        check(f"and it stops the pod in a list of {len(more) + 1}", stops and 'error while handling argument "--ctx-size": stoi' in said(running), said(running))
    # A partial download of something else, as after a power cut or a changed address.
    shutil.rmtree(VOLUME)
    put(f"a/a.gguf.{a['sha256']}.part", b"x" * 5000)
    model = {"name": "a", "files": [a]}
    good, text = fetch(pod(model))
    check("a partial file gone bad mends itself at the next start", not good and "so it starts over" in text and fetch(pod(model))[0], text)
    (VOLUME / "a/a.gguf.sha256").unlink(), (VOLUME / "a/a.gguf").rename(VOLUME / f"a/a.gguf.{a['sha256']}.part")
    check("one that was whole already is kept", fetch(pod(model))[0], files())
    Files.ranges, Files.cut["/b/b.gguf"] = False, 5000
    model = {"name": "b", "files": [b]}
    check("a server without ranges starts over", [fetch(pod(model))[0] for _ in range(3)] == [False, False, True], files())
    Files.ranges = True


def several(a, b):
    """A list of more: llama.cpp's router swaps between them."""
    shutil.rmtree(VOLUME, ignore_errors=True)
    pod(env=HUGGING_FACE).up(False)  # What it leaves behind isn't offered.
    put("a/a.gguf", Files.held["/a/a.gguf"])
    Files.asked.clear()
    gate = Files.gate["/b/b.gguf"] = threading.Event()
    template = serve("b/chat.jinja", b"{% for m in messages %}{{ m.role }}: {{ m.content }}\n{% endfor %}")
    models = [
        {"name": "a", "files": [a], "settings": {"ctx-size": 65536}},
        {"name": "b", "files": [b, template], "settings": {"ctx-size": 2048, "chat-template-file": "b/chat.jinja", "alias": "old"}},
        {"name": "org/a-short", "files": [a], "settings": {"ctx-size": 1024, "context-shift": False}},
    ]
    typo = {"name": "typo", "files": [{**b, "path": "typo/b.gguf"}], "settings": {"ctxsize": 1}}
    other = {"name": "other", "files": [{**template, "path": "other/b.gguf", "sha256": b["sha256"]}]}
    env = {"HF_ENDPOINT": HUGGING_FACE["HF_ENDPOINT"], "LLAMA_ARG_CTX_SIZE": "512"}
    running = pod(*models, typo, other, env=env)
    running.up(False)
    check("a file put there by hand is hashed and kept", ("/a/a.gguf", 0) not in Files.asked and "a/a.gguf.sha256" in files(), Files.asked)
    check("the first model is loaded at the start", until(lambda: listed(running).get("a") == "loaded"), listed(running))
    until(lambda: ("/b/b.gguf", 0) in Files.asked)

    # A long answer, during which b arrives, and someone asks for it.
    answers = {}

    def take(key, *what):
        answers[key] = (*ask(running, *what), time.time())

    long = threading.Thread(target=take, args=("a", "a", 8_000))
    long.start()
    time.sleep(1)
    check("a model whose file is still to come isn't offered", listed(running) == {"a": "loaded", "org/a-short": "unloaded"} and ask(running, "b")[0] == 400, listed(running))
    gate.set()
    check("it's offered once it's here, while another answers", until(lambda: "b" in listed(running)) and listed(running)["a"] == "loaded" and long.is_alive(), listed(running))
    swap = threading.Thread(target=take, args=("b", "old"))
    swap.start(), swap.join(), long.join()
    whole = answers["a"][1].get("usage", {}).get("completion_tokens")
    check("a call for another name waits until the answer has ended, whole, and then swaps", whole == 8_000 and answers["b"][0] == 200 and answers["b"][2] > answers["a"][2], answers)
    check("one is loaded at a time", listed(running) == {"a": "unloaded", "b": "loaded", "org/a-short": "unloaded"}, listed(running))
    props = {name: call(running, f"/props?model={name}")[1] for name in ("b", "a", "org/a-short")}
    check("each has its own settings", [each["default_generation_settings"]["n_ctx"] for each in props.values()] == [2048, 65536, 1024], props)
    check("one can be a file that comes with it", "m.role" in props["b"]["chat_template"], props["b"])
    check("two share a file, which came once", [path for path, _ in Files.asked].count("/a/a.gguf") == 0, Files.asked)
    check("a name that isn't listed is refused", ask(running, "some/one:Q4_0")[0] == 400)
    said_now = said(running)
    check("one with a wrong setting is left out before it's downloaded, and the log says why", "[typo] error: invalid argument: --ctxsize" in said_now and [path for path, _ in Files.asked].count("/b/b.gguf") == 1, said_now)
    check("so is one with a wrong hash", f"other/b.gguf: {template['url']} has sha256 {template['sha256']}, and {b['sha256']} is pinned" in said_now and "other" not in listed(running), said_now)

    podrun.run("docker", "exec", f"{running.name}-llama", "sh", "-c", r"kill -9 $(grep -lz '^--alias$' /proc/[0-9]*/cmdline | cut -d / -f 3)")
    check("a model's process dies: the server goes on without it", until(lambda: set(listed(running).values()) == {"unloaded"}) and call(running, "/health")[0] == 200, listed(running))
    check("and the next call loads it again", ask(running, "org/a-short")[0] == 200)
    offered = set(listed(running))
    call(running, "/models", model="some/one:Q4_0"), time.sleep(3)
    check("a caller can't have it download a model", set(listed(running)) == offered and "/resolve/" not in str(Files.asked) and "/refs" in str(Files.asked), (listed(running), Files.asked))
    running.stop()

    # Without the two that are wrong, and then without b.
    Files.asked.clear()
    running = pod(*models)
    running.up(False)
    check("a restart offers them all at once, and downloads nothing", set(listed(running)) == {"a", "b", "org/a-short"} and not Files.asked, (listed(running), Files.asked))
    check("what no model lists goes, beside the running server", until(lambda: "other/b.gguf.wrong" not in files()), files())
    running = pod(models[0], models[2])
    running.up(False)
    check("a model dropped from the list goes with its files", until(lambda: files() == ["a/a.gguf", "a/a.gguf.sha256"]), files())


def main():
    global GATEWAY, PORT, HUGGING_FACE
    if podrun.NETWORK not in podrun.run("docker", "network", "ls", "--format", "{{.Name}}").split():
        podrun.run("docker", "network", "create", "--internal", podrun.NETWORK)
    GATEWAY = json.loads(podrun.run("docker", "network", "inspect", podrun.NETWORK))[0]["IPAM"]["Config"][0]["Gateway"]
    server = http.server.ThreadingHTTPServer(("", 0), Files)
    server.handle_error = lambda *_: None  # curl hanging up, where it can't resume
    PORT = server.server_address[1]
    threading.Thread(target=server.serve_forever, daemon=True).start()
    a, b = (serve(f"{name}/{name}.gguf", make_model(seed)) for seed, name in enumerate("ab"))
    HUGGING_FACE = hugging_face(a)
    try:
        entries(), none(a), one(a), wrong(a, b), several(a, b)
    finally:
        pod({"name": "a", "files": [a]}).rm()
        shutil.rmtree(STATE, ignore_errors=True)
    sys.exit(f"{len(failed)} failed: {', '.join(failed)}" if failed else 0)


if __name__ == "__main__":
    main()
