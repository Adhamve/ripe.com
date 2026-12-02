// Request and response shapes for the public REST API (v1).
// The same Zod schemas validate requests and generate the OpenAPI document.
import { z } from "zod";
import { CALL_OUTCOME_KEYS, type CallOutcome } from "@/lib/sending/calls";
import { MailboxInputSchema } from "@/lib/sending/mailboxes";
import { CampaignPlanSchema, StepSchema } from "@/lib/campaigns/plan";
import { LEAD_STATUSES } from "@/lib/lead-status";

export const ErrorSchema = z.object({ error: z.string() }).meta({ id: "Error" });

export const WorkspaceSchema = z
  .object({
    id: z.string(),
    name: z.string(),
    slug: z.string().meta({ description: "Used in every workspace URL." }),
    industry: z.string().nullable(),
    organization: z.object({ id: z.string(), name: z.string(), plan: z.enum(["individual", "team"]) }),
    role: z.string().meta({ description: "Your role in the account: owner, manager, rep or caller." }),
  })
  .meta({ id: "Workspace" });

export const LeadStatusSchema = z.enum(LEAD_STATUSES).meta({ id: "LeadStatus" });

export const LeadSchema = z
  .object({
    id: z.string(),
    kind: z.enum(["business_contact", "homeowner"]),
    firstName: z.string(),
    lastName: z.string().nullable(),
    title: z.string().nullable(),
    email: z.string().nullable(),
    phone: z.string().nullable(),
    street: z.string().nullable(),
    city: z.string().nullable(),
    status: LeadStatusSchema,
    fitScore: z.number().int().nullable(),
    whyNow: z.string().nullable().meta({ description: "One-line reason to call now." }),
    nextStep: z.string().nullable(),
    source: z.string().meta({ description: "Where the lead came from: manual, sample, import, api." }),
    emailStatus: z.enum(["valid", "no_mx", "invalid", "unchecked"]).meta({ description: "Free check: format, and whether the domain receives mail." }),
    researchStatus: z.enum(["idle", "queued", "running", "done", "failed"]),
    fitReason: z.string().nullable(),
    createdAt: z.string().meta({ format: "date-time" }),
  })
  .meta({ id: "Lead" });

export const LeadImportSchema = z
  .object({
    csv: z.string().min(1).meta({ description: "CSV text with a header row. Common header spellings are recognized." }),
    kind: z.enum(["business_contact", "homeowner"]).default("business_contact"),
  })
  .meta({ id: "LeadImport" });

export const LeadImportResultSchema = z
  .object({
    added: z.number().int(),
    duplicates: z.number().int(),
    skippedDnc: z.number().int(),
    skippedEmpty: z.number().int(),
    emailIssues: z.number().int(),
    matched: z.array(z.string()),
    ignored: z.array(z.string()),
  })
  .meta({ id: "LeadImportResult" });

export const ResearchRequestSchema = z
  .object({ ids: z.array(z.string()).max(200).optional().meta({ description: "Leads to research. Leave out to research every business lead not researched yet." }) })
  .meta({ id: "ResearchRequest" });

export const FactSchema = z
  .object({
    id: z.string(),
    statement: z.string(),
    status: z.enum(["sourced", "confirmed", "inferred"]).meta({ description: "sourced: the quote was found word for word on the page. inferred: not verified, never used in messages." }),
    sourceLabel: z.string().nullable(),
    sourceUrl: z.string().nullable(),
    createdAt: z.string().meta({ format: "date-time" }),
  })
  .meta({ id: "Fact" });

export const DealSchema = z
  .object({
    id: z.string(),
    title: z.string(),
    stageKey: z.string(),
    personId: z.string().nullable(),
    companyId: z.string().nullable(),
    valueCents: z.number().int().nullable(),
    createdAt: z.string().meta({ format: "date-time" }),
  })
  .meta({ id: "Deal" });

export const DealUpdateSchema = z.object({ stageKey: z.string().min(1) }).meta({ id: "DealUpdate" });

