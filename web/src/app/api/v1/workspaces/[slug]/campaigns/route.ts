import { apiError, apiWorkspace, iso, json, readJson } from "@/lib/api/http";
import { CampaignCreateSchema } from "@/lib/api/schemas";
import { createCampaign, getCampaign, listCampaigns } from "@/lib/campaigns/service";
import { can } from "@/lib/permissions";

type Params = { params: Promise<{ slug: string }> };

const serialize = (c: { updatedAt: Date } & Record<string, unknown>) => ({ ...c, updatedAt: iso(c.updatedAt) });

/** GET /api/v1/workspaces/{slug}/campaigns */
export async function GET(req: Request, { params }: Params) {
  const { slug } = await params;
  const r = await apiWorkspace(req, slug);
  if ("response" in r) return r.response;
  return json((await listCampaigns(r.ctx.workspace.id)).map(serialize));
}

/** POST /api/v1/workspaces/{slug}/campaigns: start a campaign from the published playbook. */
export async function POST(req: Request, { params }: Params) {
  const { slug } = await params;
  const r = await apiWorkspace(req, slug);
  if ("response" in r) return r.response;
  if (!can(r.ctx.role, { campaign: ["create"] })) return apiError(403, "Your role can't create campaigns.");
  const parsed = CampaignCreateSchema.safeParse(await readJson(req));
  if (!parsed.success) return apiError(400, parsed.error.issues.map((i) => `${i.path.join(".") || "body"}: ${i.message}`).join("; "));
  try {
    const c = await createCampaign({ workspaceId: r.ctx.workspace.id, userId: r.ctx.userId, ...parsed.data });
    const full = await getCampaign(r.ctx.workspace.id, c.id);
    return json(serialize(full!), 201);
  } catch (error) {
    return apiError(409, error instanceof Error ? error.message : "Couldn't create the campaign.");
  }
}
