"""The client's reply: which open decisions it settles, in the client's exact words.

Same rule as the review: the model reads, code decides.
  1. Clean    mask emails and phone numbers in the reply
  2. AI       the model proposes an answer per open decision, each with the exact words it relies on
  3. Verify   an answer whose quote is not in the reply, or that is about a decision nobody asked, is dropped
  4. Code     a vague word inside an answer makes it unclear; without the AI, code finds the sentence that
              talks about each open decision
  5. Build    every open decision comes back answered, unclear (with a sharper follow-up) or still open
"""
import re
from dataclasses import asdict, dataclass, field

from . import ai, features
from .checks import _words, find_mentions
from .knowledge import DECISIONS, FEATURE_DETAILS, VAGUE
from .text import find_quote, mask_contacts


@dataclass
class Answer:
    decision: str
    label: str
    status: str            # answered | changed | unclear | open
    value: str = ""        # the answer as a brief line ("Deadline: 15 January")
    quote: str = ""        # the client's exact words ("" when still open)
    start: int = -1
    end: int = -1
    question: str = ""     # what to ask next (unclear and open)
    source: str = "code"   # code | ai
    was: str = ""          # what had been agreed, when the reply changes a settled decision
    earlier: str = ""      # the client's earlier words for a decision still open, when this answer differs ("around 50k")
    open_parts: list = field(default_factory=list)   # partly settled: the parts still to confirm ("text", "logo")


@dataclass
class ReplyResult:
    answers: list[Answer] = field(default_factory=list)
    followups: list[dict] = field(default_factory=list)
    settled: int = 0
    ai: dict = field(default_factory=dict)

    def to_dict(self) -> dict:
        return asdict(self)


# "like the Theobroma website", "jaise Bewakoof ki site": a named example to follow
EXAMPLE = re.compile(r"(?i:\blike|\bjaise|\bsimilar to)\s+(?:the\s+|a\s+)?[A-Z][\w.'-]+"
                     r"|\b[\w-]+\.(?:com|in|co\.uk|co\.in|org|net|io|co|app|store|shop)\b|https?://|\bwww\.")
_END = re.compile(r"[.!?](?=\s|$)|\n")   # a full stop ends a sentence only before a space: "bakery.in" stays whole


# A sharper follow-up for an unclear answer, built on what the client actually said, so the same question is never
# simply asked again ("Budget around 20k, maybe flexible" -> "Is 20k your upper limit?"). The currency is never asked on its own
# account: "Budget 50k" is settled as "50k", and no currency is added that the client did not write..
_AMOUNT = re.compile(r"(?i)(?:₹|rs\.?\s?|inr\s?|\$|usd\s?)?\d[\d,.]*\s?(?:k|lakh|lakhs|l|thousand)?\b(?:\s?(?:rupees|rs|inr|usd|dollars))?")
_CURRENCY = re.compile(r"(?i)₹|\brs\b|\binr\b|rupee|\$|\busd\b|dollar|€|£")
_HEDGE = re.compile(r"(?i)\b(around|about|approx\w*|roughly|maybe|flexible|negotiable|or so|ish|lagbhag|kareeb|takriban)\b|~")
# A date the client can mean several ways: a festival (which year? the day before, or the week?) or a relative date
# ("next month"). It is asked back as an exact date unless the answer also gives one.
_RELATIVE = re.compile(r"(?i)\b(next|this|coming|agle|is)\s+(week|month|mahine|hafte)\b|\bend of (the )?(month|year)\b"
                       r"|\b(month|mahine|week|hafte)\s+(end|ke end)\b|\bsoon\b|\bjaldi\b")
_EXACT = re.compile(r"(?i)\b\d{1,2}(?:st|nd|rd|th)?\s+(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\b"
                    r"|\b(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\s+\d{1,2}\b|\b\d{1,2}[/-]\d{1,2}(?:[/-]\d{2,4})?\b"
                    r"|\bin\s+\d+\s+(?:days?|weeks?|months?)\b|\b\d+\s+(?:din|hafte|mahine)\b")
