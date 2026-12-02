import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { activity, deal, pipelineStage } from "@/db/schema";
import { apiError, apiWorkspace, iso, json, readJson } from "@/lib/api/http";
import { DealUpdateSchema } from "@/lib/api/schemas";
import { can } from "@/lib/permissions";

/** PATCH /api/v1/workspaces/{slug}/deals/{id}: move a deal to another stage. */
export async function PATCH(req: Request, { params }: { params: Promise<{ slug: string; id: string }> }) {
  const { slug, id } = await params;
  const r = await apiWorkspace(req, slug);
  if ("response" in r) return r.response;
  if (!can(r.ctx.role, { lead: ["update"] })) return apiError(403, "Your role can't change the pipeline.");
  const parsed = DealUpdateSchema.safeParse(await readJson(req));
  if (!parsed.success) return apiError(400, "Send a stageKey.");
  const [stage] = await db
    .select()
    .from(pipelineStage)
    .where(and(eq(pipelineStage.workspaceId, r.ctx.workspace.id), eq(pipelineStage.key, parsed.data.stageKey)));
  if (!stage) return apiError(400, "Unknown stage.");
  const [d] = await db.select().from(deal).where(and(eq(deal.id, id), eq(deal.workspaceId, r.ctx.workspace.id)));
  if (!d) return apiError(404, "Deal not found.");
  const [updated] = await db
    .update(deal)
    .set({ stageKey: stage.key, closedAt: stage.isWon || stage.isLost ? new Date() : null })
    .where(eq(deal.id, d.id))
    .returning();
  if (d.stageKey !== stage.key) {
    await db.insert(activity).values({
      workspaceId: r.ctx.workspace.id,
      personId: d.personId,
      dealId: d.id,
      actorId: r.ctx.userId,
      type: "status_change",
      outcome: `stage:${stage.key}`,
      body: `Moved to ${stage.label}.`,
      metadata: { from: d.stageKey, to: stage.key, via: "api" },
    });
  }
  return json({ id: updated.id, title: updated.title, stageKey: updated.stageKey, personId: updated.personId, companyId: updated.companyId, valueCents: updated.valueCents, createdAt: iso(updated.createdAt) });
}
