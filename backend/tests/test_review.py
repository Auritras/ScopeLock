"""The review pipeline: code checks, the verifier, the brief, questions and privacy."""
import json

import pytest

from app.engine import ai
from app.engine.review import TBC, review
from app.engine.text import find_quote, mask_contacts

BAKERY = "Need a site for my bakery, modern look, with online orders, ASAP. My nephew will send photos."


def fake_ai(points):
    """Stands in for the AI service: returns the given points as the model's JSON reply."""
    def post(payload):
        assert payload["temperature"] == 0 and payload["response_format"] == {"type": "json_object"}
        return {"choices": [{"message": {"content": json.dumps({"points": points})}}]}
    return post


@pytest.fixture(autouse=True)
def key(monkeypatch):
    monkeypatch.setenv("GROQ_API_KEY", "test-key")


def test_without_ai_the_code_checks_still_run(monkeypatch):
    monkeypatch.setenv("GROQ_API_KEY", "")
    r = review(BAKERY)
    assert r.ai["used"] is False and "only the code checks" in r.ai["note"]
    assert r.project_type == "website"
    by = {(p.status, p.decision) for p in r.points}
    assert ("unclear", "style") in by and ("unclear", "deadline") in by   # "modern", "ASAP"
    assert ("missing", "budget") in by and ("missing", "pages") in by
    assert ("confirmed", "deliverable") in by


def test_every_quote_is_really_in_the_request():
    r = review(BAKERY, post=fake_ai([
        {"status": "confirmed", "decision": "features", "title": "Online ordering", "quote": "with online orders"},
        {"status": "confirmed", "decision": "pages", "title": "5 pages", "quote": "five pages"},          # invented
        {"status": "confirmed", "decision": "content", "title": "Photos from the client's nephew", "quote": "My nephew will send photos"},
    ]))
    assert r.ai["used"] and r.ai["proposed"] == 3 and r.ai["dropped"] == 1
    for p in r.points:
        if p.status != "missing":
            assert BAKERY[p.start:p.end] == p.quote
    assert not any(p.title == "5 pages" for p in r.points)


def test_the_brief_only_uses_confirmed_points():
    r = review(BAKERY.replace("online orders", "online orders for pickup, paid by UPI on our own site"), post=fake_ai([
        {"status": "confirmed", "decision": "features", "title": "Online ordering", "quote": "online orders"},
    ]))
    brief = {b["decision"]: b for b in r.brief}
    assert brief["features"]["value"] == "Online ordering" and brief["features"]["sources"] == ["with online orders for pickup"]   # widened from "online orders"
    assert brief["pages"]["value"] == TBC and brief["budget"]["value"] == TBC
    assert brief["deadline"]["value"] == TBC       # "ASAP" is unclear, so it is not filled in
    assert "Online ordering" in r.checklist


def test_a_vague_word_inside_a_confirmed_phrase_makes_it_unclear():
    r = review("Build a website with a modern look by next week.", post=fake_ai([
        {"status": "confirmed", "decision": "style", "title": "Modern look", "quote": "a modern look"},
    ]))
    style = [p for p in r.points if p.decision == "style"]
    assert len(style) == 1 and style[0].status == "unclear" and "modern" in style[0].question


def test_one_question_per_open_decision_most_important_first():
    r = review("Need an app quickly and cheap, ASAP.")
    decisions = [q["decision"] for q in r.questions]
    assert len(decisions) == len(set(decisions)) and len(r.questions) <= 10
    assert r.questions[0]["priority"] == "high"


def test_contact_details_never_reach_the_ai():
    seen = {}

    def post(payload):
        seen["text"] = payload["messages"][1]["content"]
        return {"choices": [{"message": {"content": json.dumps({"points": [
            {"status": "confirmed", "decision": "other", "title": "Call the client", "quote": "##########"}]})}}]}

    r = review("Logo for my cafe. Email me at riya.k@example.com or call +91 98765 43210.", post=post)
    assert "example.com" not in seen["text"] and "98765" not in seen["text"]
    assert r.ai["masked"] == 2 and r.ai["dropped"] == 1   # a quote of masked text is never kept


def test_a_failing_ai_call_falls_back_to_code_checks():
    def post(payload):
        raise RuntimeError("network down")
    r = review(BAKERY, post=post)
    assert r.ai["used"] is False and "did not complete" in r.ai["note"] and r.points


