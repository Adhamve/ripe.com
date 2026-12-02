import "server-only";
import { and, asc, eq, inArray, isNull, notInArray, sql } from "drizzle-orm";
import type { DraftCheck } from "@/db/schema";
import { db } from "@/db";
import { campaign, campaignLead, fact, messageDraft, person } from "@/db/schema";
import type { CampaignPlan } from "@/lib/campaigns/plan";
import { playbookAt } from "@/lib/campaigns/service";
import { checkDraft } from "./checks";
import { playbookContext } from "./writer";

export async function enrollLeads(campaignId: string, workspaceId: string, ids?: string[]) {
  const already = db.select({ id: campaignLead.personId }).from(campaignLead).where(eq(campaignLead.campaignId, campaignId));
  const rows = await db
    .select({ id: person.id })
    .from(person)
    .where(
      and(
        eq(person.workspaceId, workspaceId),
        ne_notInterested(),
        isNull(person.unsubscribedAt),
        notInArray(person.id, already),
        ids?.length ? inArray(person.id, ids) : undefined,
      ),
    )
    .limit(1000);
  if (!rows.length) return 0;
  await db
    .insert(campaignLead)
    .values(rows.map((r) => ({ campaignId, personId: r.id })))
    .onConflictDoNothing();
  return rows.length;
}

function ne_notInterested() {
  return notInArray(person.status, ["not_interested"]);
}

export async function campaignCounts(campaignId: string) {
  const [enrolled] = await db
    .select({
      total: sql<number>`count(*)::int`,
      queued: sql<number>`count(*) filter (where ${campaignLead.status} in ('queued','writing'))::int`,
      failed: sql<number>`count(*) filter (where ${campaignLead.status} = 'failed')::int`,
    })
    .from(campaignLead)
    .where(eq(campaignLead.campaignId, campaignId));
  const [drafts] = await db
    .select({
      pending: sql<number>`count(*) filter (where ${messageDraft.status} = 'pending')::int`,
      approved: sql<number>`count(*) filter (where ${messageDraft.status} = 'approved')::int`,
      rejected: sql<number>`count(*) filter (where ${messageDraft.status} = 'rejected')::int`,
      flagged: sql<number>`count(*) filter (where ${messageDraft.status} = 'pending' and jsonb_array_length(${messageDraft.checks}) > 0)::int`,
    })
    .from(messageDraft)
    .where(eq(messageDraft.campaignId, campaignId));
  return { ...enrolled, ...drafts };
}

/** Re-run the checks on an edited draft before it's approved. */
export async function recheck(draftId: string, subject: string | null, body: string) {
  const [d] = await db
    .select({ draft: messageDraft, plan: campaign.plan, workspaceId: campaign.workspaceId, version: campaign.playbookVersion, emailStatus: person.emailStatus, whyNow: person.whyNow })
    .from(messageDraft)
    .innerJoin(campaign, eq(messageDraft.campaignId, campaign.id))
    .innerJoin(person, eq(messageDraft.personId, person.id))
    .where(eq(messageDraft.id, draftId));
  if (!d) return null;
  const snap = await playbookAt(d.workspaceId, d.version);
  const pb = snap ? playbookContext(snap, (d.plan as CampaignPlan).offering) : { text: "", banned: [] as string[] };
  const facts = await db
    .select({ statement: fact.statement })
    .from(fact)
    .where(and(eq(fact.personId, d.draft.personId), inArray(fact.status, ["sourced", "confirmed"])))
    .orderBy(asc(fact.createdAt));
  const context = `${pb.text}\n${d.whyNow ?? ""}\n${facts.map((f) => f.statement).join("\n")}`;
  return checkDraft({ channel: d.draft.channel, subject, body, banned: pb.banned, context, emailStatus: d.emailStatus });
}

/** Queue every enrolled lead that still has steps to write. Returns how many were queued. */
export async function queueWriting(campaignId: string) {
  const rows = await db
    .update(campaignLead)
    .set({ status: "queued", error: null })
    .where(and(eq(campaignLead.campaignId, campaignId), inArray(campaignLead.status, ["enrolled", "failed", "written", "queued"])))
    .returning({ id: campaignLead.id });
  return rows.length;
}

export type Draft = typeof messageDraft.$inferSelect;

/**
 * Approve a draft, optionally with edits. The edited text is checked again first:
 * a blocker stops the approval (the edit is still saved so nothing is lost).
 */
export async function approve(d: Draft, userId: string, edits: { subject?: string | null; body?: string }) {
  const subject = d.channel === "email" ? (edits.subject === undefined ? d.subject : edits.subject?.trim() || null) : null;
  const body = (edits.body ?? d.body).trim();
  const checks: DraftCheck[] = (await recheck(d.id, subject, body)) ?? [];
  const blockers = checks.filter((x) => x.level === "blocker");
  if (blockers.length) {
    await db.update(messageDraft).set({ subject, body, checks }).where(eq(messageDraft.id, d.id));
    return { ok: false as const, blockers: blockers.map((b) => b.message) };
  }
  const [saved] = await db
    .update(messageDraft)
    .set({ subject, body, checks, status: "approved", autoApproved: 0, reviewedById: userId, reviewedAt: new Date() })
    .where(eq(messageDraft.id, d.id))
    .returning();
  return { ok: true as const, draft: saved, edited: body !== d.originalBody || subject !== d.originalSubject };
}

export async function reject(d: Draft, userId: string) {
  const [saved] = await db
    .update(messageDraft)
    .set({ status: "rejected", reviewedById: userId, reviewedAt: new Date() })
    .where(eq(messageDraft.id, d.id))
    .returning();
  return saved;
}

/** Throw the draft away and queue its lead so the writer does that step again. */
export async function redo(d: Draft) {
  await db.delete(messageDraft).where(eq(messageDraft.id, d.id));
  await db
    .update(campaignLead)
    .set({ status: "queued", error: null })
    .where(and(eq(campaignLead.campaignId, d.campaignId), eq(campaignLead.personId, d.personId)));
}
