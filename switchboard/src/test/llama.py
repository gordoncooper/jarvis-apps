#!/usr/bin/env python3
"""Does the real llama-server still do what Switchboard rests on? Run it when llama-cpp's pin moves, at that version.

  python3 switchboard/src/test/llama.py <llama.cpp's source> -- <command that runs its llama-server>

with, for example, this command (the folder holds the model this script makes):

  docker run --rm --network host -v /tmp/switchboard-llama:/tmp/switchboard-llama ghcr.io/ggml-org/llama.cpp:server-v1.2.0

The model is small and random, built on a vocabulary file from the source, so no download and no GPU. The times are
this machine's; what has to hold is each line's OK. Needs numpy, and Bun as `bun` or in $BUN. Takes about ten minutes.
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
    out.add_chat_template("{% for m in messages %}<|{{m.role}}|>{{m.content}}\n{% endfor %}<|assistant|>")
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


class Running:
    """llama-server with one slot, and Switchboard in front of it, for as long as the block runs."""

    def __init__(self, command: list[str], *flags: str) -> None:
        self.command = [*command, "-m", str(FOLDER / "tiny.gguf"), "--host", "127.0.0.1", "--port", str(LLAMA), "-np", "1", "-c", "65536", "--jinja", *flags]

    def __enter__(self) -> None:
        quiet = {"stdout": subprocess.DEVNULL, "stderr": subprocess.DEVNULL, "start_new_session": True}
        self.llama = subprocess.Popen(self.command, **quiet)
        env = {**os.environ, "MODEL": f"127.0.0.1:{LLAMA}", "PORT": str(PAGE), "KEEP_MS": os.environ.get("KEEP_MS", "0")}
        self.switchboard = subprocess.Popen([os.environ.get("BUN", "bun"), str(SERVER)], env=env, **quiet)
        for _ in range(240):
            time.sleep(0.5)
            try:
                if get(LLAMA, "/health")[0] == 200 and json.loads(get(PAGE, "/state")[1])["model"]["state"] == "ready":
                    return
            except OSError:
                pass
        raise SystemExit("llama-server never got ready")

    def __exit__(self, *_: object) -> None:
        for process in (self.switchboard, self.llama):
            os.killpg(process.pid, signal.SIGTERM)
            process.wait()


def get(port: int, path: str, timeout: float = 60) -> tuple[int, bytes]:
    connection = http.client.HTTPConnection("127.0.0.1", port, timeout=timeout)
    connection.request("GET", path)
    response = connection.getresponse()
    return response.status, response.read()


def ask(port: int, text: str | list, tokens: int, stream: bool = True, **headers: str) -> http.client.HTTPConnection:
    messages = text if isinstance(text, list) else [{"role": "user", "content": text}]
    body = {"stream": stream, "max_tokens": tokens, "ignore_eos": True, "messages": messages}
    connection = http.client.HTTPConnection("127.0.0.1", port, timeout=600)
    connection.request("POST", "/v1/chat/completions", json.dumps(body), {"content-type": "application/json", **headers})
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


def busy() -> bool:
    return json.loads(get(LLAMA, "/slots")[1])[0]["is_processing"]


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


def main() -> None:
    if "--" not in sys.argv or len(sys.argv) < 4:
        raise SystemExit(__doc__)
    source, command = Path(sys.argv[1]), sys.argv[sys.argv.index("--") + 1:]
    FOLDER.mkdir(exist_ok=True)
    if not (FOLDER / "tiny.gguf").exists():
        make_model(source, FOLDER / "tiny.gguf")
    with Running(command, "-b", "256", "-ub", "256"):
        slots = json.loads(get(LLAMA, "/props")[1]).get("total_slots")
        check("/props", slots == 1, f"total_slots is {slots}")
        hanging_up()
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
    raise SystemExit(f"\n{len(failed)} failed: {', '.join(failed)}" if failed else 0)


if __name__ == "__main__":
    main()
