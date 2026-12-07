"""The backend's copy of the website's samples matches the website, so the kept results are the ones asked for."""
import json
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]


def test_samples_json_matches_the_website():
    site = (ROOT / "frontend" / "src" / "samples.js").read_text(encoding="utf-8")
    kept = json.loads((ROOT / "backend" / "app" / "samples.json").read_text(encoding="utf-8"))
    assert len(kept) == site.count("label:")
    for s in kept:
        assert f"'{s['text']}'" in site
        assert all(f"'{r}'" in site for r in s["replies"])


def test_only_the_samples_are_kept(monkeypatch):
    from app import samples
    calls = []
    monkeypatch.setattr(samples, "review", lambda text: calls.append(text) or type("R", (), {"to_dict": lambda self: {"ai": {"used": True}}})())
    samples.review_dict("A request someone wrote themselves.")
    samples.review_dict("A request someone wrote themselves.")
    assert len(calls) == 2 and not any(k[1] == "A request someone wrote themselves." for k in samples._kept)
    text = samples.SAMPLES[0]["text"]
    samples._kept.pop(("review", text), None)
    samples.review_dict(text)
    samples.review_dict(text)
    assert calls.count(text) == 1
    samples._kept.pop(("review", text), None)
