"""The client's reply: answers land on the right open decision, quoted exactly; vague answers stay open."""
import json
import os

import pytest

os.environ["RATE_LIMITS"] = "off"

from fastapi.testclient import TestClient  # noqa: E402

from app.engine.reply import read_reply  # noqa: E402
from app.main import app  # noqa: E402

OPEN = ["pages", "budget", "deadline", "done", "revisions", "hosting", "style"]
REPLY = "Home, menu, about and contact pages. Budget is ₹25,000. We need it by 15 January. Two rounds of changes is fine."


def fake_ai(answers):
    def post(payload):
        assert payload["temperature"] == 0 and payload["response_format"] == {"type": "json_object"}
        return {"choices": [{"message": {"content": json.dumps({"answers": answers})}}]}
    return post


@pytest.fixture(autouse=True)
def key(monkeypatch):
    monkeypatch.setenv("GROQ_API_KEY", "test-key")


def by(result):
    return {a.decision: a for a in result.answers}


def test_answers_are_quoted_exactly_and_invented_ones_dropped():
    r = read_reply(REPLY, OPEN, post=fake_ai([
        {"decision": "budget", "status": "answered", "value": "Budget: ₹25,000", "quote": "₹25,000"},
        {"decision": "deadline", "status": "answered", "value": "Deadline: 15 January", "quote": "by 15 January"},
        {"decision": "hosting", "status": "answered", "value": "Hosting on GoDaddy", "quote": "GoDaddy hosting"},  # invented
        {"decision": "features", "status": "answered", "value": "Login", "quote": "menu"},                       # not asked
    ]))
    a = by(r)
    assert a["budget"].status == "answered" and REPLY[a["budget"].start:a["budget"].end] == "₹25,000"
    assert a["deadline"].value == "Deadline: 15 January"
    assert a["hosting"].status == "open" and a["hosting"].question
    assert "features" not in a
    assert r.ai["dropped"] == 2


def test_without_ai_code_finds_the_sentence_for_each_decision(monkeypatch):
    monkeypatch.setenv("GROQ_API_KEY", "")
    r = read_reply(REPLY, OPEN)
    a = by(r)
    assert r.ai["used"] is False
    assert a["budget"].status == "answered" and a["budget"].quote == "Budget is ₹25,000"
    assert a["deadline"].status == "answered" and "15 January" in a["deadline"].quote
    assert a["revisions"].status == "answered"
    assert a["done"].status == "open"


def test_a_vague_word_about_an_open_decision_is_asked_back_in_the_clients_words(monkeypatch):
    monkeypatch.setenv("GROQ_API_KEY", "")
    r = read_reply("Domain we already have (bakery.in). Just make it look nice.", ["hosting", "style"])
    a = by(r)
    assert a["hosting"].quote == "Domain we already have (bakery.in)"
    assert a["style"].status == "unclear" and a["style"].question.startswith("You wrote “Just make it look nice”")


def test_a_vague_answer_stays_unclear_with_a_sharper_question():
    reply = "Budget is flexible. Make it look modern."
    r = read_reply(reply, ["budget", "style"], post=fake_ai([
        {"decision": "style", "status": "answered", "value": "Modern look", "quote": "Make it look modern"},
    ]))
    a = by(r)
    assert a["style"].status == "unclear" and "modern" in a["style"].question
    assert r.settled == sum(1 for x in r.answers if x.status == "answered")
    assert all(f["decision"] != "budget" or a["budget"].status != "answered" for f in r.followups)


def test_answers_sent_from_the_client_page_are_read_line_by_line(monkeypatch):
    monkeypatch.setenv("GROQ_API_KEY", "")
    msg = ("Here are my answers about the website project:\n\nPages: Home, menu and contact\n"
           "Budget: 25,000 rupees\nWhat counts as done: when I approve the final pages")
    a = by(read_reply(msg, ["pages", "budget", "done", "deadline"]))
    assert a["pages"].value == "Pages: Home, menu and contact" and msg[a["pages"].start:a["pages"].end] == "Home, menu and contact"
    assert a["budget"].quote == "25,000 rupees"
    assert a["done"].status == "answered"
    assert a["deadline"].status == "open"


def test_a_named_example_settles_the_look_even_with_a_vague_word():
    reply = "Design simple rakhna, jaise Bewakoof ki site. Make it nice."
    r = read_reply(reply, ["style"], post=fake_ai([
        {"decision": "style", "status": "unclear", "value": "Simple, like Bewakoof", "quote": "Design simple rakhna, jaise Bewakoof ki site"},
    ]))
    assert by(r)["style"].status == "answered"


