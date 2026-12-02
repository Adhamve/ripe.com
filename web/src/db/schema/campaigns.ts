// Campaigns: a plan (JSON, validated by CampaignPlanSchema) pinned to a published playbook version,
// with every change kept as a revision.
import { index, integer, jsonb, pgEnum, pgTable, text, timestamp, uniqueIndex } from "drizzle-orm/pg-core";
import type { CampaignPlan } from "../../lib/campaigns/plan";
import { user } from "./auth";
import { workspace } from "./crm";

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
