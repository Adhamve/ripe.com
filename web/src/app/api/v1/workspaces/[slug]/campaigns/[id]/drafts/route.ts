import { and, asc, eq } from "drizzle-orm";
import { db } from "@/db";
import { messageDraft } from "@/db/schema";
import { draftJson } from "@/lib/api/drafts";
import { apiError, apiWorkspace, json } from "@/lib/api/http";
import { getCampaign } from "@/lib/campaigns/service";

const STATUSES = ["pending", "approved", "rejected"] as const;

/** GET /api/v1/workspaces/{slug}/campaigns/{id}/drafts: the campaign's drafts, optionally by status. */
export async function GET(req: Request, { params }: { params: Promise<{ slug: string; id: string }> }) {
  const { slug, id } = await params;
  const r = await apiWorkspace(req, slug);
  if ("response" in r) return r.response;
  const c = await getCampaign(r.ctx.workspace.id, id);
  if (!c) return apiError(404, "Campaign not found.");
  const status = new URL(req.url).searchParams.get("status");
  if (status && !STATUSES.includes(status as (typeof STATUSES)[number])) return apiError(400, "Unknown status.");
  const rows = await db
    .select()
    .from(messageDraft)
    .where(and(eq(messageDraft.campaignId, c.id), status ? eq(messageDraft.status, status) : undefined))
    .orderBy(asc(messageDraft.personId), asc(messageDraft.createdAt));
  return json(rows.map(draftJson));
}
