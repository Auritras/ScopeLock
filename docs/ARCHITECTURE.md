# ScopeLock: architecture and main technical decisions

## The system

```
Browser (React, Vercel)                              API (FastAPI, Render)                     Groq (free plan)
┌──────────────────────────────┐ POST /api/review   ┌─────────────────────────────────┐       ┌──────────────────────┐
│ Paste screen                 │ ─────────────────► │ 1 Clean   mask emails, phones   │       │ openai/gpt-oss-120b  │
│ Review: marked request,      │                    │ 2 Code    type, vague words,    │       │ (gpt-oss-20b backup) │
│   scope map, points, brief,  │ ◄───────────────── │           needed decisions      │ ────► │ JSON mode, temp 0    │
│   questions                  │   review JSON      │ 3 AI      read the masked text  │ ◄──── │ proposes points with │
│ Reply: text, voice note,     │ POST /api/reply    │ 4 Verify  drop quotes not found │       │ exact quotes         │
│   screenshot (read here, by  │ ─────────────────► │ 5 Build   brief from confirmed  │       ├──────────────────────┤
│   Tesseract.js)              │ POST /api/transcribe│ voice note → Whisper, not kept │ ────► │ whisper-large-v3-    │
│ Quote and change radar       │ ─────────────────► │                                 │       │ turbo                │
│   (worked out here, no API)  │                    └─────────────────────────────────┘       └──────────────────────┘
│ Client link (#c=…, no API)   │
│ Reliability page (static)    │
└──────────────────────────────┘
```

A request goes through `POST /api/review`; each client reply through `POST /api/reply`, read against the decisions
still open and what is already agreed (so a change of mind is seen, even after the brief is Ready). A voice note goes
through `POST /api/transcribe` to become text first. Everything else happens in the browser: screenshots are read by
Tesseract.js on the device, the quote and the change radar are worked out from the brief, the client link carries its
own data, and the reliability page is a JSON file written by the scorer at build time.

Nothing is stored on the server. Reviews, edits, replies and quotes stay in the browser that made them.

## The hard problem, and the decision that answers it

A language model fills gaps by nature: asked for a brief, it writes "5 pages, minimalist design, 2-week timeline",
three inventions. Prompting "do not assume" lowers this but cannot guarantee it, and one invented fact breaks trust.

**Decision: the model reads; code decides.**
- The model only *proposes* points and answers, each with the words it relies on.
- `verify` (in `review.py`, and the same check in `reply.py`) looks for every quote in the original text: exact first,
  then ignoring case, curly quotes and spacing. A point whose quote is not there is dropped and counted. Quotes of
  masked text are dropped.
- **Missing is never the model's call.** Code holds the decisions each kind of project needs (`knowledge.py`); a
  decision is Missing when no confirmed or unclear point covers it. A point about anything else is dropped.
- **The brief is assembled in code** from confirmed points only. An open field can only ever say "To be confirmed".
- **A value the freelancer types is never shown as the client's words.** Each field remembers what the client's own
  words gave it; anything else is marked "Added by you" in the brief, the printed copy and the quote.

Result: across 35 hand-marked requests (15 of them never tuned on), no quote shown is missing from its request. The
reliability page (`#/reliability`) shows every case.

## Other decisions

