"""Text helpers shared by the checks: masking contact details, and finding a quote in the request.

Everything the review says about the request points back to a span of the original text, so
these helpers work in positions (start, end) on the request exactly as the user pasted it.
"""
import re
from dataclasses import dataclass

EMAIL = re.compile(r"[\w.+-]+@[\w-]+(?:\.[\w-]+)+")
# Indian and international phone numbers: +91 98765 43210, 098765-43210, (020) 2345 6789 ...
PHONE = re.compile(r"(?<!\w)(?:\+?\d{1,3}[\s-]?)?(?:\(?\d{2,5}\)?[\s-]?)?\d{3,5}[\s-]?\d{4,6}(?!\w)")


@dataclass
class Masked:
    text: str          # what the AI is allowed to see
    count: int         # how many contact details were hidden


def mask_contacts(text: str) -> Masked:
    """Replace emails and phone numbers with same-length placeholders, so positions in the masked text
    are positions in the original. Only digit runs long enough to be a phone number are masked."""
    count = 0

    def hide(m: re.Match) -> str:
        nonlocal count
        digits = sum(ch.isdigit() for ch in m.group(0))
        if m.re is PHONE and digits < 8:
            return m.group(0)  # a price or a year, not a phone number
        count += 1
        return "#" * len(m.group(0))

    out = EMAIL.sub(hide, text)
    out = PHONE.sub(hide, out)
    return Masked(out, count)


def _norm(s: str) -> tuple[str, list[int]]:
    """Lower-case, curly quotes made straight, runs of whitespace made one space. Returns the
    normalised text and, for each of its characters, the index in the original."""
    out, idx = [], []
    prev_space = False
    for i, ch in enumerate(s):
        ch = {"‘": "'", "’": "'", "“": '"', "”": '"', "–": "-", "—": "-"}.get(ch, ch).lower()
        if ch.isspace():
            if prev_space:
                continue
            ch, prev_space = " ", True
        else:
            prev_space = False
        out.append(ch)
        idx.append(i)
    return "".join(out), idx


def find_quote(text: str, quote: str) -> tuple[int, int] | None:
    """Where a quote is in the text: exact first, then ignoring case, curly quotes and extra spaces.
    Returns (start, end) in the original text, or None if the quote is not really there."""
    quote = quote.strip().strip('"“”\'').strip()
    if len(quote) < 2:
        return None
    at = text.find(quote)
    if at != -1:
        return at, at + len(quote)
    nt, idx = _norm(text)
    nq, _ = _norm(quote)
    nq = nq.strip()
    at = nt.find(nq)
    if at == -1:
        return None
    return idx[at], idx[at + len(nq) - 1] + 1


def sentence_around(text: str, start: int, end: int, limit: int = 160) -> str:
    """The sentence a span sits in, for showing a quote in context."""
    left = max(text.rfind(c, 0, start) for c in ".!?\n") + 1
    rights = [i for i in (text.find(c, end) for c in ".!?\n") if i != -1]
    right = min(rights) + 1 if rights else len(text)
    s = text[left:right].strip()
    return s if len(s) <= limit else text[start:end]
