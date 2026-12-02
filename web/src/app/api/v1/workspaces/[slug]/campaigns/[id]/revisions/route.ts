import { apiError, apiWorkspace, iso, json } from "@/lib/api/http";
import { getCampaign, listRevisions } from "@/lib/campaigns/service";

/** GET /api/v1/workspaces/{slug}/campaigns/{id}/revisions: every version of the plan, newest first. */
export async function GET(req: Request, { params }: { params: Promise<{ slug: string; id: string }> }) {
  const { slug, id } = await params;
  const r = await apiWorkspace(req, slug);
  if ("response" in r) return r.response;
  const c = await getCampaign(r.ctx.workspace.id, id);
  if (!c) return apiError(404, "Campaign not found.");
  const rows = await listRevisions(c.id, 100);
  return json(rows.map((x) => ({ revision: x.revision, author: x.author, summary: x.summary, playbookVersion: x.playbookVersion, createdAt: iso(x.createdAt) })));
}
