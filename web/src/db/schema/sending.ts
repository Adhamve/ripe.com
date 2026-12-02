// Sending: the mailboxes a workspace sends from, and every sequence step that ran.
import { boolean, index, integer, pgTable, text, timestamp, uniqueIndex } from "drizzle-orm/pg-core";
import { user } from "./auth";
import { campaign, campaignLead, messageDraft } from "./campaigns";
import { person, workspace } from "./crm";

const id = () =>
  text("id")
    .primaryKey()
    .$defaultFn(() => crypto.randomUUID());
const createdAt = () => timestamp("created_at", { withTimezone: true }).notNull().defaultNow();

// An SMTP mailbox. The password is encrypted (see lib/secret-box.ts) and never leaves the server.
export const mailbox = pgTable(
  "mailbox",
  {
    id: id(),
    workspaceId: text("workspace_id")
      .notNull()
      .references(() => workspace.id, { onDelete: "cascade" }),
    fromName: text("from_name").notNull(),
    fromEmail: text("from_email").notNull(),
    replyTo: text("reply_to"),
    smtpHost: text("smtp_host").notNull(),
    smtpPort: integer("smtp_port").notNull(),
    smtpSecure: boolean("smtp_secure").notNull().default(false),
    smtpUser: text("smtp_user"),
    smtpPassword: text("smtp_password"),
    // Required by anti-spam law (CAN-SPAM): shown in every email footer.
    postalAddress: text("postal_address").notNull(),
    dailyLimit: integer("daily_limit").notNull().default(30),
    timezone: text("timezone").notNull().default("America/Chicago"),
    // "business": weekdays 8:00-18:00 in the mailbox's time zone. "always": any time (for testing).
    sendWindow: text("send_window").notNull().default("business"),
    // "untested" | "ok" | "error"
    status: text("status").notNull().default("untested"),
    lastError: text("last_error"),
    lastTestedAt: timestamp("last_tested_at", { withTimezone: true }),
    createdById: text("created_by_id").references(() => user.id, { onDelete: "set null" }),
    createdAt: createdAt(),
  },
  (t) => [index("mailbox_ws_idx").on(t.workspaceId)],
);

// One row per sequence step that came due for an enrolled lead: an email sent (or failed, or skipped),
// or a call put in the queue and later logged.
export const outreach = pgTable(
  "outreach",
  {
    id: id(),
    workspaceId: text("workspace_id")
      .notNull()
      .references(() => workspace.id, { onDelete: "cascade" }),
    campaignId: text("campaign_id")
      .notNull()
      .references(() => campaign.id, { onDelete: "cascade" }),
    campaignLeadId: text("campaign_lead_id")
      .notNull()
      .references(() => campaignLead.id, { onDelete: "cascade" }),
    personId: text("person_id")
      .notNull()
      .references(() => person.id, { onDelete: "cascade" }),
    stepId: text("step_id").notNull(),
    channel: text("channel").notNull(),
    // email: "sent" | "failed" | "skipped". call: "due" | "done" | "skipped". linkedin: "skipped".
    status: text("status").notNull(),
    draftId: text("draft_id").references(() => messageDraft.id, { onDelete: "set null" }),
    mailboxId: text("mailbox_id").references(() => mailbox.id, { onDelete: "set null" }),
    messageId: text("message_id"),
    subject: text("subject"),
    toEmail: text("to_email"),
    note: text("note"), // why it was skipped or failed
    // Call outcome: "no_answer" | "voicemail" | "talked" | "booked" | "not_interested" | "wrong_number"
    outcome: text("outcome"),
    doneById: text("done_by_id").references(() => user.id, { onDelete: "set null" }),
    dueAt: timestamp("due_at", { withTimezone: true }).notNull(),
    doneAt: timestamp("done_at", { withTimezone: true }),
    createdAt: createdAt(),
  },
  (t) => [
    uniqueIndex("outreach_step_unique").on(t.campaignLeadId, t.stepId),
    index("outreach_ws_status_idx").on(t.workspaceId, t.channel, t.status),
    index("outreach_mailbox_sent_idx").on(t.mailboxId, t.doneAt),
  ],
);