export const LeadCreateSchema = z
  .object({
    kind: z.enum(["business_contact", "homeowner"]).default("business_contact"),
    firstName: z.string().trim().min(1),
    lastName: z.string().trim().optional(),
    title: z.string().trim().optional(),
    email: z.email().optional(),
    phone: z.string().trim().optional(),
    street: z.string().trim().optional(),
    city: z.string().trim().optional(),
    whyNow: z.string().trim().optional(),
    status: LeadStatusSchema.default("call_today"),
  })
  .meta({ id: "LeadCreate" });

export const LeadUpdateSchema = z
  .object({
    status: LeadStatusSchema.optional(),
    whyNow: z.string().trim().nullable().optional(),
    nextStep: z.string().trim().nullable().optional(),
  })
  .meta({ id: "LeadUpdate" });

export const CitationSchema = z
  .object({
    sourceId: z.string(),
    label: z.string(),
    page: z.number().int().nullable().optional(),
    url: z.string().nullable().optional(),
    quote: z.string().nullable().optional(),
  })
  .meta({ id: "Citation" });

export const EntryStatusSchema = z
  .enum(["confirmed", "sourced", "derived", "inferred"])
  .meta({
    id: "EntryStatus",
    description: "confirmed: a person wrote or approved it. sourced: stated in a source. derived: from best customers. inferred: an AI guess, never used in outreach.",
  });

export const PlaybookFieldSchema = z
  .object({
    key: z.string(),
    section: z.string(),
    label: z.string(),
    type: z.enum(["text", "longtext", "list", "items"]),
    required: z.boolean(),
    state: z.enum(["done", "confirm", "empty"]),
    entries: z.array(
      z.object({
        id: z.string(),
        value: z.union([z.string(), z.array(z.string()), z.record(z.string(), z.string())]),
        status: EntryStatusSchema,
        citations: z.array(CitationSchema),
      }),
    ),
  })
  .meta({ id: "PlaybookField" });

export const PlaybookSchema = z
  .object({
    readiness: z.object({
      percent: z.number().int(),
      requiredDone: z.number().int(),
      requiredTotal: z.number().int(),
      ready: z.boolean(),
    }),
    fields: z.array(PlaybookFieldSchema),
  })
  .meta({ id: "Playbook" });

export const PlaybookVersionSchema = z
  .object({
    version: z.number().int(),
    readiness: z.number().int(),
    note: z.string().nullable(),
    createdAt: z.string().meta({ format: "date-time" }),
    snapshot: z.record(z.string(), z.unknown()).meta({ description: "The published playbook. Inferred answers are never included." }),
  })
  .meta({ id: "PlaybookVersion" });

export const CampaignStepSchema = StepSchema.meta({ id: "CampaignStep" });
export const CampaignPlanApiSchema = CampaignPlanSchema.extend({ sequence: z.array(CampaignStepSchema).max(20) }).meta({
  id: "CampaignPlan",
  description: "The whole plan. The live map is drawn from it; changing it creates a new version.",
});

export const CampaignSchema = z
  .object({
    id: z.string(),
    name: z.string(),
    status: z.enum(["draft", "ready", "active", "paused", "done"]),
    playbookVersion: z.number().int(),
    revision: z.number().int(),
    plan: CampaignPlanApiSchema,
    updatedAt: z.string().meta({ format: "date-time" }),
  })
  .meta({ id: "Campaign" });

export const CampaignCreateSchema = z
  .object({ name: z.string().trim().min(2).max(120), goal: z.string().trim().min(5).max(300) })
  .meta({ id: "CampaignCreate" });

export const CampaignUpdateSchema = z
  .object({ name: z.string().trim().min(2).max(120).optional(), plan: CampaignPlanApiSchema.optional() })
  .meta({ id: "CampaignUpdate" });

export const MapNodeSchema = z
  .object({
    id: z.string(),
    stage: z.enum(["find", "research", "contact", "write", "reach", "converse"]),
    title: z.string(),
    detail: z.string(),
    uses: z.array(z.string()).meta({ description: "Playbook sections this step depends on." }),
    day: z.string().optional(),
    branch: z.string().optional(),
    warn: z.boolean().optional(),
  })
  .meta({ id: "MapNode" });

export const CampaignRevisionSchema = z
  .object({
    revision: z.number().int(),
    author: z.enum(["you", "ai", "system"]),
    summary: z.array(z.string()),
    playbookVersion: z.number().int(),
    createdAt: z.string().meta({ format: "date-time" }),
  })
  .meta({ id: "CampaignRevision" });

