import "server-only";
import { and, asc, eq, inArray } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { campaign, campaignLead, messageDraft, outreach, person, reply, workspace } from "@/db/schema";
import { aiEnabled, generateStructured } from "@/lib/ai/client";
import type { CampaignPlan } from "@/lib/campaigns/plan";
import { playbookAt } from "@/lib/campaigns/service";
import { playbookContext } from "@/lib/drafts/writer";

export const INTENTS = {
  interested: { label: "Interested", color: "green", leadStatus: "call_today" },
  question: { label: "Has a question", color: "blue", leadStatus: "call_back" },
  not_now: { label: "Not now", color: "orange", leadStatus: null },
  not_interested: { label: "Not interested", color: "gray", leadStatus: "not_interested" },
  unsubscribe: { label: "Asked to stop", color: "pink", leadStatus: "not_interested" },
  wrong_person: { label: "Wrong person", color: "gray", leadStatus: null },
  out_of_office: { label: "Out of office", color: "gray", leadStatus: null },
  bounce: { label: "Bounced", color: "pink", leadStatus: null },
  other: { label: "Other", color: "gray", leadStatus: null },
} as const;
export type Intent = keyof typeof INTENTS;
const AI_INTENTS = ["interested", "question", "not_now", "not_interested", "unsubscribe", "wrong_person", "other"] as const;
/** Intents worth answering. The others need no reply, or must not get one. */
const ANSWER = new Set<Intent>(["interested", "question", "not_now", "wrong_person"]);

const TriageSchema = z.object({
  intent: z.enum(AI_INTENTS),
  reason: z.string().max(300),
  draft: z.string().max(2000).nullable(),
});

const SYSTEM = `You sort replies to sales emails and draft an answer for a person to review.

Intents:
- interested: wants the offer, a call, a visit or a meeting.
- question: asks something before deciding (price, timing, how it works).
- not_now: maybe later; gives a time or says busy.
- not_interested: says no.
- unsubscribe: asks to stop emailing or to be removed.
- wrong_person: not the right contact, may name someone else.
- other: anything else.

Rules for the draft:
- Only for interested, question, not_now or wrong_person. Otherwise set draft to null.
- Write in the language of their reply. Short: 2 to 5 sentences. Plain text, no subject.
- Answer what they asked using only the playbook text. If the answer isn't there, say a person will confirm it, and don't guess.
- Never invent prices, dates, availability or names. For interested, propose the playbook's next step.
- Sign off exactly as the Sender line says.`;

/** Classify one reply and draft an answer. Falls back to "other" with no draft when AI is off. */
export async function triageReply(id: string) {
  const [row] = await db
    .select({ r: reply, p: person, c: campaign, workspaceName: workspace.name })
    .from(reply)
    .innerJoin(person, eq(reply.personId, person.id))
    .innerJoin(workspace, eq(reply.workspaceId, workspace.id))
    .leftJoin(campaign, eq(reply.campaignId, campaign.id))
    .where(eq(reply.id, id));
  if (!row) return;
  const { r, p, c } = row;

  let intent: Intent = "other";
  let reason = "Not sorted: AI is off.";
  let draft: string | null = null;
  try {
    if (aiEnabled()) {
      const snap = c ? await playbookAt(c.workspaceId, c.playbookVersion) : null;
      const pb = snap ? playbookContext(snap, (c!.plan as CampaignPlan).offering, row.workspaceName) : { text: `Sender: The ${row.workspaceName} team`, banned: [] };
      const [sent] = r.outreachId
        ? await db.select({ subject: outreach.subject, body: messageDraft.body }).from(outreach).leftJoin(messageDraft, eq(outreach.draftId, messageDraft.id)).where(eq(outreach.id, r.outreachId))
        : [];
      const user = [
        `Playbook:\n${pb.text}`,
        `Lead: ${[p.firstName, p.lastName].filter(Boolean).join(" ")}${p.city ? `, ${p.city}` : ""}`,
        sent?.body ? `Our email to them:\nSubject: ${sent.subject ?? ""}\n${sent.body}` : "",
        `Their reply:\nSubject: ${r.subject ?? ""}\n${r.text}`,
        pb.banned.length ? `Never say: ${pb.banned.join("; ")}` : "",
      ]
        .filter(Boolean)
        .join("\n\n");
      const { data } = await generateStructured({ system: SYSTEM, user, schema: TriageSchema, maxTokens: 1200 });
      intent = data.intent;
      reason = data.reason;
      draft = ANSWER.has(intent) ? data.draft?.trim() || null : null;
    }
    await db.update(reply).set({ intent, intentReason: reason, draftReply: draft, triage: "done" }).where(eq(reply.id, r.id));
  } catch (error) {
    await db.update(reply).set({ intent: "other", intentReason: `Couldn't sort it automatically: ${(error as Error).message}`, triage: "failed" }).where(eq(reply.id, r.id));
    return;
  }
  await applyIntent(r.personId, intent);
}

/** What an intent means for the lead. Unsubscribe requests are honored at once. */
export async function applyIntent(personId: string, intent: Intent) {
  const info = INTENTS[intent];
  if (intent === "unsubscribe") await db.update(person).set({ unsubscribedAt: new Date() }).where(eq(person.id, personId));
  if (info.leadStatus) {
    // Never move a booked lead backwards.
    const [p] = await db.select({ status: person.status }).from(person).where(eq(person.id, personId));
    if (p && p.status !== "booked") await db.update(person).set({ status: info.leadStatus }).where(eq(person.id, personId));
  }
  if (intent === "not_interested" || intent === "unsubscribe") {
    await db
      .update(campaignLead)
      .set({ sequenceStatus: "stopped", stopReason: intent === "unsubscribe" ? "unsubscribed" : "not_interested" })
      .where(and(eq(campaignLead.personId, personId), inArray(campaignLead.sequenceStatus, ["active", "not_started", "stopped"])));
  }
}

const state = globalThis as unknown as { triageWorker?: Promise<void> };

/** Sort queued replies one at a time in the background. */
export function kickTriage() {
  if (state.triageWorker) return state.triageWorker;
  state.triageWorker = (async () => {
    try {
      for (;;) {
        const [next] = await db.select({ id: reply.id }).from(reply).where(eq(reply.triage, "queued")).orderBy(asc(reply.receivedAt)).limit(1);
        if (!next) break;
        await triageReply(next.id);
      }
    } finally {
      state.triageWorker = undefined;
    }
  })();
  return state.triageWorker;
}

