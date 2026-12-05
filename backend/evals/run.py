"""Scores ScopeLock on the sample requests in cases.json.

Each case is marked by hand: which decisions the request settles or talks about ("present"), which it
leaves out ("missing"), and which vague words it uses. The scorer counts:
  - missing caught      decisions marked missing that ScopeLock shows as Missing
  - false missing       decisions marked present that ScopeLock wrongly shows as Missing
  - vague caught        vague words marked by hand that ScopeLock flags as Unclear
  - type correct        the project type ScopeLock detects

Run:  python -m evals.run            (code checks only, the same every time: this is the CI gate)
      python -m evals.run --mode ai  (with GROQ_API_KEY set, also checks that every AI quote is real)
"""
import argparse
import time
import json
import os
import sys
from pathlib import Path

HERE = Path(__file__).parent


def score(mode: str = "code", cases_file: str = "cases.json") -> dict:
    if mode == "code":
        os.environ["GROQ_API_KEY"] = ""
    from app.engine.review import review

    cases = json.loads((HERE / cases_file).read_text(encoding="utf-8"))
    tot = {"cases": len(cases), "missing": 0, "missing_caught": 0, "present": 0, "false_missing": 0,
           "vague": 0, "vague_caught": 0, "type_ok": 0, "bad_quotes": 0, "ai_used": 0, "problems": []}
    for i, c in enumerate(cases):
        if mode == "ai" and i:
            time.sleep(12)   # stay inside the free AI plan's tokens-per-minute limit
        r = review(c["text"])
        tot["ai_used"] += r.ai["used"]
        missing = {p.decision for p in r.points if p.status == "missing"}
        unclear = {p.quote.lower() for p in r.points if p.status == "unclear"}
        if r.project_type == c["type"]:
            tot["type_ok"] += 1
        else:
            tot["problems"].append(f"{c['id']}: type {r.project_type}, expected {c['type']}")
        for d in c["missing"]:
            tot["missing"] += 1
            if d in missing:
                tot["missing_caught"] += 1
            else:
                tot["problems"].append(f"{c['id']}: {d} should be Missing")
        for d in c["present"]:
            tot["present"] += 1
            if d in missing:
                tot["false_missing"] += 1
                tot["problems"].append(f"{c['id']}: {d} is in the request but shown as Missing")
        for w in c["vague"]:
            tot["vague"] += 1
            if any(w.lower() in q for q in unclear):   # flagged on its own, or inside an Unclear phrase
                tot["vague_caught"] += 1
            else:
                tot["problems"].append(f"{c['id']}: vague word \"{w}\" not flagged")
        for p in r.points:   # the core promise: every quote is really in the request
            if p.status != "missing" and c["text"][p.start:p.end] != p.quote:
                tot["bad_quotes"] += 1
                tot["problems"].append(f"{c['id']}: quote not found: {p.quote!r}")
    return tot


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--mode", choices=["code", "ai"], default="code")
    ap.add_argument("--set", choices=["tuning", "holdout"], default="tuning",
                    help="tuning: cases.json (word lists were fixed on these); holdout: holdout.json (never tuned on)")
    args = ap.parse_args()
    t = score(args.mode, "holdout.json" if args.set == "holdout" else "cases.json")
    pct = lambda a, b: f"{100 * a / b:.0f}%" if b else "n/a"
    print(f"{t['cases']} sample requests ({args.set} set), mode: {args.mode}")
    print(f"  missing decisions caught   {t['missing_caught']}/{t['missing']} ({pct(t['missing_caught'], t['missing'])})")
    print(f"  wrongly shown as missing   {t['false_missing']}/{t['present']}")
    print(f"  vague words flagged        {t['vague_caught']}/{t['vague']} ({pct(t['vague_caught'], t['vague'])})")
    print(f"  project type correct       {t['type_ok']}/{t['cases']}")
    print(f"  quotes not in the request  {t['bad_quotes']}")
    if args.mode == "ai":
        print(f"  reviews that used the AI   {t['ai_used']}/{t['cases']}")
    for p in t["problems"]:
        print("  -", p)
    return 0


if __name__ == "__main__":
    sys.exit(main())
