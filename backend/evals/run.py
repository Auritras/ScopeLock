"""Scores ScopeLock on hand-marked client requests and replies.

Each request is marked by hand: which decisions it settles or talks about ("present"), which it leaves out
("missing"), and which vague words it uses. Each reply case lists the decisions that were open when the client
replied, and for each one whether the reply answers it clearly ("answered"), only vaguely ("unclear") or not at all
("open"). The scorer records, case by case:

  requests  missing caught       a decision marked missing that ScopeLock shows as Missing
            false missing        a decision marked present that ScopeLock shows as Missing (a false alarm)
            vague caught         a vague word marked by hand that ScopeLock flags as Unclear
            type correct         the project type ScopeLock detects
            invented quotes      a quote that is not in the request (must always be 0)
  replies   settled correctly    an answer marked "answered" that ScopeLock settles
            wrongly settled      an answer marked "unclear" or "open" that ScopeLock settles (a false alarm)
            vague asked back     an answer marked "unclear" that ScopeLock asks back
            invented quotes      a quote that is not in the reply (must always be 0)

The sets (SETS below):
  tuning       cases.json        written by our team; the word lists were fixed on these, so they score high by design
  holdout      holdout.json      written by our team, frozen before the first run, never tuned on
  independent  independent.json  written by people who did not write ScopeLock's rules, with the case-writing tool

Run:  python -m evals.run                         code checks only (the same every time: the CI gate)
      python -m evals.run --set holdout --mode ai with GROQ_API_KEY set
      python -m evals.report                      all sets, written for the reliability page (see report.py)
"""
import argparse
import json
import os
import sys
import time
from collections import defaultdict
from pathlib import Path

HERE = Path(__file__).parent

SETS = {
    "tuning": {"file": "cases.json", "label": "Tuning set", "written_by": "Our team", "tuned_on": True,
               "about": "The vague-word lists and rules were fixed while looking at these, so they score high by design. "
                        "They show the rules do what they were written to do, not how ScopeLock does on new requests."},
    "holdout": {"file": "holdout.json", "label": "Held-out set", "written_by": "Our team", "tuned_on": False,
                "about": "Written and marked by our team, committed before ScopeLock was first run on them, and never tuned "
                         "on. Not independent: the people who marked them also wrote the rules."},
    "independent": {"file": "independent.json", "label": "Independent set", "written_by": "Real clients",
                    "tuned_on": False, "goal": 50,
                    "about": "Real [Hiring] posts from Reddit (r/forhire, r/DesignJobs), copied word for word, newest first, "
                             "none skipped for being hard. Marks drafted by Claude (which helped write ScopeLock) and checked "
                             "by two team members who did not write the rules. Scored as found on 13 Dec; on 14 Dec the deadline check was "
                             "fixed after seeing its misses here, so later runs are no longer a blind test."},
}
LANGUAGES = {"english": "English", "hindi": "Hindi (Devanagari)", "hinglish": "Hinglish"}
TYPES = {"website": "Website", "app": "App", "logo": "Logo or branding", "video": "Video", "content": "Content", "generic": "Other"}
REPLY_STATUS = ("answered", "unclear", "open")


def load(set_name: str = "tuning", cases_file: str | None = None) -> tuple[list[dict], list[dict]]:
    """(requests, replies) of a set. A file is a list of request cases, or {"requests": [...], "replies": [...]}."""
    path = HERE / (cases_file or SETS[set_name]["file"])
    if not path.exists():
        return [], []
    data = json.loads(path.read_text(encoding="utf-8"))
    if isinstance(data, list):
        return data, []
    return data.get("requests", []), data.get("replies", [])


def _label(d: str) -> str:
    from app.engine.knowledge import DECISIONS
    return DECISIONS[d][0] if d in DECISIONS else d


def _no_ai(mode: str):
    if mode == "code":
        os.environ["GROQ_API_KEY"] = ""


def _excerpt(text: str, n: int = 160) -> str:
    text = " ".join(text.split())
    return text if len(text) <= n else text[:n - 1].rstrip() + "…"


