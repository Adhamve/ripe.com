// CRM data model. Everything belongs to a workspace (one per client for agencies,
// one per company on the Individual plan), and every workspace belongs to an organization.
import { relations } from "drizzle-orm";
import {
  boolean,
  index,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
} from "drizzle-orm/pg-core";
import { organization, user } from "./auth";

const id = () =>
  text("id")
    .primaryKey()
    .$defaultFn(() => crypto.randomUUID());
const createdAt = () => timestamp("created_at", { withTimezone: true }).notNull().defaultNow();
const updatedAt = () =>
  timestamp("updated_at", { withTimezone: true })
    .notNull()
    .defaultNow()
    .$onUpdate(() => new Date());

export const leadStatus = pgEnum("lead_status", [
  "new",
  "call_today",
  "no_answer",
  "call_back",
  "booked",
  "not_interested",
]);

export const leadKind = pgEnum("lead_kind", ["business_contact", "homeowner"]);

export const activityType = pgEnum("activity_type", [
  "call",
  "email",
  "note",
  "meeting",
  "status_change",
  "task",
]);

// sourced: came from a named source. confirmed: a person confirmed it. inferred: AI guess.
// Only sourced or confirmed facts may appear in outreach.
export const factStatus = pgEnum("fact_status", ["sourced", "confirmed", "inferred"]);

