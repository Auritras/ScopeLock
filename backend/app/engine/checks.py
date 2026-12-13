"""The code checks: the project type, vague words, and which needed decisions the request settles.

These run before any AI and give the same answer every time. Each finding carries the exact span
of the request it comes from.
"""
import re
from dataclasses import dataclass, field

from .knowledge import DECISIONS, GENERIC, PROJECT_TYPES, VAGUE


@dataclass
class Hit:
    start: int
    end: int
    word: str


@dataclass
class CodeResult:
    project_type: str                       # key in PROJECT_TYPES, or "generic"
    type_hit: Hit | None
    decisions: list[str]                    # the decisions this kind of project needs, in order
    vague: list[tuple[Hit, str, str]] = field(default_factory=list)   # (hit, decision, question)
    mentions: dict[str, list[Hit]] = field(default_factory=dict)      # decision -> places it is talked about


def _words(text: str, words: list[str]) -> list[Hit]:
    """Whole-word, case-insensitive matches. Words ending in a space ("by ") match as a prefix."""
    low = text.lower()
    hits = []
    for w in words:
        w_low = w.lower()
        if w_low.endswith(" ") or not w_low[-1].isalnum():
            pattern = r"(?<![\w])" + re.escape(w_low.rstrip())
            for m in re.finditer(pattern, low):
                hits.append(Hit(m.start(), m.end(), text[m.start():m.end()]))
        else:
            plural = r"(?:s|es)?" if w_low[-1].isalpha() else ""   # "order" also matches "orders"
            for m in re.finditer(r"(?<![\w])" + re.escape(w_low) + plural + r"(?![\w])", low):
                hits.append(Hit(m.start(), m.end(), text[m.start():m.end()]))
    return sorted(hits, key=lambda h: h.start)


def detect_type(text: str) -> tuple[str, Hit | None]:
    """The project type the request names first. A request can mention several; the first strong one wins."""
    best = None
    for key, (_label, words, _decisions) in PROJECT_TYPES.items():
        hits = _words(text, words)
        if hits and (best is None or hits[0].start < best[1].start):
            best = (key, hits[0])
    return best if best else ("generic", None)


def run_checks(text: str) -> CodeResult:
    key, hit = detect_type(text)
    decisions = PROJECT_TYPES[key][2] if key in PROJECT_TYPES else GENERIC[1]
    res = CodeResult(project_type=key, type_hit=hit, decisions=list(decisions))
    # vague words: longest phrases first, and never two on the same span
    taken: list[tuple[int, int]] = []
    for word in sorted(VAGUE, key=len, reverse=True):
        decision, question = VAGUE[word]
        for h in _words(text, [word]):
            if any(a < h.end and h.start < b for a, b in taken):
                continue
            taken.append((h.start, h.end))
            res.vague.append((h, decision, question))
    res.vague.sort(key=lambda v: v[0].start)
    res.mentions = find_mentions(text, res.decisions)
    return res


_MONTH = r"(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\b"
_WHEN = (r"(?:the\s+)?(?:end\b|next\b|this\b|tomorrow|tonight|today|\d+(?:st|nd|rd|th)?(?:\s+" + _MONTH + r")?|mid|early|"
         r"late|monday|tuesday|wednesday|thursday|friday|saturday|sunday|" + _MONTH + r"(?:\s+\d{1,2}\b)?|diwali|eid|"
         r"christmas|new year|holi|navratri|pongal|weekend|q[1-4]\b)")


def find_mentions(text: str, decisions: list[str]) -> dict[str, list[Hit]]:
    """Where each decision is talked about (code's own evidence; the AI adds quotes on top)."""
    out: dict[str, list[Hit]] = {}
    for d in decisions:
        words = DECISIONS[d][3] if d in DECISIONS else []
        if words:
            out[d] = _words(text, words)
    # concrete dates and money are strong evidence on their own; "by", "before", "within" and "due" only count as a
    # deadline with a time after them ("by Friday", "within 2 weeks"), not in "made by me", "done before", "due to"
    for m in re.finditer(r"\b\d{1,2}(?:st|nd|rd|th)?\s+(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\b"
                         r"|\b(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\s+\d{1,2}\b"
                         r"|\b\d{1,2}/\d{1,2}(?:/\d{2,4})?\b|\b\d{1,2}-\d{1,2}-\d{2,4}\b"   # 12/10, 12-10-2026; not "3-5"
                         r"|\b(?:by|before|until|till|no later than)\s+" + _WHEN +
                         r"|\bwithin\s+(?:a|an|one|two|three|four|six|\d+|a few|a couple of)\s+(?:day|week|month)s?\b"
                         r"|\b(?:end of|by|before|for|in)\s+(?:the\s+)?(?:summer|winter|spring|autumn|fall)\b"
                         r"|\b(?:in|by|from|starting|until)\s+(?:early\s+|mid\s+|late\s+)?20\d\d\b"
                         r"|\bdue\b(?!\s+to\b)|\b(?:in|end of|early|mid|late)\s+may\b", text, re.I):
        out.setdefault("deadline", []).append(Hit(m.start(), m.end(), m.group(0)))
    for m in re.finditer(r"(?:₹|rs\.?|inr|\$)\s?\d[\d,]*(?:\.\d+)?\s?(?:k|lakh|l)?\b|\b\d[\d,]*\s?(?:k|lakh|rupees|rs)\b", text, re.I):
        out.setdefault("budget", []).append(Hit(m.start(), m.end(), m.group(0)))
    for d in out:
        out[d].sort(key=lambda h: h.start)
    return out
