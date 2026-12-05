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
