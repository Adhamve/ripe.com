// Orientation: the company's sources and the versioned Sales Playbook built from them.
import { index, integer, jsonb, pgEnum, pgTable, text, timestamp, uniqueIndex } from "drizzle-orm/pg-core";
import { user } from "./auth";
import { workspace } from "./crm";

const id = () =>
  text("id")
    .primaryKey()
    .$defaultFn(() => crypto.randomUUID());
const createdAt = () => timestamp("created_at", { withTimezone: true }).notNull().defaultNow();

export const sourceKind = pgEnum("source_kind", ["website", "file", "note", "customer_site"]);
export const sourceStatus = pgEnum("source_status", ["ready", "failed"]);

// confirmed: a person wrote or approved it. sourced: stated in a source, with a citation.
// derived: worked out from the best customers. inferred: an AI guess that still needs a person.
// Only confirmed, sourced and derived values count toward readiness or reach outreach.
export const entryStatus = pgEnum("entry_status", ["confirmed", "sourced", "derived", "inferred"]);

export type Citation = {
  sourceId: string;
  label: string;
  page?: number | null;
  url?: string | null;
  quote?: string | null;
};

export type EntryValue = string | string[] | Record<string, string>;

export const sourceDocument = pgTable(
  "source_document",
  {
    id: id(),
    workspaceId: text("workspace_id")
      .notNull()
      .references(() => workspace.id, { onDelete: "cascade" }),
    kind: sourceKind("kind").notNull(),
    title: text("title").notNull(),
    url: text("url"),
    fileName: text("file_name"),
    mimeType: text("mime_type"),
    pageCount: integer("page_count"),
    content: text("content").notNull().default(""),
    charCount: integer("char_count").notNull().default(0),
    truncated: integer("truncated").notNull().default(0),
    status: sourceStatus("status").notNull().default("ready"),
    error: text("error"),
    createdById: text("created_by_id").references(() => user.id, { onDelete: "set null" }),
    createdAt: createdAt(),
  },
  (t) => [index("source_ws_idx").on(t.workspaceId, t.kind)],
);

export const playbookEntry = pgTable(
  "playbook_entry",
  {
    id: id(),
    workspaceId: text("workspace_id")
      .notNull()
      .references(() => workspace.id, { onDelete: "cascade" }),
    fieldKey: text("field_key").notNull(),
    value: jsonb("value").$type<EntryValue>().notNull(),
    position: integer("position").notNull().default(0),
    status: entryStatus("status").notNull(),
    citations: jsonb("citations").$type<Citation[]>().notNull().default([]),
    updatedById: text("updated_by_id").references(() => user.id, { onDelete: "set null" }),
    createdAt: createdAt(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  (t) => [index("entry_ws_field_idx").on(t.workspaceId, t.fieldKey)],
);

export const playbookVersion = pgTable(
  "playbook_version",
  {
    id: id(),
    workspaceId: text("workspace_id")
      .notNull()
      .references(() => workspace.id, { onDelete: "cascade" }),
    version: integer("version").notNull(),
    snapshot: jsonb("snapshot").$type<Record<string, unknown>>().notNull(),
    readiness: integer("readiness").notNull(),
    note: text("note"),
    createdById: text("created_by_id").references(() => user.id, { onDelete: "set null" }),
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex("playbook_version_ws_v").on(t.workspaceId, t.version)],
);

// One row per AI drafting run, for history and cost tracking.
export const playbookRun = pgTable(
  "playbook_run",
  {
    id: id(),
    workspaceId: text("workspace_id")
      .notNull()
      .references(() => workspace.id, { onDelete: "cascade" }),
    kind: text("kind").notNull(), // "draft" | "customers"
    status: text("status").notNull(), // "running" | "done" | "failed"
    model: text("model"),
    inputTokens: integer("input_tokens"),
    outputTokens: integer("output_tokens"),
    findings: integer("findings"),
    error: text("error"),
    createdById: text("created_by_id").references(() => user.id, { onDelete: "set null" }),
    startedAt: createdAt(),
    finishedAt: timestamp("finished_at", { withTimezone: true }),
  },
  (t) => [index("playbook_run_ws_idx").on(t.workspaceId, t.startedAt)],
);
