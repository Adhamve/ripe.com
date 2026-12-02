import "server-only";
import { and, asc, count, desc, eq, gte, inArray, isNotNull } from "drizzle-orm";
import { db } from "@/db";
import { activity, campaign, campaignLead, mailbox, messageDraft, outreach, person } from "@/db/schema";
import type { CampaignPlan } from "@/lib/campaigns/plan";
import { describeSmtpError, inSendWindow, sendEmail, unsubscribeUrl, type Mailbox } from "./mailer";

/** Length of a sequence "day". Shorten it locally (SEQUENCE_DAY_SECONDS=60) to watch a whole sequence run in minutes. */
export function dayMs() {
  const s = Number(process.env.SEQUENCE_DAY_SECONDS ?? 86_400);
  return (Number.isFinite(s) && s > 0 ? s : 86_400) * 1000;
}

const DAY_LIMIT_WINDOW = 24 * 60 * 60 * 1000;

/** Stop every running sequence for a person, e.g. after they unsubscribe, reply or book. */
export async function stopSequences(personId: string, reason: string, campaignId?: string) {
  await db
    .update(campaignLead)
    .set({ sequenceStatus: "stopped", stopReason: reason })
    .where(
      and(
        eq(campaignLead.personId, personId),
        inArray(campaignLead.sequenceStatus, ["not_started", "active"]),
        campaignId ? eq(campaignLead.campaignId, campaignId) : undefined,
      ),
    );
}

async function sentSince(where: ReturnType<typeof eq>, since: Date) {
  const [{ n }] = await db
    .select({ n: count() })
    .from(outreach)
    .where(and(where, eq(outreach.channel, "email"), inArray(outreach.status, ["sent", "sending"]), gte(outreach.doneAt, since)));
  return n;
}

type Result = { sent: number; failed: number; calls: number; skipped: number; finished: number; stopped: number };

/**
 * One pass over every sending campaign. Safe to call often: each step runs at most once per lead
 * (unique index on campaign lead + step), and each mailbox sends at most one email per pass,
 * which spaces sends out naturally.
 */
