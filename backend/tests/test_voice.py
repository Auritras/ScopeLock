"""Voice notes to text: what is sent to Whisper, what comes back, and what is refused."""
import pytest
from fastapi.testclient import TestClient

from app.engine import ai, voice
from app.main import app


def whisper(text, duration=12.4, language="hindi", seen=None):
    def post(files, data):
        if seen is not None:
            seen.update(files=files, data=data)
        return {"text": text, "duration": duration, "language": language}
    return post


def test_the_note_comes_back_as_text_with_its_length():
    out = voice.transcribe(b"OggS...", "PTT-20261212-WA0003.opus", post=whisper("  Budget   20 hazaar tak hai.  "))
    assert out == {"text": "Budget 20 hazaar tak hai.", "seconds": 12, "language": "hindi", "model": voice.MODEL}


def test_a_whatsapp_opus_note_is_sent_as_ogg_with_a_hinglish_prompt():
    seen = {}
    voice.transcribe(b"OggS...", "PTT-20261212-WA0003.opus", post=whisper("Haan", seen=seen))
    assert seen["files"]["file"][0] == "voice-note.ogg"
    assert seen["data"]["model"] == voice.MODEL
    assert seen["data"]["temperature"] == "0"
    assert "hazaar" in seen["data"]["prompt"]


@pytest.mark.parametrize("name", ["note.m4a", "note.mp3", "note.wav", "note.webm", "note.ogg", "voice.OPUS"])
def test_the_usual_voice_note_files_are_accepted(name):
    assert voice.transcribe(b"x", name, post=whisper("Okay"))["text"] == "Okay"


@pytest.mark.parametrize("name", ["photo.jpg", "notes.txt", "noextension"])
def test_other_files_are_refused_plainly(name):
    with pytest.raises(ai.AIError, match="not a voice note"):
        voice.transcribe(b"x", name, post=whisper("Okay"))


def test_silence_is_not_quoted_as_the_client():
    for phantom in ["", "Thank you.", "Thanks for watching!", "..."]:
        with pytest.raises(ai.AIError, match="No speech"):
            voice.transcribe(b"x", "a.ogg", post=whisper(phantom))


def test_empty_and_oversized_notes_are_refused():
    with pytest.raises(ai.AIError, match="empty"):
        voice.transcribe(b"", "a.ogg", post=whisper("x"))
    with pytest.raises(ai.AIError, match="too long"):
        voice.transcribe(b"x" * (voice.MAX_BYTES + 1), "a.ogg", post=whisper("x"))


def test_without_a_key_it_says_so(monkeypatch):
    monkeypatch.setenv("GROQ_API_KEY", "")
    with pytest.raises(ai.AIError, match="No AI key"):
        voice.transcribe(b"x", "a.ogg")


def test_the_endpoint_returns_424_not_503_when_it_cannot_read(monkeypatch):
    monkeypatch.setenv("GROQ_API_KEY", "")
    monkeypatch.setenv("RATE_LIMITS", "off")
    r = TestClient(app).post("/api/transcribe", content=b"OggS", headers={"X-File-Name": "a.ogg"})
    assert r.status_code == 424   # 503 would make the website think the server is waking, and keep asking
    assert "No AI key" in r.json()["detail"]


def test_the_endpoint_passes_the_file_name_and_audio(monkeypatch):
    monkeypatch.setenv("RATE_LIMITS", "off")
    got = {}
    monkeypatch.setattr(voice, "transcribe", lambda audio, name: got.update(audio=audio, name=name) or {"text": "ok"})
    r = TestClient(app).post("/api/transcribe", content=b"OggS123", headers={"X-File-Name": "PTT%20one.opus"})
    assert r.status_code == 200
    assert got == {"audio": b"OggS123", "name": "PTT one.opus"}
