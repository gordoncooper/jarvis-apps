"""db.py on a made-up database: what it does for each way one can break, and after a start that was cut off anywhere.

pytest paperless/src/test, with Python 3.12 or later on Linux.
"""

import os
import random
import resource
import signal
import sqlite3
import sys
import time
import types
from contextlib import closing
from pathlib import Path

import pytest

SCRIPT = Path(__file__).parents[2] / "deploy" / "db.py"
OLD, YOUNG = 100, 0.5  # hours


@pytest.fixture
def db(tmp_path):
    """db.py on a folder of its own, with 200 documents in the database, 20 of them only in its write-ahead log."""
    source = SCRIPT.read_text().replace("/usr/src/paperless/data", str(tmp_path)).replace("/tmp/no-copy", f"{tmp_path}/no-copy")
    module = types.ModuleType("db")
    exec(compile(source, str(SCRIPT), "exec"), vars(module))
    (tmp_path / "index").mkdir()
    (tmp_path / "index" / ".index_settings.json").touch()
    (tmp_path / "llm_index").mkdir()
    with closing(sqlite3.connect(module.AI_INDEX)) as other:
        other.execute("CREATE TABLE piece AS SELECT randomblob(9000) AS vector")
    with closing(sqlite3.connect(module.DB)) as made:
        made.executescript("""
            PRAGMA journal_mode = WAL;
            CREATE TABLE document (id INTEGER PRIMARY KEY AUTOINCREMENT, title TEXT, content TEXT);
            CREATE INDEX title ON document (title);
            CREATE TABLE tag (document INTEGER REFERENCES document (id), name TEXT)""")
    add(module, 180)
    log = sqlite3.connect(module.DB)
    log.setconfig(sqlite3.SQLITE_DBCONFIG_NO_CKPT_ON_CLOSE)
    add(module, 20, log)
    return module


def add(db, number, connection=None):
    with closing(connection or sqlite3.connect(db.DB)) as to:
        for _ in range(number):
            document = to.execute("INSERT INTO document (title, content) VALUES (?, ?)", (f"{random.random()}", "word " * random.randint(9, 900))).lastrowid
            to.execute("INSERT INTO tag VALUES (?, 'bill')", (document,))
        to.commit()


def copied(db, age):
    """A copy of the database as it is, made age hours ago."""
    db.copy()
    made = db.copies()[0]
    os.utime(made, (time.time() - age * 3600,) * 2)
    return made


def documents(db, path=None):
    """How many the database holds. It has to be whole."""
    assert db.sound(path or db.DB)
    with closing(sqlite3.connect(path or db.DB)) as counted:
        return counted.execute("SELECT count(*) FROM document NOT INDEXED").fetchone()[0]


def kept(db):
    """What the repairs replaced, oldest first."""
    return sorted(each for each in db.DATA.glob("db.sqlite3.broken-*") if not each.name.endswith(("-wal", "-shm")))


def page(db, name):
    """Where the first page of a table or index is, with everything out of the log."""
    with closing(sqlite3.connect(db.DB)) as settled:
        settled.execute("PRAGMA wal_checkpoint(TRUNCATE)")
        size = settled.execute("PRAGMA page_size").fetchone()[0]
        return (settled.execute("SELECT rootpage FROM sqlite_master WHERE name = ?", (name,)).fetchone()[0] - 1) * size, size


def overwrite(db, at, data):
    with db.DB.open("r+b") as file:
        file.seek(at)
        file.write(data)


def break_table(db):
    at, size = page(db, "document")
    overwrite(db, at, bytes(size))


def break_index(db):
    """Take the last entry out of the title index. The rows are all there."""
    at, size = page(db, "title")
    raw = db.DB.read_bytes()
    while raw[at] == 2:  # not a leaf: on to its last child
        at = (int.from_bytes(raw[at + 8 : at + 12], "big") - 1) * size
    entries = int.from_bytes(raw[at + 3 : at + 5], "big")
    overwrite(db, at + 3, (entries - 1).to_bytes(2, "big"))
    assert not db.sound(db.DB)


def in_child(work):
    """Run work in a process of its own, so it can be killed, and return its exit code."""
    if not (child := os.fork()):
        with open(os.devnull, "w") as null:
            os.dup2(null.fileno(), 1)
            os.dup2(null.fileno(), 2)
        try:
            work()
        except BaseException:
            os._exit(1)
        os._exit(0)
    return os.waitstatus_to_exitcode(os.waitpid(child, 0)[1])


