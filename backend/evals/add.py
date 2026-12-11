"""Adds cases from the case-writing tool to the independent set, after checking each one.

  python -m evals.add path/to/scopelock-cases.json

A case is refused (with the reason) if a decision is marked twice or not at all, a vague phrase is not in the text,
or a label is unknown. Accepted cases get the next free id (I001…, R001…) and are appended to independent.json.
Already added cases (same text) are skipped, so a file can be added twice safely.
"""
import json
import sys
from pathlib import Path

from app.engine.knowledge import DECISIONS, GENERIC, PROJECT_TYPES

from .run import HERE, LANGUAGES, REPLY_STATUS, TYPES

FILE = HERE / "independent.json"


def checklist(type_key: str) -> list[str]:
    """The decisions ScopeLock needs for a project type, in order: what a case must mark, one by one."""
    ds = PROJECT_TYPES[type_key][2] if type_key in PROJECT_TYPES else GENERIC[1]
    return ["deliverable"] + [d for d in ds if d != "deliverable"]


def check_request(c: dict) -> str:
    if not str(c.get("text", "")).strip():
        return "no text"
    if c.get("type") not in TYPES:
        return f"unknown project type {c.get('type')!r}"
    if c.get("language") not in LANGUAGES:
        return f"unknown language {c.get('language')!r}"
    if not str(c.get("written_by", "")).strip():
        return "no writer"
    need = set(checklist(c["type"]))
    present, missing = set(c.get("present", [])), set(c.get("missing", []))
    if present & missing:
        return f"marked both present and missing: {', '.join(sorted(present & missing))}"
    if present | missing != need:
        gap = need - present - missing
        extra = (present | missing) - need
        return "; ".join(filter(None, [gap and f"not marked: {', '.join(sorted(gap))}",
                                       extra and f"not a decision for this type: {', '.join(sorted(extra))}"]))
    for w in c.get("vague", []):
        if w.lower() not in c["text"].lower():
            return f"vague phrase not in the text: {w!r}"
    return ""


def check_reply(c: dict) -> str:
    if not str(c.get("reply", "")).strip():
        return "no reply text"
    if c.get("language") not in LANGUAGES:
        return f"unknown language {c.get('language')!r}"
    if not str(c.get("written_by", "")).strip():
        return "no writer"
    exp = c.get("expect") or {}
    if not exp:
        return "no open decisions marked"
    for d, s in exp.items():
        if d not in DECISIONS:
            return f"unknown decision {d!r}"
        if s not in REPLY_STATUS:
            return f"unknown answer status {s!r} for {d}"
    return ""


def add(incoming: dict, current: dict) -> tuple[list[str], list[str]]:
    """Adds what passes to `current` in place. Returns (added ids, refusals)."""
    added, refused = [], []
    seen = {c["text"] for c in current["requests"]} | {c["reply"] for c in current["replies"]}
    for kind, check, prefix, text_key in (("requests", check_request, "I", "text"), ("replies", check_reply, "R", "reply")):
        for c in incoming.get(kind, []):
            why = check(c)
            if why:
                refused.append(f"{kind[:-1]} “{str(c.get(text_key, ''))[:40]}”: {why}")
                continue
            if c[text_key] in seen:
                continue
            n = len(current[kind]) + 1
            keep = {k: c[k] for k in ("language", "type", text_key, "present", "missing", "vague", "expect", "written_by", "written_on") if k in c}
            current[kind].append({"id": f"{prefix}{n:03d}", **keep})
            seen.add(c[text_key])
            added.append(f"{prefix}{n:03d}")
    return added, refused


def main() -> int:
    if len(sys.argv) != 2:
        print(__doc__)
        return 2
    incoming = json.loads(Path(sys.argv[1]).read_text(encoding="utf-8"))
    current = json.loads(FILE.read_text(encoding="utf-8"))
    added, refused = add(incoming, current)
    FILE.write_text(json.dumps(current, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
    print(f"Added {len(added)}: {', '.join(added) or 'none'}")
    for r in refused:
        print("  refused:", r)
    print("Next: python -m evals.report (and --mode ai with GROQ_API_KEY set) to score them for the page.")
    return 1 if refused else 0


if __name__ == "__main__":
    sys.exit(main())
