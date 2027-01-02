"""ci/check: which apps a change runs the checks of, and that one failure doesn't hide the next."""

import importlib.machinery
import importlib.util
import subprocess
from pathlib import Path

import pytest

LOADER = importlib.machinery.SourceFileLoader("check", str(Path(__file__).with_name("check")))
check = importlib.util.module_from_spec(importlib.util.spec_from_loader("check", LOADER))
LOADER.exec_module(check)


@pytest.fixture
def repo(tmp_path, monkeypatch):
    """Two apps on `main`, and a branch of their own."""
    monkeypatch.setattr(check, "ROOT", tmp_path)
    for name in ("chess", "chess-club"):
        (tmp_path / name).mkdir()
        (tmp_path / name / "app.yaml").write_text("kind: App\n")
    git(tmp_path, "init", "-q", "-b", "main")
    commit(tmp_path)
    git(tmp_path, "switch", "-q", "-c", "work")
    return tmp_path


def git(repo, *args):
    subprocess.run(("git", "-c", "user.name=t", "-c", "user.email=t@example.com", *args), cwd=repo, check=True)


def commit(repo):
    git(repo, "add", "-A")
    git(repo, "commit", "-q", "-m", "x")


BOTH = ["chess", "chess-club"]


@pytest.mark.parametrize(
    ("files", "apps"),
    [
        (["chess/VERSION"], ["chess"]),
        (["README.md", "renovate.json"], []),
        (["ci/check-names", "ci/check-versions", "ci/test_check_versions.py", "ci/test_pack.py"], []),
        (["ci/check-versions", "chess/app.yaml"], ["chess"]),
        (["ci/pack"], BOTH),
        (["ci/check"], BOTH),
        (["ci/podrun.py", "ci/test_pack.py"], BOTH),
        (["ci/anything-new"], BOTH),
        ([".github/workflows/ci.yml"], BOTH),
    ],
)
def test_the_apps_a_change_runs(repo, files, apps):
    assert check.touched(files) == apps


def test_what_changed_counts_from_the_fork_and_before_the_commit(repo):
    (repo / "chess/a").write_text("1")
    commit(repo)
    (repo / "chess/app.yaml").write_text("kind: Other\n")
    (repo / "chess/new").write_text("1")
    git(repo, "stash", "-q", "-u")
    git(repo, "switch", "-q", "main")
    (repo / "chess-club/b").write_text("1")
    commit(repo)
    git(repo, "switch", "-q", "work")
    git(repo, "stash", "pop", "-q")
    assert sorted(check.changed("main")) == ["chess/a", "chess/app.yaml", "chess/new"]


@pytest.mark.parametrize(("broken", "exit"), [(set(), 0), ({"ci/check-versions"}, 1), ({"ci/check-names"}, 1), ({"test_chess.py"}, 1)])
def test_everything_runs_and_any_failure_counts(repo, monkeypatch, capfd, broken, exit):
    (repo / "chess/src/test").mkdir(parents=True)
    (repo / "chess/src/test/test_chess.py").touch()
    monkeypatch.setattr(check, "pytest", lambda: "pytest")
    ran = []

    def run(command, **_):
        ran.append(command)
        return subprocess.CompletedProcess(command, int(any(part.endswith(name) for part in map(str, command) for name in broken)))

    monkeypatch.setattr(check.subprocess, "run", run)
    monkeypatch.setattr(check.sys, "argv", ["check"])
    assert check.main() == exit
    assert [Path(command[1]).name if "ci/" in str(command[1]) else command[0] for command in ran] == ["check-versions", "check-names", "pytest", "pack", "pytest", "pack"]
