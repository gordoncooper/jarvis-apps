#!/usr/bin/env python3
"""Does the real llama-server still do what Switchboard rests on? Run it when llama-cpp's pin moves, at that version.

  python3 switchboard/src/test/llama.py <llama.cpp's source> -- <command that runs its llama-server>

with, for example, this command (the folder holds the model this script makes):

  docker run --rm --network host -v /tmp/switchboard-llama:/tmp/switchboard-llama ghcr.io/ggml-org/llama.cpp:server-v1.2.0

The models are small and random, built on a vocabulary file from the source, so no download and no GPU. The times are
this machine's; what has to hold is each line's OK. Needs numpy, and Bun as `bun` or in $BUN. It stops llama-server's
processes by hand, so run it as the user they run as, or as root. Takes about ten minutes, and `--router` before the
source checks the router alone, in one.
"""

import http.client
import json
import os
import signal
import statistics
import subprocess
import sys
import threading
import time
from pathlib import Path

FOLDER = Path("/tmp/switchboard-llama")
SERVER = Path(__file__).resolve().parents[1] / "src" / "server.ts"
LLAMA, PAGE = 18190, 18180
CHAT, BACKGROUND = PAGE + 1, PAGE + 2
failed = []


def make_model(source: Path, path: Path) -> None:
    import numpy as np

    sys.path.insert(0, str(source / "gguf-py"))
    import gguf

    width, layers, heads, hidden, context = 512, 8, 8, 2048, 65536
    vocabulary = gguf.GGUFReader(source / "models/ggml-vocab-llama-spm.gguf")
    out = gguf.GGUFWriter(path, "llama")
    for name, field in vocabulary.fields.items():
        if name.startswith("tokenizer."):
            value, kind = field.contents(), field.types[0]
            out.add_array(name, value) if kind == gguf.GGUFValueType.ARRAY else out.add_key_value(name, value, kind)
    tokens = len(vocabulary.fields["tokenizer.ggml.tokens"].data)
    refusal = "{% if reasoning_effort is defined and reasoning_effort == 'medium' %}{{ raise_exception('no such level') }}{% endif %}<{{reasoning_effort}}>"
    out.add_chat_template(refusal + "{% for m in messages %}<|{{m.role}}|>{{m.content}}\n{% endfor %}<|assistant|>")
    out.add_block_count(layers), out.add_context_length(context), out.add_embedding_length(width)
    out.add_feed_forward_length(hidden), out.add_head_count(heads), out.add_head_count_kv(heads)
    out.add_layer_norm_rms_eps(1e-5), out.add_vocab_size(tokens), out.add_rope_dimension_count(width // heads)
    random = np.random.default_rng(1)

    def weights(*shape: int):
        return random.standard_normal(shape, dtype=np.float32) * 0.02

    out.add_tensor("token_embd.weight", weights(tokens, width))
    out.add_tensor("output_norm.weight", np.ones(width, np.float32))
    out.add_tensor("output.weight", weights(tokens, width))
    for layer in range(layers):
        for norm in ("attn_norm", "ffn_norm"):
            out.add_tensor(f"blk.{layer}.{norm}.weight", np.ones(width, np.float32))
        for part in ("attn_q", "attn_k", "attn_v", "attn_output"):
            out.add_tensor(f"blk.{layer}.{part}.weight", weights(width, width))
        for part, shape in (("ffn_gate", (hidden, width)), ("ffn_up", (hidden, width)), ("ffn_down", (width, hidden))):
            out.add_tensor(f"blk.{layer}.{part}.weight", weights(*shape))
    out.write_header_to_file(), out.write_kv_data_to_file(), out.write_tensors_to_file(), out.close()


ONE = ("-m", str(FOLDER / "tiny.gguf"), "-c", "65536", "-np", "1")
SEVERAL = ("--models-preset", str(FOLDER / "models.ini"), "--models-max", "1")


class Running:
    """llama-server with one slot, and Switchboard in front of it, for as long as the block runs."""

    def __init__(self, command: list[str], *flags: str, models: tuple[str, ...] = ONE) -> None:
        self.command = [*command, *models, "--host", "127.0.0.1", "--port", str(LLAMA), "--jinja", *flags]

    def __enter__(self) -> "Running":
        quiet = {"stdout": subprocess.DEVNULL, "stderr": subprocess.DEVNULL, "start_new_session": True}
        self.llama = subprocess.Popen(self.command, **quiet)
        env = {**os.environ, "MODEL": f"127.0.0.1:{LLAMA}", "PORT": str(PAGE), "KEEP_MS": os.environ.get("KEEP_MS", "0")}
        self.switchboard = subprocess.Popen([os.environ.get("BUN", "bun"), str(SERVER)], env=env, **quiet)
        for _ in range(240):
            time.sleep(0.5)
            try:
                if get(LLAMA, "/health")[0] == 200 and main()["state"] == "ready":
                    return self
            except OSError:
                pass
        raise SystemExit("llama-server never got ready")

    def __exit__(self, *_: object) -> None:
        stop(self.switchboard)
        stop(self.llama)


def stop(process: subprocess.Popen) -> None:
    if process.poll() is None:
        os.killpg(process.pid, signal.SIGTERM)
        process.wait()


def get(port: int, path: str, timeout: float = 60) -> tuple[int, bytes]:
    connection = http.client.HTTPConnection("127.0.0.1", port, timeout=timeout)
    connection.request("GET", path)
    response = connection.getresponse()
    return response.status, response.read()


def main() -> dict:
    return json.loads(get(PAGE, "/state")[1])["servers"][0]


def ask(port: int, text: str | list, tokens: int, stream: bool = True, more: dict | None = None, **headers: str) -> http.client.HTTPConnection:
    messages = text if isinstance(text, list) else [{"role": "user", "content": text}]
    body = {"stream": stream, "max_tokens": tokens, "ignore_eos": True, "messages": messages, **(more or {})}
    return post(port, "/v1/chat/completions", body, **headers)


def post(port: int, path: str, body: dict, **headers: str) -> http.client.HTTPConnection:
    connection = http.client.HTTPConnection("127.0.0.1", port, timeout=600)
    connection.request("POST", path, json.dumps(body), {"content-type": "application/json", **headers})
    return connection


def first_word(connection: http.client.HTTPConnection, since: float) -> float:
    response = connection.getresponse()
    for line in response:
        if line.startswith(b"data: "):
            waited = time.time() - since
            response.read()
            return waited
    raise RuntimeError("no word came")


def words(name: str, count: int) -> str:
    return " ".join(f"{name}{number}" for number in range(count))


def busy(query: str = "") -> bool:
    return json.loads(get(LLAMA, f"/slots{query}")[1])[0]["is_processing"]


def check(what: str, good: bool, detail: str) -> None:
    print(f"{'OK  ' if good else 'FAIL'} {what}: {detail}", flush=True)
    if not good:
        failed.append(what)


def hanging_up() -> None:
    """Rules 3 and 5: closing the connection frees the slot. X-Conversation-Id undoes that, so Switchboard drops it."""
    for phase, text, wait in (("while the prompt is read", words("long", 6000), 3), ("while tokens come", "hi", 1.5)):
        for stream in (True, False):
            connection = ask(LLAMA, text, 4000, stream)
            time.sleep(wait)
            assert busy(), "the call had already ended; make its prompt longer"
            connection.close()
            since = time.time()
            while busy() and time.time() - since < 15:
                time.sleep(0.02)
            check(f"hanging up {phase}, {'streaming' if stream else 'not streaming'}", not busy(), f"the slot was free after {time.time() - since:.2f} s")
    for name, port, kept in (("llama-server", LLAMA, True), ("Switchboard", CHAT, False)):
        connection = ask(port, "hi", 1500, True, **{"X-Conversation-Id": "one"})
        time.sleep(1.5)
        connection.close()
        time.sleep(2)
        check(f"X-Conversation-Id through {name}", busy() == kept, "the call ran on" if busy() else "the slot was free")
        while busy():
            time.sleep(0.2)


def beside_a_worker() -> None:
    """A chat that calls tools: eight calls, 0.4 s apart, beside a background worker that never rests."""
    waits = {}
    for name, chat, background in (("straight to the model", LLAMA, LLAMA), ("through Switchboard", CHAT, BACKGROUND)):
        stop = threading.Event()

        def work() -> None:
            while not stop.is_set():
                ask(background, words("job", 700), 150, False).getresponse().read()

        worker = threading.Thread(target=work, daemon=True)
        worker.start()
        time.sleep(1.5)
        talk, total = [{"role": "system", "content": words("rule", 500)}], 0.0
        for turn in range(8):
            talk.append({"role": "user", "content": f"tool result {turn}"})
            total += first_word(ask(chat, talk, 20), time.time())
            talk.append({"role": "assistant", "content": "ok"})
            time.sleep(0.4)
        stop.set()
        worker.join()
        waits[name] = total
    direct, through = waits.values()
    check("a chat with tools beside a busy worker", through < direct / 4, f"waited {through:.1f} s for its first words in all, {direct:.1f} s straight to the model")


def giving_way(batch: str) -> float:
    """A chat's average wait when it stops a job that is reading, for chats that come at moments spread over eight seconds."""
    waits = []
    for turn in range(16):
        job = ask(BACKGROUND, words(f"job{turn}-", 6000), 50)
        time.sleep(1 + turn / 2)
        waits.append(first_word(ask(CHAT, f"hi {turn}", 2), time.time()))
        job.close()
        time.sleep(1)
    print(f"     batch {batch}: a chat's first word came after {statistics.mean(waits):.2f} s on average, {max(waits):.2f} s at worst", flush=True)
    return statistics.mean(waits)


def after_a_job() -> tuple[int, float]:
    """How much of a long conversation is read again after a background job had the slot, and how long that takes."""
    talk = [{"role": "system", "content": words("rule", 2500)}, {"role": "user", "content": "hello"}]
    ask(CHAT, talk, 2, False).getresponse().read()
    ask(BACKGROUND, words("job", 2500), 2, False).getresponse().read()
    talk += [{"role": "assistant", "content": "ok"}, {"role": "user", "content": "and again"}]
    since = time.time()
    answer = json.loads(ask(CHAT, talk, 2, False).getresponse().read())
    return answer["timings"]["prompt_n"], time.time() - since


def waking() -> None:
    """While a sleeping model loads again, /health has to answer: Switchboard gives up on a server that doesn't."""
    while not json.loads(get(LLAMA, "/props")[1]).get("is_sleeping"):
        time.sleep(0.2)
    chat = ask(CHAT, "hi", 2, False)
    answer = threading.Thread(target=lambda: chat.getresponse().read())
    slowest = {"/health": 0.0, "/props": 0.0}

    def look(path: str) -> None:
        while answer.is_alive():
            since = time.time()
            get(LLAMA, path)
            slowest[path] = max(slowest[path], time.time() - since)

    answer.start()
    looks = [threading.Thread(target=look, args=(path,)) for path in slowest]
    for thread in looks:
        thread.start()
    for thread in looks:
        thread.join()
    check("/health while a sleeping model wakes", slowest["/health"] < 0.25, f"{slowest['/health']:.2f} s at worst; /props, {slowest['/props']:.2f} s")


def refusing_a_level() -> None:
    """Rule 7: the server names the thinking levels its model refuses, and Switchboard leaves one out."""
    refused = json.loads(get(LLAMA, "/props")[1])["chat_template_caps"]["reasoning_effort_rejected"]
    check("the thinking levels a model refuses", refused == ["medium"], f"/props says {refused}")
    for path, more in (
        ("/v1/chat/completions", {"reasoning_effort": "medium"}),
        ("/v1/chat/completions", {"chat_template_kwargs": {"reasoning_effort": "medium"}}),
        ("/v1/responses", {"reasoning": {"effort": "medium"}}),
        ("/v1/messages", {"output_config": {"effort": "medium"}}),
    ):
        body = {"max_tokens": 2, "max_output_tokens": 2, "input" if path.endswith("responses") else "messages": [{"role": "user", "content": "hi"}], **more}
        direct, through = (post(port, path, body).getresponse().status for port in (LLAMA, CHAT))
        check(f"{path} with {json.dumps(more)}", direct >= 400 and through == 200, f"{direct} from llama-server, {through} through Switchboard")


def stopping(running: Running) -> None:
    """A server told to stop says so in its answers, and ends them as if they were whole."""
    answer = ask(LLAMA, words("long", 3000), 5).getresponse()
    time.sleep(1)
    threading.Timer(0.1, lambda: stop(running.llama)).start()
    text = answer.read().decode()
    check("a server told to stop while it reads", '"type":"unavailable_error"' in text, f"the answer ends in {text[-110:]!r}")


def status() -> dict:
    return {each["id"]: each["status"] for each in json.loads(get(LLAMA, "/v1/models")[1])["data"]}


def child(name: str) -> int:
    """The process that runs this model for the router."""
    for folder in Path("/proc").glob("[0-9]*"):
        try:
            if f"--alias\0{name}\0".encode() in (folder / "cmdline").read_bytes():
                return int(folder.name)
        except OSError:
            pass
    raise RuntimeError(f"nothing runs {name}")


def the_router() -> None:
    """What a change of model rests on, and what callers get while one goes on."""
    props = json.loads(get(LLAMA, "/props")[1])
    check("a router's /props", props.get("role") == "router" and "total_slots" not in props, f"role is {props.get('role')}")
    first = [name for name, each in status().items() if "load-on-startup = true" in each["preset"]]
    check("the model it loads by itself", first == ["Beta"] and list(status()) == ["Alpha", "Beta", "Broken"], f"{first}, in a list by the alphabet")
    code = get(LLAMA, "/props?model=Alpha&autoload=false")[0]
    check("a question with autoload=false", code == 400 and status()["Alpha"]["value"] == "unloaded", f"{code}, and nothing was loaded")
    direct, through = (post(port, "/v1/chat/completions", {"model": "x", "max_tokens": 2, "messages": []}).getresponse().status for port in (LLAMA, CHAT))
    check("a name it doesn't know", direct == 400 and through == 200, f"{direct} from the router, {through} through Switchboard")

    for phase, text, wait in (("while the prompt is read", words("long", 3000), 3), ("while tokens come", "hi", 1.5)):
        connection = ask(LLAMA, text, 4000, True, {"model": "Beta"})
        time.sleep(wait)
        assert busy("?model=Beta"), "the call had already ended; make its prompt longer"
        connection.close()
        since = time.time()
        while busy("?model=Beta") and time.time() - since < 15:
            time.sleep(0.02)
        check(f"hanging up on a router {phase}", not busy("?model=Beta"), f"the slot was free after {time.time() - since:.2f} s")

    answer = ask(CHAT, "hi", 300).getresponse()
    job = ask(BACKGROUND, words("job", 300), 5, False)
    post(PAGE, "/pick", {"server": "main", "model": "Alpha"}).getresponse().read()
    chat = ask(CHAT, "hi", 5, False)
    whole = answer.read().endswith(b"data: [DONE]\n\n")
    names = [json.loads(each.getresponse().read())["model"] for each in (chat, job)]
    check("a swap", whole and names == ["Alpha", "Alpha"] and status()["Beta"]["value"] == "unloaded", f"the running answer {'ended whole' if whole else 'was CUT'}, and {names} answered the next two")

    since = time.time()
    code, body = get(LLAMA, "/props?model=Broken&autoload=true")
    check("a model that can't load", code == 500 and b'"message":"model name=Broken failed to load"' in body and status()["Alpha"]["value"] == "unloaded", f"{code} after {time.time() - since:.1f} s, and the one before it is gone")
    while main()["state"] != "ready":
        time.sleep(0.1)
    post(PAGE, "/pick", {"server": "main", "model": "Broken"}).getresponse().read()
    code = ask(CHAT, "hi", 2, False).getresponse().status
    check("picking it", code == 200 and main()["model"] == "Alpha" and main()["failed"]["model"] == "Broken", f"a chat got {code}, from {main()['model']}")

    for phase, text, wait in (("while it writes", "hi", 1.5), ("while it reads", words("long", 3000), 3)):
        direct = ask(LLAMA, text, 4000, True, {"model": "Alpha"}).getresponse()
        time.sleep(wait)
        os.kill(child("Alpha"), signal.SIGKILL)
        last = direct.read()[-60:]
        check(f"a router's model that dies {phase}", b"\n\nproxy error: " in last, f"the answer ends in {last[-40:]!r}, as if it were whole")
        while get(LLAMA, "/props?model=Alpha&autoload=true")[0] != 200:
            time.sleep(0.1)
    chat = ask(CHAT, words("long", 1500), 5)
    time.sleep(1)
    os.kill(child("Alpha"), signal.SIGKILL)
    text = chat.getresponse().read()
    check("a chat whose model died while it read", text.endswith(b"data: [DONE]\n\n") and b"proxy" not in text, "answered once the router had loaded it again")


def run() -> None:
    if "--" not in sys.argv or len(sys.argv) < 4:
        raise SystemExit(__doc__)
    at = sys.argv.index("--")
    source, command = Path(sys.argv[at - 1]), sys.argv[at + 1:]
    FOLDER.mkdir(exist_ok=True)
    if not (FOLDER / "tiny.gguf").exists():
        make_model(source, FOLDER / "tiny.gguf")
    (FOLDER / "broken.gguf").write_bytes((FOLDER / "tiny.gguf").read_bytes()[:30_000_000])
    settings = "ctx-size = 65536\nparallel = 1\n"
    listed = {"Alpha": "tiny", "Beta": "tiny", "Broken": "broken"}
    (FOLDER / "models.ini").write_text("".join(f"[{name}]\nmodel = {FOLDER}/{file}.gguf\n{settings}" + ("load-on-startup = true\n" if name == "Beta" else "") for name, file in listed.items()))
    with Running(command, "-b", "256", "-ub", "256", models=SEVERAL):
        the_router()
    if sys.argv[1] == "--router":
        finish()
    with Running(command, "-b", "256", "-ub", "256"):
        slots = json.loads(get(LLAMA, "/props")[1]).get("total_slots")
        check("/props", slots == 1, f"total_slots is {slots}")
        refusing_a_level()
        hanging_up()
    with Running(command, "-b", "256", "-ub", "256") as running:
        stopping(running)
    os.environ["KEEP_MS"] = "5000"
    with Running(command, "-b", "256", "-ub", "256"):
        beside_a_worker()
    os.environ["KEEP_MS"] = "0"
    waits = []
    for batch in ("2048", "512"):
        with Running(command, "-b", batch, "-ub", "512"):
            waits.append(giving_way(batch))
    check("a smaller batch lets go sooner", waits[1] < waits[0] * 0.75, f"{waits[1]:.2f} s against {waits[0]:.2f} s")
    for memory, kept in (("1024", True), ("64", False)):
        with Running(command, "--cache-ram", memory):
            read, took = after_a_job()
            check(f"a conversation after a job, with {memory} MiB to put it aside", (read < 200) == kept, f"{read} tokens read again, in {took:.1f} s")
    with Running(command, "--sleep-idle-seconds", "3"):
        waking()
    finish()


def finish() -> None:
    raise SystemExit(f"\n{len(failed)} failed: {', '.join(failed)}" if failed else 0)


if __name__ == "__main__":
    run()