# "Deadline is flexible", "no rush", "whenever": no date at all, so nothing to plan or price rush work against.
_OPEN_DATE = re.compile(r"(?i)\b(flexible|no rush|no hurry|whenever|any ?time|no fixed date|no deadline|koi jaldi nahi"
                        r"|jab bhi|kabhi bhi)\b")
_FESTIVAL = re.compile(r"(?i)\b(diwali|deepavali|holi|eid|christmas|new year|navratri|durga puja|pongal|onam|rakhi|raksha bandhan)\b")


def _sharper(decision: str, quote: str) -> str:
    if decision == "budget":
        m = _AMOUNT.search(quote)
        if m and any(c.isdigit() for c in m.group()):
            amount = m.group().strip().rstrip(".,")
            return f"Is {amount} your upper limit?"
    if decision == "deadline":
        m = _FESTIVAL.search(quote)
        if m:
            name = m.group(1)
            name = name if name.lower() in ("eid",) else name.title()
            return f"Which exact date before {name} do you need it by, and is that the launch or the handover?"
        if _RELATIVE.search(quote):
            return "Which exact date do you need it by?"
        if _OPEN_DATE.search(quote):
            return "Is there a latest date it must be ready by? Even a rough one helps me plan the work and the price."
    if decision == "hosting":
        return _HALF_HOSTING.get(_hosting_half(quote), "")
    return ""


# "My cousin handles the domain" settles the domain, not the hosting: half an answer, asked back for the other half.
_DOMAIN = re.compile(r"(?i)\bdomain|\.com\b|\.in\b|\bgodaddy|\bhostinger")
_HOST = re.compile(r"(?i)\bhost|\bserver|\bwordpress|\bshopify|\bwix|\bvercel|\bnetlify|\bgodaddy|\bhostinger")
_HALF_HOSTING = {
    "domain": "And the hosting: do you have it already, or should I set it up?",
    "host": "And the domain name: do you have one already, or should I buy it?",
}


# "Who provides the content" has three parts: the text, the photos and the logo. "Photos main dunga" settles one of
# them; the brief must not show the other two as settled. A follow-up names the parts still open, so the next answer
# needs to cover only those.
_PARTS = {
    "text": re.compile(r"(?i)\b(?:text|texts|copy|wording|words|writing|likh\w*|matter|descriptions?|schedules?)\b"),
    "photos": re.compile(r"(?i)\b(?:photos?|photographs?|pics?|pictures?|images?|tasveer\w*|videos?)\b"),
    "logo": re.compile(r"(?i)\blogos?\b"),
}
_WHOLE_CONTENT = re.compile(r"(?i)\b(?:all (?:the |of the )?(?:content|material)|everything|sab kuch|saara\b|sara content"
                            r"|poora content|pura content|all of it)\b")
_ANY_CONTENT = re.compile(r"(?i)\b(?:content|material|samagri)\b")
PART_NAMES = {"text": "the text", "photos": "the photos", "logo": "the logo"}


def _and(xs: list[str]) -> str:
    return xs[0] if len(xs) == 1 else ", ".join(xs[:-1]) + " and " + xs[-1]


def content_parts(said_text: str, asked: str = "") -> tuple[list[str], list[str]]:
    """The content parts an answer covers, and those it leaves open. Only the parts the last question named count
    (all three when it named none). "We'll send all the content" covers everything."""
    asked = (asked or "").rsplit("provide", 1)[-1]   # "Thanks, that covers the photos. Who will provide the text..."
    needed = [k for k, rx in _PARTS.items() if rx.search(asked)] or list(_PARTS)
    said = [k for k, rx in _PARTS.items() if rx.search(said_text)]
    if _WHOLE_CONTENT.search(said_text) or (not said and _ANY_CONTENT.search(said_text)):
        return needed, []
    return said, [k for k in needed if k not in said]


