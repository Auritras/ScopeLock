"""One review: request in, labelled points, brief, checklist and questions out.

  1. Clean    mask emails and phone numbers (same length, so positions still match the original)
  2. Code     project type, vague words, where each needed decision is talked about
  3. AI       the model proposes points with quotes (optional; skipped without a key)
  4. Verify   any AI point whose quote is not in the request is dropped and counted
  5. Build    the brief is assembled in code from Confirmed points only; the rest is "To be confirmed"

The model reads; code decides.
"""
import re
from dataclasses import asdict, dataclass, field

from . import ai
from .checks import run_checks
from .knowledge import DECISIONS, FEATURE_DETAILS, PROJECT_TYPES
from .text import find_quote, mask_contacts, sentence_around

TBC = "To be confirmed"
# "Call me", "email me", "WhatsApp me": contact instructions, never brief requirements.
CONTACT = re.compile(r"\b(call|email|e-mail|mail|contact|reach|whatsapp|message|ping|dm)\b(\s+(me|us))?", re.I)


@dataclass
class Point:
    id: str
    status: str            # confirmed | unclear | missing
    decision: str          # key in DECISIONS, or "other"
    title: str
    quote: str = ""        # exact words from the request ("" for missing)
    start: int = -1
    end: int = -1
    question: str = ""     # what to ask the client (unclear and missing)
    why: str = ""          # why it matters (missing)
    source: str = "code"   # code | ai


@dataclass
class Review:
    project_type: str
    project_label: str
    points: list[Point] = field(default_factory=list)
    brief: list[dict] = field(default_factory=list)
    checklist: list[str] = field(default_factory=list)
    questions: list[dict] = field(default_factory=list)
    decided: int = 0
    needed: int = 0
    ai: dict = field(default_factory=dict)

    def to_dict(self) -> dict:
        return asdict(self)


def _label(decision: str) -> str:
    return DECISIONS[decision][0] if decision in DECISIONS else "Other requirement"


