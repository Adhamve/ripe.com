# Clinchy teardown & "better version" plan

Studied 2026-12-01 from the public site (clinchy.net, /pricing) and the app's sign-in page (app.clinchy.net). I did not create an account, so everything behind login is inferred from marketing copy, pricing limits and the app's JS bundle.

## 1. What it is

An "AI sales employee" for B2B outbound, aimed mainly at MENA (Egypt, UAE, KSA, Jordan). Company is in Assiut, Egypt; site built by an agency ("Amalize").

The core loop:

1. **Study your company**: you enter your website (or describe your offer). It extracts what you sell.
2. **Set a goal**: find customers, partnerships, book demos, or a custom goal.
3. **Plan**: "Clinchy AI" turns a plain-English goal into a campaign plan (ICP, audience, messaging) that **you approve** before launch.
4. **Find leads**: discovers matching companies and decision-makers, or you import a CSV.
5. **Research**: per-company "research briefs" and outreach angles, e.g. a hiring signal like "hiring its first RevOps lead".
6. **Personalized outreach**: email and LinkedIn sequences (invite, message, follow-ups) with automatic follow-ups.
7. **Sales Inbox**: unified replies, AI reply drafts, sentiment and objection tagging, and Calendly booking.
8. **MCP server**: lets ChatGPT, Claude and other agents drive prospecting and outreach.

Safety features they market: review before launch, managed sending pace, deliverability monitoring, mailbox rotation, per-account LinkedIn daily and 7-day limits.

## 2. Pricing model

| | Starter | Pro | Scale |
|---|---|---|---|
| Monthly (yearly) | $25 | $66 ($32.92) | $166 ($83.33) |
| Prospects found & researched / mo | 300 | 1,000 | 2,800 |
| Imported contacts / mo | 400 | 650 | 900 |
| Research ("Intelligence") credits | 50 | 200 | 600 |
| Campaigns | 3 | 15 | Unlimited |
| Emails / day · / month | 200 · 5k | 1k · 25k | 5k · 100k |
| Connected mailboxes · hosted inboxes | 3 · 1 | 10 · 3 | Unlimited · 10 |
| LinkedIn accounts | 1 | 2 | 3 |
| Sentiment/objection tagging | No | Yes | Yes |

* **Credit costs:** find a company = 1, find its decision-makers = 1, find an email = 3. The 3-credit email lookup suggests they pay a third-party enrichment or verification API for it.
* **Trial:** 7 days and a credit card is required.
* **Positioning:** "One tool, better than 5." They compare themselves against Sales Navigator, Clay, Bouncer, Instantly and Expandi ($459/mo).
* The page has inconsistencies: Pro is shown as both "$79/mo" and "$66/mo", and the LinkedIn limits in the table don't match the plan cards. This looks like a fast-moving, small team.

## 3. How it's built (observed, including inside the app)