def test_with_the_ai_loose_word_matches_are_not_taken_as_answers():
    r = read_reply("We would like it before the new year.", ["style", "deadline"], post=fake_ai([
        {"decision": "deadline", "status": "unclear", "value": "Before the new year", "quote": "before the new year"},
    ]))
    assert by(r)["style"].status == "open"


def test_contact_details_never_reach_the_ai():
    seen = {}

    def post(payload):
        seen["text"] = payload["messages"][1]["content"]
        return {"choices": [{"message": {"content": json.dumps({"answers": []})}}]}
    read_reply("Budget ₹10,000. Call me on 98765 43210 or mail priya@example.com", ["budget"], post=post)
    assert "98765" not in seen["text"] and "priya@example.com" not in seen["text"]


def test_reply_api(monkeypatch):
    monkeypatch.setenv("GROQ_API_KEY", "")
    client = TestClient(app)
    r = client.post("/api/reply", json={"reply": REPLY, "open": OPEN})
    assert r.status_code == 200 and r.json()["settled"] >= 3
    assert client.post("/api/reply", json={"reply": "", "open": OPEN}).status_code == 422
    assert client.post("/api/reply", json={"reply": "xy", "open": []}).status_code == 422   # nothing open, nothing agreed
    assert client.post("/api/reply", json={"reply": "fine", "open": ["nonsense"]}).json()["answers"] == []


def test_follow_ups_build_on_the_clients_words_without_a_double_full_stop():
    reply = "Budget around 20k, maybe flexible. Launch before Diwali."
    r = read_reply(reply, ["budget", "deadline"], post=fake_ai([
        {"decision": "budget", "status": "unclear", "value": "About 20k", "quote": "Budget around 20k, maybe flexible"},
        {"decision": "deadline", "status": "unclear", "value": "Before Diwali", "quote": "Launch before Diwali."},
    ]))
    a = by(r)
    assert a["budget"].question == "You wrote “Budget around 20k, maybe flexible”. Is 20k your upper limit?"
    assert a["deadline"].question.startswith("You wrote “Launch before Diwali.” Which exact date before Diwali")
    assert all(".”." not in f["text"] for f in r.followups)


def test_half_a_domain_and_hosting_answer_asks_only_for_the_other_half():
    r = read_reply("My cousin handles the domain.", ["hosting"], post=fake_ai([
        {"decision": "hosting", "status": "answered", "value": "Cousin handles the domain", "quote": "My cousin handles the domain"},
    ]))
    a = by(r)["hosting"]
    assert a.status == "unclear" and r.settled == 0
    assert a.question == "You wrote “My cousin handles the domain”. And the hosting: do you have it already, or should I set it up?"
    r = read_reply("Domain and hosting are on GoDaddy already.", ["hosting"], post=fake_ai([
        {"decision": "hosting", "status": "answered", "value": "GoDaddy", "quote": "Domain and hosting are on GoDaddy already"},
    ]))
    assert by(r)["hosting"].status == "answered"


def test_a_hedged_budget_stays_unclear_and_no_currency_is_added():
    r = read_reply("Budget around 20k, maybe flexible. Launch in March.", ["budget"], post=fake_ai([
        {"decision": "budget", "status": "answered", "value": "≈ ₹20,000", "quote": "Budget around 20k"},
    ]))
    a = by(r)["budget"]
    assert a.status == "unclear" and r.settled == 0
    assert "Is 20k your upper limit?" in a.question
    r = read_reply("Budget is 20000 max.", ["budget"], post=fake_ai([
        {"decision": "budget", "status": "answered", "value": "₹20,000", "quote": "Budget is 20000 max"},
    ]))
    a = by(r)["budget"]
    assert a.status == "answered" and "₹" not in a.value and "20000" in a.value


ORDERS = ("For “with online orders”: should customers pay online or on delivery, is it delivery, pickup or both, "
          "and do you already sell on a platform?")


def test_a_reply_that_answers_part_of_a_feature_question_is_asked_only_the_rest():
    r = read_reply("Pickup only, pay at counter.", ["features", "budget"], about={"features": ORDERS},
                   post=fake_ai([]))   # the AI saw nothing for features
    a = by(r)["features"]
    assert a.status == "unclear" and a.quote == "Pickup only, pay at counter"
    assert a.question == "You wrote “Pickup only, pay at counter”. For “with online orders”: do you already sell on a platform?"
    r = read_reply("Pickup only, pay at counter. Only on our own site.", ["features"], about={"features": ORDERS},
                   post=fake_ai([]))
    assert by(r)["features"].status == "answered"


