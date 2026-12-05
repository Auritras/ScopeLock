"""ScopeLock API: one endpoint that reviews a pasted request, plus a health check.

Nothing is stored: the request is reviewed in memory and the result is returned to the browser.
"""
import os
import time
from collections import defaultdict, deque

from fastapi import FastAPI, HTTPException, Request
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field

from .engine import ai
from .engine.review import review

MAX_CHARS = 8000

app = FastAPI(title="ScopeLock API", version="0.1.0")
origins = [o.strip() for o in os.getenv("CORS_ORIGINS", "http://localhost:5173").split(",") if o.strip()]
app.add_middleware(CORSMiddleware, allow_origins=origins, allow_methods=["GET", "POST"], allow_headers=["Content-Type"])


class ReviewIn(BaseModel):
    text: str = Field(min_length=1, max_length=MAX_CHARS)


# A small in-memory limit per network address, so one visitor cannot use up the free AI quota.
_hits: dict[str, deque] = defaultdict(deque)
LIMIT, WINDOW = int(os.getenv("REVIEWS_PER_MINUTE", "12")), 60.0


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
    _limit(request.client.host if request.client else "unknown")
    return review(text).to_dict()
