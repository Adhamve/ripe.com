import { apiWorkspace, json } from "@/lib/api/http";
import { replyJson } from "@/lib/api/replies";
import { listReplies } from "@/lib/inbox/service";

/** GET /api/v1/workspaces/{slug}/replies?status=open|handled */
export async function GET(req: Request, { params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const r = await apiWorkspace(req, slug);
  if ("response" in r) return r.response;
  const status = new URL(req.url).searchParams.get("status") === "handled" ? "handled" : "open";
  const rows = await listReplies(r.ctx.workspace.id, status);
  return json(rows.map((x) => replyJson(x.r)));
}
