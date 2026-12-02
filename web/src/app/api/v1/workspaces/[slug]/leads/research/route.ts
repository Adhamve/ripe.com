import { and, eq, inArray } from "drizzle-orm";
import { after } from "next/server";
import { db } from "@/db";
import { person } from "@/db/schema";
import { aiEnabled } from "@/lib/ai/client";
import { apiError, apiWorkspace, json, readJson } from "@/lib/api/http";
import { ResearchRequestSchema } from "@/lib/api/schemas";
import { enqueueResearch, kickResearch } from "@/lib/leads/research";
import { can } from "@/lib/permissions";

/** POST /api/v1/workspaces/{slug}/leads/research: queue leads for background research. */
export async function POST(req: Request, { params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const r = await apiWorkspace(req, slug);
  if ("response" in r) return r.response;
  if (!can(r.ctx.role, { lead: ["update"] })) return apiError(403, "Your role can't research leads.");
  if (!aiEnabled()) return apiError(409, "AI is off. Set AI_PROVIDER in web/.env.local.");
  const parsed = ResearchRequestSchema.safeParse((await readJson(req)) ?? {});
  if (!parsed.success) return apiError(400, "Invalid body.");
  let ids = parsed.data.ids ?? [];
  if (!ids.length) {
    const rows = await db
      .select({ id: person.id })
      .from(person)
      .where(and(eq(person.workspaceId, r.ctx.workspace.id), eq(person.kind, "business_contact"), inArray(person.researchStatus, ["idle", "failed"])))
      .limit(200);
    ids = rows.map((x) => x.id);
  }
  const queued = await enqueueResearch(r.ctx.workspace.id, ids);
  after(() => kickResearch());
  return json({ queued }, 202);
}
