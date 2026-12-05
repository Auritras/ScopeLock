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


def test_only_scopelock_websites_may_call_the_api():
    def allowed(origin):
        r = client.options("/api/review", headers={"Origin": origin, "Access-Control-Request-Method": "POST"})
        return r.headers.get("access-control-allow-origin") == origin
    assert allowed("https://scope-lock-beta.vercel.app")
    assert allowed("http://localhost:5173")
    assert not allowed("https://evil.example.com")
    assert not allowed("https://scope-lock-beta.vercel.app.evil.com")
