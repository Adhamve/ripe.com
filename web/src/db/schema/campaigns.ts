// Campaigns: a plan (JSON, validated by CampaignPlanSchema) pinned to a published playbook version,
// with every change kept as a revision.
import { index, integer, jsonb, pgEnum, pgTable, text, timestamp, uniqueIndex } from "drizzle-orm/pg-core";
import type { CampaignPlan } from "../../lib/campaigns/plan";
import { user } from "./auth";
import { person, workspace } from "./crm";

const id = () =>
  text("id")
    .primaryKey()
    .$defaultFn(() => crypto.randomUUID());
const createdAt = () => timestamp("created_at", { withTimezone: true }).notNull().defaultNow();

export const campaignStatus = pgEnum("campaign_status", ["draft", "ready", "active", "paused", "done"]);

export const campaign = pgTable(
  "campaign",
  {
    id: id(),
    workspaceId: text("workspace_id")
      .notNull()
      .references(() => workspace.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    status: campaignStatus("status").notNull().default("draft"),
    playbookVersion: integer("playbook_version").notNull(),
    plan: jsonb("plan").$type<CampaignPlan>().notNull(),
    revision: integer("revision").notNull().default(1),
    approvedAt: timestamp("approved_at", { withTimezone: true }),
    approvedById: text("approved_by_id").references(() => user.id, { onDelete: "set null" }),
    // The mailbox emails go out from (set at launch). A plain id: the mailbox table references campaign tables.
    mailboxId: text("mailbox_id"),
    launchedAt: timestamp("launched_at", { withTimezone: true }),
    createdById: text("created_by_id").references(() => user.id, { onDelete: "set null" }),
    createdAt: createdAt(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  (t) => [index("campaign_ws_idx").on(t.workspaceId, t.updatedAt)],
);

export const campaignRevision = pgTable(
  "campaign_revision",
  {
    id: id(),
    campaignId: text("campaign_id")
      .notNull()
      .references(() => campaign.id, { onDelete: "cascade" }),
    revision: integer("revision").notNull(),
    plan: jsonb("plan").$type<CampaignPlan>().notNull(),
    playbookVersion: integer("playbook_version").notNull(),
    summary: jsonb("summary").$type<string[]>().notNull().default([]),
    author: text("author").notNull(), // "you" | "ai" | "system"
    createdById: text("created_by_id").references(() => user.id, { onDelete: "set null" }),
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex("campaign_revision_unique").on(t.campaignId, t.revision)],
);

// A lead enrolled in a campaign. Drafts are written per enrolled lead and sequence step.
export const campaignLead = pgTable(
  "campaign_lead",
  {
    id: id(),
    campaignId: text("campaign_id")
      .notNull()
      .references(() => campaign.id, { onDelete: "cascade" }),
    personId: text("person_id")
      .notNull()
      .references(() => person.id, { onDelete: "cascade" }),
    // Writing: "enrolled" | "queued" | "writing" | "written" | "failed"
    status: text("status").notNull().default("enrolled"),
    error: text("error"),
    // Sequence: "not_started" | "active" | "finished" | "stopped"
    sequenceStatus: text("sequence_status").notNull().default("not_started"),
    // Why a sequence stopped: "replied" | "unsubscribed" | "booked" | "not_interested" | "bounced" | "removed"
    stopReason: text("stop_reason"),
    startedAt: timestamp("started_at", { withTimezone: true }),
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex("campaign_lead_unique").on(t.campaignId, t.personId)],
);

export type DraftCheck = { level: "warning" | "blocker"; message: string };

export const messageDraft = pgTable(
  "message_draft",
  {
    id: id(),
    campaignId: text("campaign_id")
      .notNull()
      .references(() => campaign.id, { onDelete: "cascade" }),
    personId: text("person_id")
      .notNull()
      .references(() => person.id, { onDelete: "cascade" }),
    stepId: text("step_id").notNull(),
    channel: text("channel").notNull(), // "email" | "call" | "linkedin_message" | "linkedin_invite"
    subject: text("subject"),
    body: text("body").notNull(),
    // What the AI first wrote, kept so edits can teach the writer.
    originalSubject: text("original_subject"),
    originalBody: text("original_body").notNull(),
    // "pending" | "approved" | "rejected"
    status: text("status").notNull().default("pending"),
    checks: jsonb("checks").$type<DraftCheck[]>().notNull().default([]),
    factIds: jsonb("fact_ids").$type<string[]>().notNull().default([]),
    playbookVersion: integer("playbook_version").notNull(),
    model: text("model"),
    autoApproved: integer("auto_approved").notNull().default(0),
    reviewedById: text("reviewed_by_id").references(() => user.id, { onDelete: "set null" }),
    reviewedAt: timestamp("reviewed_at", { withTimezone: true }),
    createdAt: createdAt(),
  },
  (t) => [
    uniqueIndex("message_draft_unique").on(t.campaignId, t.personId, t.stepId),
    index("message_draft_status_idx").on(t.campaignId, t.status),
  ],
);

export const campaignMessage = pgTable(
  "campaign_message",
  {
    id: id(),
    campaignId: text("campaign_id")
      .notNull()
      .references(() => campaign.id, { onDelete: "cascade" }),
    role: text("role").notNull(), // "user" | "assistant"
    content: text("content").notNull(),
    revision: integer("revision"),
    createdById: text("created_by_id").references(() => user.id, { onDelete: "set null" }),
    createdAt: createdAt(),
  },
  (t) => [index("campaign_message_idx").on(t.campaignId, t.createdAt)],
);
