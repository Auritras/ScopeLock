"""A feature the client named ("online orders") and the parts of how it works that are still unsaid.

Used by the review (what the request already says) and by the reply reading (what a reply adds), so a client is
only ever asked for the parts nobody has answered yet.
"""
import re

from .knowledge import FEATURE_DETAILS


# Short words that must stand alone: "cod" is cash on delivery, never the start of "code".
_WHOLE = {"cod", "c.o.d"}


def _word(w: str) -> str:
    return r"\b" + re.escape(w) + (r"(?![\w.])" if w in _WHOLE else "")


def says(words: list[str], text: str, skip: list[tuple[int, int]] = ()) -> bool:
    """Any of the words, from a word start ("orders" in "online orders", never "order" in "in order to"), outside
    the skipped spans (the sentences that answer other questions: "I can pay 20k" is about the budget)."""
    for w in words:
        for m in re.finditer(_word(w), text, re.I):
            if not any(a <= m.start() < b for a, b in skip):
                return True
    return False


# "no payments", "without login", "payment nahi chahiye": a feature named only to rule it out
_NOT_BEFORE = re.compile(r"(?i)\b(no|not|without|don'?t need|do not need|bina)\b[\w\s,-]{0,15}$")
_NOT_AFTER = re.compile(r"(?i)^[\w\s-]{0,12}\b(nahi|not needed|isn'?t needed)\b")


def named(text: str, skip_logins: bool = False) -> str:
    """The feature a phrase names (and does not rule out), or ""."""
    for name, (names, _) in FEATURE_DETAILS.items():
        if name == "logins" and skip_logins:
            continue
        for w in names:
            for m in re.finditer(r"\b" + re.escape(w), text, re.I):
                if not _NOT_BEFORE.search(text[max(0, m.start() - 25):m.start()]) and not _NOT_AFTER.search(text[m.end():m.end() + 25]):
                    return name
    return ""


def about(question: str) -> str:
    """The feature a question asked about: "For “with online orders”: …" -> "orders"."""
    m = re.match(r"(?:You wrote “.*?”\.? )?For “(.+?)”:", question or "")
    return named(m.group(1)) if m else ""


def subject(question: str) -> str:
    m = re.match(r"(?:You wrote “.*?”\.? )?For “(.+?)”:", question or "")
    return m.group(1) if m else ""


def missing(name: str, text: str, skip: list[tuple[int, int]] = ()) -> list[str]:
    """The parts of how the feature works that the text does not say."""
    return [ask for words, ask in FEATURE_DETAILS[name][1] if not says(words, text, skip)]


def answered(name: str, text: str, skip: list[tuple[int, int]] = ()) -> list[str]:
    return [ask for words, ask in FEATURE_DETAILS[name][1] if says(words, text, skip)]


def question(quote: str, asks: list[str]) -> str:
    """"For “online orders”: should customers pay online or on delivery, and do you already sell on a platform?"."""
    joined = asks[0] if len(asks) == 1 else ", ".join(asks[:-1]) + ", and " + asks[-1]
    return f"For “{quote}”: {joined}?"


def first(name: str, text: str, skip: list[tuple[int, int]] = ()) -> int:
    """Where the text first answers a part of how the feature works, or -1."""
    hits = [m.start() for words, _ in FEATURE_DETAILS[name][1] for w in words
            for m in re.finditer(_word(w), text, re.I) if not any(a <= m.start() < b for a, b in skip)]
    return min(hits, default=-1)