export const SourceSchema = z
  .object({
    id: z.string(),
    kind: z.enum(["website", "file", "note", "customer_site"]),
    title: z.string(),
    url: z.string().nullable(),
    pageCount: z.number().int().nullable(),
    charCount: z.number().int(),
    createdAt: z.string().meta({ format: "date-time" }),
  })
  .meta({ id: "Source" });

export const DraftCheckSchema = z
  .object({
    level: z.enum(["blocker", "warning"]).meta({ description: "A blocker must be fixed before approval; a warning needs a human look." }),
    message: z.string(),
  })
  .meta({ id: "DraftCheck" });

export const DraftSchema = z
  .object({
    id: z.string(),
    leadId: z.string(),
    stepId: z.string().meta({ description: "The plan step this message is for." }),
    channel: z.enum(["email", "call", "linkedin_message"]),
    subject: z.string().nullable(),
    body: z.string().meta({ description: "For calls, a brief for the caller: why now, opener, answers to objections, the ask." }),
    status: z.enum(["pending", "approved", "rejected"]),
    checks: z.array(DraftCheckSchema),
    edited: z.boolean().meta({ description: "True when a person changed the text. Edits teach later drafts." }),
    autoApproved: z.boolean(),
    factIds: z.array(z.string()).meta({ description: "Verified facts the message uses." }),
    model: z.string().nullable(),
    createdAt: z.string().meta({ format: "date-time" }),
    reviewedAt: z.string().nullable().meta({ format: "date-time" }),
  })
  .meta({ id: "Draft" });

export const DraftReviewSchema = z
  .object({
    action: z.enum(["approve", "reject"]),
    subject: z.string().max(200).optional().meta({ description: "Edited subject (emails only)." }),
    body: z.string().min(1).max(5000).optional().meta({ description: "Edited text. Checked again before approval." }),
  })
  .meta({ id: "DraftReview" });

export const EnrollRequestSchema = z
  .object({ ids: z.array(z.string()).max(1000).optional().meta({ description: "Leads to enroll. Leave out to enroll every lead not marked not interested." }) })
  .meta({ id: "EnrollRequest" });

export const MailboxSchema = z
  .object({
    id: z.string(),
    fromName: z.string(),
    fromEmail: z.string(),
    replyTo: z.string().nullable(),
    smtpHost: z.string(),
    smtpPort: z.number().int(),
    smtpSecure: z.boolean(),
    smtpUser: z.string().nullable(),
    hasPassword: z.boolean().meta({ description: "The password itself is stored encrypted and never returned." }),
    postalAddress: z.string(),
    dailyLimit: z.number().int(),
    timezone: z.string(),
    sendWindow: z.enum(["business", "always"]),
    status: z.enum(["untested", "ok", "error"]).meta({ description: "Campaigns can send only from a mailbox whose test passed (ok)." }),
    lastError: z.string().nullable(),
    lastTestedAt: z.string().nullable().meta({ format: "date-time" }),
    readsReplies: z.boolean().meta({ description: "True when IMAP is set up, so replies reach the Inbox." }),
    imapHost: z.string().nullable(),
    imapError: z.string().nullable(),
    lastSyncedAt: z.string().nullable().meta({ format: "date-time" }),
  })
  .meta({ id: "Mailbox" });

export const MailboxCreateSchema = MailboxInputSchema.meta({
  id: "MailboxCreate",
  description: "An SMTP mailbox. It is tested on creation by sending an email to you.",
});

export const LaunchRequestSchema = z
  .object({ mailboxId: z.string().optional().meta({ description: "Required when the plan has email on." }) })
  .meta({ id: "LaunchRequest" });

export const SendingStatsSchema = z
  .object({
    status: z.enum(["draft", "ready", "active", "paused", "done"]),
    mailboxId: z.string().nullable(),
    running: z.number().int().meta({ description: "Leads whose sequence is running." }),
    waiting: z.number().int().meta({ description: "Enrolled leads waiting for their drafts." }),
    finished: z.number().int(),
    stopped: z.number().int().meta({ description: "Stopped by an unsubscribe, a booking or a no." }),
    sent: z.number().int(),
    sentToday: z.number().int().meta({ description: "Emails sent in the last 24 hours." }),
    failed: z.number().int(),
    skipped: z.number().int(),
    callsDue: z.number().int(),
    callsDone: z.number().int(),
  })
  .meta({ id: "SendingStats" });

