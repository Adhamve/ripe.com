import "server-only";
import { and, desc, eq } from "drizzle-orm";
import { db } from "@/db";
import { activity, campaign, mailbox, person, reply } from "@/db/schema";
import { sendEmail, unsubscribeUrl, describeSmtpError } from "@/lib/sending/mailer";
import { applyIntent, INTENTS, type Intent } from "./triage";

export async function listReplies(workspaceId: string, status: "open" | "handled") {
  return db
    .select({ r: reply, firstName: person.firstName, lastName: person.lastName, leadStatus: person.status, campaignName: campaign.name })
    .from(reply)
    .innerJoin(person, eq(reply.personId, person.id))
    .leftJoin(campaign, eq(reply.campaignId, campaign.id))
    .where(and(eq(reply.workspaceId, workspaceId), eq(reply.status, status)))
    .orderBy(desc(reply.receivedAt))
    .limit(200);
}

export async function getReply(workspaceId: string, id: string) {
  const [r] = await db.select().from(reply).where(and(eq(reply.workspaceId, workspaceId), eq(reply.id, id)));
  return r ?? null;
}

/** Send our answer from the mailbox the reply came to, threaded under their message. */
export async function sendAnswer(r: typeof reply.$inferSelect, body: string, userId: string) {
  const text = body.trim();
  if (text.length < 2) return { error: "Write a reply first." } as const;
  const [p] = await db.select().from(person).where(eq(person.id, r.personId));
  if (p?.unsubscribedAt) return { error: "They unsubscribed. Don't email them again." } as const;
  if (!r.mailboxId) return { error: "The mailbox this came to was removed." } as const;
  const [m] = await db.select().from(mailbox).where(eq(mailbox.id, r.mailboxId));
  if (!m) return { error: "The mailbox this came to was removed." } as const;
  const subject = r.subject ? (/^re:/i.test(r.subject) ? r.subject : `Re: ${r.subject}`) : "Re:";
  try {
    await sendEmail(m, {
      to: r.fromEmail,
      subject,
      body: text,
      // Every email we send keeps the unsubscribe link; the token points at the email they answered.
      unsubscribe: unsubscribeUrl(r.outreachId ?? r.id),
      inReplyTo: r.messageId.startsWith("uid-") ? null : r.messageId,
    });
  } catch (error) {
    return { error: describeSmtpError(error) } as const;
  }
  await db.update(reply).set({ sentReply: text, sentAt: new Date(), status: "handled", handledById: userId }).where(eq(reply.id, r.id));
  await db.insert(activity).values({ workspaceId: r.workspaceId, personId: r.personId, actorId: userId, type: "email", outcome: "answered", body: text.slice(0, 500), metadata: { replyId: r.id, subject } });
  return { ok: true } as const;
}

export async function markHandled(r: typeof reply.$inferSelect, userId: string, handled = true) {
  await db.update(reply).set({ status: handled ? "handled" : "open", handledById: handled ? userId : null }).where(eq(reply.id, r.id));
}

/** A person corrects the AI's reading of a reply. The new intent updates the lead the same way. */
export async function setIntent(r: typeof reply.$inferSelect, intent: Intent) {
  if (!(intent in INTENTS)) return;
  await db.update(reply).set({ intent, intentReason: "Set by a person." }).where(eq(reply.id, r.id));
  await applyIntent(r.personId, intent);
}
