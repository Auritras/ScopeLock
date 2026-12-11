"""The reliability gate: runs the sample requests on every push. A change that makes ScopeLock invent
a quote, or miss more decisions or vague words, fails the build."""
from evals.run import score


def test_sample_requests_hold_the_line():
    t = score("code")
    assert t["bad_quotes"] == 0, t["problems"]                                 # never quote what is not there
    assert t["missing_caught"] / t["missing"] >= 0.90, t["problems"]
    assert t["false_missing"] <= 3, t["problems"]                              # rarely call something missing that was said
    assert t["vague_caught"] / t["vague"] >= 0.90, t["problems"]
    assert t["type_ok"] / t["cases"] >= 0.90, t["problems"]


# --- the reliability page

import json  # noqa: E402

import pytest  # noqa: E402

from evals import add as adder  # noqa: E402
from evals.report import OUT  # noqa: E402
from evals.run import SETS, score_set  # noqa: E402


@pytest.mark.parametrize("name", list(SETS))
def test_the_reliability_page_shows_what_the_code_scores_today(name):
    """The page's code-checks numbers are the scorer's, for the code as it is: a rule change that moves them must be
    followed by `python -m evals.report`, or this fails. Nobody edits the page's numbers by hand."""
    page = json.loads(OUT.read_text(encoding="utf-8"))
    assert page["latest"]["code"][name]["totals"] == score_set(name, "code")["totals"]


def test_every_case_is_tagged_with_its_language_and_type():
    page = json.loads(OUT.read_text(encoding="utf-8"))
    for s in page["latest"]["code"].values():
        for c in s["cases"]:
            assert c["language"] in page["languages"] and c["type"] in page["types"], c["id"]


GOOD = {"text": "Logo for my cafe Brew, modern please, by 5 March.", "type": "logo", "language": "english", "written_by": "AB",
        "present": ["deliverable", "brand", "style", "deadline"], "missing": ["concepts", "formats", "budget", "done", "revisions"],
        "vague": ["modern"]}


def test_a_well_marked_case_is_added_with_the_next_id():
    cur = {"requests": [], "replies": []}
    added, refused = adder.add({"requests": [GOOD], "replies": [
        {"reply": "Budget 10k. Not sure about the date.", "language": "english", "written_by": "AB",
         "expect": {"budget": "answered", "deadline": "unclear", "done": "open"}}]}, cur)
    assert added == ["I001", "R001"] and not refused
    assert adder.add({"requests": [GOOD]}, cur) == ([], [])   # the same case twice is skipped


@pytest.mark.parametrize("change, reason", [
    ({"missing": ["concepts", "formats", "budget", "done"]}, "not marked: revisions"),
    ({"present": GOOD["present"] + ["budget"]}, "both present and missing"),
    ({"vague": ["sleek"]}, "not in the text"),
    ({"written_by": ""}, "no writer"),
    ({"type": "podcast"}, "unknown project type"),
])
def test_a_case_marked_wrongly_is_refused_with_the_reason(change, reason):
    added, refused = adder.add({"requests": [{**GOOD, **change}]}, {"requests": [], "replies": []})
    assert not added and reason in refused[0]
