"""ci/test_check_versions: exercise ci/check-versions in throwaway Git repositories."""

import importlib.machinery
import importlib.util
import subprocess
import tempfile
from pathlib import Path

import pytest

LOADER = importlib.machinery.SourceFileLoader(
    "check_versions", str(Path(__file__).with_name("check-versions"))
)
check_versions = importlib.util.module_from_spec(
    importlib.util.spec_from_loader("check_versions", LOADER)
)
LOADER.exec_module(check_versions)


def _init_repo(path: Path) -> str:
    """Initialise a Git repo at *path*, add an initial commit, return its sha."""
    subprocess.run(["git", "init", "-b", "main", str(path)], check=True, capture_output=True)
    subprocess.run(["git", "-C", path, "config", "user.email", "test@test.com"], check=True, capture_output=True)
    subprocess.run(["git", "-C", path, "config", "user.name", "Test"], check=True, capture_output=True)
    (path / ".gitkeep").touch()
    subprocess.run(["git", "-C", path, "add", "."], check=True, capture_output=True)
    sha = subprocess.run(
        ["git", "-C", path, "commit", "-m", "initial"],
        check=True, capture_output=True, text=True,
    ).stdout.strip().split("\n")[0].split(" ")[-1]
    return sha


def _make_app(path: Path, name: str, version: str, extra_files: dict[str, bytes] | None = None) -> Path:
    """Create an app directory with a VERSION file and optional extra files."""
    app = path / name
    app.mkdir()
    app.joinpath("VERSION").write_text(version, encoding="utf-8")
    if extra_files:
        for rel, data in extra_files.items():
            (app / rel).parent.mkdir(parents=True, exist_ok=True)
            (app / rel).write_bytes(data)
    subprocess.run(["git", "-C", path, "add", name], check=True, capture_output=True)
    subprocess.run(["git", "-C", path, "commit", "-m", f"add {name}"], check=True, capture_output=True)
    return app


def _tag(path: Path, app: str, version: str) -> None:
    subprocess.run(
        ["git", "-C", path, "tag", f"{app}/v{version}"],
        check=True, capture_output=True,
    )


def _change_app(path: Path, app: str) -> None:
    """Make a trivial change to an app and commit it."""
    (Path(path) / app / "CHANGED").write_text("x", encoding="utf-8")
    subprocess.run(["git", "-C", path, "add", app], check=True, capture_output=True)
    subprocess.run(["git", "-C", path, "commit", "-m", f"change {app}"], check=True, capture_output=True)


def _run_check(path: Path, base: str | None) -> list[str]:
    """Run check-versions as a subprocess and return its stderr lines."""
    cmd = ["python3", str(path / "ci" / "check-versions")]
    if base is not None:
        cmd.append(base)
    result = subprocess.run(cmd, capture_output=True, text=True)
    if result.stderr.strip():
        return result.stderr.strip().splitlines()
    return []


# ---------------------------------------------------------------------------
# Fixture: a fresh repo with the script copied in, ready for use
# ---------------------------------------------------------------------------

@pytest.fixture()
def repo():
    """A fresh throwaway Git repo with ci/check-versions copied in."""
    with tempfile.TemporaryDirectory() as tmp:
        path = Path(tmp)
        _init_repo(path)

        # Copy the script so it's at repo/ci/check-versions
        ci_dir = path / "ci"
        ci_dir.mkdir()
        script_src = Path(__file__).with_name("check-versions")
        ci_dir.joinpath("check-versions").write_text(
            script_src.read_text(encoding="utf-8"), encoding="utf-8"
        )
        ci_dir.joinpath("check-versions").chmod(0o755)
        subprocess.run(["git", "-C", path, "add", "ci"], check=True, capture_output=True)
        subprocess.run(["git", "-C", path, "commit", "-m", "add ci"], check=True, capture_output=True)

        yield path  # repo path; the last commit is "add ci"


# ---------------------------------------------------------------------------
# Tests
# ---------------------------------------------------------------------------

def test_no_apps_no_problems(repo):
    """A repo with no app folders produces no problems."""
    problems = _run_check(repo, "HEAD")
    assert problems == []


def test_version_format_bad(repo):
    """An app with a bad VERSION is reported regardless of tags."""
    _make_app(repo, "foo", "not-a-version")
    _change_app(repo, "foo")
    problems = _run_check(repo, "HEAD~1")
    assert any("foo/VERSION must hold one" in p for p in problems)


def test_version_format_good_no_base(repo):
    """Without a base ref, no version comparison is done."""
    _make_app(repo, "bar", "0.1.0")
    _change_app(repo, "bar")
    problems = _run_check(repo, None)
    assert problems == []


def test_unchanged_app_no_problems(repo):
    """An app that didn't change is never reported."""
    _make_app(repo, "baz", "0.1.0")
    _tag(repo, "baz", "0.1.0")
    problems = _run_check(repo, "HEAD")
    assert problems == []


