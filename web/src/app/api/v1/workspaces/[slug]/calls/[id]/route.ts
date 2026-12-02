import { apiError, apiWorkspace, json, readJson } from "@/lib/api/http";
import { CallLogSchema } from "@/lib/api/schemas";
import { can } from "@/lib/permissions";
import { logCall } from "@/lib/sending/calls";

/** POST /api/v1/workspaces/{slug}/calls/{id}: log a call's outcome. */
export async function POST(req: Request, { params }: { params: Promise<{ slug: string; id: string }> }) {
  const { slug, id } = await params;
  const r = await apiWorkspace(req, slug);
  if ("response" in r) return r.response;
  if (!can(r.ctx.role, { lead: ["update"] })) return apiError(403, "Your role can't log calls.");
  const parsed = CallLogSchema.safeParse(await readJson(req));
  if (!parsed.success) return apiError(400, "Invalid body.");
  const result = await logCall({ workspaceId: r.ctx.workspace.id, outreachId: id, outcome: parsed.data.outcome, note: parsed.data.note, userId: r.ctx.userId });
  if ("error" in result) return apiError(result.error === "Call not found." ? 404 : 409, result.error ?? "Couldn't log the call.");
  return json({ ok: true });
}
