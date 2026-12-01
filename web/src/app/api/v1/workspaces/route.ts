import { and, asc, eq } from "drizzle-orm";
import { db } from "@/db";
import { member, organization, workspace } from "@/db/schema";
import { apiError, json } from "@/lib/api/http";
import { auth } from "@/lib/auth";

/** GET /api/v1/workspaces: every workspace the signed-in user can open. */
export async function GET(req: Request) {
  const session = await auth.api.getSession({ headers: req.headers });
  if (!session) return apiError(401, "Sign in first. The API uses your session cookie.");

  const rows = await db
    .select({
      id: workspace.id,
      name: workspace.name,
      slug: workspace.slug,
      industry: workspace.industry,
      orgId: organization.id,
      orgName: organization.name,
      plan: organization.plan,
      role: member.role,
    })
    .from(workspace)
    .innerJoin(organization, eq(workspace.organizationId, organization.id))
    .innerJoin(member, and(eq(member.organizationId, organization.id), eq(member.userId, session.user.id)))
    .orderBy(asc(organization.name), asc(workspace.createdAt));

  return json(
    rows.map((r) => ({
      id: r.id,
      name: r.name,
      slug: r.slug,
      industry: r.industry,
      organization: { id: r.orgId, name: r.orgName, plan: r.plan === "team" ? "team" : "individual" },
      role: r.role,
    })),
  );
}
