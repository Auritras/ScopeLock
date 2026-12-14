"""ScopeLock API: one endpoint that reviews a pasted request, plus a health check.

Nothing is stored: the request is reviewed in memory and the result is returned to the browser. The one exception is
the website's own four sample requests (fixed public text, see samples.py), whose results are kept ready.
"""
import os
import sys
import time
from contextlib import asynccontextmanager
from collections import defaultdict, deque
from pathlib import Path
from urllib.parse import unquote


def _load_env_file() -> None:
    """Read backend/.env for local runs. Real environment variables (as set on Render) always win."""
    path = Path(__file__).resolve().parent.parent / ".env"
    if not path.exists():
        return
    for line in path.read_text(encoding="utf-8").splitlines():
        line = line.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        key, value = line.split("=", 1)
        os.environ.setdefault(key.strip(), value.strip().strip('"').strip("'"))


_load_env_file()

from fastapi import FastAPI, HTTPException, Request  # noqa: E402
from fastapi.concurrency import run_in_threadpool  # noqa: E402
from fastapi.middleware.cors import CORSMiddleware  # noqa: E402
from pydantic import BaseModel, Field  # noqa: E402

from . import samples  # noqa: E402
from .engine import ai, voice  # noqa: E402
from .engine.review import review  # noqa: E402

MAX_CHARS = 8000



@asynccontextmanager
async def lifespan(_app):
    # The samples and the tour answer at once, even for the first visitor. Not while developing with --reload: every
    # saved file would restart the server and spend the AI's free daily allowance on the same answers again.
    if ai.api_key() and "--reload" not in sys.argv:
        samples.warm_in_background()
    yield


app = FastAPI(title="ScopeLock API", version="0.1.0", lifespan=lifespan)

origins = [o.strip() for o in os.getenv("CORS_ORIGINS", "http://localhost:5173").split(",") if o.strip()]
# The website on Vercel (its production address and its preview links), plus anything listed in CORS_ORIGINS.
origin_regex = os.getenv("CORS_ORIGIN_REGEX", r"https://scope-lock(-[a-z0-9-]+)?\.vercel\.app")
app.add_middleware(CORSMiddleware, allow_origins=origins, allow_origin_regex=origin_regex,
                   allow_methods=["GET", "POST"], allow_headers=["Content-Type", "X-File-Name"])


class ReviewIn(BaseModel):
    text: str = Field(min_length=1, max_length=MAX_CHARS)
    quick: bool = False   # code checks only, at once: no AI call, so it does not count against the rate limit


# A small in-memory limit per network address, so one visitor cannot use up the free AI quota.
_hits: dict[str, deque] = defaultdict(deque)
LIMIT, WINDOW = int(os.getenv("REVIEWS_PER_MINUTE", "12")), 60.0


def _visitor(request: Request) -> str:
    """The visitor's address. Behind Render's proxy every request comes from the proxy itself, so the visitor is the
    first address in X-Forwarded-For (a visitor could fake it, but that only gets them their own limit)."""
    forwarded = request.headers.get("x-forwarded-for", "").split(",")[0].strip()
    return forwarded or (request.client.host if request.client else "unknown")


def _limit(ip: str) -> None:
    if os.getenv("RATE_LIMITS") == "off":
        return
    now = time.monotonic()
    q = _hits[ip]
    while q and now - q[0] > WINDOW:
        q.popleft()
    if len(q) >= LIMIT:
        raise HTTPException(429, "Too many reviews in a minute. Wait a moment and try again.")
    q.append(now)


@app.get("/api/health")
def health():
    return {"ok": True, "ai": bool(ai.api_key()), "model": ai.MODEL, "provider": ai.PROVIDER}


@app.post("/api/review")
def post_review(body: ReviewIn, request: Request):
    text = body.text.strip()
    if len(text) < 8:
        raise HTTPException(422, "Paste the client's full message: there is not enough here to review.")
    if body.quick:
        return review(text, use_ai=False).to_dict()
    if not samples.ready(text):
        _limit(_visitor(request))
    return samples.review_dict(text)


class ReplyIn(BaseModel):
    reply: str = Field(min_length=1, max_length=MAX_CHARS)
    open: list[str] = Field(default_factory=list, max_length=40)   # the decisions still open in the brief
    about: dict[str, str] = Field(default_factory=dict, max_length=40)   # the question last asked for each
    settled: dict[str, str] = Field(default_factory=dict, max_length=40)   # what is agreed so far, so a change is seen
    kind: str = Field(default="", max_length=20)   # the project type, so examples in questions fit it
    said: dict[str, str] = Field(default_factory=dict, max_length=40)   # the client's last words on each open decision


@app.post("/api/reply")
def post_reply(body: ReplyIn, request: Request):
    text = body.reply.strip()
    if len(text) < 2:
        raise HTTPException(422, "Paste the client's reply: there is nothing here to read.")
    if not body.open and not any(v.strip() for v in body.settled.values()):
        raise HTTPException(422, "There is nothing in the brief to read this reply against yet.")
    about = {k: v[:600] for k, v in body.about.items()}
    settled = {k: v[:200] for k, v in body.settled.items()}
    if not samples.ready(text, body.open, about):
        _limit(_visitor(request))
    said = {k: v[:300] for k, v in body.said.items()}
    return samples.reply_dict(text, body.open, about, settled, body.kind, said)


class HinglishIn(BaseModel):
    questions: list[str] = Field(min_length=1, max_length=15)


@app.post("/api/hinglish")
def post_hinglish(body: HinglishIn, request: Request):
    """The questions in Hinglish, for clients who write that way. Only the AI can do this well, so without it this
    says so instead of sending half-translated questions."""
    qs = [q.strip()[:600] for q in body.questions]
    if not all(qs):
        raise HTTPException(422, "Every question needs some text.")
    _limit(_visitor(request))
    try:
        return {"questions": ai.hinglish(qs)}
    except ai.AIError as e:
        # not 503: the website reads that as the server waking up, and would keep asking
        raise HTTPException(424, str(e).replace(", so only the code checks ran", "")) from e


@app.post("/api/transcribe")
async def post_transcribe(request: Request):
    """A client's voice note as text (Whisper on Groq). The audio comes as the raw request body, its file name in the
    X-File-Name header; it is passed on to Groq and never stored. The text is shown to the user to check before the
    reply is read, so it is the text, not the audio, that every quote is checked against."""
    size = int(request.headers.get("content-length") or 0)
    if size > voice.MAX_BYTES:
        raise HTTPException(413, "That voice note is too long to read here (over 8 MB). Send a shorter one.")
    _limit(_visitor(request))
    audio = await request.body()
    name = unquote(request.headers.get("x-file-name", "voice-note.ogg"))[:200]
    try:
        return await run_in_threadpool(voice.transcribe, audio, name)
    except ai.AIError as e:
        raise HTTPException(424, str(e)) from e
