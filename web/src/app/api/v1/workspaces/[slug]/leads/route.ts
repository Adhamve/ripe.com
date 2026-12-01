import { and, desc, eq } from "drizzle-orm";
import { db } from "@/db";
import { person } from "@/db/schema";
import { apiError, apiWorkspace, json, readJson } from "@/lib/api/http";
import { leadColumns, serializeLead } from "@/lib/api/leads";
import { LeadCreateSchema } from "@/lib/api/schemas";
import { isLeadStatus } from "@/lib/lead-status";
import { can } from "@/lib/permissions";

type Params = { params: Promise<{ slug: string }> };

/** GET /api/v1/workspaces/{slug}/leads: leads in the workspace, highest fit first. */
export async function GET(req: Request, { params }: Params) {
  const { slug } = await params;
  const r = await apiWorkspace(req, slug);
  if ("response" in r) return r.response;
  if (!can(r.ctx.role, { lead: ["read"] })) return apiError(403, "Your role can't read leads.");

  const status = new URL(req.url).searchParams.get("status");
  if (status && !isLeadStatus(status)) return apiError(400, "Unknown status.");

  const rows = await db
    .select(leadColumns)
    .from(person)
    .where(and(eq(person.workspaceId, r.ctx.workspace.id), status && isLeadStatus(status) ? eq(person.status, status) : undefined))
    .orderBy(desc(person.fitScore), desc(person.createdAt));
  return json(rows.map(serializeLead));
}

/** POST /api/v1/workspaces/{slug}/leads: add a lead. */
export async function POST(req: Request, { params }: Params) {
  const { slug } = await params;
  const r = await apiWorkspace(req, slug);
  if ("response" in r) return r.response;
  if (!can(r.ctx.role, { lead: ["create"] })) return apiError(403, "Your role can't add leads.");

  const parsed = LeadCreateSchema.safeParse(await readJson(req));
  if (!parsed.success) return apiError(400, parsed.error.issues.map((i) => `${i.path.join(".") || "body"}: ${i.message}`).join("; "));
  const body = parsed.data;

  const [row] = await db
    .insert(person)
    .values({
      workspaceId: r.ctx.workspace.id,
      kind: body.kind,
      firstName: body.firstName,
      lastName: body.lastName ?? null,
      title: body.title ?? null,
      email: body.email ?? null,
      phone: body.phone ?? null,
      street: body.street ?? null,
      city: body.city ?? null,
      whyNow: body.whyNow ?? null,
      status: body.status,
      ownerId: r.ctx.userId,
      source: "api",
    })
    .returning(leadColumns);
  return json(serializeLead(row), 201);
}
