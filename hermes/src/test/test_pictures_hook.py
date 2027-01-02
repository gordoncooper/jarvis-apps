import base64
import io
import json
import os
import subprocess
import sys
from pathlib import Path

import pytest

HOOK = Path(__file__).parents[1] / "src/workshop/pictures-hook"
# Stands in for ssh: what Hermes would do on its machine happens in a folder, with that one's own /work and cache.
SSH = """#!{python}
import os, subprocess, sys
there = lambda text: text.replace("/work", "{machine}/work").replace("{pod}", "{machine}/opt").replace("sudo ", "")
given = there(sys.stdin.read()).encode() if sys.argv[-1].startswith("python3") else None
if os.path.exists("{machine}/off"): sys.exit(255)
sys.exit(subprocess.run(["bash", "-c", there(sys.argv[-1])], input=given).returncode)
"""


@pytest.fixture
def home(tmp_path):
    pod, machine, tools = tmp_path / "pod", tmp_path / "machine", tmp_path / "tools"
    (pod / "cache/generated/images").mkdir(parents=True), (machine / "work").mkdir(parents=True), tools.mkdir()
    (tools / "ssh").write_text(SSH.format(python=sys.executable, machine=machine, pod=pod))
    (tools / "ssh").chmod(0o755)
    return pod, machine, {**os.environ, "HERMES_HOME": str(pod), "PATH": f"{tools}:{os.environ['PATH']}"}


def run(home, **call):
    out = subprocess.run([sys.executable, HOOK, "hermes@machine", "2201"], input=json.dumps(call), env=home[2], text=True, capture_output=True)
    return json.loads(out.stdout)["args"]["url"] if out.stdout else out.returncode


def draw(home, name):
    picture = home[0] / "cache/generated/images" / name
    picture.write_bytes(name.encode())
    return run(home, tool_name="image_generate", extra={"result": json.dumps({"success": True, "image": str(picture)})})


def test_a_drawn_picture_is_on_the_machine_at_the_same_path(home):
    (home[0] / "cache/generated/images/older.png").write_bytes(b"older")
    assert draw(home, "first.png") == 0
    there = home[1] / "opt/cache/generated/images"
    assert sorted(p.name for p in there.iterdir()) == ["first.png", "older.png"]  # a new machine gets the older ones too
    assert draw(home, "a second one.png") == 0
    assert (there / "a second one.png").read_bytes() == b"a second one.png"
    assert (home[1] / "opt/cache").resolve() == home[1] / "work/.pictures"  # where a rebuilt machine still has them


@pytest.mark.parametrize("result", [{"success": False, "error": "no"}, {"image": "https://example.com/a.png"}, {"image": "{pod}/config.yaml"}, {"image": "{pod}/cache/../config.yaml"}])
def test_nothing_else_goes_there(home, result):
    (home[0] / "config.yaml").write_text("mine")
    assert run(home, tool_name="image_generate", extra={"result": json.dumps(result).replace("{pod}", str(home[0]))}) == 0
    assert not (home[1] / "opt").exists()


def test_a_page_opens_with_its_pictures_inside(home):
    draw(home, "fox.svg")
    work = home[1] / "work"
    (work / "a page").mkdir(), (work / "a page/the owl.gif").write_bytes(b"GIF")
    page = f"""<img src="{home[0]}/cache/generated/images/fox.svg"><img src='the%20owl.gif'><i style="background:url(the%20owl.gif)"></i>
<script>const more = ["the owl.gif"]</script><img src="gone.png"><img src="https://example.com/a.png"> Grüße"""
    (work / "a page/story.html").write_text(page.replace(str(home[0]), f"{home[1]}/opt"))
    url = run(home, tool_name="desktop_preview", tool_input={"action": "open", "url": "/work/a page/story.html"})
    made = Path(url).read_text()
    assert Path(url).name == "story.html" and url.startswith(f"{work}/.pictures/pages/")
    assert (made.count("data:image/svg+xml;base64,Zm94LnN2Zw=="), made.count("data:image/gif;base64,R0lG")) == (1, 3)
    assert 'src="gone.png"' in made and 'src="https://example.com/a.png"' in made and made.endswith("Grüße")
    for same in ("a page/story.html", "file:///work/a%20page/story.html", "file://localhost/work/a page/story.html"):
        assert run(home, tool_name="desktop_preview", tool_input={"action": "open", "url": same}) == url


@pytest.mark.parametrize("asked", [{"action": "open", "url": "https://example.com/story.html"}, {"action": "open", "url": "/work/plain.html"}, {"action": "open", "url": "/work/notes.md"}, {"action": "close", "url": "/work/story.html"}, {"action": "read"}])
def test_any_other_preview_stays_as_it_was_asked_for(home, asked):
    (home[1] / "work/plain.html").write_text("<h1>No picture</h1>")
    assert run(home, tool_name="desktop_preview", tool_input=asked) == 0


def test_photos_come_smaller_and_upright_and_a_damaged_one_spoils_nothing(home):
    image, work = pytest.importorskip("PIL.Image"), home[1] / "work"  # the machine has Pillow (inside.sh)
    turned = image.Exif()
    turned[0x0112] = 6  # how a phone says that its photo lies on its side
    image.new("RGB", (3000, 1500), "red").save(work / "big.png")
    image.new("RGB", (60, 20), "blue").save(work / "phone.jpg", exif=turned)
    (work / "broken.png").write_bytes(b"\x89PNG\r\n\x1a\nno more")
    (work / "story.html").write_text('<img src="broken.png"><img src="big.png"><img src="phone.jpg">')
    made = Path(run(home, tool_name="desktop_preview", tool_input={"action": "open", "url": "/work/story.html"})).read_text()
    sizes = [image.open(io.BytesIO(base64.b64decode(part.split('"')[0]))).size for part in made.split("data:image/webp;base64,")[1:]]
    assert 'src="broken.png"' in made and sizes == [(2000, 1000), (20, 60)]


def test_a_machine_that_is_away_changes_nothing(home):
    (home[1] / "off").touch()
    assert draw(home, "first.png") != 0
    assert run(home, tool_name="desktop_preview", tool_input={"action": "open", "url": "/work/story.html"}) != 0
