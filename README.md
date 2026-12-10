# AI Wallet

An AI-first personal finance application. The primary interface is
conversational — describe your money in natural language and the app extracts
structured intent, validates it, executes it, and explains what it did.
It is built to feel like a game: themed worlds, streaks, XP, badges,
challenges, quests and a customizable dashboard.

> "I don't need to manage my finances anymore. I can just talk to my wallet."

## Stack

| Layer      | Tech |
|------------|------|
| Frontend   | Next.js 14 (App Router), TypeScript, Tailwind, Framer Motion, Recharts |
| Backend    | FastAPI, SQLAlchemy 2, Pydantic 2 |
| Database   | SQLite (dev & tests) / PostgreSQL (prod via `DATABASE_URL`) |
| AI         | Pluggable provider: deterministic local NLU (zero-config) or OpenAI |
| Auth       | bcrypt + JWT bearer |
| Migrations | Alembic |
| PWA        | Manifest + service worker (installable, static-asset cache only) |

## Quick start (Windows)

```powershell
# one command — starts backend :8000 + frontend :3000, then opens the browser
.\start.ps1        # or double-click start.bat
```

## Quick start (manual, any OS)

```bash
# 1. backend
cd backend
python -m venv .venv
.venv\Scripts\activate          # Windows
# source .venv/bin/activate     # macOS/Linux
pip install -r requirements.txt
copy .env.example .env          # defaults are fine for dev
alembic upgrade head            # apply migrations
uvicorn app.main:app --reload   # http://localhost:8000  (docs: /docs)

# 2. frontend (new terminal)
cd frontend
npm install
npm run dev                     # http://localhost:3000
```

On first run the backend seeds a demo account with realistic Indian data:

```
demo@aiwallet.app / demo1234      # or click "Explore the demo" on the login screen
```

## Docker (production-like)

```bash
docker compose up --build
# frontend :3000, backend :8000, postgres :5432, redis :6379
```

## Tests & checks

```bash
cd backend
.venv/Scripts/python -m pytest tests -q   # 94 tests (~20s, isolated sqlite)
cd frontend
npx tsc --noEmit                          # typecheck
npx next build                            # full build (slower)
```

## How the AI works

```
user message
  → AIProvider.structured_output()      (local NLU or OpenAI — same shape)
  → intent + args
  → tool lookup (INTENT_TO_TOOL)
  → schema + business-rule validation
  → risk classification (low = execute, high = confirm card)
  → domain service → database
  → AIAction audit row (raw message, args, result, inverse payload)
  → reply + action card (+ Undo / Confirm)
```

The LLM never touches the database. Every mutation is auditable and undoable
where technically possible. **When adding a new intent:** extend
`detect_intent`/`extract` in `app/ai/nlu.py`, map it in `INTENT_TO_TOOL`,
add a tool function in `app/ai/tools.py`, then a test in `tests/test_chat.py`.

### Conversations that work out of the box

- `Spent ₹850 on dinner at Barbeque Nation today using HDFC card`
- `I pay Netflix 649 every month` → recurring rule (asks to confirm)
- `Show me how much I spent on food last month` / `Why did I spend more this month?`
- `Can I afford a ₹1 lakh laptop next month?`
- `I want to save ₹5 lakh for a Europe trip by June` → goal
- `Dinner was ₹4,800. Split it between me, Rahul and Priya.` / `Rahul paid me 1600`
- `What bills are coming up?` / `How much will I probably spend next month?`
- `keep food spending under 12000` → budget
- `Rahul owes me ₹500, remind me every week` → receivable + reminders
- `I owe mom 2000` / `I lent Priya 2000` / `who owes me money?`
- `what's my credit card due?` / `pay credit card bill 5000 from HDFC`
- `what about this month?` → follow-ups reuse conversational context
- `undo that` / `add it anyway` (duplicate override)

