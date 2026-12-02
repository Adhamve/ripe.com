import { apiWorkspace, json } from "@/lib/api/http";
import { campaignReport, teamReport } from "@/lib/reports";

/** GET /api/v1/workspaces/{slug}/reports */
export async function GET(req: Request, { params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const r = await apiWorkspace(req, slug);
  if ("response" in r) return r.response;
  const [campaigns, team] = await Promise.all([campaignReport(r.ctx.workspace.id), teamReport(r.ctx.workspace.id, 30)]);
  return json({ campaigns, team });
}