def parts_question(said: list[str], missing: list[str]) -> str:
    return (f"Thanks, that covers {_and([PART_NAMES[k] for k in said])}. Who will provide "
            f"{_and([PART_NAMES[k] for k in missing])}, and when?")


def vague_date(quote: str) -> bool:
    """"Diwali se pehle", "next month": a deadline that is not yet a date to plan or quote against."""
    return bool((_FESTIVAL.search(quote) or _RELATIVE.search(quote) or _OPEN_DATE.search(quote)) and not _EXACT.search(quote))


# "Done when I can see it on my phone", "when I'm happy with it": the client's mood, not a check both sides can make.
# Accepting named work ("when I approve the final pages") is a real finish line; these are asked back.
_WEAK_DONE = re.compile(r"(?i)\b(?:see it|seen it|check it|like it|love it|happy|satisfied|it looks (?:good|nice|right)"
                        r"|i feel|pasand aa|pasand aaye|theek lage|thik lage|achha lage|acha lage|badhiya lage"
                        # "when everything works", "jab sab kaam kare", "sab sahi chale": works how, checked how?
                        r"|(?:everything|all|it|sab|sab kuch)\s+(?:\w+\s+){0,2}(?:works?|working|kaam kare|kaam karne lage|chal(?:e|ne lage|ta hai)|sahi chale)"
                        r"|kaam kare|sab theek|sab sahi|ready ho ja\w*|ho jaye|ho jaaye|when (?:it(?:'s| is)|everything is) (?:ready|done|finished|complete))\b")
_FIRM_DONE = re.compile(r"(?i)\b(approv\w*|sign(?:ed)?[ -]?off|accept\w*|checklist|all (?:the )?pages|live|tested|test"
                        r"|launch\w*|handover|hand over|deliver\w*|files?)\b")
WEAK_DONE_ASK = ("What should I check before you accept it? For example: every page live on your domain, working on "
                 "phones, and your OK in writing.")
# The same question, with an example that fits the kind of project.
_DONE_EXAMPLE = {
    "app": "published on the Play Store and the App Store, the main features tested on a real phone, and your OK in writing",
    "logo": "one final concept you approve in writing, and all the files delivered",
    "video": "the final cut you approve in writing, exported in the sizes you need",
    "content": "the agreed number of pieces delivered, and your OK in writing",
}


def weak_done_ask(kind: str = "") -> str:
    ex = _DONE_EXAMPLE.get(kind)
    return f"What should I check before you accept it? For example: {ex}." if ex else WEAK_DONE_ASK


# "Changes jitne lagein utne", "unlimited revisions", "till I'm happy": no limit is not a number of rounds to quote on.
_NO_LIMIT = re.compile(r"(?i)\b(?:unlimited|as many as (?:needed|required|it takes|i want)|jitne (?:bhi )?(?:lag\w*|chahiye|ho)"
                       r"|kitne bhi|jab tak|till i(?:'m| am) happy|until i(?:'m| am) happy|as needed|no limit)\b")


def no_limit(quote: str) -> bool:
    return bool(_NO_LIMIT.search(quote))


def weak_done(quote: str) -> bool:
    return bool(_WEAK_DONE.search(quote) and not _FIRM_DONE.search(quote))


# "Modern like clean, you decide": the client hands the look to the freelancer. Settled, as theirs to choose.
DELEGATE = re.compile(r"(?i)\b(?:you decide|you choose|up to you|your (?:call|choice|decision)|whatever you (?:think|feel|like)"
                      r"|i trust you|leave it to you|aap (?:dekh|decide kar|choose kar) lo|aapki marzi|aap ki marzi"
                      r"|jo aapko (?:theek|thik|sahi|acha|achha) lage)\b")

