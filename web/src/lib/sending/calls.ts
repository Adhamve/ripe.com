import "server-only";
import { and, asc, count, eq, gte, lte } from "drizzle-orm";
import { db } from "@/db";
import { activity, campaign, company, deal, messageDraft, outreach, person, pipelineStage } from "@/db/schema";
import { stopSequences } from "./runner";

export const CALL_OUTCOMES = {
  no_answer: { label: "No answer", leadStatus: "no_answer" },
  voicemail: { label: "Left voicemail", leadStatus: "no_answer" },
  talked: { label: "Talked, follow up", leadStatus: "call_back" },
  booked: { label: "Booked a meeting", leadStatus: "booked" },
  not_interested: { label: "Not interested", leadStatus: "not_interested" },
  wrong_number: { label: "Wrong number", leadStatus: null },
} as const;
export type CallOutcome = keyof typeof CALL_OUTCOMES;
export const CALL_OUTCOME_KEYS = Object.keys(CALL_OUTCOMES) as CallOutcome[];

/** Calls that are due now in a workspace, oldest first, with what the caller needs on screen. */
export async function dueCalls(workspaceId: string, now = new Date()) {
  return db
    .select({
      id: outreach.id,
      stepId: outreach.stepId,
      dueAt: outreach.dueAt,
      campaignId: outreach.campaignId,
      campaignName: campaign.name,
      personId: person.id,
      firstName: person.firstName,
      lastName: person.lastName,
      phone: person.phone,
      city: person.city,
      whyNow: person.whyNow,
      leadStatus: person.status,
      companyName: company.name,
      brief: messageDraft.body,
      briefStatus: messageDraft.status,
    })
    .from(outreach)
    .innerJoin(person, eq(outreach.personId, person.id))
    .innerJoin(campaign, eq(outreach.campaignId, campaign.id))
    .leftJoin(company, eq(person.companyId, company.id))
    .leftJoin(messageDraft, and(eq(messageDraft.campaignId, outreach.campaignId), eq(messageDraft.personId, outreach.personId), eq(messageDraft.stepId, outreach.stepId)))
    .where(and(eq(outreach.workspaceId, workspaceId), eq(outreach.channel, "call"), eq(outreach.status, "due"), lte(outreach.dueAt, now)))
    .orderBy(asc(outreach.dueAt))
    .limit(200);
}

/** Record a call. The outcome updates the lead, the timeline, the pipeline and the sequence. */
export async function logCall(opts: { workspaceId: string; outreachId: string; outcome: CallOutcome; note?: string; userId: string }) {
  const [o] = await db
    .select()
    .from(outreach)
    .where(and(eq(outreach.id, opts.outreachId), eq(outreach.workspaceId, opts.workspaceId), eq(outreach.channel, "call")));
  if (!o) return { error: "Call not found." } as const;
  if (o.status !== "due") return { error: "This call was already logged." } as const;
  const info = CALL_OUTCOMES[opts.outcome];
  const note = opts.note?.trim() || null;

  await db.update(outreach).set({ status: "done", outcome: opts.outcome, note, doneAt: new Date(), doneById: opts.userId }).where(eq(outreach.id, o.id));
  await db.insert(activity).values({
    workspaceId: o.workspaceId,
    personId: o.personId,
    actorId: opts.userId,
    type: "call",
    outcome: opts.outcome,
    body: note ?? info.label,
    metadata: { campaignId: o.campaignId, outreachId: o.id, stepId: o.stepId },
  });
  if (info.leadStatus) await db.update(person).set({ status: info.leadStatus }).where(eq(person.id, o.personId));

  if (opts.outcome === "booked") {
    await stopSequences(o.personId, "booked");
    await moveToBooked(o.workspaceId, o.personId, opts.userId);
  }
  if (opts.outcome === "not_interested") await stopSequences(o.personId, "not_interested");
  if (opts.outcome === "wrong_number") {
    // The number is wrong for every campaign: take this person's other queued calls off the list.
    await db
      .update(outreach)
      .set({ status: "skipped", note: "The number was wrong on an earlier call.", doneAt: new Date() })
      .where(and(eq(outreach.personId, o.personId), eq(outreach.channel, "call"), eq(outreach.status, "due")));
  }
  return { ok: true } as const;
}

/** A booked meeting puts the lead's deal in "Meeting booked", creating the deal if needed. */
async function moveToBooked(workspaceId: string, personId: string, userId: string) {
  const [stage] = await db.select().from(pipelineStage).where(and(eq(pipelineStage.workspaceId, workspaceId), eq(pipelineStage.key, "booked")));
  if (!stage) return;
  const [d] = await db.select().from(deal).where(eq(deal.personId, personId)).limit(1);
  if (d) {
    if (d.stageKey === "booked") return;
    await db.update(deal).set({ stageKey: "booked" }).where(eq(deal.id, d.id));
  } else {
    const [p] = await db.select().from(person).where(eq(person.id, personId));
    await db.insert(deal).values({ workspaceId, personId, companyId: p.companyId, title: [p.firstName, p.lastName].filter(Boolean).join(" "), stageKey: "booked", ownerId: userId });
  }
  await db.insert(activity).values({
    workspaceId,
    personId,
    actorId: userId,
    type: "status_change",
    outcome: "stage:booked",
    body: `Moved to ${stage.label}.`,
    metadata: { from: d?.stageKey ?? null, to: "booked" },
  });
}

/** How many calls were logged in the last few hours. */
export async function callsLoggedSince(workspaceId: string, hours: number) {
  const since = new Date(Date.now() - hours * 60 * 60 * 1000);
  const [{ n }] = await db
    .select({ n: count() })
    .from(outreach)
    .where(and(eq(outreach.workspaceId, workspaceId), eq(outreach.channel, "call"), eq(outreach.status, "done"), gte(outreach.doneAt, since)));
  return n;
}
