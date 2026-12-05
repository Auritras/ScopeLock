"""The browser marks vague words while the request is typed, from its own copy of the list. Keep them the same."""
import re
from pathlib import Path

from app.engine.knowledge import VAGUE

JS = Path(__file__).resolve().parents[2] / "frontend" / "src" / "vague.js"


def test_browser_list_matches_server_list():
    block = JS.read_text(encoding="utf-8").split("const WORDS = {", 1)[1].split("}", 1)[0]
    words = set(re.findall(r"'([^']+)':", block))
    assert words == set(VAGUE)
