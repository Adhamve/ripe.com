import "server-only";
import { and, asc, eq } from "drizzle-orm";
import { headers } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { cache } from "react";
import { db } from "@/db";
import { member, organization, workspace } from "@/db/schema";
import { auth } from "./auth";

export type Plan = "individual" | "team";

/** The signed-in session, or null. Read once per request. */
export const getSession = cache(async () => auth.api.getSession({ headers: await headers() }));

export async function requireSession(next?: string) {
  const session = await getSession();
  if (!session) redirect(next ? `/sign-in?next=${encodeURIComponent(next)}` : "/sign-in");
  return session;
}

/** Accounts (organizations) the user belongs to, oldest first. */
export const getMemberships = cache(async (userId: string) =>
  db
    .select({
      organizationId: organization.id,
      name: organization.name,
      plan: organization.plan,
      role: member.role,
    })
    .from(member)
    .innerJoin(organization, eq(member.organizationId, organization.id))
    .where(eq(member.userId, userId))
    .orderBy(asc(member.createdAt)),
);

export const listWorkspaces = cache(async (organizationId: string) =>
  db
    .select({ id: workspace.id, name: workspace.name, slug: workspace.slug })
    .from(workspace)
    .where(eq(workspace.organizationId, organizationId))
    .orderBy(asc(workspace.createdAt)),
);

/** A workspace and the user's role in its account, or null when the user isn't a member. */
export async function findWorkspaceForUser(slug: string, userId: string) {
  const [row] = await db
    .select({ workspace, orgId: organization.id, orgName: organization.name, plan: organization.plan, role: member.role })
    .from(workspace)
    .innerJoin(organization, eq(workspace.organizationId, organization.id))
    .innerJoin(member, and(eq(member.organizationId, organization.id), eq(member.userId, userId)))
    .where(eq(workspace.slug, slug))
    .limit(1);
  if (!row) return null;
  return {
    workspace: row.workspace,
    org: { id: row.orgId, name: row.orgName, plan: (row.plan === "team" ? "team" : "individual") as Plan },
    role: row.role,
  };
}

/**
 * Resolve a workspace by slug and confirm the signed-in user is a member of its account.
 * Anyone else gets a 404, so workspace slugs reveal nothing.
 */
export const getWorkspaceContext = cache(async (slug: string) => {
  const session = await requireSession(`/w/${slug}/board`);
  const [row] = await db
    .select({
      workspace,
      orgId: organization.id,
      orgName: organization.name,
      plan: organization.plan,
      role: member.role,
    })
    .from(workspace)
    .innerJoin(organization, eq(workspace.organizationId, organization.id))
    .innerJoin(member, and(eq(member.organizationId, organization.id), eq(member.userId, session.user.id)))
    .where(eq(workspace.slug, slug))
    .limit(1);
  if (!row) notFound();
  return {
    session,
    user: session.user,
    workspace: row.workspace,
    org: { id: row.orgId, name: row.orgName, plan: (row.plan === "team" ? "team" : "individual") as Plan },
    role: row.role,
  };
});

export type WorkspaceContext = Awaited<ReturnType<typeof getWorkspaceContext>>;