def test_a_sound_database_is_left_as_it_is(db, capsys):
    copied(db, YOUNG)
    before = [(each.read_bytes(), each.stat().st_mtime) for each in (db.DB, Path(f"{db.DB}-wal"))]
    db.check()
    assert before == [(each.read_bytes(), each.stat().st_mtime) for each in (db.DB, Path(f"{db.DB}-wal"))]
    assert db.AI_INDEX.exists()
    assert "copied" in capsys.readouterr().out.splitlines()[-1]


@pytest.mark.parametrize("damage", ["missing", "0 bytes", "no tables", "garbage"])
def test_one_with_nothing_to_read_goes_back_to_a_copy_of_any_age(db, damage):
    copied(db, OLD)
    add(db, 10)
    for part in db.DATA.glob("db.sqlite3*"):
        part.unlink()
    if damage == "no tables":
        with closing(sqlite3.connect(db.DB)) as empty:
            empty.execute("PRAGMA journal_mode = WAL")
    elif damage != "missing":
        db.DB.write_bytes(random.randbytes(90000) if damage == "garbage" else b"")
    db.check()
    assert documents(db) == 200
    assert not db.AI_INDEX.exists() and not (db.DATA / "index" / ".index_settings.json").exists()


def test_a_first_start_is_one(db, capsys):
    db.DB.unlink()
    Path(f"{db.DB}-wal").unlink()
    db.check()
    assert "a first start" in capsys.readouterr().out
    assert not db.DB.exists()


def test_a_copy_that_is_empty_or_cut_short_is_passed_over(db):
    good = copied(db, OLD)
    (db.COPIES / "db-1.sqlite3").write_bytes(b"")
    (db.COPIES / "db-2.sqlite3").write_bytes(good.read_bytes()[:50000])
    db.DB.unlink()
    db.check()
    assert documents(db) == 200


@pytest.mark.parametrize("age", [YOUNG, OLD])
def test_a_broken_index_is_mended_and_nothing_is_lost(db, age):
    copied(db, age)
    add(db, 25)
    break_index(db)
    db.check()
    assert documents(db) == 225
    assert db.AI_INDEX.exists()


def test_mending_that_leaves_rows_missing_comes_after_a_young_copy(db):
    copied(db, YOUNG)
    with closing(sqlite3.connect(db.DB)) as torn:
        torn.execute("DELETE FROM document WHERE id = 7")
        torn.commit()
    break_index(db)
    broken = db.DB.read_bytes()
    db.check()
    assert documents(db) == 200
    db.DB.write_bytes(broken)
    for each in db.copies():
        each.unlink()
    db.check()
    assert documents(db) == 199


def test_a_broken_table_goes_back_to_a_young_copy_only(db, capsys):
    made = copied(db, OLD)
    add(db, 10)
    break_table(db)
    broken = db.DB.read_bytes()
    db.check()
    assert "too old to use unasked" in capsys.readouterr().out
    assert db.DB.read_bytes() == broken and not kept(db)
    db.ASKED.touch()
    db.check()
    assert documents(db) == 200 and not db.ASKED.exists()
    assert [each.read_bytes() for each in kept(db)] == [broken]
    db.DB.write_bytes(broken)
    os.utime(made, (time.time() - YOUNG * 3600,) * 2)
    db.check()
    assert documents(db) == 200


def test_asking_twice_keeps_both(db):
    copied(db, OLD)
    add(db, 25)
    for _ in range(2):
        db.ASKED.touch()
        db.check()
        assert documents(db) == 200
        time.sleep(1.1)  # what is kept is named to the second
    assert [documents(db, each) for each in kept(db)] == [225, 200]


def test_asking_with_no_good_copy_changes_nothing(db, capsys):
    db.COPIES.mkdir()
    (db.COPIES / "db-1.sqlite3").write_bytes(b"x" * 9999)
    db.ASKED.touch()
    db.check()
    assert "no good copy" in capsys.readouterr().out
    assert documents(db) == 200 and not db.ASKED.exists()


def test_one_that_cannot_be_written_is_broken(db):
    copied(db, YOUNG)
    page(db, "document")  # out of the log
    overwrite(db, 18, b"\x09")  # the format's write version, which SQLite's own check passes over
    db.check()
    assert documents(db) == 200
    with closing(sqlite3.connect(db.DB)) as written:
        written.execute("DELETE FROM tag")