export const workspace = pgTable(
  "workspace",
  {
    id: id(),
    organizationId: text("organization_id")
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    slug: text("slug").notNull().unique(),
    industry: text("industry"),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [index("workspace_org_idx").on(t.organizationId)],
);

export const pipelineStage = pgTable(
  "pipeline_stage",
  {
    id: id(),
    workspaceId: text("workspace_id")
      .notNull()
      .references(() => workspace.id, { onDelete: "cascade" }),
    key: text("key").notNull(),
    label: text("label").notNull(),
    color: text("color").notNull(),
    position: integer("position").notNull(),
    isWon: boolean("is_won").notNull().default(false),
    isLost: boolean("is_lost").notNull().default(false),
  },
  (t) => [uniqueIndex("pipeline_stage_ws_key").on(t.workspaceId, t.key)],
);

export const company = pgTable(
  "company",
  {
    id: id(),
    workspaceId: text("workspace_id")
      .notNull()
      .references(() => workspace.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    domain: text("domain"),
    industry: text("industry"),
    employeeCount: integer("employee_count"),
    city: text("city"),
    region: text("region"),
    country: text("country"),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [index("company_ws_idx").on(t.workspaceId)],
);

// A person is a lead: a business contact or a homeowner.
export const person = pgTable(
  "person",
  {
    id: id(),
    workspaceId: text("workspace_id")
      .notNull()
      .references(() => workspace.id, { onDelete: "cascade" }),
    companyId: text("company_id").references(() => company.id, { onDelete: "set null" }),
    kind: leadKind("kind").notNull().default("business_contact"),
    firstName: text("first_name").notNull(),
    lastName: text("last_name"),
    title: text("title"),
    email: text("email"),
    phone: text("phone"),
    street: text("street"),
    city: text("city"),
    region: text("region"),
    postalCode: text("postal_code"),
    country: text("country"),
    status: leadStatus("status").notNull().default("new"),
    fitScore: integer("fit_score"),
    whyNow: text("why_now"),
    nextStep: text("next_step"),
    nextStepAt: timestamp("next_step_at", { withTimezone: true }),
    ownerId: text("owner_id").references(() => user.id, { onDelete: "set null" }),
    source: text("source").notNull().default("manual"),
    // Free email check: "valid" (format ok, domain receives mail), "no_mx", "invalid", "unchecked".
    emailStatus: text("email_status").notNull().default("unchecked"),
    // Lead research: "idle" | "queued" | "running" | "done" | "failed".
    researchStatus: text("research_status").notNull().default("idle"),
    researchError: text("research_error"),
    researchedAt: timestamp("researched_at", { withTimezone: true }),
    fitReason: text("fit_reason"),
    // Set when the person unsubscribes. They are never emailed again from this workspace.
    unsubscribedAt: timestamp("unsubscribed_at", { withTimezone: true }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [index("person_ws_status_idx").on(t.workspaceId, t.status), index("person_ws_email_idx").on(t.workspaceId, t.email)],
);

export const deal = pgTable(
  "deal",
  {
    id: id(),
    workspaceId: text("workspace_id")
      .notNull()
      .references(() => workspace.id, { onDelete: "cascade" }),
    personId: text("person_id").references(() => person.id, { onDelete: "cascade" }),
    companyId: text("company_id").references(() => company.id, { onDelete: "set null" }),
    title: text("title").notNull(),
    stageKey: text("stage_key").notNull(),
    valueCents: integer("value_cents"),
    ownerId: text("owner_id").references(() => user.id, { onDelete: "set null" }),
    closedAt: timestamp("closed_at", { withTimezone: true }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [index("deal_ws_stage_idx").on(t.workspaceId, t.stageKey)],
);

export const activity = pgTable(
  "activity",
  {
    id: id(),
    workspaceId: text("workspace_id")
      .notNull()
      .references(() => workspace.id, { onDelete: "cascade" }),
    personId: text("person_id").references(() => person.id, { onDelete: "cascade" }),
    dealId: text("deal_id").references(() => deal.id, { onDelete: "set null" }),
    actorId: text("actor_id").references(() => user.id, { onDelete: "set null" }),
    type: activityType("type").notNull(),
    outcome: text("outcome"),
    body: text("body"),
    metadata: jsonb("metadata").$type<Record<string, unknown>>(),
    occurredAt: timestamp("occurred_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("activity_person_idx").on(t.personId, t.occurredAt)],
);

export const task = pgTable(
  "task",
  {
    id: id(),
    workspaceId: text("workspace_id")
      .notNull()
      .references(() => workspace.id, { onDelete: "cascade" }),
    personId: text("person_id").references(() => person.id, { onDelete: "cascade" }),
    dealId: text("deal_id").references(() => deal.id, { onDelete: "set null" }),
    assigneeId: text("assignee_id").references(() => user.id, { onDelete: "set null" }),
    createdById: text("created_by_id").references(() => user.id, { onDelete: "set null" }),
    title: text("title").notNull(),
    dueAt: timestamp("due_at", { withTimezone: true }),
    completedAt: timestamp("completed_at", { withTimezone: true }),
    createdAt: createdAt(),
  },
  (t) => [index("task_assignee_idx").on(t.assigneeId, t.dueAt)],
);

// Evidence behind "why now" and every claim the writer may use.
export const fact = pgTable(
  "fact",
  {
    id: id(),
    workspaceId: text("workspace_id")
      .notNull()
      .references(() => workspace.id, { onDelete: "cascade" }),
    personId: text("person_id").references(() => person.id, { onDelete: "cascade" }),
    companyId: text("company_id").references(() => company.id, { onDelete: "cascade" }),
    statement: text("statement").notNull(),
    sourceLabel: text("source_label"),
    sourceUrl: text("source_url"),
    observedAt: timestamp("observed_at", { withTimezone: true }),
    status: factStatus("status").notNull().default("inferred"),
    createdAt: createdAt(),
  },
  (t) => [index("fact_person_idx").on(t.personId), index("fact_company_idx").on(t.companyId)],
);

export const workspaceRelations = relations(workspace, ({ one, many }) => ({
  organization: one(organization, { fields: [workspace.organizationId], references: [organization.id] }),
  people: many(person),
  companies: many(company),
  stages: many(pipelineStage),
}));

export const personRelations = relations(person, ({ one, many }) => ({
  workspace: one(workspace, { fields: [person.workspaceId], references: [workspace.id] }),
  company: one(company, { fields: [person.companyId], references: [company.id] }),
  owner: one(user, { fields: [person.ownerId], references: [user.id] }),
  activities: many(activity),
  facts: many(fact),
}));

export const companyRelations = relations(company, ({ one, many }) => ({
  workspace: one(workspace, { fields: [company.workspaceId], references: [workspace.id] }),
  people: many(person),
  facts: many(fact),
}));

export const activityRelations = relations(activity, ({ one }) => ({
  person: one(person, { fields: [activity.personId], references: [person.id] }),
  actor: one(user, { fields: [activity.actorId], references: [user.id] }),
}));

export const factRelations = relations(fact, ({ one }) => ({
  person: one(person, { fields: [fact.personId], references: [person.id] }),
  company: one(company, { fields: [fact.companyId], references: [company.id] }),
}));

export const pipelineStageRelations = relations(pipelineStage, ({ one }) => ({
  workspace: one(workspace, { fields: [pipelineStage.workspaceId], references: [workspace.id] }),
}));
