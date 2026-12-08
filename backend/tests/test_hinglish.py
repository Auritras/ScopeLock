"""Questions rewritten in Hinglish: all of them, in order, or none."""
import json

import pytest

from app.engine import ai


def fake(items):
    return lambda payload: {"choices": [{"message": {"content": json.dumps({"questions": items})}}]}


@pytest.fixture(autouse=True)
def key(monkeypatch):
    monkeypatch.setenv("GROQ_API_KEY", "test-key")


def test_every_question_comes_back_in_order():
    out = ai.hinglish(["By what date?", "What budget?"], post=fake([
        {"i": 1, "text": "Budget kitna hai?"}, {"i": 0, "text": "Kis date tak chahiye?"}]))
    assert out == ["Kis date tak chahiye?", "Budget kitna hai?"]


def test_a_missing_question_is_an_error_not_half_a_list():
    with pytest.raises(ai.AIError):
        ai.hinglish(["By what date?", "What budget?"], post=fake([{"i": 0, "text": "Kis date tak chahiye?"}]))
