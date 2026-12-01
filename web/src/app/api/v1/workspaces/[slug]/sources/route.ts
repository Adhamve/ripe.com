import { apiWorkspace, iso, json } from "@/lib/api/http";
import { listSources } from "@/lib/playbook/data";

/** GET /api/v1/workspaces/{slug}/sources: material the playbook is drafted from (text content not included). */
export async function GET(req: Request, { params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const r = await apiWorkspace(req, slug);
  if ("response" in r) return r.response;

  const sources = await listSources(r.ctx.workspace.id);
  return json(
    sources.map((s) => ({
      id: s.id,
      kind: s.kind,
      title: s.title,
      url: s.url,
      pageCount: s.pageCount,
      charCount: s.charCount,
      createdAt: iso(s.createdAt),
    })),
  );
}