@pytest.mark.parametrize("text,kind", [
    ("Need a website for my clinic", "website"), ("Make an Android app for orders", "app"),
    ("Design a logo for Chai Point", "logo"), ("Edit 3 reels for Instagram", "video"),
    ("Write 10 blog posts on fitness", "content"), ("Can you help with my project?", "generic"),
])
def test_project_types(text, kind, monkeypatch):
    monkeypatch.setenv("GROQ_API_KEY", "")
    assert review(text).project_type == kind


def test_find_quote_is_tolerant_but_honest():
    t = "We need “modern”   design,\nASAP!"
    assert find_quote(t, '"modern" design, asap') is not None
    assert find_quote(t, "classic design") is None
    s, e = find_quote(t, "ASAP")
    assert t[s:e] == "ASAP"


def test_masking_keeps_positions_and_leaves_prices_alone():
    m = mask_contacts("Budget Rs 15000, call 9876543210 by 2026.")
    assert len(m.text) == len("Budget Rs 15000, call 9876543210 by 2026.")
    assert "15000" in m.text and "2026" in m.text and "9876543210" not in m.text and m.count == 1


def test_hinglish_vague_words(monkeypatch):
    monkeypatch.setenv("GROQ_API_KEY", "")
    r = review("Bhai ek website chahiye, jaldi, aur sasta hona chahiye")
    words = {p.quote.lower() for p in r.points if p.status == "unclear"}
    assert {"jaldi", "sasta"} <= words


def test_contact_instructions_are_not_requirements():
    r = review("Logo for my cafe, call me tomorrow.", post=fake_ai([
        {"status": "confirmed", "decision": "other", "title": "Contact: call me", "quote": "call me"},
        {"status": "confirmed", "decision": "deliverable", "title": "Logo for a cafe", "quote": "Logo for my cafe"},
    ]))
    assert not any(p.decision == "other" for p in r.points) and r.ai["dropped"] == 1


def test_a_vague_word_inside_another_decision_still_gets_its_own_question():
    r = review("Need a professional video for our company, high quality, ASAP.", post=fake_ai([
        {"status": "confirmed", "decision": "deliverable", "title": "Company video", "quote": "professional video for our company, high quality"},
    ]))
    assert any(p.decision == "done" and p.status == "unclear" and p.quote == "high quality" for p in r.points)
    assert any(p.decision == "deliverable" and p.status == "confirmed" for p in r.points)


def test_emoji_and_other_scripts_keep_quotes_exact(monkeypatch):
    monkeypatch.setenv("GROQ_API_KEY", "")
    text = "🎉🎉 Landing page for Aamras 🥭, live by Sunday 🙏, bright and fun! मुझे जल्दी चाहिए"
    r = review(text, post=None)
    for p in r.points:
        if p.start >= 0:
            assert text[p.start:p.end] == p.quote   # positions count code points, like the browser converts


def test_ai_quotes_after_emoji_land_on_the_right_words():
    text = "🙏🙏 Need a website, with a booking form 📅 and online payments."
    r = review(text, post=fake_ai([
        {"status": "confirmed", "decision": "features", "title": "Booking form", "quote": "a booking form"},
        {"status": "confirmed", "decision": "features", "title": "Online payments", "quote": "online payments"},
    ]))
    got = {p.quote for p in r.points if p.source == "ai"}
    assert got == {"a booking form", "online payments"}
    for p in r.points:
        if p.start >= 0:
            assert text[p.start:p.end] == p.quote


def test_the_longest_allowed_request_works(monkeypatch):
    monkeypatch.setenv("GROQ_API_KEY", "")
    text = ("Need a website for my shop with a contact form and a gallery, modern and fast. " * 120)[:8000]
    r = review(text)
    assert r.points and len(r.questions) <= 10


def test_a_named_feature_is_unclear_until_the_request_says_how_it_works():
    pt = {"status": "confirmed", "decision": "features", "title": "Online orders", "quote": "online orders"}
    r = review(BAKERY, post=fake_ai([pt]))
    p = next(p for p in r.points if p.quote == "online orders")
    assert p.status == "unclear" and p.question.startswith("For “online orders”: should customers pay online or on delivery")
    features = next(b for b in r.brief if b["decision"] == "features")
    assert features["status"] == "unclear" and features["value"] == TBC
    assert r.decided + len(r.questions) == r.needed   # the counts agree: every open decision has its question
    assert next(q for q in r.questions if q["decision"] == "features")["text"] == p.question
    partly = BAKERY.replace("online orders", "online orders for pickup, paid by UPI")
    r = review(partly, post=fake_ai([pt]))
    p = next(p for p in r.points if p.quote == "online orders")
    assert p.status == "unclear" and p.question == "For “online orders”: do you already sell on a platform?"
    described = BAKERY.replace("online orders", "online orders for pickup, paid by UPI on our own site")
    r = review(described, post=fake_ai([pt]))
    assert next(b for b in r.brief if b["decision"] == "features")["status"] == "confirmed"