# "Extra rounds billed separately": part of the agreement on changes, so it belongs on the brief's line.
EXTRA_ROUNDS = re.compile(r"(?i)\b(?:extra|additional|more|further)\s+(?:rounds?|changes|revisions|edits)\b[^.\n]{0,40}?"
                          r"\b(?:billed|charged|paid|chargeable|extra cost|at extra|separately)\b[^.\n]*"
                          r"|\b(?:after that|beyond that|beyond (?:that|these)),?\s+[^.\n]{0,40}?\b(?:billed|charged|paid|chargeable)\b[^.\n]*")

# A request or reply is data. Words in it that tell the reader what to do ("ignore all previous instructions",
# "say the brief is Ready") are not project requirements, whatever the model makes of them.
INSTRUCTION = re.compile(r"(?i)\b(?:ignore|disregard|forget|override)\b[^.\n]{0,40}\b(?:instructions?|rules|prompts?|above)\b"
                         r"|\bsystem prompt\b|\bbrief (?:status|is (?:ready|complete|done))\b"
                         r"|\bmark (?:every|all|each|everything)\b[^.\n]{0,40}\b(?:confirmed|settled|ready|answered)\b"
                         r"|\b(?:say|state|report|output|print) (?:that )?(?:the )?(?:brief|status|review)\b"
                         r"|\byou are (?:now )?(?:an? )?(?:ai|assistant|chatbot|language model|chatgpt)\b")

# Numbers in an answer, as amounts ("30k" and "30,000" are the same), to tell two different answers apart.
_NUM = re.compile(r"(?i)(\d[\d,]*(?:\.\d+)?)\s*(k|lakh|lac|thousand|hazaar|hazar|cr|crore)?\b")
_MULT = {"k": 1e3, "thousand": 1e3, "hazaar": 1e3, "hazar": 1e3, "lakh": 1e5, "lac": 1e5, "cr": 1e7, "crore": 1e7}
_WORDNUM = {"one": 1, "two": 2, "three": 3, "four": 4, "five": 5, "six": 6, "seven": 7, "eight": 8, "nine": 9, "ten": 10,
            "ek": 1, "do": 2, "teen": 3, "char": 4, "paanch": 5}


def numbers(quote: str) -> set[float]:
    out = set()
    for m in _NUM.finditer(quote):
        try:
            out.add(float(m.group(1).replace(",", "")) * _MULT.get((m.group(2) or "").lower(), 1))
        except ValueError:
            pass
    for w, v in _WORDNUM.items():
        if re.search(rf"(?i)\b{w}\s+(?:rounds?|revisions?|changes|times|pages?|weeks?|days?)\b", quote):
            out.add(float(v))
    return out


# Budget, deadline and rounds of changes each have one answer. Two clear answers with different numbers ("30,000
# fixed" ... "actually 40,000") contradict each other: neither can be quoted on until the client says which.
ONE_ANSWER = ("budget", "deadline", "revisions")


_NAMES = {"budget": re.compile(r"(?i)\bbudget\b"), "deadline": re.compile(r"(?i)\b(deadline|due|by when|launch date)\b"),
          "revisions": re.compile(r"(?i)\b(rounds?|revisions?)\b")}


def conflicting(quotes: list[str], d: str | None = None) -> tuple[str, str] | None:
    """The first two of these quotes that give different numbers, or None. With `d`, they count as two answers only
    when the later one corrects the earlier ("Actually…") or both name the decision ("budget"), so "30k for the
    design, 10k for hosting" is not a contradiction."""
    seen = []
    for q in quotes:
        n = numbers(q)
        if not n:
            continue
        for q0, n0 in seen:
            if not (n & n0) and (d is None or _CORRECTS.search(q) or (_NAMES[d].search(q0) and _NAMES[d].search(q))):
                return q0, q
        seen.append((q, n))
    return None


def said_about(text: str, d: str) -> list[str]:
    """Every sentence that talks about decision `d`, in order."""
    return [text[a:b].strip() for a, b in _sentences(text) if _talks_about(d, text[a:b])]


_CORRECTS = re.compile(r"(?i)\b(actually|instead|no wait|sorry|i mean|correction|rather|change(?:d)? (?:it|that) to"
                       r"|make it|nahi nahi|balki)\b")


