import { desc, eq } from "drizzle-orm";
import { db } from "@/db";
import { outreach } from "@/db/schema";
import { iso, json } from "@/lib/api/http";
import { apiCampaign } from "@/lib/api/sending";

/** GET /api/v1/workspaces/{slug}/campaigns/{id}/outreach: every sequence step that came due. */
export async function GET(req: Request, { params }: { params: Promise<{ slug: string; id: string }> }) {
  const { slug, id } = await params;
  const r = await apiCampaign(req, slug, id);
  if ("response" in r) return r.response;
  const rows = await db.select().from(outreach).where(eq(outreach.campaignId, r.c.id)).orderBy(desc(outreach.dueAt)).limit(1000);
  return json(
    rows.map((o) => ({
      id: o.id,
      leadId: o.personId,
      stepId: o.stepId,
      channel: o.channel,
      status: o.status,
      subject: o.subject,
      toEmail: o.toEmail,
      note: o.note,
      outcome: o.outcome,
      dueAt: iso(o.dueAt),
      doneAt: iso(o.doneAt),
    })),
  );
}
