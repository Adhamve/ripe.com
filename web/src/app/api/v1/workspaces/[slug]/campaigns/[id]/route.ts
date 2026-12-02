import { eq } from "drizzle-orm";
import { db } from "@/db";
import { campaign } from "@/db/schema";
import { apiError, apiWorkspace, iso, json, readJson } from "@/lib/api/http";
import { CampaignUpdateSchema } from "@/lib/api/schemas";
import { getCampaign, saveRevision } from "@/lib/campaigns/service";
import { can } from "@/lib/permissions";

type Params = { params: Promise<{ slug: string; id: string }> };

/** GET /api/v1/workspaces/{slug}/campaigns/{id} */
export async function GET(req: Request, { params }: Params) {
  const { slug, id } = await params;
  const r = await apiWorkspace(req, slug);
  if ("response" in r) return r.response;
  const c = await getCampaign(r.ctx.workspace.id, id);
  return c ? json({ ...c, updatedAt: iso(c.updatedAt), createdAt: iso(c.createdAt), approvedAt: iso(c.approvedAt) }) : apiError(404, "Campaign not found.");
}

/** PATCH /api/v1/workspaces/{slug}/campaigns/{id}: rename, or replace the plan (saved as a new version). */
export async function PATCH(req: Request, { params }: Params) {
  const { slug, id } = await params;
  const r = await apiWorkspace(req, slug);
  if ("response" in r) return r.response;
  if (!can(r.ctx.role, { campaign: ["update"] })) return apiError(403, "Your role can't edit campaigns.");
  const c = await getCampaign(r.ctx.workspace.id, id);
  if (!c) return apiError(404, "Campaign not found.");
  const parsed = CampaignUpdateSchema.safeParse(await readJson(req));
  if (!parsed.success) return apiError(400, parsed.error.issues.map((i) => `${i.path.join(".") || "body"}: ${i.message}`).join("; "));

  if (parsed.data.name) await db.update(campaign).set({ name: parsed.data.name }).where(eq(campaign.id, c.id));
  if (parsed.data.plan) {
    try {
      await saveRevision({ campaignId: c.id, userId: r.ctx.userId, author: "you", next: parsed.data.plan });
    } catch (error) {
      return apiError(400, error instanceof Error ? error.message : "Invalid plan.");
    }
  }
  const updated = await getCampaign(r.ctx.workspace.id, id);
  return json({ ...updated!, updatedAt: iso(updated!.updatedAt), createdAt: iso(updated!.createdAt), approvedAt: iso(updated!.approvedAt) });
}