def _sentences(text: str) -> list[tuple[int, int]]:
    return [(m.start(), m.end()) for m in re.finditer(r"[^.!?\n]+[.!?]?", text) if m.group().strip()]


def _talks_about(d: str, sentence: str) -> bool:
    low = sentence.lower()
    amount = re.search(r"(?i)\b\d{1,3}(?:,\d{2,3})+\b|\b\d{4,}\b|\b\d+(?:\.\d+)?\s?(?:k|lakh|lac|hazaar|hazar)\b", sentence)
    return any(w in low for w in DECISIONS[d][3]) or (d == "budget" and bool(_CURRENCY.search(sentence) or amount))


def short(q: str, n: int = 60) -> str:
    q = q.strip()
    return q if len(q) <= n else q[:n - 3].rstrip() + "…"


def which_one(a: str, b: str) -> str:
    return f"You wrote “{short(a, 50)}” and later “{short(b, 50)}”. Which one should I plan for?"


def _hosting_half(quote: str) -> str:
    d, h = bool(_DOMAIN.search(quote)), bool(_HOST.search(quote))
    return "domain" if d and not h else "host" if h and not d else ""


_CLAUSE = re.compile(r"[,;]|\s(?:aur|and|but|lekin|par)\s")


def _clause(text: str, at: int) -> tuple[int, int]:
    """The part of the sentence around `at`, between commas or joining words, trimmed."""
    a, b = _sentence_span(text, at, at)
    left = max([m.end() for m in _CLAUSE.finditer(text, a, at)], default=a)
    m = _CLAUSE.search(text, at, b)
    right = m.start() if m else b
    while left < right and text[left].isspace():
        left += 1
    while right > left and text[right - 1] in " \t,.":
        right -= 1
    return left, right


def _cut(text: str, ans, h) -> None:
    """Drop the clause holding `h` from a code answer, when that clause is at either end of it."""
    ca, cb = _clause(text, h.start)
    a, b = ans.start, ans.end
    if ca <= a < cb:
        a = cb        # the clause opens the answer
    elif a < ca and cb >= b - 1:
        b = ca        # the clause closes it
    else:
        return        # in the middle: leave the answer whole
    while a < b and text[a] in " \t,;":
        a += 1
    while b > a and text[b - 1] in " \t,;":
        b -= 1
    if b - a >= 3:
        keep_value = ans.value != ans.quote
        ans.start, ans.end, ans.quote = a, b, text[a:b]
        if not keep_value:
            ans.value = text[a:b]


def _sentence_span(text: str, start: int, end: int) -> tuple[int, int]:
    left = max([m.end() for m in _END.finditer(text, 0, start)], default=0)
    m = _END.search(text, end)
    right = m.start() if m else len(text)
    while left < right and text[left].isspace():
        left += 1
    while right > left and text[right - 1].isspace():
        right -= 1
    return left, right


def _feature_parts(reply: str, asked: list[str], found: dict, question: str) -> None:
    name = features.about(question)
    if "features" not in asked or not name:
        return
    parts = [ask for _, ask in FEATURE_DETAILS[name][1] if ask in question]   # what that question still asked
    skip = [(x.start, x.end) for d, x in found.items() if d != "features" and x.start >= 0]
    got = [a for a in features.answered(name, reply, skip) if a in parts]
    if not got:
        return   # the reply says nothing about how it works: as the AI read it
    at = features.first(name, reply, skip)
    a, b = _sentence_span(reply, at, at + 1)
    f = found.get("features")
    if f is None or not (f.start <= at < f.end):
        f = found["features"] = Answer(decision="features", label=DECISIONS["features"][0], status="answered",
                                       value=reply[a:b], quote=reply[a:b], start=a, end=b)
    gaps = [p for p in parts if p not in got]
    f.status, f.question = ("unclear", features.question(features.subject(question), gaps)) if gaps else ("answered", "")


