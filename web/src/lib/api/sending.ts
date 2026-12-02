import "server-only";
import { apiError, apiWorkspace } from "./http";
import { getCampaign } from "@/lib/campaigns/service";
import { sendingCounts } from "@/lib/sending/campaigns";

/** Resolve the workspace and campaign in the URL for the sending endpoints. */
export async function apiCampaign(req: Request, slug: string, id: string) {
  const r = await apiWorkspace(req, slug);
  if ("response" in r) return r;
  const c = await getCampaign(r.ctx.workspace.id, id);
  if (!c) return { response: apiError(404, "Campaign not found.") };
  return { ctx: r.ctx, c };
}

export async function statsJson(c: { id: string; status: string; mailboxId: string | null }) {
  return { status: c.status, mailboxId: c.mailboxId, ...(await sendingCounts(c.id)) };
}