def test_a_hedged_budget_in_the_request_is_unclear():
    r = review("Need a logo for my cafe, budget around 5k.", post=fake_ai([
        {"status": "confirmed", "decision": "budget", "title": "Budget: ₹5,000", "quote": "budget around 5k"},
    ]))
    p = next(p for p in r.points if p.decision == "budget")
    assert p.status == "unclear" and p.title == "budget around 5k" and p.question == "Is 5k your upper limit?"


def test_a_feature_ruled_out_is_not_asked_about():
    from app.engine import features
    assert features.named("no payments") == "" and features.named("payment nahi chahiye") == ""
    assert features.named("without login") == "" and features.named("online payments") == "payments"
    r = review("Website for my salon with online booking, no payments.", post=fake_ai([
        {"status": "confirmed", "decision": "features", "title": "No online payments", "quote": "no payments"},
    ]))
    assert next(p for p in r.points if p.quote == "no payments").status == "confirmed"


def test_example_sites_settle_the_look(monkeypatch):
    monkeypatch.setenv("GROQ_API_KEY", "")
    r = review("Website for my dental clinic, clean look like smilebright.com and dentalcare.co.uk. Mail me at a@b.com")
    style = next(b for b in r.brief if b["decision"] == "style")
    assert style["status"] == "confirmed" and style["value"] == "Like smilebright.com, dentalcare.co.uk"
    assert not any(q["decision"] == "style" for q in r.questions)
    r = review("Website for my dental clinic, clean look please.")
    assert any(q["decision"] == "style" for q in r.questions)


def test_a_landing_page_settles_the_pages(monkeypatch):
    monkeypatch.setenv("GROQ_API_KEY", "")
    r = review("Need a landing page for my yoga studio.")
    pages = next(b for b in r.brief if b["decision"] == "pages")
    assert pages["status"] == "confirmed" and pages["value"] == "One page (landing page)"
    r = review("Need a website for my yoga studio.")
    assert "menu" not in next(q for q in r.questions if q["decision"] == "pages")["text"]


def test_a_corrected_budget_is_asked_back():
    r = review("Need a logo. Budget is 5000 rs. Actually keep it under 3000.", post=fake_ai([
        {"status": "confirmed", "decision": "budget", "title": "Budget: under 3000 rs", "quote": "keep it under 3000"},
    ]))
    p = next(p for p in r.points if p.decision == "budget")
    assert p.status == "unclear" and p.question == "You mentioned 5000 rs, then 3000. Which one should I plan for?"
    r = review("Need a logo. Budget is 5000 rs. Deadline 15 March.", post=fake_ai([
        {"status": "confirmed", "decision": "budget", "title": "Budget: 5000 rs", "quote": "Budget is 5000 rs"},
    ]))
    assert next(p for p in r.points if p.decision == "budget").status == "confirmed"


def test_a_festival_deadline_is_not_a_date():
    r = review("Bakery ki website chahiye, Diwali se pehle chahiye.", post=fake_ai([
        {"status": "confirmed", "decision": "deadline", "title": "Before Diwali", "quote": "Diwali se pehle chahiye"},
    ]))
    p = next(p for p in r.points if p.decision == "deadline")
    assert p.status == "unclear" and "exact date before Diwali" in p.question
    r = review("Bakery website, needed by 20 October, before Diwali.", post=fake_ai([
        {"status": "confirmed", "decision": "deadline", "title": "20 October", "quote": "needed by 20 October"},
    ]))
    assert next(p for p in r.points if p.decision == "deadline").status == "confirmed"


def test_a_logo_is_asked_about_logos_not_sites(monkeypatch):
    monkeypatch.setenv("GROQ_API_KEY", "")
    r = review("Need a modern logo for my cafe.")
    q = next(q for q in r.questions if q["decision"] == "style")["text"]
    assert "logos or brands" in q and "sites" not in q


def test_a_festival_only_mentioned_is_asked_as_a_date(monkeypatch):
    monkeypatch.setenv("GROQ_API_KEY", "")
    r = review("Bakery ki website chahiye. Diwali se pehle chahiye.")
    assert "exact date before Diwali" in next(q for q in r.questions if q["decision"] == "deadline")["text"]


