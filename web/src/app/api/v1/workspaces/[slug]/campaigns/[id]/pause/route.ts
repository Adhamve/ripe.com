import { apiError, json } from "@/lib/api/http";
import { apiCampaign, statsJson } from "@/lib/api/sending";
import { getCampaign } from "@/lib/campaigns/service";
import { can } from "@/lib/permissions";
import { pause } from "@/lib/sending/campaigns";

/** POST /api/v1/workspaces/{slug}/campaigns/{id}/pause */
export async function POST(req: Request, { params }: { params: Promise<{ slug: string; id: string }> }) {
  const { slug, id } = await params;
  const r = await apiCampaign(req, slug, id);
  if ("response" in r) return r.response;
  if (!can(r.ctx.role, { campaign: ["approve"] })) return apiError(403, "Only owners and managers can pause sending.");
  await pause(r.c);
  return json(await statsJson((await getCampaign(r.ctx.workspace.id, id))!));
}