def test_a_broken_ai_index_goes_and_a_whole_one_stays(db):
    db.check()
    assert db.AI_INDEX.exists()
    db.AI_INDEX.write_bytes(db.AI_INDEX.read_bytes()[:5000])
    db.check()
    assert not db.AI_INDEX.exists() and documents(db) == 200


def test_copies_are_checked_and_three_are_kept(db):
    db.COPIES.mkdir()
    late = db.COPIES / "db-20990101T000000Z.sqlite3"
    late.touch()
    os.utime(late, (4e9, 4e9))
    for _ in range(4):
        db.copy()
        time.sleep(1.1)
    assert len(db.copies()) == 3 and late not in db.copies()
    break_table(db)
    with pytest.raises(RuntimeError):
        db.copy()
    assert [documents(db, each) for each in db.copies()] == [200] * 3 == [200] * len(list(db.COPIES.iterdir()))


def test_db_copy_is_not_ready_while_no_copy_can_be_made(db, monkeypatch):
    rounds = iter([lambda: db.DB.write_bytes(whole), None])
    whole = db.DB.read_bytes()
    Path(f"{db.DB}-wal").unlink()

    def next_round(_):
        ready.append(not db.NO_COPY.exists())
        (next(rounds) or sys.exit)()

    ready = []
    monkeypatch.setattr(db.time, "sleep", next_round)
    monkeypatch.setattr(db.signal, "signal", lambda *_: None)
    db.DB.write_bytes(b"x" * 9999)
    with pytest.raises(SystemExit):
        db.copy_every_hour()
    assert ready == [False, True]


def test_a_full_disk_leaves_everything_for_the_next_start(db):
    made = copied(db, 24.5)
    break_table(db)
    os.utime(db.DB, (time.time() - 24 * 3600,) * 2)
    broken = db.DB.read_bytes()

    def with_no_room():
        signal.signal(signal.SIGXFSZ, signal.SIG_IGN)
        resource.setrlimit(resource.RLIMIT_FSIZE, (99000, 99000))
        db.check()

    assert in_child(with_no_room) == 1
    assert db.DB.read_bytes() == broken and made.exists()
    db.check()
    assert documents(db) == 200


@pytest.mark.parametrize("case", ["asked", "table", "index"])
def test_a_start_cut_off_at_any_line_is_finished_by_the_next(db, case):
    copied(db, OLD if case == "asked" else YOUNG)
    add(db, 5)
    {"asked": db.ASKED.touch, "table": lambda: break_table(db), "index": lambda: break_index(db)}[case]()
    before = {each.relative_to(db.DATA): (each.read_bytes(), each.stat().st_mtime) for each in db.DATA.rglob("*") if each.is_file()}

    def cut_off(line):
        def trace(frame, *_):
            nonlocal line
            if frame.f_code.co_filename == str(SCRIPT):
                line -= 1
                if line < 0:
                    os._exit(9)
                return trace

        sys.settrace(trace)
        db.check()

    line, code = 0, 9
    while code == 9:
        for each in [each for each in db.DATA.rglob("*") if each.is_file()]:
            each.unlink()
        for name, (data, at) in before.items():
            (db.DATA / name).write_bytes(data)
            os.utime(db.DATA / name, (at, at))
        code = in_child(lambda: cut_off(line))
        db.check()
        assert documents(db) == (205 if case == "index" else 200), line
        assert len(kept(db)) == 1 and not db.ASKED.exists() and not db.NEW.exists() and not db.UNFINISHED.exists(), line
        line += 1
    assert code == 0 and line > 100


def test_random_damage_and_torn_backups_end_whole(db):
    random.seed(7)
    copied(db, YOUNG)
    page(db, "document")
    old = db.DB.read_bytes()
    add(db, 60)
    page(db, "document")
    new = db.DB.read_bytes()
    for round in range(300):
        for part in db.DATA.glob("db.sqlite3*"):
            part.unlink()
        cut = random.randrange(len(old))
        data = bytearray(new)
        if round % 2:  # a backup that read one part before those 60 documents and one after
            data = bytearray(old[:cut] + new[cut:]) if round % 4 == 1 else bytearray(new[:cut] + old[cut:])
        else:
            data[cut : cut + 200] = random.randbytes(random.choice([1, 200]))
        db.DB.write_bytes(data)
        db.check()
        assert documents(db) >= 200 and db.complete(db.DB), round
