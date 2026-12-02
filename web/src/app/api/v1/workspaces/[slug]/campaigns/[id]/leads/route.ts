import { apiError, apiWorkspace, json, readJson } from "@/lib/api/http";
import { EnrollRequestSchema } from "@/lib/api/schemas";
import { getCampaign } from "@/lib/campaigns/service";
import { enrollLeads } from "@/lib/drafts/service";
import { can } from "@/lib/permissions";

/** POST /api/v1/workspaces/{slug}/campaigns/{id}/leads: enroll leads in the campaign. */
export async function POST(req: Request, { params }: { params: Promise<{ slug: string; id: string }> }) {
  const { slug, id } = await params;
  const r = await apiWorkspace(req, slug);
  if ("response" in r) return r.response;
  if (!can(r.ctx.role, { campaign: ["update"] })) return apiError(403, "Your role can't edit campaigns.");
  const c = await getCampaign(r.ctx.workspace.id, id);
  if (!c) return apiError(404, "Campaign not found.");
  const parsed = EnrollRequestSchema.safeParse((await readJson(req)) ?? {});
  if (!parsed.success) return apiError(400, "Invalid body.");
  const enrolled = await enrollLeads(c.id, r.ctx.workspace.id, parsed.data.ids);
  return json({ enrolled });
}
