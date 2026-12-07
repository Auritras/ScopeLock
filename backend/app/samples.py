"""The website's four sample requests, kept ready so the samples and the tour answer at once.

Only these fixed, public texts (samples.json, a copy of frontend/src/samples.js) are ever kept: anything a visitor
writes themselves is reviewed in memory and forgotten, as before. Each result is the real server's own answer, made
once by the AI when the server starts (or the first time it is asked for) and then reused; a result made without the
AI (a failed call) is never kept, so the next request tries the AI again.
"""
import json
import threading
from pathlib import Path

from .engine.reply import read_reply
from .engine.review import review

SAMPLES = json.loads((Path(__file__).parent / "samples.json").read_text(encoding="utf-8"))
_TEXTS = {s["text"] for s in SAMPLES}
_REPLIES = {r for s in SAMPLES for r in s["replies"]}
_kept: dict[tuple, dict] = {}
_lock = threading.Lock()


def _keep(key: tuple, result: dict) -> dict:
    if result.get("ai", {}).get("used"):
        with _lock:
            _kept[key] = result
    return result


def ready(text: str, open_decisions: list[str] | None = None) -> bool:
    """Whether this answer is already kept (it then costs no AI call, so it does not count against the rate limit)."""
    key = ("review", text) if open_decisions is None else ("reply", text, tuple(open_decisions))
    return key in _kept


def review_dict(text: str) -> dict:
    if text not in _TEXTS:
        return review(text).to_dict()
    return _kept.get(("review", text)) or _keep(("review", text), review(text).to_dict())


def reply_dict(reply: str, open_decisions: list[str]) -> dict:
    if reply not in _REPLIES:
        return read_reply(reply, open_decisions).to_dict()
    key = ("reply", reply, tuple(open_decisions))
    return _kept.get(key) or _keep(key, read_reply(reply, open_decisions).to_dict())


def warm() -> None:
    """Make every sample's review, then both replies, as the website will ask for them: the open decisions are the
    brief's unsettled fields, in brief order, and a reply's settled answers drop out before the next reply."""
    for s in SAMPLES:
        try:
            r = review_dict(s["text"])
            open_ = [b["decision"] for b in r["brief"] if b["decision"] != "other" and b["status"] != "confirmed"]
            for text in s["replies"]:
                if not open_:
                    break
                res = reply_dict(text, open_)
                settled = {a["decision"] for a in res["answers"] if a["status"] == "answered"}
                open_ = [d for d in open_ if d not in settled]
        except Exception:   # warming is a nicety: a failure here only means the first visitor waits
            continue


def warm_in_background() -> None:
    threading.Thread(target=warm, daemon=True).start()