def test_changed_app_version_already_tagged_fails(repo):
    """An app that changed but whose VERSION matches its newest tag must fail — forgot to bump."""
    _make_app(repo, "svc", "0.1.0")
    _tag(repo, "svc", "0.1.0")
    _change_app(repo, "svc")
    problems = _run_check(repo, "HEAD~1")
    assert len(problems) == 1
    assert "svc changed but svc/v0.1.0 is already tagged; bump svc/VERSION" in problems[0]


@pytest.mark.parametrize("path", ["svc/code", "svc/new"], ids=["edited", "new"])
def test_a_change_counts_before_it_is_committed(repo, path):
    """And one that the base got since this branch left it doesn't."""
    _make_app(repo, "svc", "0.1.0", {"code": b"1"})
    _tag(repo, "svc", "0.1.0")
    _make_app(repo, "other", "0.1.0")
    _tag(repo, "other", "0.1.0")
    subprocess.run(["git", "-C", repo, "branch", "work"], check=True, capture_output=True)
    _change_app(repo, "other")
    subprocess.run(["git", "-C", repo, "switch", "work"], check=True, capture_output=True)
    (repo / path).write_text("2", encoding="utf-8")
    assert _run_check(repo, "main") == ["svc changed but svc/v0.1.0 is already tagged; bump svc/VERSION"]


def test_changed_app_version_bumped_no_problems(repo):
    """An app that changed and bumped its VERSION is fine."""
    _make_app(repo, "svc", "0.1.0")
    _tag(repo, "svc", "0.1.0")
    # bump version
    (repo / "svc" / "VERSION").write_text("0.2.0", encoding="utf-8")
    subprocess.run(["git", "-C", repo, "add", "svc"], check=True, capture_output=True)
    subprocess.run(["git", "-C", repo, "commit", "-m", "bump svc"], check=True, capture_output=True)
    problems = _run_check(repo, "HEAD~1")
    assert problems == []


def test_changed_app_version_goes_backwards_fails(repo):
    """An app that changed and whose VERSION is lower than newest tag fails."""
    _make_app(repo, "myapp", "0.2.0")
    _tag(repo, "myapp", "0.2.0")
    (repo / "myapp" / "VERSION").write_text("0.1.5", encoding="utf-8")
    _change_app(repo, "myapp")
    problems = _run_check(repo, "HEAD~1")
    assert len(problems) == 1
    assert "myapp changed but version 0.1.5 is lower than its newest tag myapp/v0.2.0" in problems[0]


def test_changed_app_version_goes_backwards_multi_level(repo):
    """Version goes backwards across major versions."""
    _make_app(repo, "core", "2.0.0")
    _tag(repo, "core", "2.0.0")
    (repo / "core" / "VERSION").write_text("1.9.0", encoding="utf-8")
    _change_app(repo, "core")
    problems = _run_check(repo, "HEAD~1")
    assert len(problems) == 1
    assert "core changed but version 1.9.0 is lower than its newest tag core/v2.0.0" in problems[0]


def test_semantic_version_ordering(repo):
    """0.10.0 is newer than 0.9.0 — numeric, not lexicographic."""
    _make_app(repo, "svc", "0.9.0")
    _tag(repo, "svc", "0.10.0")
    _change_app(repo, "svc")
    problems = _run_check(repo, "HEAD~1")
    assert len(problems) == 1
    assert "svc changed but version 0.9.0 is lower than its newest tag svc/v0.10.0" in problems[0]


def test_no_tag_yet_no_failure(repo):
    """If no tag exists for the app, going to a lower version is not flagged."""
    _make_app(repo, "fresh", "0.5.0")
    _change_app(repo, "fresh")
    problems = _run_check(repo, "HEAD~1")
    assert problems == []


def test_multiple_apps_one_backwards(repo):
    """Only the app that actually went backwards is reported."""
    _make_app(repo, "good", "0.1.0")
    _tag(repo, "good", "0.1.0")
    _make_app(repo, "bad", "0.3.0")
    _tag(repo, "bad", "0.5.0")
    _change_app(repo, "bad")
    problems = _run_check(repo, "HEAD~1")
    assert len(problems) == 1
    assert "bad" in problems[0] and "good" not in problems[0]


def test_unchanged_but_version_lower_than_tag(repo):
    """An app whose version is lower than its newest tag but that didn't change
    is NOT reported."""
    _make_app(repo, "stale", "0.1.0")
    _tag(repo, "stale", "0.3.0")
    # nothing changed in the working tree
    problems = _run_check(repo, "HEAD")
    assert problems == []


def test_app_that_names_another_version_of_itself_fails(repo):
    _make_app(repo, "myapp", "0.2.0")
    (repo / "myapp" / "app.yaml").write_text("ref: myapp/v0.1.0\n")
    assert _run_check(repo, None) == ["myapp/app.yaml names myapp/v0.1.0, but its VERSION is 0.2.0"]
    (repo / "myapp" / "app.yaml").write_text("ref: myapp/v0.2.0\n")
    assert _run_check(repo, None) == []
