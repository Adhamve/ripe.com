import "server-only";
import type { reply } from "@/db/schema";
import { iso } from "./http";

export function replyJson(r: typeof reply.$inferSelect) {
  return {
    id: r.id,
    leadId: r.personId,
    campaignId: r.campaignId,
    fromEmail: r.fromEmail,
    subject: r.subject,
    text: r.text,
    receivedAt: iso(r.receivedAt),
    intent: r.intent,
    intentReason: r.intentReason,
    draftReply: r.draftReply,
    status: r.status,
    sentReply: r.sentReply,
    sentAt: iso(r.sentAt),
  };
}