def score_requests(cases: list[dict], mode: str = "code", pause: float = 12) -> list[dict]:
    """One record per request: what was expected, what ScopeLock did, and every miss and false alarm."""
    _no_ai(mode)
    from app.engine.review import review

    records = []
    for i, c in enumerate(cases):
        if mode == "ai" and i:
            time.sleep(pause)   # stay inside the free AI plan's tokens-per-minute limit
        r = review(c["text"])
        missing = {p.decision for p in r.points if p.status == "missing"}
        unclear = {p.quote.lower() for p in r.points if p.status == "unclear"}
        rec = {"id": c["id"], "kind": "request", "language": c.get("language", "english"), "type": c["type"],
               "written_by": c.get("written_by", ""), "text": c["text"], "ai_used": r.ai["used"],
               "detected_type": r.project_type, "misses": [], "false_alarms": [],
               "missing": len(c["missing"]), "missing_caught": 0, "present": len(c["present"]), "false_missing": 0,
               "vague": len(c["vague"]), "vague_caught": 0, "type_ok": int(r.project_type == c["type"]), "bad_quotes": 0}
        if not rec["type_ok"]:
            rec["misses"].append({"what": "type", "detail": f"read as {TYPES.get(r.project_type, r.project_type)}, "
                                                            f"should be {TYPES.get(c['type'], c['type'])}"})
        for d in c["missing"]:
            if d in missing:
                rec["missing_caught"] += 1
            else:
                rec["misses"].append({"what": "missing", "decision": d, "detail": f"“{_label(d)}” not listed as missing"})
        for d in c["present"]:
            if d in missing:
                rec["false_missing"] += 1
                rec["false_alarms"].append({"what": "missing", "decision": d,
                                            "detail": f"“{_label(d)}” is in the request but listed as missing"})
        for w in c["vague"]:
            if any(w.lower() in q for q in unclear):   # flagged on its own, or inside an Unclear phrase
                rec["vague_caught"] += 1
            else:
                rec["misses"].append({"what": "vague", "word": w, "detail": f"vague word “{w}” not flagged"})
        for p in r.points:   # the core promise: every quote is really in the request
            if p.status != "missing" and c["text"][p.start:p.end] != p.quote:
                rec["bad_quotes"] += 1
                rec["false_alarms"].append({"what": "quote", "detail": f"quote not in the request: “{p.quote}”"})
        records.append(rec)
    return records


def score_replies(cases: list[dict], mode: str = "code", pause: float = 12) -> list[dict]:
    """One record per reply case."""
    _no_ai(mode)
    from app.engine.reply import read_reply

    records = []
    for i, c in enumerate(cases):
        if mode == "ai" and i:
            time.sleep(pause)
        r = read_reply(c["reply"], list(c["expect"]), settled=c.get("settled") or None)
        got = {a.decision: ("answered" if a.status in ("answered", "changed") else a.status) for a in r.answers}
        exp = c["expect"]
        rec = {"id": c["id"], "kind": "reply", "language": c.get("language", "english"), "type": c.get("type", "generic"),
               "written_by": c.get("written_by", ""), "text": c["reply"], "ai_used": r.ai.get("used", False),
               "misses": [], "false_alarms": [],
               "answered": 0, "settled_ok": 0, "not_answered": 0, "wrongly_settled": 0, "unclear": 0, "asked_back": 0,
               "bad_quotes": 0}
        for d, want in exp.items():
            have = got.get(d, "open")
            if want == "answered":
                rec["answered"] += 1
                if have == "answered":
                    rec["settled_ok"] += 1
                else:
                    rec["misses"].append({"what": "answer", "decision": d, "detail": f"“{_label(d)}” was answered clearly but left {'unclear' if have == 'unclear' else 'open'}"})
            else:
                rec["not_answered"] += 1
                if have == "answered":
                    rec["wrongly_settled"] += 1
                    rec["false_alarms"].append({"what": "settled", "decision": d,
                                                "detail": f"“{_label(d)}” was {'answered vaguely' if want == 'unclear' else 'not answered'} but settled"})
            if want == "unclear":
                rec["unclear"] += 1
                if have == "unclear":
                    rec["asked_back"] += 1
                elif have == "open":
                    rec["misses"].append({"what": "vague", "decision": d, "detail": f"“{_label(d)}” was answered vaguely but left open, not asked back"})
        for a in r.answers:
            if a.quote and c["reply"][a.start:a.end] != a.quote:
                rec["bad_quotes"] += 1
                rec["false_alarms"].append({"what": "quote", "detail": f"quote not in the reply: “{a.quote}”"})
        records.append(rec)
    return records