def review(text: str, *, post=None) -> Review:
    text = text.replace("\r\n", "\n")
    masked = mask_contacts(text)
    code = run_checks(text)
    key = code.project_type
    label = PROJECT_TYPES[key][0] if key in PROJECT_TYPES else "Project"
    needed = ["deliverable"] + [d for d in code.decisions if d != "deliverable"]
    points: list[Point] = []
    n = 0

    def add(**kw) -> Point:
        nonlocal n
        n += 1
        p = Point(id=f"p{n}", **kw)
        points.append(p)
        return p

    # --- 3 + 4: AI points, kept only if their quote is really in the request
    ai_info = {"used": False, "model": ai.MODEL, "provider": ai.PROVIDER, "proposed": 0, "dropped": 0,
               "masked": masked.count, "note": ""}
    try:
        proposed = ai.read_request(masked.text, needed, post=post)
        ai_info.update(used=True, proposed=len(proposed))
        seen = set()
        for p in proposed:
            status = str(p.get("status", "")).lower()
            decision = str(p.get("decision", "other")).lower()
            title = str(p.get("title", "")).strip()[:120]
            quote = str(p.get("quote", ""))
            span = find_quote(masked.text, quote) if quote else None
            if status not in ("confirmed", "unclear") or not title or span is None or "#" in masked.text[span[0]:span[1]]:
                ai_info["dropped"] += 1
                continue
            if decision not in DECISIONS and decision != "other":
                decision = "other"
            if decision == "other" and CONTACT.search(quote):
                ai_info["dropped"] += 1   # how to reach the client is not a project requirement
                continue
            if span in seen:
                ai_info["dropped"] += 1
                continue
            seen.add(span)
            add(status=status, decision=decision, title=title, quote=text[span[0]:span[1]], start=span[0], end=span[1],
                question=DECISIONS[decision][2] if status == "unclear" and decision in DECISIONS else "", source="ai")
    except ai.AIError as e:
        ai_info["note"] = str(e)

    # --- 2: vague words are always Unclear, with a measurable question (code's own finding)
    for hit, decision, question in code.vague:
        # A vague word inside a point about the same decision makes that point unclear. Inside a point about
        # another decision (e.g. "professional" inside the deliverable), it still gets its own Unclear point.
        covered = next((p for p in points if p.start <= hit.start and hit.end <= p.end and p.decision == decision), None)
        if covered:
            covered.status = "unclear"     # a vague word inside a "confirmed" phrase makes it unclear
            covered.question = question
            continue
        add(status="unclear", decision=decision, title=f"“{hit.word}” is open to interpretation",
            quote=hit.word, start=hit.start, end=hit.end, question=question)

    # --- the deliverable, if the AI did not name it
    if not any(p.decision == "deliverable" and p.status == "confirmed" for p in points) and code.type_hit:
        h = code.type_hit
        article = "An" if label[0].lower() in "aeiou" else "A"
        add(status="confirmed", decision="deliverable", title=f"{article} {label.lower()}", quote=h.word, start=h.start, end=h.end)

    # --- each needed decision: settled, open, or missing
    for d in needed:
        have = [p for p in points if p.decision == d]
        if have:
            continue
        mentions = code.mentions.get(d, [])
        if mentions:
            h = mentions[0]
            add(status="unclear", decision=d, title=f"{_label(d)} is mentioned, not settled",
                quote=h.word, start=h.start, end=h.end, question=DECISIONS[d][2])
        else:
            add(status="missing", decision=d, title=_label(d), question=DECISIONS[d][2], why=DECISIONS[d][1])

    # --- 5: the brief, built only from confirmed points
    order = {d: i for i, d in enumerate(needed)}
    points.sort(key=lambda p: ({"confirmed": 0, "unclear": 1, "missing": 2}[p.status], order.get(p.decision, 99), p.start))
    brief = []
    for d in needed:
        conf = [p for p in points if p.decision == d and p.status == "confirmed"]
        unclear = [p for p in points if p.decision == d and p.status == "unclear"]
        brief.append({
            "decision": d, "label": _label(d),
            "question": DECISIONS[d][2],   # asked if the decision is reopened later (a field cleared in the brief)
            "value": "; ".join(p.title for p in conf) if conf else TBC,
            "status": "confirmed" if conf else ("unclear" if unclear else "missing"),
            "sources": [p.quote for p in conf],
        })
    others = [p for p in points if p.decision == "other" and p.status == "confirmed"]
    if others:
        brief.append({"decision": "other", "label": "Other requirements", "value": "; ".join(p.title for p in others),
                      "status": "confirmed", "sources": [p.quote for p in others]})
    checklist = [p.title for p in points
                 if p.status == "confirmed" and p.decision in ("deliverable", "pages", "features", "formats", "volume", "other")]

    # --- questions: one per open decision, most important first
    questions, asked = [], set()
    open_points = [p for p in points if p.status in ("unclear", "missing") and p.question]
    open_points.sort(key=lambda p: (-(DECISIONS[p.decision][4] if p.decision in DECISIONS else 1),
                                    0 if p.status == "missing" else 1, order.get(p.decision, 99)))
    for p in open_points:
        if p.decision in asked and p.decision != "other":
            continue   # one question per open decision
        asked.add(p.decision)
        questions.append({"text": p.question, "decision": p.decision, "about": p.quote or _label(p.decision),
                          "priority": "high" if (DECISIONS.get(p.decision, ("", "", "", [], 1))[4] >= 3) else "normal"})
    # A feature the client named but did not describe ("with online orders") is settled as a feature, not as work:
    # ask how it should work, right after the questions that matter most.
    details, named, low = [], set(), text.lower()
    for p in points:
        if p.status != "confirmed" or p.decision not in ("features", "other", "deliverable"):
            continue
        for name, (names, described, question) in FEATURE_DETAILS.items():
            if name == "logins" and "accounts" in asked:
                continue   # the accounts question already asks who logs in
            if (name not in named and any(re.search(rf"\b{re.escape(w)}", p.quote, re.I) for w in names)
                    and not any(re.search(rf"\b{re.escape(w)}", low) for w in described)):
                named.add(name)
                details.append({"text": question.format(q=p.quote.strip()), "decision": "other", "about": p.quote,
                                "priority": "high"})
    high = [q for q in questions if q["priority"] == "high"]
    questions = (high + details + [q for q in questions if q["priority"] != "high"])[:8]

    decided = sum(1 for b in brief if b["decision"] in needed and b["status"] == "confirmed")
    return Review(project_type=key, project_label=label, points=points, brief=brief, checklist=checklist,
                  questions=questions, decided=decided, needed=len(needed), ai=ai_info)


def context(text: str, p: Point) -> str:
    return sentence_around(text, p.start, p.end) if p.start >= 0 else ""
