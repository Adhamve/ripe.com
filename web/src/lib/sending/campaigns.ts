import "server-only";
import { and, eq, sql } from "drizzle-orm";
import { db } from "@/db";
import { campaign, campaignLead, mailbox, outreach } from "@/db/schema";
import type { CampaignPlan } from "@/lib/campaigns/plan";

type Campaign = typeof campaign.$inferSelect;

/** Why a campaign can't start sending yet, in words a person can act on. Empty when it can. */
export async function launchProblems(c: Campaign, mailboxId: string | null) {
  const problems: string[] = [];
  if (c.status !== "ready" && c.status !== "paused") problems.push("Approve the plan first.");
  const plan = c.plan as CampaignPlan;
  if (plan.channels.email) {
    if (!mailboxId) problems.push("Choose a mailbox to send from.");
    else {
      const [m] = await db.select({ status: mailbox.status }).from(mailbox).where(and(eq(mailbox.id, mailboxId), eq(mailbox.workspaceId, c.workspaceId)));
      if (!m) problems.push("That mailbox doesn't exist.");
      else if (m.status !== "ok") problems.push("The mailbox hasn't passed its test. Send a test email from Settings, Mailboxes.");
    }
  }
  const [{ n }] = await db.select({ n: sql<number>`count(*)::int` }).from(campaignLead).where(eq(campaignLead.campaignId, c.id));
  if (!n) problems.push("Enroll at least one lead.");
  return problems;
}

export async function launch(c: Campaign, mailboxId: string | null) {
  await db
    .update(campaign)
    .set({ status: "active", mailboxId, launchedAt: c.launchedAt ?? new Date() })
    .where(eq(campaign.id, c.id));
}

export async function pause(c: Campaign) {
  await db.update(campaign).set({ status: "paused" }).where(and(eq(campaign.id, c.id), eq(campaign.status, "active")));
}

/** What the sequence has done so far, for the campaign page and the API. */
export async function sendingCounts(campaignId: string) {
  const [leads] = await db
    .select({
      running: sql<number>`count(*) filter (where ${campaignLead.sequenceStatus} = 'active')::int`,
      waiting: sql<number>`count(*) filter (where ${campaignLead.sequenceStatus} = 'not_started')::int`,
      finished: sql<number>`count(*) filter (where ${campaignLead.sequenceStatus} = 'finished')::int`,
      stopped: sql<number>`count(*) filter (where ${campaignLead.sequenceStatus} = 'stopped')::int`,
    })
    .from(campaignLead)
    .where(eq(campaignLead.campaignId, campaignId));
  const [steps] = await db
    .select({
      sent: sql<number>`count(*) filter (where ${outreach.channel} = 'email' and ${outreach.status} = 'sent')::int`,
      sentToday: sql<number>`count(*) filter (where ${outreach.channel} = 'email' and ${outreach.status} = 'sent' and ${outreach.doneAt} > now() - interval '24 hours')::int`,
      failed: sql<number>`count(*) filter (where ${outreach.status} = 'failed')::int`,
      skipped: sql<number>`count(*) filter (where ${outreach.status} = 'skipped')::int`,
      callsDue: sql<number>`count(*) filter (where ${outreach.channel} = 'call' and ${outreach.status} = 'due')::int`,
      callsDone: sql<number>`count(*) filter (where ${outreach.channel} = 'call' and ${outreach.status} = 'done')::int`,
    })
    .from(outreach)
    .where(eq(outreach.campaignId, campaignId));
  return { ...leads, ...steps };
}
