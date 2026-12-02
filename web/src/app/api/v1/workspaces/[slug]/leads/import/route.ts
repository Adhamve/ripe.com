import { apiError, apiWorkspace, json, readJson } from "@/lib/api/http";
import { LeadImportSchema } from "@/lib/api/schemas";
import { importCsv } from "@/lib/leads/import";
import { can } from "@/lib/permissions";

/** POST /api/v1/workspaces/{slug}/leads/import: import leads from CSV text. */
export async function POST(req: Request, { params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const r = await apiWorkspace(req, slug);
  if ("response" in r) return r.response;
  if (!can(r.ctx.role, { lead: ["create"] })) return apiError(403, "Your role can't import leads.");
  const parsed = LeadImportSchema.safeParse(await readJson(req));
  if (!parsed.success) return apiError(400, parsed.error.issues.map((i) => `${i.path.join(".") || "body"}: ${i.message}`).join("; "));
  try {
    const result = await importCsv({ workspaceId: r.ctx.workspace.id, userId: r.ctx.userId, text: parsed.data.csv, kind: parsed.data.kind });
    return json(result, 201);
  } catch (error) {
    return apiError(400, error instanceof Error ? error.message : "The import failed.");
  }
}
