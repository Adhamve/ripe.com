import { z } from "zod";
import { APP_NAME } from "@/lib/brand";
import "./schemas"; // registers every schema with an id in z.globalRegistry

const ref = (id: string) => ({ $ref: `#/components/schemas/${id}` });
const arrayOf = (id: string) => ({ type: "array", items: ref(id) });
const ok = (description: string, schema: object) => ({ description, content: { "application/json": { schema } } });
const err = (description: string) => ok(description, ref("Error"));

const slugParam = { name: "slug", in: "path", required: true, description: "Workspace slug, e.g. summit-roofing-k3f9.", schema: { type: "string" } };
const idParam = { name: "id", in: "path", required: true, schema: { type: "string" } };
const common = {
  "401": err("Not signed in."),
  "404": err("Workspace not found, or you aren't a member of it."),
};

/** The OpenAPI 3.1 document for /api/v1, built from the Zod schemas in ./schemas. */
export function buildOpenApi() {
  const { schemas } = z.toJSONSchema(z.globalRegistry, { uri: (id) => `#/components/schemas/${id}` }) as {
    schemas: Record<string, Record<string, unknown>>;
  };
  for (const s of Object.values(schemas)) delete s.$schema;

  return {
    openapi: "3.1.0",
    info: {
      title: `${APP_NAME} API`,
      version: "1.0.0",
      description: [
        "REST API for workspaces, leads, the Sales Playbook, campaigns, message drafts, sending, calls, the inbox and reports.",
        "",
        "**Authentication:** sign in to the app in this browser first. Requests use your session cookie, so \"Try it out\" works here directly. API keys for server-to-server use are planned.",
        "",
        "**Permissions** follow your role: owners and managers can do everything below, reps can read and create leads, callers can read and update leads.",
      ].join("\n"),
    },
    servers: [{ url: "/api/v1" }],
    tags: [
      { name: "Workspaces", description: "One workspace per client (Team plan) or per company (Individual plan)." },
      { name: "Leads", description: "People to call or write to. Status changes are logged in the lead's history." },
      { name: "Pipeline", description: "Deals by stage: new lead, contacted, meeting booked, won, lost." },
      { name: "Playbook", description: "What the company taught the AI during orientation, with a source on every answer." },
      { name: "Campaigns", description: "Plans built on the published playbook. Every change is a new version; the map is drawn from the plan." },
      { name: "Drafts", description: "Messages and call briefs written for each enrolled lead. Nothing goes out until it is approved." },
      { name: "Sending", description: "Mailboxes and running sequences. Emails go out on schedule within daily limits; every email has a postal address and an unsubscribe link." },
      { name: "Calls", description: "The call queue for human callers, and call outcomes." },
      { name: "Inbox", description: "Replies from leads, sorted by intent, with drafted answers." },
      { name: "Reports", description: "Results per campaign and per person." },
    ],
    security: [{ sessionCookie: [] }],
    paths: {
      "/workspaces": {
        get: { tags: ["Workspaces"], summary: "List your workspaces", responses: { "200": ok("Workspaces you can open.", arrayOf("Workspace")), "401": common["401"] } },
      },
      "/workspaces/{slug}/leads": {
        get: {
          tags: ["Leads"],
          summary: "List leads",
          parameters: [slugParam, { name: "status", in: "query", required: false, description: "Only leads with this status.", schema: ref("LeadStatus") }],
          responses: { "200": ok("Leads, highest fit first.", arrayOf("Lead")), "400": err("Unknown status."), ...common },
        },
        post: {
          tags: ["Leads"],
          summary: "Add a lead",
          parameters: [slugParam],
          requestBody: { required: true, content: { "application/json": { schema: ref("LeadCreate") } } },
          responses: { "201": ok("The new lead.", ref("Lead")), "400": err("Invalid body."), "403": err("Your role can't add leads."), ...common },
        },
      },
      "/workspaces/{slug}/leads/{id}": {
        get: { tags: ["Leads"], summary: "Get a lead", parameters: [slugParam, idParam], responses: { "200": ok("The lead.", ref("Lead")), ...common } },
        patch: {
          tags: ["Leads"],
          summary: "Update a lead",
          description: "Change the status, why-now line or next step. A status change is recorded in the lead's activity history.",
          parameters: [slugParam, idParam],
          requestBody: { required: true, content: { "application/json": { schema: ref("LeadUpdate") } } },
          responses: { "200": ok("The updated lead.", ref("Lead")), "400": err("Invalid body."), "403": err("Your role can't change leads."), ...common },
        },
      },
      "/workspaces/{slug}/leads/import": {
        post: {
          tags: ["Leads"],
          summary: "Import leads from CSV",
          description: "Duplicates (same email) and do-not-contact companies are skipped. Every email gets a free check (format and mail domain).",
          parameters: [slugParam],
          requestBody: { required: true, content: { "application/json": { schema: ref("LeadImport") } } },
          responses: { "201": ok("What was imported and skipped.", ref("LeadImportResult")), "400": err("Unreadable CSV."), "403": err("Your role can't import leads."), ...common },
        },
      },
      "/workspaces/{slug}/leads/research": {
        post: {
          tags: ["Leads"],
          summary: "Research leads",
          description: "Queues leads for background research: the company website is read, facts are kept only when their quote is found on the page, and fit and why-now are set.",
          parameters: [slugParam],
          requestBody: { required: false, content: { "application/json": { schema: ref("ResearchRequest") } } },
          responses: { "202": ok("How many leads were queued.", { type: "object", properties: { queued: { type: "integer" } } }), "409": err("AI is off."), ...common },
        },
      },
      "/workspaces/{slug}/leads/{id}/facts": {
        get: { tags: ["Leads"], summary: "List a lead's facts", parameters: [slugParam, idParam], responses: { "200": ok("Facts with their sources.", arrayOf("Fact")), ...common } },
      },
      "/workspaces/{slug}/deals": {
        get: { tags: ["Pipeline"], summary: "List deals", parameters: [slugParam], responses: { "200": ok("Every deal in the pipeline.", arrayOf("Deal")), ...common } },
      },
      "/workspaces/{slug}/deals/{id}": {
        patch: {
          tags: ["Pipeline"],
          summary: "Move a deal",
          parameters: [slugParam, idParam],
          requestBody: { required: true, content: { "application/json": { schema: ref("DealUpdate") } } },
          responses: { "200": ok("The moved deal.", ref("Deal")), "400": err("Unknown stage."), ...common },
        },
      },
      "/workspaces/{slug}/playbook": {
        get: { tags: ["Playbook"], summary: "Get the working playbook", parameters: [slugParam], responses: { "200": ok("Readiness and every field with its answers and sources.", ref("Playbook")), ...common } },
      },
      "/workspaces/{slug}/playbook/versions/latest": {
        get: {
          tags: ["Playbook"],
          summary: "Get the published playbook",
          description: "The live version campaigns use. Inferred answers are never included.",
          parameters: [slugParam],
          responses: { "200": ok("The latest published version.", ref("PlaybookVersion")), ...common },
        },
      },
      "/workspaces/{slug}/campaigns": {
        get: { tags: ["Campaigns"], summary: "List campaigns", parameters: [slugParam], responses: { "200": ok("Campaigns, most recently changed first.", arrayOf("Campaign")), ...common } },
        post: {
          tags: ["Campaigns"],
          summary: "Start a campaign",
          description: "Builds a first plan from the published playbook: email-first, aimed at the ideal customers.",
          parameters: [slugParam],
          requestBody: { required: true, content: { "application/json": { schema: ref("CampaignCreate") } } },
          responses: { "201": ok("The new campaign.", ref("Campaign")), "400": err("Invalid body."), "403": err("Your role can't create campaigns."), "409": err("No published playbook yet."), ...common },
        },
      },
      "/workspaces/{slug}/campaigns/{id}": {
        get: { tags: ["Campaigns"], summary: "Get a campaign", parameters: [slugParam, idParam], responses: { "200": ok("The campaign with its current plan.", ref("Campaign")), ...common } },
        patch: {
          tags: ["Campaigns"],
          summary: "Rename or change the plan",
          description: "Send the whole plan. It is validated, cleaned (no steps on channels that are off, no LinkedIn for homeowners) and saved as a new version. An approved campaign goes back to draft.",
          parameters: [slugParam, idParam],
          requestBody: { required: true, content: { "application/json": { schema: ref("CampaignUpdate") } } },
          responses: { "200": ok("The updated campaign.", ref("Campaign")), "400": err("Invalid plan."), "403": err("Your role can't edit campaigns."), ...common },
        },
      },
      "/workspaces/{slug}/campaigns/{id}/map": {
        get: { tags: ["Campaigns"], summary: "Get the live map", parameters: [slugParam, idParam], responses: { "200": ok("Map steps in stage order, drawn from the plan.", arrayOf("MapNode")), ...common } },
      },
      "/workspaces/{slug}/campaigns/{id}/revisions": {
        get: { tags: ["Campaigns"], summary: "List plan versions", parameters: [slugParam, idParam], responses: { "200": ok("Every version with a summary of what changed.", arrayOf("CampaignRevision")), ...common } },
      },
      "/workspaces/{slug}/campaigns/{id}/leads": {
        post: {
          tags: ["Campaigns"],
          summary: "Enroll leads",
          description: "Adds leads to the campaign. Leads already enrolled or marked not interested are skipped.",
          parameters: [slugParam, idParam],
          requestBody: { required: false, content: { "application/json": { schema: ref("EnrollRequest") } } },
          responses: { "200": ok("How many leads were enrolled.", { type: "object", properties: { enrolled: { type: "integer" } } }), "403": err("Your role can't edit campaigns."), ...common },
        },
      },
      "/workspaces/{slug}/campaigns/{id}/drafts/write": {
        post: {
          tags: ["Drafts"],
          summary: "Write drafts",
          description:
            "Queues every enrolled lead for writing: one draft per plan step (emails, call briefs, LinkedIn messages), using only verified facts and the published playbook. Each draft is checked automatically; one with a blocker, an invented number or a near-repeat of an earlier message is rewritten once before it reaches review.",
          parameters: [slugParam, idParam],
          responses: { "202": ok("How many leads were queued.", { type: "object", properties: { queued: { type: "integer" } } }), "403": err("Your role can't edit campaigns."), "409": err("AI is off."), ...common },
        },
      },
      "/workspaces/{slug}/campaigns/{id}/drafts": {
        get: {
          tags: ["Drafts"],
          summary: "List drafts",
          parameters: [slugParam, idParam, { name: "status", in: "query", required: false, schema: { type: "string", enum: ["pending", "approved", "rejected"] } }],
          responses: { "200": ok("Drafts grouped by lead, oldest first.", arrayOf("Draft")), "400": err("Unknown status."), ...common },
        },
      },
      "/workspaces/{slug}/campaigns/{id}/drafts/{draftId}": {
        patch: {
          tags: ["Drafts"],
          summary: "Approve or reject a draft",
          description: "Approve as written, approve with edits (the edited text is checked again first), or reject. Owners and managers only.",
          parameters: [slugParam, idParam, { name: "draftId", in: "path", required: true, schema: { type: "string" } }],
          requestBody: { required: true, content: { "application/json": { schema: ref("DraftReview") } } },
          responses: {
            "200": ok("The reviewed draft.", ref("Draft")),
            "400": err("Invalid body."),
            "403": err("Only owners and managers can approve messages."),
            "409": err("The draft was already reviewed."),
            "422": ok("The edited text has blockers; nothing was approved.", { type: "object", properties: { error: { type: "string" }, blockers: { type: "array", items: { type: "string" } } } }),
            ...common,
          },
        },
      },
      "/workspaces/{slug}/mailboxes": {
        get: { tags: ["Sending"], summary: "List mailboxes", parameters: [slugParam], responses: { "200": ok("Mailboxes, without passwords.", arrayOf("Mailbox")), ...common } },
        post: {
          tags: ["Sending"],
          summary: "Connect a mailbox",
          description: "Saves the mailbox (password encrypted), logs in and sends a test email to you. Owners and managers only.",
          parameters: [slugParam],
          requestBody: { required: true, content: { "application/json": { schema: ref("MailboxCreate") } } },
          responses: { "201": ok("The mailbox, with the test result in status and lastError.", ref("Mailbox")), "400": err("Invalid body."), "403": err("Only owners and managers can manage mailboxes."), ...common },
        },
      },
      "/workspaces/{slug}/campaigns/{id}/launch": {
        post: {
          tags: ["Sending"],
          summary: "Start or resume sending",
          description: "Needs an approved plan, at least one enrolled lead and, when email is on, a mailbox whose test passed. Each lead starts once its drafts are written; only approved drafts are sent.",
          parameters: [slugParam, idParam],
          requestBody: { required: false, content: { "application/json": { schema: ref("LaunchRequest") } } },
          responses: {
            "200": ok("Sending stats after launch.", ref("SendingStats")),
            "403": err("Only owners and managers can start sending."),
            "409": ok("Not ready to send.", { type: "object", properties: { error: { type: "string" }, problems: { type: "array", items: { type: "string" } } } }),
            ...common,
          },
        },
      },
      "/workspaces/{slug}/campaigns/{id}/pause": {
        post: { tags: ["Sending"], summary: "Pause sending", parameters: [slugParam, idParam], responses: { "200": ok("Sending stats.", ref("SendingStats")), "403": err("Only owners and managers can pause sending."), ...common } },
      },
      "/workspaces/{slug}/campaigns/{id}/sending": {
        get: { tags: ["Sending"], summary: "Get sending stats", parameters: [slugParam, idParam], responses: { "200": ok("What the sequence has done so far.", ref("SendingStats")), ...common } },
      },
      "/workspaces/{slug}/campaigns/{id}/outreach": {
        get: {
          tags: ["Sending"],
          summary: "List sequence steps that ran",
          description: "Every email sent, failed or skipped, and every call queued or logged, newest first.",
          parameters: [slugParam, idParam],
          responses: { "200": ok("Steps that came due.", arrayOf("Outreach")), ...common },
        },
      },
      "/workspaces/{slug}/calls": {
        get: { tags: ["Calls"], summary: "List calls due now", parameters: [slugParam], responses: { "200": ok("The call queue, oldest first.", arrayOf("DueCall")), ...common } },
      },
      "/workspaces/{slug}/calls/{id}": {
        post: {
          tags: ["Calls"],
          summary: "Log a call",
          parameters: [slugParam, idParam],
          requestBody: { required: true, content: { "application/json": { schema: ref("CallLog") } } },
          responses: { "200": ok("Logged.", { type: "object", properties: { ok: { type: "boolean" } } }), "400": err("Invalid body."), "409": err("Already logged."), ...common },
        },
      },
      "/workspaces/{slug}/replies": {
        get: {
          tags: ["Inbox"],
          summary: "List replies",
          description: "Replies from leads, read from each mailbox over IMAP about once a minute. A reply stops the lead's follow-ups; the AI sorts it by intent and drafts an answer.",
          parameters: [slugParam, { name: "status", in: "query", required: false, schema: { type: "string", enum: ["open", "handled"], default: "open" } }],
          responses: { "200": ok("Replies, newest first.", arrayOf("Reply")), ...common },
        },
      },
      "/workspaces/{slug}/replies/{id}": {
        post: {
          tags: ["Inbox"],
          summary: "Answer or update a reply",
          parameters: [slugParam, idParam],
          requestBody: { required: true, content: { "application/json": { schema: ref("ReplyAction") } } },
          responses: { "200": ok("The updated reply.", ref("Reply")), "400": err("Invalid body."), "409": err("Couldn't send (for example, they unsubscribed)."), ...common },
        },
      },
      "/workspaces/{slug}/reports": {
        get: { tags: ["Reports"], summary: "Get reports", description: "Results per campaign (all time) and per person (last 30 days).", parameters: [slugParam], responses: { "200": ok("Campaign and team results.", ref("Report")), ...common } },
      },
      "/workspaces/{slug}/sources": {
        get: { tags: ["Playbook"], summary: "List sources", parameters: [slugParam], responses: { "200": ok("Website pages, documents and notes.", arrayOf("Source")), ...common } },
      },
    },
    components: {
      schemas,
      securitySchemes: {
        sessionCookie: { type: "apiKey", in: "cookie", name: "better-auth.session_token", description: "Set when you sign in to the app." },
      },
    },
  };
}