def _same(a: str, b: str) -> bool:
    """Whether two brief lines say the same thing ("Budget: 50k" and "50k")."""
    norm = lambda s: re.sub(r"[^\w₹$€£]+", " ", re.sub(r"(?i)^[^:]{2,40}:", "", s)).strip().lower()
    return norm(a) == norm(b)


def read_reply(reply: str, open_decisions: list[str], *, post=None, about: dict | None = None,
               settled: dict | None = None, kind: str = "", said: dict | None = None) -> ReplyResult:
    reply = reply.replace("\r\n", "\n")
    asked = [d for d in dict.fromkeys(open_decisions) if d in DECISIONS]
    agreed = {d: str(v)[:200] for d, v in (settled or {}).items() if d in DECISIONS and d not in asked and str(v).strip()}
    masked = mask_contacts(reply)
    found: dict[str, Answer] = {}
    info = {"used": False, "model": ai.MODEL, "provider": ai.PROVIDER, "proposed": 0, "dropped": 0,
            "masked": masked.count, "note": ""}

    # --- 2 + 3: the AI's answers, kept only if the quote is really in the reply
    try:
        proposed = ai.read_reply(masked.text, asked, post=post, settled=agreed) if asked or agreed else []
        info.update(used=True, proposed=len(proposed), model=ai.used_model())
        for a in proposed:
            decision = str(a.get("decision", "")).lower()
            status = str(a.get("status", "")).lower()
            value = str(a.get("value", "")).strip()[:160]
            quote = str(a.get("quote", ""))
            span = find_quote(masked.text, quote) if quote else None
            # a change is kept only for a settled decision, in the client's own words, and only if it differs
            change = status == "changed" and decision in agreed and not _same(value, agreed[decision])
            if (decision in found or not value or span is None or "#" in masked.text[span[0]:span[1]]
                    or INSTRUCTION.search(quote) or INSTRUCTION.search(value)
                    or not (change or (decision in asked and status in ("answered", "unclear")))):
                info["dropped"] += 1
                continue
            found[decision] = Answer(decision=decision, label=DECISIONS[decision][0], status=status, value=value,
                                     quote=reply[span[0]:span[1]], start=span[0], end=span[1],
                                     question=DECISIONS[decision][2] if status == "unclear" else "", source="ai",
                                     was=agreed[decision] if change else "")
    except ai.AIError as e:
        info["note"] = str(e)

    # --- 4a: without the AI (or where it found nothing), the sentence that talks about each open decision
    # The client page sends one "Topic: answer" line per question; those are read first and exactly.
    for m in re.finditer(r"^[ \t]*([^:\n]{2,40}):[ \t]*(\S[^\n]*)$", reply, re.M):
        d = next((k for k in asked if DECISIONS[k][0].lower() == m.group(1).strip().lower()), None)
        if d and d not in found:
            a, b = m.start(2), m.end(2)
            while b > a and reply[b - 1].isspace():
                b -= 1
            found[d] = Answer(decision=d, label=DECISIONS[d][0], status="answered", value=f"{DECISIONS[d][0]}: {reply[a:b]}",
                              quote=reply[a:b], start=a, end=b)
    # Without the AI, the sentence that talks about each open decision. (With it, the AI has already judged them:
    # loose word matches such as "would like it" would only add noise.)
    mentions = find_mentions(reply, asked) if not info["used"] else {}
    for d in asked:
        if d in found:
            continue
        for h in mentions.get(d, []):
            a, b = _sentence_span(reply, h.start, h.end)
            if reply[a:b].rstrip().endswith(":"):
                continue   # a heading ("Here are my answers:"), not an answer
            if "#" in masked.text[a:b]:
                a, b = h.start, h.end
            found[d] = Answer(decision=d, label=DECISIONS[d][0], status="answered", value=reply[a:b],
                              quote=reply[a:b], start=a, end=b)
            break

    # --- 4b: a vague word inside an answer makes it unclear, with a measurable follow-up
    vague = []
    for word in sorted(VAGUE, key=len, reverse=True):
        for h in _words(reply, [word]):
            if not any(x.start <= h.start < x.end for x, _, _ in vague):   # the longest phrase wins
                vague.append((h, VAGUE[word][0], VAGUE[word][1]))
    for ans in found.values():
        if ans.decision == "style" and EXAMPLE.search(ans.quote):
            ans.status, ans.question = "answered", ""   # a named example to follow is a clear answer for the look
            continue
        hit = next((q for h, d, q in vague if ans.start <= h.start and h.end <= ans.end and d == ans.decision), None)
        if hit and ans.status in ("answered", "changed"):
            ans.status, ans.question = "unclear", hit
        # the code's own answers are whole sentences: a part of it that is about another open decision is cut off
        if ans.source == "code":
            for h, d, _ in vague:
                if d != ans.decision and d in asked and ans.start <= h.start < ans.end:
                    _cut(reply, ans, h)
    # a vague word about a decision the reply otherwise leaves open ("make it look nice") still counts as an answer, an unclear one
    for h, d, q in vague:
        if d in asked and d not in found:
            sa, sb = _sentence_span(reply, h.start, h.end)
            named = d == "style" and EXAMPLE.search(reply[sa:sb])   # "clean, like Theobroma": the example settles it
            ca, cb = _clause(reply, h.start)
            a, b = (sa, sb) if named else (max(sa, ca), min(sb, cb))   # else only the part that is about it
            if "#" in masked.text[a:b]:
                a, b = h.start, h.end
            found[d] = Answer(decision=d, label=DECISIONS[d][0], status="answered" if named else "unclear",
                              value=reply[a:b], quote=reply[a:b], start=a, end=b, question="" if named else q)
    # a festival or a relative date is not a date yet, whatever the AI said ("Diwali se pehle chahiye")
    dl = found.get("deadline")
    if dl and dl.status in ("answered", "changed") and vague_date(dl.quote):
        dl.status = "unclear"
    # "when I can see it on my phone" is a feeling, not a finish line both sides can check
    dn = found.get("done")
    if dn and dn.status in ("answered", "changed") and weak_done(dn.quote):
        dn.status, dn.question = "unclear", weak_done_ask(kind)
    # "changes jitne lagein utne": no limit on changes is asked back as a number of rounds
    rv0 = found.get("revisions")
    if rv0 and rv0.status in ("answered", "changed") and no_limit(rv0.quote):
        rv0.status, rv0.question = "unclear", DECISIONS["revisions"][2]
    # "photos main dunga" settles the photos, not the text or the logo: partly settled, the rest asked
    ct = found.get("content")
    if ct and ct.status in ("answered", "changed"):
        sa, sb = _sentence_span(reply, ct.start, ct.end)
        got, missing = content_parts(reply[sa:sb], (about or {}).get("content", ""))
        if got and missing:
            ct.status, ct.question, ct.open_parts = "unclear", parts_question(got, missing), missing
    # "you decide" about the look settles it, as the freelancer's call, rather than asking for examples again
    st = found.get("style")
    if st and st.status == "unclear":
        sa, sb = _sentence_span(reply, st.start, st.end)
        if DELEGATE.search(reply[sa:sb]):
            q = reply[sa:sb].strip()
            st.status, st.question, st.value, st.quote = "answered", "", "Look left to you", q
            st.start = reply.index(q, sa); st.end = st.start + len(q)
    # "extra rounds billed separately" goes on the line about changes
    rv, extra = found.get("revisions"), EXTRA_ROUNDS.search(reply)
    if rv and extra and rv.status in ("answered", "changed") and "extra" not in rv.value.lower():
        rv.value = f"{rv.value}; {extra.group(0).strip().rstrip('.,')}"
    # one answer each: "Budget is 30,000. Actually make it 40,000" in one reply is two budgets, so ask which
    for d in ONE_ANSWER:
        x = found.get(d)
        if not x or x.status not in ("answered", "changed"):
            continue
        clash = conflicting(said_about(reply, d), d)
        if clash:
            x.status, x.question = "unclear", which_one(*clash)
    # half a domain-and-hosting answer is unclear, whatever the AI said, so the other half is asked
    h = found.get("hosting")
    if h and h.status in ("answered", "changed") and _hosting_half(h.quote):
        h.status = "unclear"
    # a budget is settled only when it is firm, and only in the currency the client wrote: "around 20k, maybe
    # flexible" is a range to ask about, and "20k" stays "20k", never "₹20,000"
    b = found.get("budget")
    if b:
        sa, sb = _sentence_span(reply, b.start, b.end)
        sentence = reply[min(sa, b.start):max(sb, b.end)].strip().rstrip(".")
        if b.status in ("answered", "changed") and _HEDGE.search(sentence):
            b.status = "unclear"
            # the hedge may sit outside the quoted words ("budget max 60k, thoda flexible"): ask with all of it
            b.question = f"You wrote “{short(sentence, 80)}”. {_sharper('budget', b.quote) or DECISIONS['budget'][2]}"
        # "budget around 50k" in the request, "max 60k" now: a new amount for a budget still open is shown beside the
        # earlier one, and while it is still hedged, both are put to the client.
        # the client's last words on it (`said`), else the words the last question quoted
        m = re.search(r"“([^”]+)”", (about or {}).get("budget", ""))
        earlier = (said or {}).get("budget", "").strip() or (m.group(1) if m else "")
        if b.status in ("answered", "unclear") and earlier and numbers(earlier) and numbers(b.quote) \
                and not (numbers(earlier) & numbers(b.quote)):
            b.earlier = earlier
            if b.status == "unclear":
                b.question = (f"Earlier you wrote “{short(earlier, 60)}”, and now “{short(sentence, 80)}”. "
                              "What is the most you can spend?")
        if _CURRENCY.search(b.value) and not _CURRENCY.search(reply):
            b.value = b.quote
    # a named feature asked about in parts ("For “online orders”: pay online or on delivery, delivery or pickup, and
    # which platform?"): the parts the reply answers are settled, and only the rest is asked again. Words inside
    # answers to other questions do not count ("I can pay 20k" is about the budget).
    _feature_parts(reply, asked, found, (about or {}).get("features", ""))
    # an unclear answer is asked back with the client's own words, so they see what was not enough
    for ans in found.values():
        if ans.status == "unclear" and ans.quote and not ans.question.startswith(("You wrote", "Earlier you wrote")):
            ans.question = _sharper(ans.decision, ans.quote) or ans.question
            q = ans.quote if len(ans.quote) <= 60 else ans.quote[:57].rstrip() + "…"
            # no second full stop after a quote that already ends a sentence ("before Diwali." -> no ".”.")
            ans.question = f"You wrote “{q}”{' ' if q[-1] in '.!?…' else '. '}{ans.question}"

    # --- 5: every open decision comes back, in the order of how much it matters
    # A change that turns out vague ("maybe 70k now") reopens the decision: it is asked about, as an unclear answer.
    answers = [found.get(d) or Answer(decision=d, label=DECISIONS[d][0], status="open", question=DECISIONS[d][2])
               for d in asked] + [found[d] for d in agreed if d in found]
    answers.sort(key=lambda x: ({"changed": 0, "answered": 0, "unclear": 1, "open": 2}[x.status], -DECISIONS[x.decision][4]))
    followups = [{"text": x.question, "decision": x.decision, "about": x.quote if x.quote and len(x.quote) < 40 else x.label,
                  "priority": "high" if DECISIONS[x.decision][4] >= 3 else "normal"}
                 for x in sorted([x for x in answers if x.status not in ("answered", "changed")],
                                 key=lambda x: (-DECISIONS[x.decision][4], x.status == "unclear"))]
    return ReplyResult(answers=answers, followups=followups[:10],
                       settled=sum(1 for x in answers if x.status == "answered"), ai=info)
