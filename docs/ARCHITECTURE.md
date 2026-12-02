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

## Campaigns (plan and live map)

A campaign (`campaign` table) holds one **plan**: a JSON object validated by `CampaignPlanSchema` in `web/src/lib/campaigns/plan.ts`. It contains the goal, offering, audience, lead source, research depth, channels, approval, replies, CRM mode, limits, and the step-by-step **sequence**. The plan is pinned to a published playbook version.

- **One source of truth.** The live map is drawn from the plan by plain code (`buildMap` in `map.ts`). The AI never draws the map, so the map always matches what will run.
- **Every change is a version** (`campaign_revision`), with a human-readable summary from `diffPlans`. The map highlights what the last change added or altered (`diffMaps`). Any version can be restored, and the restore itself becomes a new version.
- **Plans are cleaned on save** (`normalizePlan`): no steps on channels that are off, no LinkedIn for homeowners, unique step IDs, steps sorted.
- **Email-first defaults.** A new plan comes from the playbook (`planFromPlaybook`) with email on, aimed at the ideal customers. Turning channels on or off rebuilds the sequence (`defaultSequence`).
- **AI edits.** The AI receives the current plan and a request in plain words, and returns a full new plan through `generateStructured`. That plan goes through the same validation and versioning as a person's edit.
- **Approval.** Owners and managers approve a complete plan (`approvalProblems`). Any later change sends it back to draft. Sending arrives in phase 5.
- **Playbook impact.** When a newer playbook version is published, `changedFields` finds the sections it changed, and the map marks the steps that use them in blue. The playbook overview lists the campaigns still on older versions.

## Leads (phase 3)

- **Import** (`web/src/lib/leads/import.ts`, `csv.ts`): CSV with automatic column matching for common header spellings. Duplicates (same email in the workspace) and companies on the published playbook's do-not-contact list are skipped. Companies are created or reused by domain or name.
- **Free email check** (`email-check.ts`): valid format, and the domain has mail servers (MX). A "null MX" counts as no mail. It doesn't contact the mail server, so it can't confirm the mailbox exists. A paid verifier can be added later.
- **Research** (`research.ts`): reads up to 4 pages of the company's website, then asks the AI for facts with quotes, a why-now line, and a fit score against the playbook.
  - A fact is saved as `sourced` only if its quote appears word for word on a page that was read, and the link is corrected to that page.
  - Anything else is `inferred` and never used in messages.
  - The why-now line must rest on a verified fact. With no verified facts there is no fit score.
  - Research runs in a background queue, one lead at a time, started with `after()`.
- **CRM pages:** a contact page per lead (facts with sources, fit, timeline, notes, pipeline) and a pipeline board (`deal` by `pipeline_stage`).
- **Not built yet:** paid lead search (needs a data provider), Do Not Call scrubbing, and homeowner data (property records, storm reports). These wait on the agency's answers about who they call.

## Writing and approval (phase 4)

- **Enrolling.** Leads join a campaign through `campaign_lead` (`enrollLeads` in `web/src/lib/drafts/service.ts`). Leads marked not interested are skipped.
- **Writer** (`web/src/lib/drafts/writer.ts`): for each enrolled lead, one `message_draft` per plan step (emails, call briefs, LinkedIn messages; LinkedIn invites need no text). Steps are written in order, so later messages see the earlier ones and don't repeat them.
  - **Inputs:** only the published playbook version the campaign is pinned to (`playbookContext`), the lead's `sourced` and `confirmed` facts, and its why-now line. Inferred facts never reach the writer.
  - **Sender:** the playbook's sender, or "The {workspace} team" when that's empty, so the model never invents a name.
  - **Learning:** the last 3 approved drafts a person edited go into the prompt as before/after pairs.
  - **Output limits:** each answer is capped at 1,500 tokens so a looping local model stops quickly; an unreadable answer is retried once.