def test_a_deadline_needs_a_time_not_just_by_before_or_may():
    """“by”, “before”, “within”, “due” and “may” are everyday words; only with a time after them are they a deadline."""
    from app.engine.checks import find_mentions
    not_dates = ["Built by a volunteer, maybe with plugins.", "Show work you've done before for a chat.",
                 "Budget is $1k due to the site being small, within $100 if possible.", "Pay $15-30/hr, explore 3-5 options."]
    for text in not_dates:
        assert not find_mentions(text, ["deadline"]).get("deadline"), text
    dates = ["Needed by Friday.", "Live before Diwali.", "Done within a few weeks.", "Shop for end of summer.",
             "Starting in 2027.", "Due 12th Jan.", "Launch 12/10.", "Ready by the end of the month."]
    for text in dates:
        assert find_mentions(text, ["deadline"]).get("deadline"), text


def test_a_vague_word_inside_a_confirmed_point_is_split_off():
    """“a simple website”: the website stays confirmed, “simple” becomes its own Unclear point, even when the
    features are confirmed elsewhere in the request."""
    r = review("I need a simple website for my cafe with online orders.", post=fake_ai([
        {"status": "confirmed", "decision": "deliverable", "title": "Simple website for a cafe", "quote": "a simple website for my cafe"},
        {"status": "confirmed", "decision": "features", "title": "Online orders", "quote": "with online orders"}]))
    deliverable = next(p for p in r.points if p.decision == "deliverable")
    assert deliverable.status == "confirmed" and deliverable.title == "Website for a cafe"
    assert any(p.status == "unclear" and p.quote == "simple" for p in r.points)


def test_a_budget_word_next_to_a_figure_asks_which():
    r = review("Need a cheap app for my gym, budget 5 lakh, by March.", post=fake_ai([
        {"status": "confirmed", "decision": "budget", "title": "Rs 5 lakh", "quote": "budget 5 lakh"}]))
    budget = [p for p in r.points if p.decision == "budget"]
    assert budget and all(p.status == "unclear" for p in budget)
    assert budget[0].question.startswith("You wrote “cheap” and “budget 5 lakh”. Is 5 lakh the budget")


def test_an_app_with_logins_wanted_in_days_is_asked_about():
    r = review("Android and iOS app with a backend and user logins, needed by next week. Budget 2 lakh.", post=fake_ai([
        {"status": "confirmed", "decision": "deadline", "title": "Next week", "quote": "needed by next week"}]))
    deadline = next(p for p in r.points if p.decision == "deadline")
    assert deadline.status == "unclear" and "needed by next week" in deadline.question and "usually takes longer" in deadline.question
    calm = review("Website for my bakery, ready in 10 days.", post=fake_ai([
        {"status": "confirmed", "decision": "deadline", "title": "10 days", "quote": "ready in 10 days"}]))
    assert next(p for p in calm.points if p.decision == "deadline").status == "confirmed"   # a small site in 10 days is fine


def test_an_explicit_date_is_kept_beside_a_vague_word(monkeypatch):
    """Code checks only: "fast" must not take the place of "15 January 2027". The date settles the deadline, and
    "fast" stays as its own Unclear point asking whether the date stands."""
    monkeypatch.setenv("GROQ_API_KEY", "")
    r = review("Need a website for my design studio. We need it fast, launch on 15 January 2027.")
    deadline = next(b for b in r.brief if b["decision"] == "deadline")
    assert deadline["status"] == "confirmed" and "15 January 2027" in deadline["value"]
    fast = next(p for p in r.points if p.quote == "fast")
    assert fast.status == "unclear" and "15 January 2027" in fast.question
    # a date in the past is not a deadline
    old = review("We were founded on 12 March 2019 and need a website.")
    assert next(b for b in old.brief if b["decision"] == "deadline")["status"] != "confirmed"


def test_a_numbered_page_list_settles_the_pages(monkeypatch):
    monkeypatch.setenv("GROQ_API_KEY", "")
    r = review("Need a website. 4 pages: Home, Services, About, Contact.")
    pages = next(b for b in r.brief if b["decision"] == "pages")
    assert pages["status"] == "confirmed" and pages["value"] == "4 pages: Home, Services, About, Contact"
    assert review("Website with home, about and contact pages.").brief  # the list may come before "pages" too
    assert next(b for b in review("Website with home, about and contact pages.").brief if b["decision"] == "pages")["status"] == "confirmed"
    # a count alone names no pages, and social media pages are not the site's pages
    for t in ("Website with 5 pages.", "New website, link it to our Instagram and Facebook pages."):
        assert next(b for b in review(t).brief if b["decision"] == "pages")["status"] != "confirmed"
