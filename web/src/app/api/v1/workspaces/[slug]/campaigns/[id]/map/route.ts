import { apiError, apiWorkspace, json } from "@/lib/api/http";
import { buildMap } from "@/lib/campaigns/map";
import { getCampaign } from "@/lib/campaigns/service";

/** GET /api/v1/workspaces/{slug}/campaigns/{id}/map: the live map, drawn from the current plan. */
export async function GET(req: Request, { params }: { params: Promise<{ slug: string; id: string }> }) {
  const { slug, id } = await params;
  const r = await apiWorkspace(req, slug);
  if ("response" in r) return r.response;
  const c = await getCampaign(r.ctx.workspace.id, id);
  return c ? json(buildMap(c.plan)) : apiError(404, "Campaign not found.");
}
