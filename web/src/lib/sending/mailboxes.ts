import "server-only";
import { and, desc, eq, inArray } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { campaign, mailbox } from "@/db/schema";
import { seal } from "@/lib/secret-box";
import { testImap } from "@/lib/inbox/sync";
import { testMailbox } from "./mailer";

export const TIMEZONES = [
  "America/New_York",
  "America/Chicago",
  "America/Denver",
  "America/Phoenix",
  "America/Los_Angeles",
  "Europe/London",
  "Europe/Berlin",
  "Africa/Cairo",
  "Asia/Riyadh",
  "Asia/Dubai",
] as const;

export const MailboxInputSchema = z.object({
  fromName: z.string().trim().min(2, "Add the sender's name.").max(80),
  fromEmail: z.email("Enter the address emails come from."),
  replyTo: z.union([z.email("Enter a valid reply-to address."), z.literal("")]).optional(),
  smtpHost: z.string().trim().min(3, "Add the SMTP host.").max(200),
  smtpPort: z.coerce.number().int().min(1).max(65535),
  smtpSecure: z.boolean(),
  smtpUser: z.string().trim().max(200).optional(),
  smtpPassword: z.string().max(500).optional(),
  postalAddress: z.string().trim().min(10, "Add a postal address. The law requires it in every email.").max(300),
  dailyLimit: z.coerce.number().int().min(1).max(500),
  timezone: z.enum(TIMEZONES),
  sendWindow: z.enum(["business", "always"]),
  // Reading replies. Optional: without it the inbox stays empty and replies must be logged by hand.
  imapHost: z.string().trim().max(200).optional(),
  imapPort: z.coerce.number().int().min(1).max(65535).optional(),
  imapSecure: z.boolean().optional(),
  imapUser: z.string().trim().max(200).optional(),
  imapPassword: z.string().max(500).optional(),
});
export type MailboxInput = z.infer<typeof MailboxInputSchema>;

/** Mailboxes without their passwords: safe to show or return from the API. */
export async function listMailboxes(workspaceId: string) {
  const rows = await db.select().from(mailbox).where(eq(mailbox.workspaceId, workspaceId)).orderBy(desc(mailbox.createdAt));
  return rows.map(publicMailbox);
}

export function publicMailbox(m: typeof mailbox.$inferSelect) {
  const { smtpPassword, imapPassword, ...rest } = m;
  return { ...rest, hasPassword: Boolean(smtpPassword), readsReplies: Boolean(m.imapHost), hasImapPassword: Boolean(imapPassword) };
}

export async function createMailbox(workspaceId: string, userId: string, input: MailboxInput) {
  const [row] = await db
    .insert(mailbox)
    .values({
      workspaceId,
      createdById: userId,
      fromName: input.fromName,
      fromEmail: input.fromEmail.toLowerCase(),
      replyTo: input.replyTo || null,
      smtpHost: input.smtpHost,
      smtpPort: input.smtpPort,
      smtpSecure: input.smtpSecure,
      smtpUser: input.smtpUser || null,
      smtpPassword: input.smtpPassword ? seal(input.smtpPassword) : null,
      postalAddress: input.postalAddress,
      dailyLimit: input.dailyLimit,
      timezone: input.timezone,
      sendWindow: input.sendWindow,
      imapHost: input.imapHost || null,
      imapPort: input.imapHost ? (input.imapPort ?? (input.imapSecure === false ? 143 : 993)) : null,
      imapSecure: input.imapSecure ?? true,
      imapUser: input.imapUser || null,
      imapPassword: input.imapPassword ? seal(input.imapPassword) : null,
    })
    .returning();
  return row;
}

/** Log in and send a test email; the mailbox is usable for campaigns only after this passes. */
export async function verifyMailbox(m: typeof mailbox.$inferSelect, to: string) {
  const error = await testMailbox(m, to);
  // Reading replies is checked too, but a problem there doesn't stop sending.
  const imapError = m.imapHost ? await testImap(m) : null;
  await db
    .update(mailbox)
    .set({ status: error ? "error" : "ok", lastError: error, imapError, lastTestedAt: new Date() })
    .where(eq(mailbox.id, m.id));
  return error;
}

/** Remove a mailbox. Campaigns sending from it are paused, so nothing goes out from a mailbox that's gone. */
export async function deleteMailbox(workspaceId: string, id: string) {
  await db
    .update(campaign)
    .set({ status: "paused", mailboxId: null })
    .where(and(eq(campaign.workspaceId, workspaceId), eq(campaign.mailboxId, id), inArray(campaign.status, ["active"])));
  await db.update(campaign).set({ mailboxId: null }).where(and(eq(campaign.workspaceId, workspaceId), eq(campaign.mailboxId, id)));
  await db.delete(mailbox).where(and(eq(mailbox.workspaceId, workspaceId), eq(mailbox.id, id)));
}

export async function getMailbox(workspaceId: string, id: string) {
  const [m] = await db.select().from(mailbox).where(and(eq(mailbox.workspaceId, workspaceId), eq(mailbox.id, id)));
  return m ?? null;
}

/** Form data to mailbox input. Checkboxes send "on" when ticked and nothing otherwise. */
export function mailboxFromForm(fd: FormData) {
  const get = (k: string) => String(fd.get(k) ?? "").trim();
  return MailboxInputSchema.safeParse({
    fromName: get("fromName"),
    fromEmail: get("fromEmail"),
    replyTo: get("replyTo"),
    smtpHost: get("smtpHost"),
    smtpPort: get("smtpPort"),
    smtpSecure: fd.get("smtpSecure") === "on",
    smtpUser: get("smtpUser"),
    smtpPassword: String(fd.get("smtpPassword") ?? ""),
    postalAddress: get("postalAddress"),
    dailyLimit: get("dailyLimit"),
    timezone: get("timezone"),
    sendWindow: get("sendWindow"),
    imapHost: get("imapHost") || undefined,
    imapPort: get("imapPort") || undefined,
    imapSecure: get("imapHost") ? fd.get("imapSecure") === "on" : undefined,
    imapUser: get("imapUser") || undefined,
    imapPassword: String(fd.get("imapPassword") ?? "") || undefined,
  });
}
