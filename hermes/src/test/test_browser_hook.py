import json
import subprocess
import sys
from pathlib import Path

HOOK = Path(__file__).parents[1] / "src/workshop/browser-hook"


def changed(**asked):
    call = {"session_id": "local-0123456789abcdef", "tool_input": asked}
    out = subprocess.run([sys.executable, HOOK], input=json.dumps(call), text=True, capture_output=True, check=True).stdout
    return json.loads(out)["args"] if out else {}


def ran(code):
    """What the code prints, with a stand-in for the browser's own function."""
    out = []
    exec(code, {"capture_screenshot": lambda path="/tmp/shot.png", full=False: path, "print": out.append})
    return out


def test_a_chat_gets_a_browser_of_its_own():
    assert changed(code="page_info()") == {"session": "chat-456789abcdef"}


def test_a_call_that_needs_nothing_stays_as_it_is():
    assert changed(code="page_info()", session="mine") == {}


def test_a_screenshot_says_where_it_is():
    code = changed(code="# Look at the page\ncapture_screenshot(full=True)", session="mine")["code"]
    assert code.splitlines()[0] == "# Look at the page"
    assert ran(code) == ["/tmp/shot.png"]


def test_the_model_still_gets_the_path_back():
    assert ran(changed(code='where = capture_screenshot("/tmp/mine.png")\nprint(where)', session="mine")["code"]) == ["/tmp/mine.png"] * 2
