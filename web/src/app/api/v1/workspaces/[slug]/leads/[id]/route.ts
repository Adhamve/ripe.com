import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { activity, person } from "@/db/schema";
import { apiError, apiWorkspace, json, readJson } from "@/lib/api/http";
import { leadColumns, serializeLead } from "@/lib/api/leads";
import { LeadUpdateSchema } from "@/lib/api/schemas";
import { can } from "@/lib/permissions";

type Params = { params: Promise<{ slug: string; id: string }> };

/** GET /api/v1/workspaces/{slug}/leads/{id} */
export async function GET(req: Request, { params }: Params) {
  const { slug, id } = await params;
  const r = await apiWorkspace(req, slug);
  if ("response" in r) return r.response;
  if (!can(r.ctx.role, { lead: ["read"] })) return apiError(403, "Your role can't read leads.");

  const [row] = await db
    .select(leadColumns)
    .from(person)
    .where(and(eq(person.id, id), eq(person.workspaceId, r.ctx.workspace.id)))
    .limit(1);
  return row ? json(serializeLead(row)) : apiError(404, "Lead not found.");
}

/** PATCH /api/v1/workspaces/{slug}/leads/{id}: change status, why-now or next step. Status changes are logged. */
export async function PATCH(req: Request, { params }: Params) {
  const { slug, id } = await params;
  const r = await apiWorkspace(req, slug);
  if ("response" in r) return r.response;
  if (!can(r.ctx.role, { lead: ["update"] })) return apiError(403, "Your role can't change leads.");

  const parsed = LeadUpdateSchema.safeParse(await readJson(req));
  if (!parsed.success) return apiError(400, parsed.error.issues.map((i) => `${i.path.join(".") || "body"}: ${i.message}`).join("; "));
  const body = parsed.data;

  const [current] = await db
    .select({ status: person.status })
    .from(person)
    .where(and(eq(person.id, id), eq(person.workspaceId, r.ctx.workspace.id)))
    .limit(1);
  if (!current) return apiError(404, "Lead not found.");

  const row = await db.transaction(async (tx) => {
    const [updated] = await tx
      .update(person)
      .set({
        ...(body.status ? { status: body.status } : {}),
        ...(body.whyNow !== undefined ? { whyNow: body.whyNow } : {}),
        ...(body.nextStep !== undefined ? { nextStep: body.nextStep } : {}),
      })
      .where(eq(person.id, id))
      .returning(leadColumns);
    if (body.status && body.status !== current.status) {
      await tx.insert(activity).values({
        workspaceId: r.ctx.workspace.id,
        personId: id,
        actorId: r.ctx.userId,
        type: "status_change",
        outcome: body.status,
        metadata: { from: current.status, to: body.status, via: "api" },
      });
    }
    return updated;
  });
  return json(serializeLead(row));
}
