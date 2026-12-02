import { asc, eq } from "drizzle-orm";
import { db } from "@/db";
import { deal } from "@/db/schema";
import { apiWorkspace, iso, json } from "@/lib/api/http";

/** GET /api/v1/workspaces/{slug}/deals: everything in the pipeline. */
export async function GET(req: Request, { params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const r = await apiWorkspace(req, slug);
  if ("response" in r) return r.response;
  const rows = await db.select().from(deal).where(eq(deal.workspaceId, r.ctx.workspace.id)).orderBy(asc(deal.createdAt));
  return json(rows.map((d) => ({ id: d.id, title: d.title, stageKey: d.stageKey, personId: d.personId, companyId: d.companyId, valueCents: d.valueCents, createdAt: iso(d.createdAt) })));
}