REQ_KEYS = ("missing", "missing_caught", "present", "false_missing", "vague", "vague_caught", "type_ok", "bad_quotes")
REP_KEYS = ("answered", "settled_ok", "not_answered", "wrongly_settled", "unclear", "asked_back", "bad_quotes")


def totals(records: list[dict]) -> dict:
    req = [r for r in records if r["kind"] == "request"]
    rep = [r for r in records if r["kind"] == "reply"]
    return {"requests": len(req), "replies": len(rep), "ai_used": sum(r["ai_used"] for r in records),
            **{k: sum(r[k] for r in req) for k in REQ_KEYS},
            **{"reply_" + k: sum(r[k] for r in rep) for k in REP_KEYS}}


def split(records: list[dict], key: str) -> dict:
    groups = defaultdict(list)
    for r in records:
        groups[r[key]].append(r)
    return {k: totals(v) for k, v in sorted(groups.items())}


def score_set(set_name: str, mode: str = "code", cases_file: str | None = None, pause: float = 12) -> dict:
    requests, replies = load(set_name, cases_file)
    records = score_requests(requests, mode, pause) + score_replies(replies, mode, pause)
    return {"set": set_name, "mode": mode, "totals": totals(records), "by_language": split(records, "language"),
            "by_type": split(records, "type"), "cases": records}


def score(mode: str = "code", cases_file: str = "cases.json") -> dict:
    """The totals and a flat list of problems, as the CI gate reads them."""
    s = score_set("tuning", mode, cases_file)
    t = dict(s["totals"], cases=s["totals"]["requests"])
    t["problems"] = [f"{c['id']}: {p['detail']}" for c in s["cases"] for p in c["misses"] + c["false_alarms"]]
    return t


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--mode", choices=["code", "ai"], default="code")
    ap.add_argument("--set", choices=list(SETS), default="tuning")
    args = ap.parse_args()
    s = score_set(args.set, args.mode)
    t = s["totals"]
    pct = lambda a, b: f"{100 * a / b:.0f}%" if b else "n/a"
    print(f"{SETS[args.set]['label']}: {t['requests']} requests, {t['replies']} replies, mode: {args.mode}")
    if t["requests"]:
        print(f"  missing decisions caught   {t['missing_caught']}/{t['missing']} ({pct(t['missing_caught'], t['missing'])})")
        print(f"  wrongly shown as missing   {t['false_missing']}/{t['present']}")
        print(f"  vague words flagged        {t['vague_caught']}/{t['vague']} ({pct(t['vague_caught'], t['vague'])})")
        print(f"  project type correct       {t['type_ok']}/{t['requests']}")
    if t["replies"]:
        print(f"  answers settled            {t['reply_settled_ok']}/{t['reply_answered']}")
        print(f"  wrongly settled            {t['reply_wrongly_settled']}/{t['reply_not_answered']}")
        print(f"  vague answers asked back   {t['reply_asked_back']}/{t['reply_unclear']}")
    print(f"  quotes not in the text     {t['bad_quotes'] + t['reply_bad_quotes']}")
    if args.mode == "ai":
        print(f"  cases that used the AI     {t['ai_used']}/{t['requests'] + t['replies']}")
    for c in s["cases"]:
        for p in c["misses"] + c["false_alarms"]:
            print(f"  - {c['id']}: {p['detail']}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
