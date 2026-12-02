import { apiError, apiWorkspace, json, readJson } from "@/lib/api/http";
import { replyJson } from "@/lib/api/replies";
import { ReplyActionSchema } from "@/lib/api/schemas";
import { getReply, markHandled, sendAnswer, setIntent } from "@/lib/inbox/service";
import { can } from "@/lib/permissions";

/** POST /api/v1/workspaces/{slug}/replies/{id}: send an answer, mark handled or reopen, or correct the intent. */
export async function POST(req: Request, { params }: { params: Promise<{ slug: string; id: string }> }) {
  const { slug, id } = await params;
  const r = await apiWorkspace(req, slug);
  if ("response" in r) return r.response;
  if (!can(r.ctx.role, { lead: ["update"] })) return apiError(403, "Your role can't answer replies.");
  const parsed = ReplyActionSchema.safeParse(await readJson(req));
  if (!parsed.success) return apiError(400, "Invalid body.");
  const row = await getReply(r.ctx.workspace.id, id);
  if (!row) return apiError(404, "Reply not found.");
  const a = parsed.data;
  if (a.action === "send") {
    const result = await sendAnswer(row, a.body, r.ctx.userId);
    if ("error" in result) return apiError(409, result.error ?? "Couldn't send.");
  } else if (a.action === "handled" || a.action === "reopen") {
    await markHandled(row, r.ctx.userId, a.action === "handled");
  } else {
    await setIntent(row, a.intent);
  }
  return json(replyJson((await getReply(r.ctx.workspace.id, id))!));
}
