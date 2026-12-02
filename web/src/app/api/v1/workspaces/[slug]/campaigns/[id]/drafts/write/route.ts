import { after } from "next/server";
import { aiEnabled } from "@/lib/ai/client";
import { apiError, apiWorkspace, json } from "@/lib/api/http";
import { getCampaign } from "@/lib/campaigns/service";
import { queueWriting } from "@/lib/drafts/service";
import { kickWriter } from "@/lib/drafts/writer";
import { can } from "@/lib/permissions";

/** POST /api/v1/workspaces/{slug}/campaigns/{id}/drafts/write: write missing drafts in the background. */
export async function POST(req: Request, { params }: { params: Promise<{ slug: string; id: string }> }) {
  const { slug, id } = await params;
  const r = await apiWorkspace(req, slug);
  if ("response" in r) return r.response;
  if (!can(r.ctx.role, { campaign: ["update"] })) return apiError(403, "Your role can't edit campaigns.");
  if (!aiEnabled()) return apiError(409, "AI is off. Set AI_PROVIDER in web/.env.local.");
  const c = await getCampaign(r.ctx.workspace.id, id);
  if (!c) return apiError(404, "Campaign not found.");
  const queued = await queueWriting(c.id);
  after(() => kickWriter());
  return json({ queued }, 202);
}
