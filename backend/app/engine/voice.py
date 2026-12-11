"""Voice notes to text: Whisper on Groq's free plan, with the same key as the AI reading.

Clients answer on WhatsApp with voice notes. The note is turned into text here, and that text goes through the same
reply reading as a typed reply: every quote is checked against it. The user sees the text (and can play the note back)
before anything is read, so a word Whisper heard wrong is caught by a person, not quoted as the client's.
The audio is passed on to Groq and never stored.
"""
import os
import re
import time

import httpx

from .ai import AIError, api_key

URL = os.getenv("AI_BASE_URL", "https://api.groq.com/openai/v1").rstrip("/") + "/audio/transcriptions"
MODEL = os.getenv("VOICE_MODEL", "whisper-large-v3-turbo")
MAX_BYTES = 8 * 1024 * 1024   # a WhatsApp voice note is about 100 KB a minute; 8 MB is far more than any reply needs
# What Whisper on Groq accepts. WhatsApp saves voice notes as .opus, which is Ogg inside, so it is sent as .ogg.
KINDS = {"flac", "mp3", "mp4", "mpeg", "mpga", "m4a", "ogg", "wav", "webm"}
RENAME = {"opus": "ogg", "oga": "ogg", "weba": "webm"}
# Whisper follows the style of its prompt: a line of romanised Hinglish keeps a Hinglish note in Latin letters, the way
# clients type, instead of switching to Devanagari halfway through.
PROMPT = "Client's voice note about a project. Haan, budget 20 hazaar tak hai, Diwali se pehle chahiye. Two rounds of changes is fine."
# Whisper sometimes "hears" these in silence or music. A note that is only this is treated as having no speech.
_PHANTOM = re.compile(r"^(thank you|thanks for watching|subtitles by.*|you|\.+)[.!]?$", re.I)


def kind_of(name: str) -> str:
    ext = name.rsplit(".", 1)[-1].lower() if "." in name else ""
    ext = RENAME.get(ext, ext)
    if ext not in KINDS:
        raise AIError("That file is not a voice note ScopeLock can read. Send an .opus, .ogg, .mp3, .m4a, .wav or .webm file.")
    return ext


def transcribe(audio: bytes, name: str, *, post=None) -> dict:
    """The note as text: {"text", "seconds", "language", "model"}. `post` lets tests stand in for the network."""
    if not audio:
        raise AIError("The voice note is empty.")
    if len(audio) > MAX_BYTES:
        raise AIError("That voice note is too long to read here (over 8 MB). Send a shorter one.")
    ext = kind_of(name)
    key = api_key()
    if not key and not post:
        raise AIError("No AI key is set, so voice notes cannot be turned into text.")
    files = {"file": (f"voice-note.{ext}", audio, "application/octet-stream")}
    data = {"model": MODEL, "response_format": "verbose_json", "temperature": "0", "prompt": PROMPT}
    try:
        if post:
            out = post(files, data)
        else:
            r = httpx.post(URL, files=files, data=data, headers={"Authorization": f"Bearer {key}"}, timeout=60)
            if r.status_code == 429 and ("per day" in r.text or "ASD" in r.text):
                raise AIError("Today's free allowance for voice notes is used up. Type or paste the reply instead, or try again tomorrow.")
            if r.status_code == 429:
                time.sleep(min(8.0, float(r.headers.get("retry-after", "3") or 3)))
                r = httpx.post(URL, files=files, data=data, headers={"Authorization": f"Bearer {key}"}, timeout=60)
            if r.status_code == 429:
                raise AIError("The voice service is busy right now. Try again in a minute.")
            if r.status_code == 400:
                raise AIError("The voice note could not be read. It may be damaged, or in a format that is not supported.")
            r.raise_for_status()
            out = r.json()
    except AIError:
        raise
    except Exception as e:  # network, bad JSON: say so, never crash
        raise AIError(f"The voice note could not be turned into text ({type(e).__name__}). Try again.") from e
    text = re.sub(r"[ \t]+", " ", str(out.get("text", ""))).strip()
    if not text or _PHANTOM.match(text):
        raise AIError("No speech was found in that voice note.")
    return {"text": text, "seconds": round(float(out.get("duration") or 0)), "language": out.get("language") or "", "model": MODEL}
