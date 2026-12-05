# ScopeLock

**Ask before you build.** Paste a client's project request and ScopeLock marks what is **confirmed**, what is
**unclear** and what is **missing**, quoting the client's own words. It writes an editable brief, built only from
confirmed points, and a short list of questions to send back. It never fills a gap with a guess.

Built by **GodCoders** for the BriefReady brief.

## How it works

```
request ──► 1 Clean ──► 2 Code checks ──► 3 AI reading ──► 4 Verify ──► 5 Build ──► review
            mask emails  project type,    proposes points  drop any point  brief from
            and phones   vague words,     with the exact   whose quote is  confirmed points;
                         needed decisions words they use   not in the      everything else is
                                                           request         "To be confirmed"
```

The model reads; code decides.
- **Missing** comes from a checklist of decisions each kind of project needs (`backend/app/engine/knowledge.py`), not from a guess.
- **Vague words** ("modern", "ASAP", "jaldi") are found in code, each with a measurable question to ask instead.
- **Every quote is checked:** an AI point whose quote is not in the request is dropped and counted.
- **No AI, no problem:** without a key, or if the AI fails, the code checks still run and the screen says so.

## Run it locally

You need Python 3.12+ and Node 20+.

```bash
# API
cd backend
python -m venv .venv
.venv/bin/pip install -r requirements.txt        # Windows: .venv\Scripts\pip
cp .env.example .env                              # optional: add GROQ_API_KEY for the AI reading
.venv/bin/python -m uvicorn app.main:app --port 8000

# Website (in a second terminal)
cd frontend
npm ci
npm run dev                                        # http://localhost:5173 (forwards /api to port 8000)
```

## Tests and the reliability score

```bash
cd backend
.venv/bin/python -m pytest          # 23 tests, including the reliability gate
.venv/bin/python -m evals.run       # the score on the sample requests
```

`backend/evals/cases.json` holds 20 sample requests (websites, apps, logos, videos, writing, Hinglish), each
marked by hand: which decisions it settles, which it leaves missing, and which vague words it uses. CI runs them on
every push and fails if ScopeLock quotes something that is not in a request or its scores drop.

Current score, the same with code checks only and with the AI reading (`--mode ai`): 78/78 missing decisions caught,
0 wrongly shown as missing, 28/28 vague words, 20/20 project types, and 0 quotes not in the request (the AI's
quotes were all verified on all 20). **Caution:** the word lists were tuned on these same requests, so
this is not yet a fair test of new requests. A held-out set, written by someone who did not write the word lists,
is next.

## Privacy

Nothing pasted is stored. Emails and phone numbers are masked before the AI reads the text, and the AI provider
receives only the request text.

## Repository layout

```
backend/   FastAPI service
  app/engine/  text.py (masking, quotes)  knowledge.py (types, decisions, vague words)
               checks.py (code checks)    ai.py (AI reading)    review.py (the pipeline)
  evals/       cases.json (sample requests)  run.py (scorer)
  tests/       API, pipeline and reliability-gate tests
frontend/  React + Vite + Tailwind CSS
```

## Disclosure

- Built during the official build window. No code was copied from earlier projects.
- External services: Groq (AI reading), Google Fonts (Archivo Black, Instrument Sans, IBM Plex Mono).
- AI assistance: the team used Claude Code (Anthropic) as a coding assistant; every change is reviewed by the team.
- Open-source libraries are listed in `backend/requirements.txt` and `frontend/package.json`.

## Team

| Member | Role |
|---|---|
| Tanmoy Ghosh | Team leader, UI/UX and frontend |
| Auritras Maitra | Backend and AI |
| Priyabrata Mondal | Research and testing |
