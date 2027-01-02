"""ci/check-names: what counts as another app's name, where it's let through, and what it says."""

import importlib.machinery
import importlib.util
import subprocess
from pathlib import Path

import pytest

LOADER = importlib.machinery.SourceFileLoader("check_names", str(Path(__file__).with_name("check-names")))
check_names = importlib.util.module_from_spec(importlib.util.spec_from_loader("check_names", LOADER))
LOADER.exec_module(check_names)


@pytest.fixture
def repo(tmp_path, monkeypatch):
    """Three apps, one of them with a plain word for a name and one that begins with another's."""
    monkeypatch.setattr(check_names, "ROOT", tmp_path)
    monkeypatch.setattr(check_names, "ALLOWED", {})
    subprocess.run(("git", "init", "-q", tmp_path), check=True)
    for name in ("chess", "chess-club", "library"):
        write(tmp_path, f"{name}/app.yaml", f"name: {name}\n")
    return tmp_path


def write(repo, file, text):
    (repo / file).parent.mkdir(parents=True, exist_ok=True)
    (repo / file).write_bytes(text if isinstance(text, bytes) else text.encode())


@pytest.mark.parametrize(
    ("line", "names"),
    [
        ("as Chess does", ["chess"]),
        ("http://chess.app-chess.svc", ["chess"]),
        ("chess-0, a pod, and chess:http", ["chess"]),
        ("provide board chess-club:http", ["chess-club"]),
        ("chess in the chess-club", ["chess", "chess-club"]),
        ("the library, or a Library: which?", []),
        ("app-library", ["library"]),
        ("provide books library:http", ["library"]),
        ("chessboard, or 2chess", []),
    ],
)
def test_what_counts_as_a_name(repo, line, names):
    write(repo, "new/app.yaml", "name: new\n")
    write(repo, "new/src/src/page.js", f"first\n{line}\n")
    assert check_names.problems() == [f"new/src/src/page.js:2 names the app {name}" for name in names]


@pytest.mark.parametrize("file", ["README.md", "deploy/bundle/part.000", "src/src/vendor/board.js"])
def test_where_it_does_not_look(repo, file):
    write(repo, f"library/{file}", "chess")
    assert check_names.problems() == []


def test_an_app_names_itself_and_a_picture_names_nobody(repo):
    write(repo, "chess/src/test/a.test.ts", "chess")
    write(repo, "library/picture.webp", b"\xff chess")
    assert check_names.problems() == []


def test_a_name_that_is_let_through_and_one_that_no_longer_needs_it(repo, monkeypatch):
    monkeypatch.setattr(check_names, "ALLOWED", {("library/app.yaml", "chess"): "why"})
    assert check_names.problems() == ["library/app.yaml doesn't name chess any more: take its line out of ALLOWED in ci/check-names"]
    write(repo, "library/app.yaml", "chess\n")
    assert check_names.problems() == []
    write(repo, "library/app.yaml", "chess, chess-club\n")
    assert check_names.problems() == ["library/app.yaml:1 names the app chess-club"]


def test_it_fails_and_says_what_to_do(repo, capsys):
    assert check_names.main() == 0
    write(repo, "chess/src/src/a.js", "chess-club")
    assert check_names.main() == 1
    assert capsys.readouterr().err == f"chess/src/src/a.js:1 names the app chess-club\n{check_names.ADVICE}\n"
