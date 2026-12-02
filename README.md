# ripe (working name)

An AI outbound engine with its own CRM. It learns a business once, finds and researches leads, writes personalized emails and sends them as automatic sequences with follow-ups, handles the replies, and books meetings. Where a team also calls, the same engine gives human callers a ranked list and a brief for each call, and their outcomes steer the next email.

Agencies run it for their clients first, with one workspace per client. Companies buy it directly later, on Individual or Team plans.

| | |
|---|---|
| Product plan | [`docs/blueprint.html`](docs/blueprint.html) ([published version](https://claude.ai/artifact/BCtqCWt6PoZCa3A4Hxk2Sk)) |
| Architecture | [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md) |
| Competition | [`docs/COMPETITION.md`](docs/COMPETITION.md), [`CLINCHY_TEARDOWN.md`](CLINCHY_TEARDOWN.md) |
| API reference | Swagger UI at `/docs/api` when the app is running; spec at `/api/v1/openapi.json` |
| Local setup and test logins | [`web/DEV.md`](web/DEV.md) |

## Status

| Phase | What | State |
|---|---|---|
| 0 | Foundation: accounts, roles, client workspaces, CRM data model, call board | Done |
| 1 | Orientation: sources, AI drafting with citations, interview, playbook versions | Done |
| 2 | Campaign plan and live map: plan versions, AI edits in plain words, playbook impact preview | Done |
| 3 | Lead engine and CRM: CSV import, free email checks, AI research with verified quotes, contact pages, pipeline | Done (paid lead search and homeowner data wait on decisions) |
| 4 | Writing and approval: per-lead emails and call briefs from verified facts, automatic checks, review with edits that teach the writer | Done |
| 5 | Email sending and call queue: mailboxes, sequence runner with limits and sending hours, one-click unsubscribe, call queue with outcomes | Done (real sending needs a mailbox; tested on a local test mailbox) |
| 6 | Inbox (replies read over IMAP, sorted by intent, drafted answers), reports per campaign and person | Done (sync to the agency's CRM waits on which CRM they use) |
| 7 | CRM sync, self-serve billing, more channels | Next |

## Tests

```powershell
cd web
npm test              # unit tests: checks, plan, CSV, crawl safety, encryption, sending window, reply parsing
npm run test:smoke    # against a running dev server: every page and endpoint, roles, and that Swagger covers every API route
```

## Quick start

Needs Node 20+, Docker, and (for free AI) [Ollama](https://ollama.com).

```powershell
cd web
npm install
copy .env.example .env.local   # then fill in BETTER_AUTH_SECRET
npm run db:up
npm run db:migrate
npm run dev
```

Open http://localhost:3000, create an account, and follow onboarding.

## AI

AI is switchable in `web/.env.local`:

| Setting | Cost | Use |
|---|---|---|
| `AI_PROVIDER=ollama` with `OLLAMA_MODEL=qwen2.5:7b` | Free, runs on your computer | Development |
| `AI_PROVIDER=anthropic` with `ANTHROPIC_API_KEY` | Paid per token (Claude Opus 5.5) | Production quality |
| `AI_PROVIDER=off` | None | AI buttons explain how to turn it on |

A Claude.ai subscription can't power the app's AI features: Anthropic's terms keep subscriptions for personal use in Claude's own apps. The app needs either a local model or an API key.

## Repository layout

```
docs/                 product plan, architecture, competition research
web/                  the Next.js app
  drizzle/            SQL migrations (generated)
  src/app/            pages, server actions, REST API (src/app/api/v1)
  src/db/schema/      database tables (auth, CRM, playbook)
  src/lib/            auth, permissions, AI, playbook logic, API schemas
```