| Layer | What I found | Confidence |
|---|---|---|
| Marketing site | **Framer** (`meta generator = Framer`), Switzer font, Cal.com embed for "Book a demo" | Confirmed |
| App frontend | **Next.js** (App Router, built with **Turbopack**) at app.clinchy.net. Uses Server Actions (the onboarding wizard POSTs to `/onboarding`) | Confirmed |
| Auth | **Better Auth** (`/api/auth/get-session`, `/sign-in/email`, `/sign-up/email`), with Google and LinkedIn OAuth | Confirmed |
| Billing | **Stripe** through Better Auth's Stripe plugin (`/api/auth/subscription/list`) | Confirmed |
| ORM / DB | IDs like `cmx54v44u…` are cuids, which points to **Prisma** on Postgres | Likely |
| AI chat | **Vercel AI SDK v5** message format: `parts[]` with custom `data-campaign-strategy`, `data-campaign-turn` and `data-campaign-progress` parts | Confirmed |
| LLM | The output contains U+2011 non-breaking hyphens, a typical **OpenAI GPT** quirk | Likely |
| Sequence UI | **React Flow** draws the campaign graph | Confirmed |
| Analytics | **PostHog**, proxied via `/ingest`, with session replay, surveys and feature flags | Confirmed |
| Error tracking | **Sentry**, EU (DE) ingest | Confirmed |
| MCP | OAuth-protected MCP server at `https://app.clinchy.net/mcp`, scopes `mcp:read` and `mcp:write` (likely Better Auth's MCP/OIDC plugin) | Confirmed |
| Calendars | Google Calendar, Calendly, and their **own booking pages** (`/api/book/…`) | Confirmed |
| Mailboxes | Gmail OAuth, Outlook OAuth, SMTP test, domain-health checks, hosted-inbox pool | Confirmed |

**Inferred from features (not verifiable from outside):**

* **LinkedIn automation:** the per-account invites/day and 7-day rolling limits match how LinkedIn-API vendors like Unipile work. They might also run their own browser automation.
* **Email:** OAuth-connected Gmail/Outlook plus SMTP. "Hosted inboxes (Beta)" means they also provision domains and mailboxes for you, Instantly/Smartlead-style.
* **Lead data:** a B2B data provider (Apollo/Prospeo/PDL-type) for companies and people, plus email finder and verifier APIs.
* **Research:** web search (Serper or Exa-style) + website scraping + an LLM to write the brief and the "angle".
* **Background jobs:** a queue and scheduler for sequence steps, throttling and inbox polling.

## 3b. Inside the app (from a signed-in walkthrough)

### Onboarding: 5 steps, about 1 minute
1. **Set up your company.** Free-text business description, or "use a website instead". AI extracts everything below from it.
2. **Products & services.** AI-extracted "offerings": name, PRODUCT/SERVICE, and a description of up to 4,000 characters. A campaign targets one offering.
3. **Social proof.** Items of type Customer, Testimonial, Result or Recognition, scraped from your site or entered by hand. Emails may cite them ("keep only what is true").
4. **Review GTM strategy.** A `user_gtm` object with these fields: `offer`, `primary_niche`, `value_proposition`, `problem_they_solve`, `target_customers[]`, `core_benefits[]`, `buying_trigger_events[]`, `objections[]`, `differentiation`, `positioning_angle[]`.
5. **Summary.** Asks for an optional WhatsApp number (they contact *you* on WhatsApp; it isn't an outreach channel), then "Create my first campaign".

### Campaign creation is a chat agent
Stages are **Draft → Connect → Plan → Ready**.
* The agent first checks the goal (`goal_assessment: needs_clarification`) and asks for a measurable outcome and a timeline.
* It then returns a full **campaign strategy**:
  * name and goal
  * ICP: roles, industry, locations, sizes
  * prospect target (200) and meeting target (10)
  * offer ("a free data migration assessment")
  * `signal_focus`: expansion / hiring / partnership / regulatory, each with a "why"
  * `signal_angles`, one per signal, plus a `fallback_angle`
  * four touch roles: `signal_opener` → `value_proof` → `objection_handler` → `breakup`
* You pick a lead source: **AI lead sourcing** or **upload a CSV**. Then you "Approve campaign" or tell the agent what to change.

### Per-lead research pipeline (named agent roles)
`sourcing` → `websiteAnalysis` (researcher) → `companyIntelligence` (intel_collector: dated, cited news) → `signalDetection` (signal_analyst: "undated or uncited content is never a signal") → `signalPositioning` (strategist: ties a cited signal to the offer) → `employeeEnrichment` (contact_finder: verified recipient) → `emailDrafting` (copywriter: "uses only cited facts").

### Sequence engine is a state machine
```json
{"id":"invite","action":"linkedin.invite","delayHours":0,
 "acceptanceDeadlineHours":336, "onCompleted":"li1", "onTimeout":"em1",
 "onUnavailable":{"next":"em1","afterHours":48}}
```
* The default path is a LinkedIn invite with no note. It waits up to 14 days, then falls back to a 4-step email sequence.
* When the invite is accepted, 4 LinkedIn messages go out on days 0, 3, 5 and 7.
* **Any reply on any channel ends cold outreach** and sends the lead to the "handle reply" step, which aims for a meeting. An opt-out sends them to suppression.
* The graph is stored as `workflow_nodes` and `workflow_edges` (with `sourceHandle`s such as completed, timeout, unavailable, reply and opt_out) and rendered with React Flow.

### Data, credits and limits
* **Own company/people data pool.** Admin endpoints include `/api/admin/data-pool/companies`, `…/grower` (a crawler that grows the pool) and `…/unmatched-titles` (job-title normalization). The targeting catalog uses **LinkedIn's industry taxonomy**, with provider `"clinchy"`. So they built and enriched their own database rather than renting Apollo per query.
* **Credits** are stored in milli-credits (`unitPriceMC`): company search 1,000, employee search 1,000, email enrichment 3,000.
* **Plans** are rows with `limits` and `featureFlags`: `clinchy_sourcing`, `mcp_api_access`, `ai_sequences`, `sentiment_analysis`, `smart_mailbox_rotation`, `hosted_mailboxes`, `export_csv`, `calendly_sync`. Trials have separate `trialLimits` (25 sourced leads, 25 emails/day, 5 LinkedIn invites/day).
* **LinkedIn safety:** per-account daily and weekly caps plus `linkedinRampFloorDays` (warm-up ramp), pause/resume, and "replace account" for leads.
* **Multi-business:** `/api/businesses` suggests agency or multi-brand support on higher tiers.
* **Reply intents** on the dashboard: Interested, Follow up, Not now, Other.

### Full API surface (for reference)
* **campaigns:** chat, generate, create, plan, strategies, setup/steps, source-leads, sourcing-status, lead-import, leads/bulk-add, drafts, message-templates, outreach-stats, start, sending-schedule, targeting-options, workspace
* **intelligence:** search, searches, companies, tasks
* **linkedin:** account (pause/resume), capacity, activity, connect-invites, connection-sessions
* **mailboxes:** CRUD, test, domain-health, hosted availability/options
* **other:** inbox/replies, suppression, offerings, social-proof, onboarding/gtm-strategy, billing plans/credits, notifications, announcements, mcp/connections, book (own booking pages), dashboard
* **admin:** bounces, data-pool, hosted-pool domains/inboxes, mailboxes, tasks, observability, users, impersonation

## 4. Gaps = your opportunity for a better version

1. **No CRM integrations** ("planned"). Ship HubSpot, Pipedrive and Zoho on day one. Zoho and Odoo are big in MENA.
2. **No WhatsApp.** In MENA, WhatsApp is the primary business channel. A compliant WhatsApp Business API step in sequences would be a real differentiator.
3. **Arabic-first.** Make Arabic and Gulf/Egyptian-dialect messaging, RTL UI and local data sources (Saudi CR, UAE trade licenses, Egyptian company registries) core features. Their copy is English-only.
4. **Card-required trial.** Offer a real free tier (e.g. 50 researched leads, no card) to beat them on acquisition.
5. **Shallow signals.** Go deeper on buying signals: hiring, funding, tenders/RFPs (Etimad in KSA), new branches, tech-stack changes, LinkedIn post engagement. Trigger campaigns automatically from them.
6. **Autonomous reply agent.** They only *draft* replies. Add an opt-in agent that handles objections and books the meeting itself, with guardrails and an approval queue.
7. **Deliverability.** Add built-in warm-up, inbox-placement tests, SPF/DKIM/DMARC checker and auto-pause on bounce spikes.
8. **Transparency.** Show where each fact in a research brief came from (cited sources), so users trust the personalization.
9. **Analytics.** Reply rate by angle, persona and channel, with A/B testing of messaging. Nothing about this is on their site.
10. **Polish.** Their copy has typos ("handle outreach", "research them"), pricing contradictions and repeated sections. A sharper product and site is an easy win.

## 5. Risks to know before building

* **LinkedIn automation breaks LinkedIn's User Agreement.** Accounts get restricted. Every tool in this space (Expandi, HeyReach, Clinchy) carries this risk. Mitigate with conservative limits, per-account proxies/residential IPs, or a vendor like Unipile. Tell users plainly.
* **Cold email law:** GDPR (EU contacts), Saudi PDPL, UAE PDPL, Egypt's data protection law and CAN-SPAM. You need opt-out handling, suppression lists and data-source records.
* **Don't copy their brand, copy text or design.** Clone the *idea and workflow* (which isn't protectable) and build your own identity.

## 6. Suggested stack for your version

| Concern | Pick |
|---|---|
| App | Next.js (App Router) + TypeScript + Tailwind + shadcn/ui |
| DB | Postgres (Neon or Supabase) + Drizzle ORM, pgvector for research memory |
| Auth | Better Auth (Google, LinkedIn, email) with organizations/teams |
| Jobs | Trigger.dev or Inngest (sequences, throttling, retries, cron) |
| LLM | Claude (Sonnet for research/writing, Haiku for classification/sentiment) |
| Research | Exa/Serper search + Firecrawl/Jina for site scraping |
| Lead data | Apollo / Prospeo / PDL API + email verifier (MillionVerifier/ZeroBounce) |
| Email | Gmail/Microsoft Graph OAuth + SMTP/IMAP, later hosted domains |
| LinkedIn | Unipile API (fastest) |
| WhatsApp | Meta WhatsApp Cloud API |
| Billing | Stripe (or Paymob/Tap for local MENA payments) |
| Observability | PostHog + Sentry |
| Agents | MCP server exposing find-leads / research / create-campaign tools |

## 7. Build order (MVP to v1)

1. **Onboarding:** enter website, scrape it, have the LLM extract offer, ICP and value props, and let the user edit them.
2. **Lead discovery + research briefs:** ICP becomes data-provider queries, then companies, contacts, verified emails, then a brief with cited sources and an angle.
3. **Campaign builder:** AI-generated plan (audience + 3–4 step sequence) with an approval screen.
4. **Email sending engine:** connected mailboxes, rotation, throttling, follow-ups, bounce/unsubscribe handling.
5. **Unified inbox:** IMAP/Graph sync, sentiment and intent classification, AI drafts, Calendly/Cal.com links.
6. **LinkedIn channel** via Unipile, with per-account limits.
7. **Differentiators:** WhatsApp, Arabic, CRM sync, signal triggers, autonomous reply agent, analytics/A-B.
8. **MCP server + public API.**
