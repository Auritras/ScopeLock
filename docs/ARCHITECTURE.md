# ScopeLock: architecture and main technical decisions

## The system

```
Browser (React, Vercel)                         API (FastAPI, Render)                       Groq
┌─────────────────────────┐   POST /api/review  ┌──────────────────────────────────┐        ┌────────────────────┐
│ Paste screen            │ ──────────────────► │ 1 Clean   mask emails, phones    │        │ openai/gpt-oss-120b│
│ Review: marked request, │                     │ 2 Code    type, vague words,     │        │ JSON mode, temp 0  │
│   points, brief,        │ ◄────────────────── │           needed decisions       │ ─────► │ proposes points    │
│   questions             │   review JSON       │ 3 AI      read the masked text   │ ◄───── │ with exact quotes  │
│ Edit, copy, download    │                     │ 4 Verify  drop quotes not found  │        └────────────────────┘
└─────────────────────────┘                     │ 5 Build   brief from confirmed   │
                                                └──────────────────────────────────┘
```

The client's reply takes the same path through `POST /api/reply`, read against the decisions still open. The client
link never touches the API: the browser builds it, and the client's browser opens it.

One request, one call, nothing stored. The review comes back as JSON: each point has a status (confirmed, unclear,
missing), the decision it is about, a title, the exact quote and its position, and the question to ask.

## The hard problem, and the decision that answers it

A language model fills gaps by nature: asked for a brief, it writes "5 pages, minimalist design, 2-week timeline",
three inventions. Prompting "do not assume" lowers this but cannot guarantee it, and one invented fact breaks trust.

**Decision: the model reads; code decides.**
- The model only *proposes* points, each with the words it relies on.
- `verify` (in `review.py`) looks for every quote in the original request: exact first, then ignoring case, curly
  quotes and spacing. A point whose quote is not there is dropped and counted. Quotes of masked text are dropped.
- **Missing is never the model's call.** Code holds a list of decisions each kind of project needs
  (`knowledge.py`); a decision is Missing when no confirmed or unclear point covers it.
- **The brief is assembled in code** from confirmed points only. An open field can only ever say "To be confirmed".

Result: on 35 sample requests, including 15 never used for tuning, no quote shown is missing from its request
(see the README for the scores).

## Other decisions

| Decision | Why |
|---|---|
| Code checks run first and always | Repeatable answers for project type, vague words and needed decisions, with no AI cost; the product still works without a key or when the AI is busy. |
| Vague words are code's findings; subjective wording is also the AI's job | A word list catches known words every time; the held-out set showed it misses new wording ("sleek", "timeless"), which the AI catches (3/19 → 17/19). |
| A vague word inside a point about another decision keeps its own question | "professional video, high quality": the video is confirmed, but "high quality" still needs "how will you judge it?". |
| Contact lines are never requirements | "Call me", "WhatsApp me" are filtered in code, not left to the prompt. |
| Mask contact details with same-length placeholders | Positions in the masked text still match the original, so quotes map back exactly. |
| Positions in code points, converted in the browser | Python counts an emoji as one character, JavaScript as two; `toJs` converts, so highlights never drift after an emoji. |
| Nothing stored | The core job needs no database; privacy by default. |
| The reply loop uses the same rule as the review | `POST /api/reply` takes the reply and the decisions still open. The model proposes one answer per decision with a quote; code drops quotes not in the reply and decisions nobody asked about, turns answers with a vague word into Unclear, and asks them back quoting the client. Without the AI, code reads "Topic: answer" lines and the sentence that talks about each decision. |
| The client link is the data | The agreed points and questions are compressed (deflate) into the link after `#`, which browsers never send to a server. No accounts, no database, nothing to leak; the request itself is never put in the link. |
| Answers come back as "Topic: answer" lines | The client page labels each answer with the decision's own name, so the reply reader can place it exactly, with or without the AI. |
| One retry when the AI is busy | The free plan limits tokens per minute; the API waits as asked (up to 8 s) and retries once, then falls back to code checks and says so. |
| The page wakes the server and keeps trying | Free hosting sleeps; the page pings `/api/health` on load and, if a review meets a sleeping server, retries for up to a minute with a visible "waking" message. |
| Limits | 8,000 characters per request; 12 reviews per minute per address, so one visitor cannot spend the free AI quota. |

## Main files

| File | What it does |
|---|---|
| `backend/app/engine/text.py` | Masking, finding quotes, sentence context |
| `backend/app/engine/knowledge.py` | Project types, the decisions each needs (why, what to ask), vague words, as data |
| `backend/app/engine/checks.py` | Code checks: type, vague words, where each decision is mentioned, dates and money |
| `backend/app/engine/ai.py` | The prompt and the Groq call; never decides Missing |
| `backend/app/engine/review.py` | The pipeline: verify, merge, missing, brief, checklist, questions |
| `backend/app/engine/reply.py` | The client's reply: answers per open decision, verified, with follow-ups |
| `frontend/src/Reply.jsx` | Paste a reply; each round marked up and applied to the brief |
| `frontend/src/Client.jsx`, `share.js` | The client page and the link that carries it |
| `frontend/src/Specimen.jsx` | The first screen's proof sheet |
| `backend/evals/` | `cases.json` (tuning set), `holdout.json` (never tuned on), `run.py` (scorer) |
| `frontend/src/Review.jsx` | The marked-up request, points, editable brief, questions |
| `frontend/src/lib.js` | API call with wake-up retries, position conversion, copy and download |

## APIs, models, libraries and services

- **AI:** Groq API, model `openai/gpt-oss-120b`, JSON mode, temperature 0. Receives only the masked request text.
- **Backend:** Python, FastAPI, Pydantic, httpx, Uvicorn; pytest.
- **Frontend:** React 19, Vite, Tailwind CSS 4.
- **Hosting:** Render (API, free plan), Vercel (website).
- **Fonts:** Google Fonts (Archivo Black, Instrument Sans, IBM Plex Mono, Caveat for the margin notes).
- **CI:** GitHub Actions runs the tests and the reliability gate on every push.
- **AI assistance in building:** Claude Code (Anthropic) was used as a coding assistant.
- **Datasets:** none external. The sample requests were written by the team, modelled on public job posts.
