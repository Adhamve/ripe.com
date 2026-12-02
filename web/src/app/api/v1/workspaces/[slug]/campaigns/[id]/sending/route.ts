import { json } from "@/lib/api/http";
import { apiCampaign, statsJson } from "@/lib/api/sending";

/** GET /api/v1/workspaces/{slug}/campaigns/{id}/sending */
export async function GET(req: Request, { params }: { params: Promise<{ slug: string; id: string }> }) {
  const { slug, id } = await params;
  const r = await apiCampaign(req, slug, id);
  if ("response" in r) return r.response;
  return json(await statsJson(r.c));
}
