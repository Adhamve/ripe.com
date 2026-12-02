import { and, asc, eq } from "drizzle-orm";
import { db } from "@/db";
import { fact, person } from "@/db/schema";
import { apiError, apiWorkspace, iso, json } from "@/lib/api/http";

/** GET /api/v1/workspaces/{slug}/leads/{id}/facts: what research found, each with its source. */
export async function GET(req: Request, { params }: { params: Promise<{ slug: string; id: string }> }) {
  const { slug, id } = await params;
  const r = await apiWorkspace(req, slug);
  if ("response" in r) return r.response;
  const [p] = await db.select({ id: person.id }).from(person).where(and(eq(person.id, id), eq(person.workspaceId, r.ctx.workspace.id)));
  if (!p) return apiError(404, "Lead not found.");
  const rows = await db.select().from(fact).where(eq(fact.personId, id)).orderBy(asc(fact.createdAt));
  return json(rows.map((f) => ({ id: f.id, statement: f.statement, status: f.status, sourceLabel: f.sourceLabel, sourceUrl: f.sourceUrl, createdAt: iso(f.createdAt) })));
}
