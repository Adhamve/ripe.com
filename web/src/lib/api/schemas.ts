// Request and response shapes for the public REST API (v1).
// The same Zod schemas validate requests and generate the OpenAPI document.
import { z } from "zod";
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