def test_words_in_another_answer_do_not_answer_a_feature():
    r = read_reply("I can pay 20k for it.", ["features", "budget"], about={"features": ORDERS}, post=fake_ai([
        {"decision": "budget", "status": "answered", "value": "20k", "quote": "I can pay 20k for it"},
    ]))
    assert by(r)["features"].status == "open"


def test_a_reply_can_change_what_was_settled():
    agreed = {"platforms": "iPhone only", "budget": "50k"}
    seen = {}

    def post(payload):
        seen["prompt"] = payload["messages"][-1]["content"]
        return fake_ai([
            {"decision": "platforms", "status": "changed", "value": "Android and iPhone", "quote": "both Android and iPhone"},
            {"decision": "budget", "status": "changed", "value": "50k", "quote": "50k is fine"},   # the same: no change
            {"decision": "deadline", "status": "changed", "value": "1 March", "quote": "by 1 March"},  # was open: dropped
        ])(payload)
    r = read_reply("Actually we want both Android and iPhone. 50k is fine. Need it by 1 March.", ["deadline"],
                   post=post, settled=agreed)
    assert "Agreed: iPhone only" in seen["prompt"]
    a = by(r)
    assert a["platforms"].status == "changed" and a["platforms"].was == "iPhone only" and a["platforms"].value == "Android and iPhone"
    assert "budget" not in a and a["deadline"].status == "open"
    assert all(f["decision"] != "platforms" for f in r.followups)


def test_a_vague_change_reopens_the_decision():
    r = read_reply("Budget might go up to 70k, maybe.", ["deadline"], settled={"budget": "50k"}, post=fake_ai([
        {"decision": "budget", "status": "changed", "value": "Budget: 70k", "quote": "Budget might go up to 70k"},
    ]))
    b = by(r)["budget"]
    assert b.status == "unclear" and b.was == "50k" and any(f["decision"] == "budget" for f in r.followups)


def test_the_api_takes_what_is_settled():
    c = TestClient(app)
    r = c.post("/api/reply", json={"reply": "Fine.", "open": ["deadline"], "settled": {"budget": "50k"}})
    assert r.status_code == 200


def test_cod_answers_how_customers_pay(monkeypatch):
    monkeypatch.setenv("GROQ_API_KEY", "")
    q = "For “online orders”: should customers pay online or on delivery, is it delivery, pickup or both, and do you already sell on a platform?"
    r = read_reply("Sirf delivery, COD chalega.", ["features"], about={"features": q})
    f = by(r)["features"]
    assert f.status == "unclear" and f.question.endswith("For “online orders”: do you already sell on a platform?")
    from app.engine import features
    assert not features.says(["cod"], "send me the code")


def test_relative_and_festival_deadlines_stay_unclear():
    r = read_reply("Diwali se pehle chahiye.", ["deadline"], post=fake_ai([
        {"decision": "deadline", "status": "answered", "value": "Before Diwali", "quote": "Diwali se pehle chahiye"}]))
    assert by(r)["deadline"].status == "unclear"
    r = read_reply("Next month is fine.", ["deadline"], post=fake_ai([
        {"decision": "deadline", "status": "answered", "value": "Next month", "quote": "Next month is fine"}]))
    assert by(r)["deadline"].status == "unclear" and "Which exact date" in by(r)["deadline"].question


def test_a_look_word_inside_the_content_answer_opens_the_look(monkeypatch):
    monkeypatch.setenv("GROQ_API_KEY", "")
    r = read_reply("Photos main khud dunga, kuch acha sa design bana do.", ["content", "style"])
    a = by(r)
    # the photos are settled, the text and the logo are not: partly settled, and the rest asked
    assert a["content"].status == "unclear" and "design" not in a["content"].quote
    assert a["content"].open_parts == ["text", "logo"] and "the text and the logo" in a["content"].question
    assert a["style"].status == "unclear" and "acha sa" in a["style"].quote and "Photos" not in a["style"].quote


def test_a_reply_after_everything_is_settled_is_read_for_changes():
    # A Ready brief has nothing open; a client who changes their mind later must still be read.
    c = TestClient(app)
    settled = {"budget": "Budget: 25k", "deadline": "Deadline: 20 January"}
    r = c.post("/api/reply", json={"reply": "Hi, all good, see you soon.", "open": [], "settled": settled})
    assert r.status_code == 200 and r.json()["answers"] == []
    changed = read_reply("Actually we can do 35k now.", [], settled=settled, post=fake_ai([
        {"decision": "budget", "status": "changed", "value": "Budget: 35k", "quote": "we can do 35k"},
    ]))
    assert by(changed)["budget"].was == "Budget: 25k"

