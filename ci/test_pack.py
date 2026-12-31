"""ci/pack: the bundle holds src/src/ and nothing else, in the same bytes on every run, and --check fails on any other, and on
an app that keeps a file outside the layout."""

import importlib.machinery
import importlib.util
import io
import os
import subprocess
import tarfile
from pathlib import Path

import pytest
import yaml

LOADER = importlib.machinery.SourceFileLoader("pack", str(Path(__file__).with_name("pack")))
pack = importlib.util.module_from_spec(importlib.util.spec_from_loader("pack", LOADER))
LOADER.exec_module(pack)

SHAPES = {
    "page": {"index.html": b"<!doctype html>", "app.js": b"`${not_flux}`", "fonts/a.woff2": bytes(range(256)) * 9},
    "server": {"server.ts": b"Bun.serve({ port: 8080 })", "public/index.html": b"<!doctype html>", "public/app.js": b"1"},
}


@pytest.fixture
def root(tmp_path, monkeypatch):
    """A repository with no app in it."""
    monkeypatch.setattr(pack, "ROOT", tmp_path)
    subprocess.run(["git", "init", "-q", tmp_path], check=True)
    return tmp_path


@pytest.fixture(params=SHAPES)
def app(request, root, monkeypatch):
    """An app of each shape, packed, whose bundle takes more than one part."""
    monkeypatch.setattr(pack, "PART_BYTES", 4096)
    app = root / request.param
    write(app / "src/src", SHAPES[request.param])
    write(app / "src", {"test/a.test.ts": b"", "tools/fetch.sh": b"", **{name: b"" for name in pack.INSIDE if name not in ("src", "test", "tools")}})
    write(app, {name: b"" for name in pack.BESIDE if name not in ("deploy", "src")})
    write(app / "deploy", {"web.yaml": b"kind: Deployment\n"})
    assert pack.main([app.name]) == 0
    return app


def write(folder: Path, files: dict[str, bytes]) -> None:
    for name, data in files.items():
        (folder / name).parent.mkdir(parents=True, exist_ok=True)
        (folder / name).write_bytes(data)


def test_the_parts_the_deployment_mounts_unpack_to_what_ships(app):
    listing = yaml.safe_load((app / "deploy/kustomization.yaml").read_text(encoding="utf-8"))
    made = {each["name"]: each["files"] for each in listing["configMapGenerator"]}
    patch = yaml.safe_load(listing["patches"][0]["patch"])
    (volume,) = patch["spec"]["template"]["spec"]["volumes"]
    parts = sorted(file for source in volume["projected"]["sources"] for file in made.pop(source["configMap"]["name"]))
    assert (len(parts) > 1, made, listing["resources"], patch["metadata"], volume["name"]) == (True, {}, ["web.yaml"], {"name": app.name}, "bundle")
    with tarfile.open(fileobj=io.BytesIO(b"".join((app / "deploy" / part).read_bytes() for part in parts))) as tar:
        assert {info.name: tar.extractfile(info).read() for info in tar} == SHAPES[app.name]


def test_the_same_files_pack_to_the_same_bytes(app, monkeypatch):
    before = pack.held(app)
    for path in (app / "src/src").rglob("*"):
        os.utime(path, (1, 1))
        path.chmod(0o700)
    write(app / "src/src", {".DS_Store": b"hidden"})
    write(app / "src", {"notes.md": b"ships nowhere"})
    # A disk that lists its files the other way round.
    monkeypatch.setattr(pack.Path, "rglob", lambda self, pattern, listed=Path.rglob: reversed(list(listed(self, pattern))))
    assert pack.main([app.name]) == 0
    assert pack.held(app) == before


def test_a_changed_file_gets_another_time(app):
    def time(data: bytes) -> int:
        write(app / "src/src", {"app.js": data})
        with tarfile.open(fileobj=io.BytesIO(pack.archive(app / "src/src"))) as tar:
            return tar.getmember("app.js").mtime

    assert time(b"v = 1") != time(b"v = 2")


