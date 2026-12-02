import "server-only";
import { and, desc, eq, gte, sql } from "drizzle-orm";
import { db } from "@/db";
import { campaign, campaignLead, outreach, person, reply, user } from "@/db/schema";

const POSITIVE = ["interested", "question"];
const NOT_REAL_REPLIES = ["out_of_office", "bounce"];
const CONNECTS = ["talked", "booked", "not_interested"];
const pct = (a: number, b: number) => (b ? Math.round((a / b) * 1000) / 10 : 0);
const list = (xs: string[]) => sql.raw(xs.map((x) => `'${x}'`).join(","));
// Inside a subquery a bare "id" would mean the subquery's own table, so name the outer column fully.
const cid = sql.raw(`"campaign"."id"`);

/** Results per campaign, all time. Meetings are leads from the campaign who are now booked. */
export async function campaignReport(workspaceId: string) {
  const rows = await db
    .select({
      id: campaign.id,
      name: campaign.name,
      status: campaign.status,
      enrolled: sql<number>`(select count(*)::int from ${campaignLead} cl where cl.campaign_id = ${cid})`,
      sent: sql<number>`(select count(*)::int from ${outreach} o where o.campaign_id = ${cid} and o.channel = 'email' and o.status = 'sent')`,
      replies: sql<number>`(select count(distinct r.person_id)::int from ${reply} r where r.campaign_id = ${cid} and coalesce(r.intent, '') not in (${list(NOT_REAL_REPLIES)}))`,
      positive: sql<number>`(select count(distinct r.person_id)::int from ${reply} r where r.campaign_id = ${cid} and r.intent in (${list(POSITIVE)}))`,
      meetings: sql<number>`(select count(*)::int from ${campaignLead} cl join ${person} p on p.id = cl.person_id where cl.campaign_id = ${cid} and p.status = 'booked')`,
      unsubscribed: sql<number>`(select count(*)::int from ${campaignLead} cl where cl.campaign_id = ${cid} and cl.stop_reason = 'unsubscribed')`,
      bounced: sql<number>`(select count(*)::int from ${campaignLead} cl where cl.campaign_id = ${cid} and cl.stop_reason = 'bounced')`,
      calls: sql<number>`(select count(*)::int from ${outreach} o where o.campaign_id = ${cid} and o.channel = 'call' and o.status = 'done')`,
      connects: sql<number>`(select count(*)::int from ${outreach} o where o.campaign_id = ${cid} and o.channel = 'call' and o.outcome in (${list(CONNECTS)}))`,
    })
    .from(campaign)
    .where(eq(campaign.workspaceId, workspaceId))
    .orderBy(desc(campaign.updatedAt));
  // Reply rate counts leads who were emailed at least once.
  const emailed = await db
    .select({ id: outreach.campaignId, n: sql<number>`count(distinct ${outreach.personId})::int` })
    .from(outreach)
    .where(and(eq(outreach.workspaceId, workspaceId), eq(outreach.channel, "email"), eq(outreach.status, "sent")))
    .groupBy(outreach.campaignId);
  const emailedBy = new Map(emailed.map((e) => [e.id, e.n]));
  return rows.map((r) => {
    const reached = emailedBy.get(r.id) ?? 0;
    return { ...r, emailed: reached, replyRate: pct(r.replies, reached), positiveRate: pct(r.positive, reached) };
  });
}

/** Work per person over the last `days` days: calls, conversations, meetings, replies answered. */
export async function teamReport(workspaceId: string, days = 30) {
  const since = new Date(Date.now() - days * 24 * 60 * 60 * 1000);
  const calls = await db
    .select({
      userId: outreach.doneById,
      name: user.name,
      calls: sql<number>`count(*)::int`,
      connects: sql<number>`count(*) filter (where ${outreach.outcome} in (${list(CONNECTS)}))::int`,
      booked: sql<number>`count(*) filter (where ${outreach.outcome} = 'booked')::int`,
    })
    .from(outreach)
    .innerJoin(user, eq(outreach.doneById, user.id))
    .where(and(eq(outreach.workspaceId, workspaceId), eq(outreach.channel, "call"), eq(outreach.status, "done"), gte(outreach.doneAt, since)))
    .groupBy(outreach.doneById, user.name);
  const answers = await db
    .select({ userId: reply.handledById, name: user.name, answered: sql<number>`count(*)::int` })
    .from(reply)
    .innerJoin(user, eq(reply.handledById, user.id))
    .where(and(eq(reply.workspaceId, workspaceId), gte(reply.sentAt, since)))
    .groupBy(reply.handledById, user.name);
  const people = new Map<string, { userId: string; name: string; calls: number; connects: number; booked: number; answered: number; connectRate: number }>();
  for (const c of calls) people.set(c.userId!, { userId: c.userId!, name: c.name, calls: c.calls, connects: c.connects, booked: c.booked, answered: 0, connectRate: pct(c.connects, c.calls) });
  for (const a of answers) {
    const p = people.get(a.userId!) ?? { userId: a.userId!, name: a.name, calls: 0, connects: 0, booked: 0, answered: 0, connectRate: 0 };
    p.answered = a.answered;
    people.set(a.userId!, p);
  }
  return [...people.values()].sort((a, b) => b.booked - a.booked || b.calls - a.calls);
}