- **Checks** (`web/src/lib/drafts/checks.ts`) run on every draft and again on every edit:
  - **Blockers** (must fix before approval): empty, placeholders such as `[Name]`, garbled output, banned phrases.
  - **Warnings** (a person decides): numbers that appear in no source, long emails, LinkedIn over 300 characters, an address that may bounce, nearly the same text as an earlier message on the same channel.
  - A draft with a blocker, an invented number or a near-repeat is rewritten once with the problems listed. The version with fewer problems is kept.
- **Approval modes** (from the plan): `every` (a person approves each message), `first20` (automatic once 20 were approved by hand and nothing is flagged), `auto` (automatic when nothing is flagged). Flagged drafts always wait for a person.
- **Review page** (`/w/{slug}/campaigns/{id}/review`): edit and approve, write again, reject, or approve every draft with no flags. Approval re-runs the checks on the edited text (`approve` in `service.ts`), shared with the API.
- **Nothing is sent yet.** Approved drafts wait for phase 5.

## Sending and calls (phase 5)

- **Mailboxes** (`mailbox` table, `web/src/lib/sending/mailboxes.ts`): SMTP settings per workspace. The password is encrypted with AES-256-GCM (`web/src/lib/secret-box.ts`, key derived from `BETTER_AUTH_SECRET`) and never returned. Each mailbox has a daily limit, a time zone and a sending window (weekdays 8:00 to 18:00, or any time). A mailbox is usable only after its test passes: log in, then send a test email to the person connecting it.
- **Launch** (`web/src/lib/sending/campaigns.ts`): an approved plan, at least one enrolled lead and, with email on, a working mailbox. Any later change to the plan sends it back to draft, which pauses sending.
- **Runner** (`runSequences` in `web/src/lib/sending/runner.ts`): one pass over every sending campaign.
  - A lead's sequence starts once its drafts are written. A step is due at start + day x `SEQUENCE_DAY_SECONDS` (one real day by default).
  - **Email:** sent only if its draft is approved, the mailbox works, it's inside the sending window, and both the campaign's and the mailbox's 24-hour limits have room. An unapproved draft holds the lead's sequence until someone reviews it; a rejected one is skipped. Follow-ups thread under the first email (`In-Reply-To`).
  - **Calls:** a due call step becomes an `outreach` row with status `due`, shown on the Today page.
  - **LinkedIn:** skipped (not connected yet).
  - **Stops:** unsubscribed, booked or not interested stops the lead's sequence before the next step.
  - Each step runs at most once per lead (unique index on lead + step, claimed before sending). Each mailbox sends at most one email per pass, which spaces sends about 30 seconds apart.
- **Clock:** `web/src/instrumentation.ts` calls `GET /api/internal/tick` every 30 seconds while the server runs. On hosts without long-running servers, point a cron job at the same URL with `Authorization: Bearer $CRON_SECRET`.
- **Every email** has the mailbox's postal address and a signed unsubscribe link in the footer, plus `List-Unsubscribe` and `List-Unsubscribe-Post` headers for one-click unsubscribe (RFC 8058). The link (`/u/{token}`) shows the sender's name, not ours; a forged token is refused. Unsubscribing stops every sequence for that person, and they're never enrolled again.
- **Call queue** (`/w/{slug}/today`, `web/src/lib/sending/calls.ts`): due calls, oldest first, with the phone number, why-now line and call brief. One click logs the outcome:
  - Every outcome updates the lead's status and timeline.
  - **Booked** moves the deal to Meeting booked and stops the sequence.
  - **Not interested** stops it.
  - **Wrong number** skips that person's other calls.

## Inbox and reports (phase 6)

- **Reading replies** (`web/src/lib/inbox/sync.ts`): each mailbox with IMAP settings is checked about once a minute from the sequence tick, before any sending, so a lead who just wrote back doesn't get the next follow-up.
  - The first sync reads only mail since the mailbox was connected. After that it continues from the last UID, starting over if the folder's UID validity changes.
  - A message is matched to a lead by its `In-Reply-To`/`References` headers (our sent message ids), or else by the sender's address. Mail that isn't about a campaign is ignored.
  - Only their words are kept (`stripQuoted` in `parse.ts` cuts the quoted thread, in English and Spanish mail apps).