export async function runSequences(now = new Date()): Promise<Result> {
  const r: Result = { sent: 0, failed: 0, calls: 0, skipped: 0, finished: 0, stopped: 0 };
  const day = dayMs();
  const since = new Date(now.getTime() - DAY_LIMIT_WINDOW);
  const usedMailboxes = new Set<string>();
  const mailboxLeft = new Map<string, number>();

  const active = await db.select({ c: campaign, m: mailbox }).from(campaign).leftJoin(mailbox, eq(campaign.mailboxId, mailbox.id)).where(eq(campaign.status, "active"));

  for (const { c, m } of active) {
    const plan = c.plan as CampaignPlan;
    const steps = [...plan.sequence].sort((a, b) => a.day - b.day);

    // A lead starts once its drafts are written.
    await db
      .update(campaignLead)
      .set({ sequenceStatus: "active", startedAt: now })
      .where(and(eq(campaignLead.campaignId, c.id), eq(campaignLead.sequenceStatus, "not_started"), eq(campaignLead.status, "written")));

    let campaignLeft = plan.dailyEmails - (await sentSince(eq(outreach.campaignId, c.id), since));
    if (m && !mailboxLeft.has(m.id)) mailboxLeft.set(m.id, m.dailyLimit - (await sentSince(eq(outreach.mailboxId, m.id), since)));

    const leads = await db
      .select({ lead: campaignLead, p: person })
      .from(campaignLead)
      .innerJoin(person, eq(campaignLead.personId, person.id))
      .where(and(eq(campaignLead.campaignId, c.id), eq(campaignLead.sequenceStatus, "active")))
      .orderBy(asc(campaignLead.startedAt));

    for (const { lead, p } of leads) {
      const stop = p.unsubscribedAt ? "unsubscribed" : p.status === "not_interested" ? "not_interested" : p.status === "booked" ? "booked" : null;
      if (stop) {
        await stopSequences(p.id, stop, c.id);
        r.stopped++;
        continue;
      }
      const ran = await db.select({ stepId: outreach.stepId }).from(outreach).where(eq(outreach.campaignLeadId, lead.id));
      const done = new Set(ran.map((x) => x.stepId));
      const drafts = await db.select().from(messageDraft).where(and(eq(messageDraft.campaignId, c.id), eq(messageDraft.personId, p.id)));
      const draftFor = new Map(drafts.map((d) => [d.stepId, d]));
      const started = (lead.startedAt ?? now).getTime();
      let complete = true;

      const record = (stepId: string, channel: string, status: string, extra: Partial<typeof outreach.$inferInsert> = {}) =>
        db
          .insert(outreach)
          .values({ workspaceId: c.workspaceId, campaignId: c.id, campaignLeadId: lead.id, personId: p.id, stepId, channel, status, dueAt: new Date(started + 0), ...extra })
          .onConflictDoNothing()
          .returning({ id: outreach.id });

      for (const s of steps) {
        if (done.has(s.id)) continue;
        const dueAt = new Date(started + s.day * day);
        if (dueAt > now) {
          complete = false;
          break;
        }
        const draft = draftFor.get(s.id);

        if (s.channel === "linkedin_invite" || s.channel === "linkedin_message") {
          await record(s.id, s.channel, "skipped", { dueAt, doneAt: now, note: "LinkedIn sending isn't connected yet." });
          r.skipped++;
          continue;
        }

        if (s.channel === "call") {
          const wrongNumber = await db
            .select({ id: outreach.id })
            .from(outreach)
            .where(and(eq(outreach.campaignLeadId, lead.id), eq(outreach.outcome, "wrong_number")))
            .limit(1);
          if (!p.phone || wrongNumber.length) {
            await record(s.id, "call", "skipped", { dueAt, doneAt: now, note: p.phone ? "The number was wrong on an earlier call." : "No phone number." });
            r.skipped++;
          } else {
            await record(s.id, "call", "due", { dueAt, draftId: draft?.status === "approved" ? draft.id : null });
            r.calls++;
          }
          continue;
        }

        // Email.
        if (!p.email || p.emailStatus === "invalid" || p.emailStatus === "no_mx") {
          await record(s.id, "email", "skipped", { dueAt, doneAt: now, note: p.email ? "The address can't receive email." : "No email address." });
          r.skipped++;
          continue;
        }
        if (draft?.status === "rejected") {
          await record(s.id, "email", "skipped", { dueAt, doneAt: now, draftId: draft.id, note: "The draft was rejected." });
          r.skipped++;
          continue;
        }
        // Wait: not approved yet, no working mailbox, outside hours, at a limit, or this mailbox already sent this pass.
        const left = m ? (mailboxLeft.get(m.id) ?? 0) : 0;
        if (draft?.status !== "approved" || !m || m.status !== "ok" || usedMailboxes.has(m.id) || !inSendWindow(m, now) || campaignLeft <= 0 || left <= 0) {
          complete = false;
          break;
        }

        const [claim] = await record(s.id, "email", "sending", { dueAt, doneAt: now, draftId: draft.id, mailboxId: m.id, subject: draft.subject, toEmail: p.email });
        if (!claim) continue; // another pass got here first
        usedMailboxes.add(m.id);
        campaignLeft--;
        mailboxLeft.set(m.id, left - 1);
        const [previous] = await db
          .select({ messageId: outreach.messageId })
          .from(outreach)
          .where(and(eq(outreach.campaignLeadId, lead.id), eq(outreach.status, "sent"), isNotNull(outreach.messageId)))
          .orderBy(desc(outreach.doneAt))
          .limit(1);
        try {
          const messageId = await sendEmail(m as Mailbox, {
            to: p.email,
            subject: draft.subject ?? "",
            body: draft.body,
            unsubscribe: unsubscribeUrl(claim.id),
            inReplyTo: previous?.messageId,
          });
          await db.update(outreach).set({ status: "sent", messageId, doneAt: new Date() }).where(eq(outreach.id, claim.id));
          await db.insert(activity).values({
            workspaceId: c.workspaceId,
            personId: p.id,
            type: "email",
            outcome: "sent",
            body: draft.subject,
            metadata: { campaignId: c.id, campaignName: c.name, outreachId: claim.id, stepId: s.id },
          });
          r.sent++;
        } catch (error) {
          const note = describeSmtpError(error);
          await db.update(outreach).set({ status: "failed", note }).where(eq(outreach.id, claim.id));
          await db.update(mailbox).set({ lastError: note }).where(eq(mailbox.id, m.id));
          r.failed++;
        }
        complete = false; // look again next pass; later steps may be due too
        break;
      }

      if (complete) {
        await db.update(campaignLead).set({ sequenceStatus: "finished" }).where(eq(campaignLead.id, lead.id));
        r.finished++;
      }
    }
  }
  return r;
}

const state = globalThis as unknown as { sequenceRun?: Promise<Result> };

/** Run a pass unless one is already running in this process. */
export function kickSequences() {
  if (state.sequenceRun) return state.sequenceRun;
  state.sequenceRun = runSequences().finally(() => {
    state.sequenceRun = undefined;
  });
  return state.sequenceRun;
}
