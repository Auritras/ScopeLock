"""The HTTP API: limits, empty input, and that nothing breaks without an AI key."""
import os

os.environ["RATE_LIMITS"] = "off"

from fastapi.testclient import TestClient  # noqa: E402

from app.main import app  # noqa: E402

client = TestClient(app)


def test_health(monkeypatch):
    monkeypatch.setenv("GROQ_API_KEY", "")
    r = client.get("/api/health")
    assert r.status_code == 200 and r.json()["ok"] is True and r.json()["ai"] is False


def test_review_round_trip(monkeypatch):
    monkeypatch.setenv("GROQ_API_KEY", "")
    r = client.post("/api/review", json={"text": "Need a website for my bakery ASAP"})
    assert r.status_code == 200
    body = r.json()
    assert body["project_type"] == "website" and body["needed"] > 0 and body["questions"]


def test_bad_input():
    assert client.post("/api/review", json={"text": ""}).status_code == 422
    assert client.post("/api/review", json={"text": "   hi   "}).status_code == 422
    assert client.post("/api/review", json={"text": "x" * 8001}).status_code == 422
    assert client.post("/api/review", json={}).status_code == 422


def test_rate_limit(monkeypatch):
    monkeypatch.setenv("GROQ_API_KEY", "")
    monkeypatch.setenv("RATE_LIMITS", "on")
    from app import main
    main._hits.clear()
    codes = [client.post("/api/review", json={"text": "Need a website for my shop"}).status_code for _ in range(main.LIMIT + 1)]
    assert codes[-1] == 429 and set(codes[:-1]) == {200}
    main._hits.clear()


def test_rate_limit_is_per_visitor_behind_a_proxy(monkeypatch):
    # On Render every request arrives from the proxy; the visitor's own address is in X-Forwarded-For.
    monkeypatch.setenv("GROQ_API_KEY", "")
    monkeypatch.setenv("RATE_LIMITS", "on")
    from app import main
    main._hits.clear()
    send = lambda ip: client.post("/api/review", json={"text": "Need a website for my shop"},  # noqa: E731
                                  headers={"X-Forwarded-For": f"{ip}, 10.0.0.1"}).status_code
    assert [send("1.1.1.1") for _ in range(main.LIMIT + 1)][-1] == 429
    assert send("2.2.2.2") == 200
    main._hits.clear()


def test_only_scopelock_websites_may_call_the_api():
    def allowed(origin):
        r = client.options("/api/review", headers={"Origin": origin, "Access-Control-Request-Method": "POST"})
        return r.headers.get("access-control-allow-origin") == origin
    assert allowed("https://scope-lock-beta.vercel.app")
    assert allowed("http://localhost:5173")
    assert not allowed("https://evil.example.com")
    assert not allowed("https://scope-lock-beta.vercel.app.evil.com")


def test_a_quick_review_never_calls_the_ai(monkeypatch):
    """The page's first look: code checks only, at once, even with a key set; the full review follows."""
    monkeypatch.setenv("GROQ_API_KEY", "test-key")
    from app.engine import ai

    def boom(*a, **k):
        raise AssertionError("the quick review must not call the AI")
    monkeypatch.setattr(ai, "read_request", boom)
    r = client.post("/api/review", json={"text": "Need a simple website for my bakery ASAP", "quick": True})
    assert r.status_code == 200
    body = r.json()
    assert body["ai"]["used"] is False and "still reading" in body["ai"]["note"]
    assert any(p["status"] == "unclear" for p in body["points"])
