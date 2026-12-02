import { after } from "next/server";
import { apiError, json, readJson } from "@/lib/api/http";
import { LaunchRequestSchema } from "@/lib/api/schemas";
import { apiCampaign, statsJson } from "@/lib/api/sending";
import { getCampaign } from "@/lib/campaigns/service";
import { can } from "@/lib/permissions";
import { launch, launchProblems } from "@/lib/sending/campaigns";
import { kickSequences } from "@/lib/sending/runner";

/** POST /api/v1/workspaces/{slug}/campaigns/{id}/launch: start or resume sending. */
export async function POST(req: Request, { params }: { params: Promise<{ slug: string; id: string }> }) {
  const { slug, id } = await params;
  const r = await apiCampaign(req, slug, id);
  if ("response" in r) return r.response;
  if (!can(r.ctx.role, { campaign: ["approve"] })) return apiError(403, "Only owners and managers can start sending.");
  const parsed = LaunchRequestSchema.safeParse((await readJson(req)) ?? {});
  if (!parsed.success) return apiError(400, "Invalid body.");
  const mailboxId = parsed.data.mailboxId ?? r.c.mailboxId ?? null;
  const problems = await launchProblems(r.c, mailboxId);
  if (problems.length) return Response.json({ error: "Not ready to send.", problems }, { status: 409 });
  await launch(r.c, mailboxId);
  after(() => kickSequences());
  return json(await statsJson((await getCampaign(r.ctx.workspace.id, id))!));
}