@pytest.mark.parametrize(("path", "data", "says"), [
    pytest.param("src/src/a.js", b"new", "deploy/bundle/part.000 is out of date", id="a-file-added-to-src"),
    pytest.param("deploy/bundle/part.000", b"other", "deploy/bundle/part.000 is out of date", id="a-part-edited"),
    pytest.param("deploy/bundle/part.001", None, "deploy/bundle/part.001 is missing", id="a-part-deleted"),
    pytest.param("deploy/bundle/part.009", b"more", "deploy/bundle/part.009 isn't ci/pack's", id="a-part-added"),
    pytest.param("deploy/more.yaml", b"kind: Service\n", "deploy/kustomization.yaml is out of date", id="a-manifest-added"),
])  # fmt: skip
def test_check_fails_until_the_app_is_packed_again(app, capsys, path, data, says):
    assert pack.main(["--check"]) == 0
    write(app, {path: data}) if data else (app / path).unlink()
    assert pack.main(["--check"]) == 1
    assert says in capsys.readouterr().err
    assert (pack.main([app.name]), pack.main(["--check"])) == (0, 0)


def test_an_app_with_a_chart_has_nothing_to_pack(root, capsys):
    """And needs no deploy/. One without a chart does."""
    write(root / "speech", {"app.yaml": b"spec:\n  chart:\n    version: 1.0.0\n", "src/src/voices/a.wav": b"RIFF"})
    assert (pack.main(["--check"]), pack.main(["speech"])) == (0, 0)
    assert "speech: nothing to pack" in capsys.readouterr().out
    assert not (root / "speech/deploy").exists()
    write(root / "speech", {"app.yaml": b"spec:\n  volumes: []\n"})
    assert pack.main(["--check"]) == 1
    assert "deploy/ holds no manifest" in capsys.readouterr().err


def test_a_link_in_src_is_refused(app, capsys):
    (app / "src/src/link.js").symlink_to("/etc/hostname")
    assert pack.main([app.name]) == 1
    assert capsys.readouterr().err == f"{app.name}: src/src/link.js is a link; ship the file itself\n"


@pytest.mark.parametrize(("path", "says"), [
    ("test/a.test.ts", "test/ belongs at src/test/"),
    ("tests/test_a.py", "tests/ belongs at src/test/"),
    ("tools/fetch.sh", "tools/ belongs at src/tools/"),
    ("package.json", "package.json belongs at src/package.json"),
    ("board.webp", "board.webp belongs at picture.webp, the one picture an app keeps"),
    ("roles/a.yaml", "roles/ belongs in src/src/, src/test/ or src/tools/"),
    ("src/voices/a.wav", "src/voices/ belongs in src/src/, src/test/ or src/tools/"),
    ("src/scripts/fetch.sh", "src/scripts/ belongs at src/tools/"),
    ("src/README.md", "src/README.md belongs at src/tools/README.md"),
])  # fmt: skip
@pytest.mark.parametrize("name", ["page", "atlas", "tests-alone", "no-code"])
def test_check_names_what_the_layout_has_no_place_for_and_where_it_belongs(root, capsys, name, path, says):
    """For every app: one ci/pack packs, one with a script of its own, one with tests alone, and one without a src/."""
    write(root, {".gitignore": b"node_modules/\n"})
    write(root / name, {"app.yaml": b"", "deploy/web.yaml": b"kind: Deployment\n", "node_modules/a.js": b""})
    write(root / name, {} if name == "no-code" else {"src/test/a.test.ts": b"", "src/node_modules/a.js": b""})
    write(root / name, {"src/src/index.html": b""} if name in ("page", "atlas") else {})
    write(root / name, {script: b"" for app, script in pack.OWN_SCRIPT.items() if app == name})
    assert pack.main([name]) == (0 if name == "page" else 1)
    assert (pack.main(["--check"]), capsys.readouterr().out.count("the layout holds")) == (0, 1)
    write(root / name, {path: b""})
    assert pack.main(["--check"]) == 1
    assert capsys.readouterr().err.startswith(f"{name}: {says}. ")


@pytest.mark.parametrize(("script", "status"), [('test "$1" = --check\n', 0), ("false\n", 1)], ids=["passes", "fails"])
def test_an_app_with_a_script_of_its_own_is_checked_by_it(root, capsys, script, status):
    write(root / "atlas", {"app.yaml": b"", "src/src/index.html": b"", pack.OWN_SCRIPT["atlas"]: script.encode()})
    assert pack.main(["--check"]) == status
    assert ("pack-jarvis-app.sh --check failed" in capsys.readouterr().err) == bool(status)


def test_a_bundle_whose_code_is_gone_is_refused(app, capsys):
    (app / "src/src").rename(app / "src/web")
    assert pack.main(["--check"]) == 1
    assert "deploy/bundle/ is made from src/src/, and there is none" in capsys.readouterr().err