Amounts: `₹1,200`, `2k`, `1.5 lakh`, `twelve hundred rupees`.
Dates: `today`, `yesterday`, `last Friday`, `every 15th`, `every Monday`,
`between June and August`, `until March`, `next month`.

## Features

- **Themes** — 18 worlds (Aura, Gringotts, Black Pearl, Codex Aurum, NEXUS,
  Hogwarts, Iron Bank, 221B Baker St, The Shire, Mono, Hanami, Orbit, Stark
  Industries, Wayne Enterprises, Sietch Tabr, The Galaxy, Jade Scroll, Berk).
  Each re-skins palette, fonts, logo, app name, assistant persona and
  transitions. Light + dark in every theme; doodle (hand-drawn) + pro styles;
  5 doodle font packs. Fonts load on demand per theme (one Google Fonts
  `<link>` each), not bundled.
- **Gamification** — XP for logging/goals/settles/streaks/challenges, levels
  (`1 + √(xp)/10`), badges, weekly challenges, saving quests. **Spendable XP**
  buys streak freezes (500 XP): each freeze patches one missed day so your
  streak survives. Level always uses total XP — spending never delevels you.
- **Customizable dashboard** — gear icon → reorder, hide, or widen any
  section; persists per device; "Reset to standard" restores the bento.
- **Streak details** — tap the streak number for a 14-day activity strip
  (logged / freeze-covered / missed), best streak, weekly count.
- **PWA** — installable; service worker caches only static assets and fonts
  (`/api/*` is always live — money data is never served stale).
- **Credit cards** — limit, statement/due day, utilization ring, minimum due,
  days-to-due, bill payments as transfers.
- **Base currency** — Settings → currency selector drives all formatting
  (`inr()` is currency-aware; it does not do FX conversion).
- **Receipts** — attach a photo/PDF in chat; PDFs with text layers parse
  locally, images need `AI_PROVIDER=openai`, else stored as `needs_review`.

## Project layout

```
backend/app/
  models/     SQLAlchemy models (UUIDs, minor-unit money, soft delete)
  services/   domain logic — catalog, ledger, planning, analytics,
              forecasting, momentum (gamification), challenges
  ai/         provider abstraction, deterministic NLU, tools, pipeline
  api/        FastAPI routers (auth, money, planning, analytics, ai)
  seed.py     realistic Indian demo dataset (idempotent)
backend/alembic/versions/   migrations (apply with `alembic upgrade head`)
backend/tests/              unit + API + conversation eval suite
frontend/
  app/(app)/  wallet, activity, insights, forecast, goals, budgets,
              subscriptions, accounts, chat, people, settings, more
  components/ ThemeProvider, Challenges, Doodles, EditBar overlays, etc.
  lib/        api client, format (inr/fdate), themes, themeBoot,
              themeFonts (lazy font loader), dashLayout (dashboard prefs)
docs/ARCHITECTURE.md
```

## Things to take care of

- **Money is integer minor units everywhere** (`amount_minor`, `*_minor`).
  Pydantic schemas take major-unit floats in; stored minor. Never divide by
  100 in the backend — `inr()`/`Intl.NumberFormat` handles display.
- **Only ACTUAL transactions are rows.** Scheduled/predicted values are
  derived from `recurring_rules` at read time — never insert them.
- **AI mutations only via `app/ai/tools.py`** (validation + risk + undo
  inverse). Never let the parser/LLM call services directly.
- **Migrations**: after pulling, run `alembic upgrade head`. When adding
  columns to existing tables, always set `server_default` — SQLite can't add
  a `NOT NULL` column without one.
- **Theme classes are layered** — component styles live in
  `@layer components`, so Tailwind utilities override them. Don't write
  unlayered `.card`/`.input`/`.btn` rules.
- **localStorage keys**: `wallet_theme_id`, `wallet_theme`, `wallet_style`,
  `wallet_font`, `wallet_dash_layout`. The pre-hydration boot script
  (`lib/themeBoot.ts`) mirrors `ThemeProvider` — change both together.
