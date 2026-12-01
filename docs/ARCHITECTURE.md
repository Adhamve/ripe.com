# Architecture

## Stack

| Concern | Choice | Where |
|---|---|---|
| App | Next.js 16 (App Router, Cache Components), React 19, TypeScript, Tailwind 4 | `web/src/app` |
| Database | Postgres 17 (Docker locally, managed Postgres in production), Drizzle ORM | `web/src/db` |
| Auth | Better Auth: email/password, organizations, roles, invitations | `web/src/lib/auth.ts` |
| AI | Switchable: Ollama (local, free) or Claude Opus 5.5 (API) | `web/src/lib/ai/client.ts` |
| API | REST `/api/v1`, OpenAPI 3.1 generated from Zod, Swagger UI at `/docs/api` | `web/src/app/api/v1`, `web/src/lib/api` |
| Design | "Highlighter": white paper, ballpoint blue, highlighter-mark statuses | `web/src/app/globals.css`, `web/src/components/ui` |

## Accounts, workspaces and roles

```
organization (account: an agency or a company, plan = individual | team)
 ├─ member (user + role: owner | manager | rep | caller)
 ├─ invitation (pending invites, link-based until email is set up)
 └─ workspace (one per client on Team, one per company on Individual)
     ├─ CRM: person (lead), company, deal, activity, task, fact, pipeline_stage
     └─ Playbook: source_document, playbook_entry, playbook_version, playbook_run
```

Roles are defined in `web/src/lib/permissions.ts`:

| Role | Can |
|---|---|
| Owner | Everything, including deleting the account |
| Manager | Invite people, add clients, edit the playbook, approve campaigns |
| Rep | Create and update leads, build campaigns |
| Caller | Read and update leads (log call outcomes) |

Every page and action re-checks the session and membership on the server (`web/src/lib/dal.ts`). The client is never trusted. A user who isn't a member of a workspace's account gets a 404, so workspace URLs reveal nothing.

## The playbook (orientation)

The playbook is what a company teaches the AI once. Sections and fields are declared in one registry, `web/src/lib/playbook/registry.ts`. The editors, interview, readiness score and AI drafter are all driven from it, so adding a field is a one-line change.

Every answer (`playbook_entry`) has a status:

| Status | Meaning | Counts toward readiness | Published / used in outreach |
|---|---|---|---|
| `confirmed` | A person wrote or approved it | Yes | Yes |
| `sourced` | Stated in a source, with a quote and page | Yes | Yes |
| `derived` | Worked out from the best customers' websites | Yes | Yes |
| `inferred` | An AI guess | No | No, until a person confirms it |

The flow:
1. **Sources:** a website crawl (`crawl.ts`, which refuses private and local addresses), uploaded PDF and text files (`extract.ts`), and notes.
2. **AI draft:** `draft.ts` sends the sources and the field guide to the model and gets structured findings with citations. A finding is only `sourced` if it says "stated" and cites a real source. Confirmed answers are never overwritten.
3. **Interview:** asks for required gaps first, then optional ones, and shows inferred answers to confirm.
4. **Publish:** allowed once all required fields are trusted. It snapshots the playbook into `playbook_version`. Inferred answers are left out.

## AI layer

`generateStructured({ system, user, schema })` in `web/src/lib/ai/client.ts` returns data validated against a Zod schema, whichever provider runs it:

- **Ollama:** `POST /api/chat` with `format` set to the JSON schema. It's free and private. The source limit is smaller (about 40k characters at the default 16k context).
- **Claude:** `claude-opus-5-5` with structured outputs, high effort, streaming, and the server-side refusal fallback.

Each run is logged in `playbook_run` with the model and token counts.

## REST API

Routes live in `web/src/app/api/v1`. Request and response shapes are Zod schemas in `web/src/lib/api/schemas.ts`. The same schemas validate requests and produce the OpenAPI components, so the docs stay in step with the code. Authentication is the session cookie for now; API keys come with the public API (phase 7).

To add an endpoint:
1. Add or reuse schemas in `schemas.ts`, with `.meta({ id })` for named components.
2. Write the route handler using `apiWorkspace()` from `web/src/lib/api/http.ts` and `can()` for permissions.
3. Describe the path in `web/src/lib/api/openapi.ts`.

## Next.js 16 notes

Cache Components is on. Any page that reads the session must either sit inside a `<Suspense>` boundary or export `instant = false`. Signed-in pages use `instant = false`. See `web/AGENTS.md` and `node_modules/next/dist/docs` before changing routing or caching.
