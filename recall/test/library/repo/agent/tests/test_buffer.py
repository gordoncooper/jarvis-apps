import pytest

from tidepool_agent.buffer import KEEP_DELIVERED_MS, ReadingBuffer


@pytest.fixture
def buffer(tmp_path):
    b = ReadingBuffer(str(tmp_path / "buffer.db"))
    yield b
    b.close()


def test_newest_goes_first(buffer):
    for minute in range(5):
        buffer.put("level", minute * 60_000, float(minute))
    assert [r.value for r in buffer.newest_unsent(2)] == [4.0, 3.0]


def test_delivered_readings_are_not_sent_again(buffer):
    buffer.put("level", 1000, 1.0)
    buffer.mark_delivered(buffer.newest_unsent(), now_ms=2000)
    assert buffer.waiting() == 0


def test_delivered_readings_are_forgotten_after_a_day(buffer):
    buffer.put("level", 1000, 1.0)
    buffer.mark_delivered(buffer.newest_unsent(), now_ms=2000)
    buffer.mark_delivered([], now_ms=2000 + KEEP_DELIVERED_MS + 1)
    assert buffer._db.execute("SELECT count(*) FROM readings").fetchone()[0] == 0


def test_survives_being_reopened(tmp_path):
    path = str(tmp_path / "buffer.db")
    first = ReadingBuffer(path)
    first.put("level", 1000, 2.4)
    first.close()
    second = ReadingBuffer(path)
    assert second.waiting() == 1
    second.close()


def test_when_full_it_gets_coarser_and_not_shorter(tmp_path, monkeypatch):
    b = ReadingBuffer(str(tmp_path / "buffer.db"))
    for i in range(1000):
        b.put("level", i * 60_000, float(i))
    oldest_before = min(r.at_ms for r in b.newest_unsent(1000))
    b._max_bytes = 1
    b._make_room()
    left = b.newest_unsent(1000)
    assert 700 < len(left) < 800
    assert min(r.at_ms for r in left) <= oldest_before + 60_000
    b.close()
