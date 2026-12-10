# AI Wallet — Architecture

## Overview

AI Wallet is an AI-first personal finance application. The primary interface is
conversational: users describe financial events in natural language and the
system extracts structured intent, validates it, executes it through domain
services, and explains what it did.

```
Next.js frontend ──► FastAPI ──► domain services ──► SQLAlchemy ──► PostgreSQL
                      │
                      └──► AI pipeline
                             provider abstraction (local NLU | OpenAI)
                                   │
                             intent detection → tool call → schema validation
                                   → business rules → domain service → DB
                                   → audit event → action card + undo token
```

## Key design decisions

- **Money** is stored as integer minor units (`amount_minor`) plus ISO currency.
  No floating point anywhere in the persistence layer.
- **Transaction status** is a first-class enum: `ACTUAL`, `SCHEDULED`,
  `PREDICTED`. Only ACTUAL rows exist in `transactions`. SCHEDULED occurrences
  are expanded from `recurring_rules` at read time; PREDICTED values come from
  the forecasting engine and are never persisted as transactions.
- **The LLM never touches the database.** It produces structured tool calls
  which pass through schema validation, risk classification, and ownership
  checks before reaching a domain service.
- **Local-first AI**: `LocalNLUProvider` is a deterministic parser (amounts,
  dates, merchants, categories, intents) that works with zero external keys.
  `OpenAIProvider` implements the same `AIProvider` interface and is selected
  when `OPENAI_API_KEY` is set.
- **Auditability**: every AI action writes an `ai_actions` row containing the
  raw message, parsed intent, tool arguments, validation result, executed
  effect, and an inverse payload used for undo.
- **DB portability**: GUID type + integer money + portable SQL mean the same
  code runs on SQLite (dev/tests) and PostgreSQL (production via compose).
- **Forecasting** is deterministic statistics (recurring expansion + trailing
  category means + linear trend + stddev confidence bands). The LLM explains
  forecasts; it never generates the numbers.

## Layout

```
backend/app
  config.py            settings via pydantic-settings
  db/                  engine, session, GUID/money types
  models/              SQLAlchemy models (see models/__init__.py for ERD notes)
  schemas/             pydantic request/response contracts
  services/            domain logic (no HTTP, no LLM)
  ai/                  provider abstraction, local NLU, tools, pipeline, dates
  api/                 FastAPI routers + auth deps + rate limit
  seed.py              realistic Indian demo dataset
  tests/               unit, API, and AI-eval suites
frontend/
  Next.js 14 app-router app (TypeScript, Tailwind, framer-motion, recharts)
```

## Provider abstractions prepared for the future

- `AIProvider` — chat / structured_output / tool_call / vision / embedding
- `FinancialProvider` — getAccounts / getTransactions / getBalances / sync
  (mock provider ships today; bank/UPI sync plugs in later)
- `FXService` — static-rate table today, replaceable with a live rate source
- `MarketDataProvider` — interface only; investments store manual valuations