- **On arrival, before any AI:**
  - A reply stops the lead's sequence (reason `replied`).
  - An out-of-office (detected from `Auto-Submitted`/`Precedence` headers or the subject) doesn't stop it.
  - A bounce (mailer-daemon, delivery-failure subjects) is matched through the original message id; it marks the address invalid and stops the sequence (reason `bounced`).
- **Triage** (`web/src/lib/inbox/triage.ts`): the AI sorts each reply into an intent and drafts an answer from the playbook. The intent updates the lead:

  | Intent | What happens to the lead |
  |---|---|
  | Interested | Call today |
  | Question | Call back |
  | Not interested | Status changes, sequence stops |
  | Asked to stop | Unsubscribed at once |

  A booked lead never moves backwards. A person can correct the intent, and the lead updates the same way.
- **Inbox page** (`/w/{slug}/inbox`): hot replies first. Edit the drafted answer and send it from the same mailbox, threaded under their message and with the usual footer. Mark replies handled, or reopen them. Nothing is sent without a person.
- **Reports** (`web/src/lib/reports.ts`, `/w/{slug}/reports`):
  - **Per campaign:** leads, sent, replies, reply rate (of emailed leads, excluding auto-replies and bounces), positive replies, meetings (leads now booked), calls and conversations, unsubscribes, bounces.
  - **Per person, last 30 days:** calls, conversations, talk rate, meetings booked, replies answered.

## Tests

- `npm test`: unit tests with Node's built-in runner (`node --test` through `tsx`, with the `react-server` condition so server-only modules load). They cover draft checks, plan rules, CSV parsing, the crawler's private-address guard, encryption and signed tokens, the sending window, email composition and reply parsing.
- `npm run test:smoke`: runs against a local dev server with the test accounts in `web/DEV.md`.
  - Opens every page and read endpoint, and checks 400/401/404 handling.
  - Checks that a caller is refused manager-only actions.
  - Checks that every route file under `src/app/api/v1` appears in the OpenAPI document, so Swagger can't fall behind.

## AI layer

`generateStructured({ system, user, schema })` in `web/src/lib/ai/client.ts` returns data validated against a Zod schema, whichever provider runs it:

- **Ollama:** `POST /api/chat` with `format` set to the JSON schema. It's free and private. The source limit is smaller (about 40k characters at the default 16k context).
- **Claude:** `claude-opus-5-5` with structured outputs, high effort, streaming, and the server-side refusal fallback.

Each playbook run is logged in `playbook_run` with the model and token counts. Each draft stores the model that wrote it.

Ollama notes: `maxTokens` sets `num_predict`, so a looping model stops (the default is 8,192). Node's fetch waits at most 5 minutes for a reply; a timeout is reported as "took too long", not as Ollama being down.

## REST API

Routes live in `web/src/app/api/v1`. Request and response shapes are Zod schemas in `web/src/lib/api/schemas.ts`. The same schemas validate requests and produce the OpenAPI components, so the docs stay in step with the code. Authentication is the session cookie for now; API keys come with the public API (phase 7).

To add an endpoint:
1. Add or reuse schemas in `schemas.ts`, with `.meta({ id })` for named components.
2. Write the route handler using `apiWorkspace()` from `web/src/lib/api/http.ts` and `can()` for permissions.
3. Describe the path in `web/src/lib/api/openapi.ts`.

## Next.js 16 notes

Cache Components is on. Any page that reads the session must either sit inside a `<Suspense>` boundary or export `instant = false`. Signed-in pages use `instant = false`. See `web/AGENTS.md` and `node_modules/next/dist/docs` before changing routing or caching.
