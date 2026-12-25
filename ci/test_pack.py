"""ci/pack: the bundle holds src/ and nothing else, in the same bytes on every run, and --check fails on any other."""

import importlib.machinery
import importlib.util
import io
import os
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


@pytest.fixture(params=SHAPES)
def app(request, tmp_path, monkeypatch):
    """An app of each shape, packed, whose bundle takes more than one part."""
    monkeypatch.setattr(pack, "ROOT", tmp_path)
    monkeypatch.setattr(pack, "PART_BYTES", 4096)
    app = tmp_path / request.param
    write(app / "src", SHAPES[request.param])
    write(app / "deploy", {"web.yaml": b"kind: Deployment\n"})
    assert pack.main([app.name]) == 0
    return app


def write(folder: Path, files: dict[str, bytes]) -> None:
    for name, data in files.items():
        (folder / name).parent.mkdir(parents=True, exist_ok=True)
        (folder / name).write_bytes(data)


def test_the_parts_the_deployment_mounts_unpack_to_src(app):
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
    for path in (app / "src").rglob("*"):
        os.utime(path, (1, 1))
        path.chmod(0o700)
    write(app / "src", {".DS_Store": b"hidden"})
    # A disk that lists its files the other way round.
    monkeypatch.setattr(pack.Path, "rglob", lambda self, pattern, listed=Path.rglob: reversed(list(listed(self, pattern))))
    assert pack.main([app.name]) == 0
    assert pack.held(app) == before


def test_a_changed_file_gets_another_time(app):
    def time(data: bytes) -> int:
        write(app / "src", {"app.js": data})
        with tarfile.open(fileobj=io.BytesIO(pack.archive(app / "src"))) as tar:
            return tar.getmember("app.js").mtime

    assert time(b"v = 1") != time(b"v = 2")


@pytest.mark.parametrize(("path", "data", "says"), [
    pytest.param("src/a.js", b"new", "deploy/bundle/part.000 is out of date", id="a-file-added-to-src"),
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


def test_a_link_in_src_is_refused(app, capsys):
    (app / "src/link.js").symlink_to("/etc/hostname")
    assert pack.main([app.name]) == 1
    assert capsys.readouterr().err == f"{app.name}: src/link.js is a link; ship the file itself\n"