- **Rate limits** (dev defaults): chat 30/min, auth 10/min
  (`RATE_LIMIT_*` env). Tests raise chat to 10000.
- **Secrets**: `.env` is gitignored; `SECRET_KEY` must be ≥32 chars or
  the backend refuses to boot. Nothing secret reaches the frontend — the
  browser only talks to same-origin `/api/*`, proxied to `BACKEND_URL`.

## Troubleshooting

**Backend won't start**
- `pydantic ValidationError: SECRET_KEY` → set a ≥32-char `SECRET_KEY` in
  `backend/.env`.
- `port 8000 already in use` → `netstat -ano | findstr :8000`, then
  `taskkill /PID <pid> /F`, or `--port 8001` (also set `BACKEND_URL` for the
  frontend proxy).
- `ModuleNotFoundError` → you're not in the venv: `.venv\Scripts\activate`
  then `pip install -r requirements.txt`.

**Migrations**
- `Target database is not up to date` → `alembic upgrade head` first.
- `table X already exists` → the dev DB drifted (tables were created by
  `create_all` outside migrations). Mark the revision applied without
  running it: `alembic stamp <rev>` (e.g. `alembic stamp a1b2c3d4e5f6`),
  then `alembic upgrade head`.
- `Cannot add a NOT NULL column with default value NULL` → the generated
  migration needs `server_default='...'` on `op.add_column`.
- Nuclear option (dev only — deletes all data): delete `backend/wallet.db`
  and restart; the app recreates + seeds it.

**Frontend**
- Blank page / `Failed to fetch` → backend isn't on :8000, or `BACKEND_URL`
  env points elsewhere (see `frontend/next.config.js` rewrites).
- Weird theme flash on reload → the boot script reads localStorage before
  hydration; if you renamed a key, update `lib/themeBoot.ts` too.
- Fonts not swapping on theme change → fonts load via `data-font-var`
  `<link>`s; check `lib/themeFonts.ts` maps match the `--f-*`/`--t-*` vars
  used in `globals.css`.
- Stale UI after deploy → the service worker caches `/_next/static`;
  DevTools → Application → Service Workers → Unregister, hard reload.
- Icons overlapping inputs → never `!important`-patch padding; component
  classes are in `@layer components`, so plain `pl-9`/`pr-10` utilities win.

**Chat / AI**
- `429 Too Many Requests` → hit `RATE_LIMIT_CHAT` (30/min); wait or raise it
  in `.env`.
- Assistant mis-parses a phrase → you're on the deterministic local NLU;
  set `AI_PROVIDER=openai` + `OPENAI_API_KEY` for broader parsing (falls
  back to local on failure).
- Receipt stuck at `needs_review` → images need the vision-capable OpenAI
  provider; only PDFs with text layers parse locally.

**Auth**
- Logged out on every navigation → fixed: `/api/auth/me` now fetches once at
  shell mount. If it regresses, check the effect deps in
  `app/(app)/layout.tsx`.
- Token expiry → tokens are long-lived JWTs; sign out + sign back in.

## Environment

See `backend/.env.example` — `DATABASE_URL` (sqlite dev / postgres prod),
`AI_PROVIDER`, `OPENAI_API_KEY`/`OPENAI_MODEL`, `CORS_ORIGINS`,
`UPLOAD_DIR`, `RATE_LIMIT_*`. Frontend: `BACKEND_URL` (proxy target).

## Honest limitations (no fake features)

- Receipt OCR: PDFs with a text layer are parsed; images need a
  vision-capable `AI_PROVIDER=openai`, otherwise stored as `needs_review`.
- Bank sync: `FinancialProvider` abstraction is designed but ships with no
  live bank integration — manual + AI entry is the first-class flow.
- Investments/net-worth: manual balances only; no live market data.
- Currency selection changes formatting/labels only — no FX conversion.
- Subscriptions can be marked "stop tracking" — the app never claims to
  cancel a real subscription.