export const OutreachSchema = z
  .object({
    id: z.string(),
    leadId: z.string(),
    stepId: z.string(),
    channel: z.enum(["email", "call", "linkedin_invite", "linkedin_message"]),
    status: z.enum(["sending", "sent", "failed", "skipped", "due", "done"]),
    subject: z.string().nullable(),
    toEmail: z.string().nullable(),
    note: z.string().nullable().meta({ description: "Why a step was skipped or failed, or the caller's note." }),
    outcome: z.string().nullable(),
    dueAt: z.string().meta({ format: "date-time" }),
    doneAt: z.string().nullable().meta({ format: "date-time" }),
  })
  .meta({ id: "Outreach", description: "One sequence step that came due for a lead." });

export const CallOutcomeSchema = z.enum(CALL_OUTCOME_KEYS as [CallOutcome, ...CallOutcome[]]).meta({ id: "CallOutcome" });

export const DueCallSchema = z
  .object({
    id: z.string(),
    leadId: z.string(),
    name: z.string(),
    phone: z.string().nullable(),
    whyNow: z.string().nullable(),
    campaignId: z.string(),
    campaignName: z.string(),
    brief: z.string().nullable().meta({ description: "The call brief written for this step." }),
    dueAt: z.string().meta({ format: "date-time" }),
  })
  .meta({ id: "DueCall" });

export const CallLogSchema = z
  .object({ outcome: CallOutcomeSchema, note: z.string().max(2000).optional() })
  .meta({ id: "CallLog", description: "booked moves the deal to Meeting booked and stops the sequence; not_interested stops it." });

export const ReplyIntentSchema = z
  .enum(["interested", "question", "not_now", "not_interested", "unsubscribe", "wrong_person", "out_of_office", "bounce", "other"])
  .meta({ id: "ReplyIntent" });

export const ReplySchema = z
  .object({
    id: z.string(),
    leadId: z.string(),
    campaignId: z.string().nullable(),
    fromEmail: z.string(),
    subject: z.string().nullable(),
    text: z.string().meta({ description: "Their words only; the quoted thread is cut off." }),
    receivedAt: z.string().meta({ format: "date-time" }),
    intent: ReplyIntentSchema.nullable().meta({ description: "Null while the AI is still sorting it." }),
    intentReason: z.string().nullable(),
    draftReply: z.string().nullable().meta({ description: "An answer drafted from the playbook, for a person to review." }),
    status: z.enum(["open", "handled"]),
    sentReply: z.string().nullable(),
    sentAt: z.string().nullable().meta({ format: "date-time" }),
  })
  .meta({ id: "Reply" });

export const ReplyActionSchema = z
  .discriminatedUnion("action", [
    z.object({ action: z.literal("send"), body: z.string().min(2).max(5000) }),
    z.object({ action: z.literal("handled") }),
    z.object({ action: z.literal("reopen") }),
    z.object({ action: z.literal("intent"), intent: ReplyIntentSchema }),
  ])
  .meta({ id: "ReplyAction", description: "send: email your answer, threaded under theirs. intent: correct the AI; the lead is updated the same way." });

export const ReportSchema = z
  .object({
    campaigns: z.array(
      z.object({
        id: z.string(),
        name: z.string(),
        status: z.string(),
        enrolled: z.number().int(),
        emailed: z.number().int(),
        sent: z.number().int(),
        replies: z.number().int(),
        replyRate: z.number().meta({ description: "Percent of emailed leads who replied." }),
        positive: z.number().int(),
        positiveRate: z.number(),
        meetings: z.number().int(),
        unsubscribed: z.number().int(),
        bounced: z.number().int(),
        calls: z.number().int(),
        connects: z.number().int(),
      }),
    ),
    team: z.array(
      z.object({
        userId: z.string(),
        name: z.string(),
        calls: z.number().int(),
        connects: z.number().int(),
        connectRate: z.number(),
        booked: z.number().int(),
        answered: z.number().int(),
      }),
    ),
  })
  .meta({ id: "Report" });