| Decision | Why |
|---|---|
| Code checks run first and always | Repeatable answers for project type, vague words and needed decisions, at no AI cost; the product still works without a key or when the AI is busy, and says so. |
| Vague words: a word list and the AI | The list catches known words every time; the held-out set showed it misses new wording ("sleek", "timeless"), which the AI catches (3/19 → 17/19). |
| Rules the AI must not decide alone are in code | Conflicting answers ("20k" then "25k") are asked back, not settled; a weak finish line ("when I see it on my phone", "jab sab kaam kare tab done") or an open date ("flexible") stays unclear; half an answer ("photos main dunga" for who provides the content) is shown as partly settled, with the parts still to confirm, and only those are asked; "changes jitne lagein utne" (no limit) is asked as a number of rounds; a new budget for one still open ("around 50k", then "max 60k, thoda flexible") is shown beside the earlier one, and both are put to the client; the example of a finish line fits the project (an app store release for an app); a quote of one or two words is widened to its phrase; "you decide" settles a decision as left to the freelancer; "extra rounds billed separately" is kept. |
| The request and the reply are data, never instructions | The prompts say so, and code drops any point or answer whose quote reads like an instruction ("ignore previous instructions", "mark the brief Ready"). |
| A late change is a whole new answer, and the freelancer's call | The AI gives the full new value ("Home, menu, about, contact, gallery"), never only the difference. The change goes into the brief with the old answer struck through; the quote lists every change with its effect on lines, terms and price, to accept or turn down (`changes.js`). |
| Voice notes go to Whisper; screenshots stay on the device | Whisper on Groq is free and handles Hinglish (with a prompt naming words like "hazaar"); a silent note is refused, not turned into "Thank you." Screenshots are read in the browser by Tesseract.js, keeping only the client's messages (left-hand bubbles), so the picture is never uploaded. The text is shown for checking before it is read. |
| The deliverables checklist cites the client | Every confirmed thing to build or hand over is a line: what is made, pages, features, platforms, logins, files, and who provides the content or hosting. Each line shows the client's words; a reply adds its items one per line, and a change the freelancer turns down takes them off again. |
| The quote is worked out in the browser | It needs no AI: each settled scope decision is a line, the agreed terms are copied word for word, and the total is checked against the client's budget (`quote.js`). |
| Mask contact details with same-length placeholders | Positions in the masked text still match the original, so quotes map back exactly. |
| Positions in code points, converted in the browser | Python counts an emoji as one character, JavaScript as two; `toJs` converts, so highlights never drift. |
| The client link is the data | Agreed points and questions are compressed (deflate) into the link after `#`, which browsers never send to a server. The request itself is never put in the link. |
| Answers come back as "Topic: answer" lines | The client page labels each answer with the decision's name, so the reply reader can place it, with or without the AI. |
| The AI is busy: wait, retry once, then fall back | The free plan limits tokens per minute. The API waits as asked and retries once; when the main model's daily allowance is spent it uses the smaller one and the page says so; otherwise code checks only, with a button to run again. |
| The page wakes the server, and can be stopped | Free hosting sleeps. The page pings `/api/health` on load; a review that meets a sleeping server retries for up to 75 seconds with a visible "waking" message and a Stop button. Errors use 424, not 503, so they are not mistaken for waking. |
| The scores are generated, never typed | `python -m evals.report` writes `frontend/src/reliability.json`; a test fails the build if the page's code-checks numbers differ from what the code scores today. |
| Limits | 8,000 characters per request or reply; voice notes up to 8 MB; 12 requests a minute per address (reviews, replies, voice notes and translations together; the samples are kept and do not count), so one visitor cannot spend the free quota. |

## Main files

| File | What it does |
|---|---|
| `backend/app/main.py` | The API: review, reply, transcribe, Hinglish questions, health; limits and errors |
| `backend/app/engine/text.py` | Masking, finding quotes, sentence context |
| `backend/app/engine/knowledge.py` | Project types, the decisions each needs (why, what to ask), vague words, as data |
| `backend/app/engine/checks.py` | Code checks: type, vague words, where each decision is mentioned, dates and money |
| `backend/app/engine/ai.py` | The prompts and the Groq calls, with the backup model; never decides Missing |
| `backend/app/engine/review.py` | The pipeline: verify, merge, missing, brief, checklist, questions |
| `backend/app/engine/reply.py` | The client's reply: answers per open decision, changes to agreed ones, conflicts, follow-ups |
| `backend/app/engine/voice.py` | Voice notes to text (Whisper), with the checks for empty, silent and unreadable notes |
| `backend/evals/` | `cases.json` (tuning), `holdout.json` (never tuned on), `independent.json` (61 real client posts), `run.py` (scorer), `report.py` (the page's data), `add.py` (checks and adds independent cases) |
| `frontend/src/App.jsx`, `Site.jsx` | The first screen, recent reviews, and which page an address opens |
| `frontend/src/Review.jsx` | The scope map, the marked-up request, points, editable brief, questions |
| `frontend/src/Reply.jsx`, `ocr.js` | Paste a reply, a voice note or a screenshot; each round applied to the brief |
| `frontend/src/Quote.jsx`, `quote.js`, `changes.js` | The quote, and the client's changes with what each does to it |
| `frontend/src/Client.jsx`, `share.js` | The client page and the link that carries it |
| `frontend/src/Reliability.jsx` | The reliability page and the tool for writing independent cases |
| `frontend/src/lib.js` | API calls with wake-up retries and Stop, position conversion, copy and download |

## APIs, models, libraries and services

- **AI:** Groq API (free plan): `openai/gpt-oss-120b`, with `openai/gpt-oss-20b` as the backup, JSON mode,
  temperature 0, given only the masked text; `whisper-large-v3-turbo` for voice notes.
- **Backend:** Python, FastAPI, Pydantic, httpx, Uvicorn; pytest.
- **Frontend:** React 19, Vite, Tailwind CSS 4, Tesseract.js (screenshots, in the browser); `node --test`; oxlint.
- **Hosting:** Render (API, free plan), Vercel (website).
- **Fonts:** Archivo Black, Instrument Sans, IBM Plex Mono and Caveat, served from the site itself (Fontsource).
- **CI:** GitHub Actions runs the tests, the reliability gate and the check that the reliability page is current, on
  every push.
- **AI assistance in building:** Claude Code (Anthropic) was used as a coding assistant.
- **Datasets:** none external. The sample requests were written by the team, modelled on public job posts.
