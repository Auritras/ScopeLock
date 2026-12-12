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


def _reply_key(reply: str, open_decisions: list[str], about: dict) -> tuple:
    # only the features question changes how a reply is read (see read_reply), so only it is part of the key
    return ("reply", reply, tuple(open_decisions), about.get("features", ""))


def ready(text: str, open_decisions: list[str] | None = None, about: dict | None = None) -> bool:
    """Whether this answer is already kept (it then costs no AI call, so it does not count against the rate limit)."""
    key = ("review", text) if open_decisions is None else _reply_key(text, open_decisions, about or {})
    return key in _kept


def review_dict(text: str) -> dict:
    if text not in _TEXTS:
        return review(text).to_dict()
    return _kept.get(("review", text)) or _keep(("review", text), review(text).to_dict())


def reply_dict(reply: str, open_decisions: list[str], about: dict | None = None, settled: dict | None = None,
               kind: str = "", said: dict | None = None) -> dict:
    """A sample reply changes nothing already agreed, so what is settled is not part of its key."""
    about = about or {}
    if reply not in _REPLIES:
        return read_reply(reply, open_decisions, about=about, settled=settled, kind=kind, said=said).to_dict()
    key = _reply_key(reply, open_decisions, about)
    return _kept.get(key) or _keep(key, read_reply(reply, open_decisions, about=about, settled=settled, kind=kind, said=said).to_dict())


def warm() -> None:
    """Make every sample's review, then both replies, as the website will ask for them: the open decisions are the
    brief's unsettled fields, in brief order, a reply's settled answers drop out before the next reply, and each
    reply goes with the questions last asked."""
    for s in SAMPLES:
        try:
            r = review_dict(s["text"])
            open_ = [b["decision"] for b in r["brief"] if b["decision"] != "other" and b["status"] != "confirmed"]
            about = {q["decision"]: q["text"] for q in r["questions"]}
            agreed = {b["decision"]: b["value"] for b in r["brief"] if b["decision"] != "other" and b["status"] == "confirmed"}
            for text in s["replies"]:
                if not open_:
                    break
                res = reply_dict(text, open_, about, agreed)
                agreed |= {a["decision"]: a["value"] for a in res["answers"] if a["status"] == "answered"}
                open_ = [d for d in open_ if d not in agreed]
                # the next questions, as the website words them: one the reply did not touch keeps its wording
                status = {a["decision"]: a["status"] for a in res["answers"]}
                about = {f["decision"]: (about.get(f["decision"]) if status.get(f["decision"]) == "open"
                                         and about.get(f["decision"]) else f["text"]) for f in res["followups"]}
        except Exception:   # warming is a nicety: a failure here only means the first visitor waits
            continue


def warm_in_background() -> None:
    threading.Thread(target=warm, daemon=True).start()
