"""Writes the reliability page's data: every set scored, case by case, and a dated history of runs.

Run from backend/:
  python -m evals.report               code checks only: no key needed, the same every time
  python -m evals.report --mode ai     with GROQ_API_KEY set (about 12 seconds a case, for the free plan)

The file is frontend/src/reliability.json. Each run replaces the latest detail for its mode and adds a line to the
history (one per day, mode and set: running again the same day replaces that day's line). Nothing is ever edited
by hand: the page shows what the scorer recorded. CI checks that the code-checks numbers on the page match the code.
"""
import argparse
import datetime as dt
import json
import subprocess
import sys
from pathlib import Path

from app.engine.knowledge import DECISIONS

from .add import checklist
from .run import LANGUAGES, SETS, TYPES, load, score_set

OUT = Path(__file__).resolve().parents[2] / "frontend" / "src" / "reliability.json"


# The held-out run with the AI reported in the Round 2 submission (and on the first screen until now). Only its totals
# were kept, not the case-by-case record, and it was run before the rule changes made since.
ROUND2 = {"date": "2026-12-08", "commit": "", "mode": "ai", "set": "holdout", "round2": True,
          "note": "As reported in the Round 2 submission. Totals only: the case-by-case record was not kept.",
          "totals": {"requests": 15, "replies": 0, "missing": 65, "missing_caught": 58, "present": 60, "false_missing": 2,
                     "vague": 19, "vague_caught": 17, "type_ok": None, "bad_quotes": 0}}


def _commit() -> str:
    try:
        return subprocess.run(["git", "rev-parse", "--short", "HEAD"], capture_output=True, text=True, check=True,
                              cwd=Path(__file__).parent).stdout.strip()
    except Exception:
        return ""


def _model(mode: str, s: dict) -> str:
    if mode == "code":
        return "code checks only"
    from app.engine import ai
    used = s["totals"]["ai_used"]
    n = s["totals"]["requests"] + s["totals"]["replies"]
    return f"{ai.MODEL} on {ai.PROVIDER} ({used} of {n} cases read by the AI)"


def build(mode: str, sets: list[str], old: dict | None = None, pause: float = 12) -> dict:
    data = old or {}
    today = dt.date.today().isoformat()
    commit = _commit()
    data["sets"] = {k: {**v, "requests": len(load(k)[0]), "replies": len(load(k)[1])} for k, v in SETS.items()}
    data["languages"], data["types"] = LANGUAGES, TYPES
    # What a case must mark for each project type, from the server's own lists, for the case-writing tool.
    data["checklists"] = {t: [[d, DECISIONS[d][0], DECISIONS[d][2]] for d in checklist(t)] for t in TYPES}
    latest = data.setdefault("latest", {})
    runs = data.setdefault("runs", [])
    for name in sets:
        s = score_set(name, mode, pause=pause)
        s.update(date=today, commit=commit, model=_model(mode, s))
        latest.setdefault(mode, {})[name] = s
        line = {"date": today, "commit": commit, "mode": mode, "set": name, "totals": s["totals"]}
        runs[:] = [r for r in runs if not (r["date"] == today and r["mode"] == mode and r["set"] == name)]
        if s["totals"]["requests"] + s["totals"]["replies"]:
            runs.append(line)   # a set with no cases yet has nothing to date
    if not any(r.get("round2") for r in runs):
        runs.append(ROUND2)
    runs.sort(key=lambda r: (r["date"], r["set"], r["mode"]))
    data["updated"] = today
    return data


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--mode", choices=["code", "ai"], default="code")
    ap.add_argument("--set", choices=list(SETS), action="append", help="score only these sets (default: all)")
    args = ap.parse_args()
    old = json.loads(OUT.read_text(encoding="utf-8")) if OUT.exists() else None
    data = build(args.mode, args.set or list(SETS), old)
    OUT.write_text(json.dumps(data, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
    for name, s in data["latest"][args.mode].items():
        t = s["totals"]
        print(f"{name:12} {t['requests']:3} requests {t['replies']:3} replies  "
              f"missing {t['missing_caught']}/{t['missing']}  false missing {t['false_missing']}/{t['present']}  "
              f"vague {t['vague_caught']}/{t['vague']}  quotes not in text {t['bad_quotes'] + t['reply_bad_quotes']}")
    print(f"Wrote {OUT}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
