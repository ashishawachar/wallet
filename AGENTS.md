# AI Wallet — project notes

## Layout
- `backend/` — FastAPI + SQLAlchemy 2 + Pydantic 2 (Python ≥3.9, venv at `backend/.venv`)
- `frontend/` — Next.js 14 app router + Tailwind + framer-motion + recharts
- `docs/ARCHITECTURE.md` — design decisions

## Commands
```bash
# one-command start (Windows): opens backend :8000 + frontend :3000, then the browser
.\start.ps1        # or double-click start.bat
# macOS/Linux: double-click start.command (chmod +x if needed) — also sets up
# venv + npm install on first run
# note: first dev-server start compiles fonts — can take a few minutes; later starts are fast

# backend dev server (seeds demo user demo@aiwallet.app / demo1234 on start)
# backend dev server (seeds demo user demo@aiwallet.app / demo1234 on start)
cd backend && .venv/Scripts/uvicorn app.main:app --reload     # :8000, docs at /docs

# backend tests (isolated sqlite; ~3s)
cd backend && .venv/Scripts/python -m pytest tests -q

# migrations
cd backend && .venv/Scripts/alembic upgrade head
cd backend && .venv/Scripts/alembic revision --autogenerate -m "..."

# frontend
cd frontend && npm install && npm run dev                    # :3000
cd frontend && npx next build                                # typecheck + build
```

## Conventions
- Money is integer minor units (`*_minor`) + ISO currency. Format with `inr()`.
- Only ACTUAL transactions are rows; scheduled/predicted are derived.
- AI mutations only via `app/ai/tools.py` registry (validation + risk + inverse for undo). Never let the parser/LLM touch services directly.
- New intents: extend `app/ai/nlu.py` detect_intent + extract, map in `INTENT_TO_TOOL`, add a tool fn, then add a test in `tests/test_chat.py`.
- Pydantic schemas expose major-unit `amount` floats in; store minor units.
- Frontend pages live in `frontend/app/(app)/`; design tokens in `app/globals.css`.
