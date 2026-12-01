import { desc, eq } from "drizzle-orm";
import { db } from "@/db";
import { playbookVersion } from "@/db/schema";
import { apiError, apiWorkspace, iso, json } from "@/lib/api/http";

/** GET /api/v1/workspaces/{slug}/playbook/versions/latest: the live, published playbook. */
export async function GET(req: Request, { params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const r = await apiWorkspace(req, slug);
  if ("response" in r) return r.response;

  const [v] = await db
    .select()
    .from(playbookVersion)
    .where(eq(playbookVersion.workspaceId, r.ctx.workspace.id))
    .orderBy(desc(playbookVersion.version))
    .limit(1);
  if (!v) return apiError(404, "No version has been published yet.");
  return json({ version: v.version, readiness: v.readiness, note: v.note, createdAt: iso(v.createdAt), snapshot: v.snapshot });
}
