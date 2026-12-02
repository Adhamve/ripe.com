import { apiWorkspace, iso, json } from "@/lib/api/http";
import { dueCalls } from "@/lib/sending/calls";

/** GET /api/v1/workspaces/{slug}/calls: the call queue. */
export async function GET(req: Request, { params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const r = await apiWorkspace(req, slug);
  if ("response" in r) return r.response;
  const calls = await dueCalls(r.ctx.workspace.id);
  return json(
    calls.map((c) => ({
      id: c.id,
      leadId: c.personId,
      name: [c.firstName, c.lastName].filter(Boolean).join(" "),
      phone: c.phone,
      whyNow: c.whyNow,
      campaignId: c.campaignId,
      campaignName: c.campaignName,
      brief: c.brief,
      dueAt: iso(c.dueAt),
    })),
  );
}
