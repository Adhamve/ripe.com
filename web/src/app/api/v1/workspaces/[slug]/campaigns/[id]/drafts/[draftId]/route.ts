import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { messageDraft } from "@/db/schema";
import { draftJson } from "@/lib/api/drafts";
import { apiError, apiWorkspace, json, readJson } from "@/lib/api/http";
import { DraftReviewSchema } from "@/lib/api/schemas";
import { getCampaign } from "@/lib/campaigns/service";
import { approve, reject } from "@/lib/drafts/service";
import { can } from "@/lib/permissions";

/** PATCH /api/v1/workspaces/{slug}/campaigns/{id}/drafts/{draftId}: approve (optionally edited) or reject a draft. */
export async function PATCH(req: Request, { params }: { params: Promise<{ slug: string; id: string; draftId: string }> }) {
  const { slug, id, draftId } = await params;
  const r = await apiWorkspace(req, slug);
  if ("response" in r) return r.response;
  if (!can(r.ctx.role, { campaign: ["approve"] })) return apiError(403, "Only owners and managers can approve messages.");
  const c = await getCampaign(r.ctx.workspace.id, id);
  if (!c) return apiError(404, "Campaign not found.");
  const parsed = DraftReviewSchema.safeParse(await readJson(req));
  if (!parsed.success) return apiError(400, "Invalid body.");
  const [d] = await db.select().from(messageDraft).where(and(eq(messageDraft.id, draftId), eq(messageDraft.campaignId, c.id)));
  if (!d) return apiError(404, "Draft not found.");
  if (d.status !== "pending") return apiError(409, `This draft is already ${d.status}.`);
  if (parsed.data.action === "reject") return json(draftJson(await reject(d, r.ctx.userId)));
  const result = await approve(d, r.ctx.userId, { subject: parsed.data.subject, body: parsed.data.body });
  if (!result.ok) return Response.json({ error: "Fix these first.", blockers: result.blockers }, { status: 422 });
  return json(draftJson(result.draft));
}
